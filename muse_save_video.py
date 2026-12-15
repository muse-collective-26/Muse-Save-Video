"""[2026-11-27] Muse Save Video + Muse Save Image - standalone save nodes. Muse Save Video (Andy: "that should have been a standalone node... it's a save
node"). Saves any VIDEO, or an IMAGE batch (+ AUDIO), to any folder, in your choice of format, never overwriting, with the
workflow kept inside MP4/MOV files. Needs no Director: when the video comes from Muse Director 2.1 / H3 Studio it also
knows the project, take, seed and kind for the file name (read from the video, nothing imported).
Moved out of Muse-Director-2-1 / Muse-H3-Studio (first built there 2026-11-26). Old workflows that used
MuseSaveVideoD21 / MuseSaveVideoH3S still open (hidden aliases, only when no Director package still has its own copy).
"""
import datetime
import hashlib
import json
import logging
import os
import re
import shutil
import subprocess
import time
import wave

import folder_paths

log = logging.getLogger(__name__)

KEY = "MuseSaveVideo"
OLD_KEYS = ("MuseSaveVideoD21", "MuseSaveVideoH3S")
ROUTE = "/muse_save_video"
DEFAULT_SUBFOLDER = os.path.join("Muse Collective", "Saved videos")
_SAVED_FOLDERS = set()   # folders this node saved into (the only ones "Open folder" may open)
_VIEW_FILES = {}         # token -> saved file, for the node's player


# ---------------------------------------------------------------- formats + names (same as the Director's "Save a copy")
FORMATS = {
    "MP4 (H.264)": {"ext": ".mp4", "video": ["-c:v", "libx264", "-preset", "slow", "-pix_fmt", "yuv420p"],
                    "audio": ["-c:a", "aac", "-b:a", "192k"], "crf": True, "meta": True},
    "MP4 HQ (H.265 10-bit)": {"ext": ".mp4", "video": ["-c:v", "libx265", "-preset", "medium", "-pix_fmt", "yuv420p10le",
                                                       "-tag:v", "hvc1", "-x265-params", "log-level=error"],
                              "audio": ["-c:a", "aac", "-b:a", "192k"], "crf": True, "meta": True},
    "ProRes 422 HQ (.mov)": {"ext": ".mov", "video": ["-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le",
                                                      "-vendor", "apl0"],
                             "audio": ["-c:a", "pcm_s16le"], "crf": False, "meta": True},
    "ProRes 4444 (.mov)": {"ext": ".mov", "video": ["-c:v", "prores_ks", "-profile:v", "4", "-pix_fmt", "yuv444p10le",
                                                    "-vendor", "apl0"],
                           "audio": ["-c:a", "pcm_s16le"], "crf": False, "meta": True},
    "PNG sequence + WAV": {"ext": "", "png": True, "crf": False, "meta": False},
}
DEFAULT = {"enabled": False, "folder": "", "name": "{project}_{date}_take{take}", "format": "MP4 (H.264)",
           "crf": 14, "workflow": True}
TOKENS = ("project", "date", "time", "take", "seed", "counter")
_BAD = re.compile(r'[<>:"/\\|?*\x00-\x1f]')

def file_stem(pattern, values, counter):
    """The file name from the pattern. Unknown {tokens} stay as written; Windows-illegal characters become '-'."""
    now = datetime.datetime.now()
    table = {"project": values.get("project") or "Film", "date": now.strftime("%Y-%m-%d"), "time": now.strftime("%H-%M-%S"),
             "take": f"{int(values.get('take') or 1):03d}", "seed": str(values.get("seed", "")), "counter": f"{counter:03d}"}
    stem = re.sub(r"\{(\w+)\}", lambda m: table.get(m.group(1).lower(), m.group(0)), pattern)
    stem = _BAD.sub("-", stem).strip(" .")
    return stem or "Film"


def target(folder, pattern, values, ext):
    """A path that does not exist yet: {counter} counts up; without it, _002, _003... are added when the name is taken."""
    has_counter = "{counter}" in pattern.lower()
    for n in range(1, 100000):
        stem = file_stem(pattern, values, n)
        if not has_counter and n > 1:
            stem = f"{stem}_{n:03d}"
        path = os.path.join(folder, stem + ext)
        if not os.path.exists(path) and not (ext == "" and os.path.exists(path + ".wav")):
            return path
    raise RuntimeError("Couldn't find a free file name in that folder.")


def _escape(value):
    return re.sub(r"([=;#\\\n])", r"\\\1", value)


def metadata_file(path, prompt, extra_pnginfo):
    """ffmetadata with the workflow + prompt, the keys ComfyUI reads back when the video is dropped on the canvas."""
    tags = {}
    workflow = (extra_pnginfo or {}).get("workflow") if isinstance(extra_pnginfo, dict) else None
    if workflow is not None:
        tags["workflow"] = json.dumps(workflow, separators=(",", ":"))
    if prompt is not None:
        tags["prompt"] = json.dumps(prompt, separators=(",", ":"))
    if not tags:
        return None
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(";FFMETADATA1\n")
        for key, value in tags.items():
            f.write(f"{key}={_escape(value)}\n")
    return path


SAME = "Same as source (no re-encode)"
FORMAT_CHOICES = [SAME, *FORMATS]


def _ffmpeg():
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        raise RuntimeError("Muse Save Video needs FFmpeg: add it to PATH (or pip install imageio-ffmpeg).")


# ---------------------------------------------------------------- saving
def _source_path(video):
    if video is None:
        return None
    path = getattr(video, "muse_path", None)
    if not path:
        try:
            src = video.get_stream_source()
            path = src if isinstance(src, str) else None
        except Exception:
            path = None
    return path if path and os.path.isfile(path) else None


def _write_wav(audio, path):
    wf = audio["waveform"]
    if wf.dim() == 3:
        wf = wf[0]
    data = (wf.clamp(-1, 1).transpose(0, 1).contiguous().cpu().float().numpy() * 32767.0).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(int(wf.shape[0]))
        w.setsampwidth(2)
        w.setframerate(int(audio["sample_rate"]))
        w.writeframes(data.tobytes())


def _pipe_frames(proc, images):
    for i in range(images.shape[0]):
        frame = (images[i, :, :, :3].clamp(0, 1) * 255.0).round().to("cpu").byte().numpy()
        proc.stdin.write(frame.tobytes())


def save_video(video=None, images=None, audio=None, fps=24.0, folder="", name="", fmt=SAME, crf=14,
               workflow=True, prompt=None, extra_pnginfo=None):
    """Save and return the path (a folder for PNG + WAV)."""
    ffmpeg = _ffmpeg()
    info = dict(getattr(video, "muse_info", None) or {})
    src = _source_path(video)
    if src is None and video is not None and images is None:
        parts = video.get_components()
        images, audio, fps = parts.images, parts.audio, float(parts.frame_rate)
    if src is None and images is None:
        raise ValueError("Nothing to save: connect a video, or images (and audio).")
    target_dir = str(folder or "").strip().strip('"') or os.path.join(folder_paths.get_output_directory(), DEFAULT_SUBFOLDER)
    target_dir = os.path.abspath(os.path.expandvars(os.path.expanduser(target_dir)))
    os.makedirs(target_dir, exist_ok=True)
    pattern = (str(name or "").strip() or DEFAULT["name"]).replace("{kind}", info.get("kind") or "video")
    values = {"project": info.get("project") or "Video", "take": info.get("take") or 1, "seed": info.get("seed", "")}
    if fmt == SAME and src is None:
        fmt = "MP4 (H.264)"   # images have no source file to copy
    spec = None if fmt == SAME else FORMATS.get(fmt, FORMATS["MP4 (H.264)"])
    ext = (os.path.splitext(src)[1].lower() or ".mp4") if spec is None else spec["ext"]
    out = target(target_dir, pattern, values, ext)
    tmp = out + ".partial"
    os.makedirs(tmp, exist_ok=True)
    try:
        if spec is not None and spec.get("png"):
            os.makedirs(out, exist_ok=True)
            stem = os.path.basename(out)
            frames = os.path.join(out, f"{stem}_%06d.png")
            if src:
                subprocess.run([ffmpeg, "-y", "-loglevel", "error", "-i", src, "-map", "0:v:0", "-compression_level", "4",
                                frames], check=True)
                subprocess.run([ffmpeg, "-y", "-loglevel", "error", "-i", src, "-map", "0:a:0?", "-c:a", "pcm_s16le",
                                os.path.join(out, f"{stem}.wav")], check=True)
            else:
                h, w = int(images.shape[1]), int(images.shape[2])
                proc = subprocess.Popen([ffmpeg, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
                                         "-s", f"{w}x{h}", "-r", f"{float(fps):g}", "-i", "-", "-compression_level", "4",
                                         frames], stdin=subprocess.PIPE)
                try:
                    _pipe_frames(proc, images)
                finally:
                    proc.stdin.close()
                if proc.wait() != 0:
                    raise RuntimeError("FFmpeg couldn't write the PNG frames.")
                if audio is not None:
                    _write_wav(audio, os.path.join(out, f"{stem}.wav"))
            log.info("[Muse Save Video] Saved PNG frames + WAV to %s", out)
            return out
        meta = metadata_file(os.path.join(tmp, "meta.txt"), prompt, extra_pnginfo) \
            if (workflow and ext in (".mp4", ".mov")) else None
        flags = ["-movflags", "use_metadata_tags+faststart"] if ext in (".mp4", ".mov") else []
        partial = out + ".partial" + ext
        inputs, maps, stdin_frames = [], [], False
        if src:
            inputs += ["-i", src]
            maps += ["-map", "0:v:0", "-map", "0:a?"]
        else:
            h, w = int(images.shape[1]), int(images.shape[2])
            inputs += ["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", f"{float(fps):g}", "-i", "-"]
            maps += ["-map", "0:v:0"]
            stdin_frames = True
            if audio is not None:
                wav = os.path.join(tmp, "sound.wav")
                _write_wav(audio, wav)
                inputs += ["-i", wav]
                maps += ["-map", "1:a:0"]
        if meta:
            meta_index = inputs.count("-i")
            inputs += ["-f", "ffmetadata", "-i", meta]
            maps += ["-map_metadata", str(meta_index)]
        if spec is None:
            codec = ["-c", "copy"]
        else:
            codec = [*spec["video"], *(["-crf", str(int(crf))] if spec["crf"] else []), *spec["audio"]]
            if stdin_frames:
                codec = ["-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", *codec, "-shortest"]
        cmd = [ffmpeg, "-y", "-loglevel", "error", *inputs, *maps, *codec, *flags, partial]
        try:
            if stdin_frames:
                proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
                try:
                    _pipe_frames(proc, images)
                finally:
                    proc.stdin.close()
                if proc.wait() != 0:
                    raise RuntimeError("FFmpeg couldn't write the video.")
            else:
                subprocess.run(cmd, check=True)
        except Exception:
            if os.path.exists(partial):
                os.remove(partial)
            raise
        os.replace(partial, out)
        log.info("[Muse Save Video] Saved %s (%s)", out, fmt)
        return out
    finally:
        shutil.rmtree(tmp, ignore_errors=True)



def _preview_token(path):
    st = os.stat(path)
    token = hashlib.sha256(f"{path}|{st.st_mtime_ns}|{st.st_size}".encode("utf-8")).hexdigest()
    _VIEW_FILES[token] = path
    return token


class MuseSaveVideo:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "folder": ("STRING", {"default": "", "tooltip": "Where to save. Use Choose… to browse. Empty = ComfyUI's "
                                                                  "output folder, Muse Collective/Saved videos."}),
                "name": ("STRING", {"default": "{project}_{date}_take{take}", "tooltip":
                         "File name. You can use {project} {kind} {take} {seed} {date} {time} {counter}. "
                         "A name that's taken gets _002, _003… - nothing is ever overwritten."}),
                "format": (FORMAT_CHOICES, {"default": SAME, "tooltip":
                           "Same as source: an exact copy of the video's file (no re-encode, no quality loss). "
                           "MP4 H.264 / H.265 10-bit use the quality below; ProRes is edit-ready; PNG + WAV is a frame folder."}),
                "quality": ("INT", {"default": 14, "min": 0, "max": 40, "tooltip":
                            "MP4 quality (CRF): lower = better and bigger. 14 = the Director's own film quality. "
                            "Not used by Same as source, ProRes or PNG."}),
                "save_workflow": ("BOOLEAN", {"default": True, "tooltip":
                                  "Keep the workflow inside MP4/MOV files: drag the video onto ComfyUI to reopen it."}),
            },
            "optional": {
                "video": ("VIDEO", {"tooltip": "Any VIDEO (e.g. the Director's video output)."}),
                "images": ("IMAGE", {"tooltip": "Or an image batch from any node."}),
                "audio": ("AUDIO", {"tooltip": "Sound for the image batch."}),
                "fps": ("FLOAT", {"default": 24.0, "min": 1.0, "max": 120.0, "step": 0.001,
                                  "tooltip": "Frame rate for an image batch (a video keeps its own)."}),
            },
            "hidden": {"prompt": "PROMPT", "extra_pnginfo": "EXTRA_PNGINFO", "unique_id": "UNIQUE_ID"},
        }

    RETURN_TYPES = ("STRING",)
    RETURN_NAMES = ("saved_path",)
    FUNCTION = "save"
    OUTPUT_NODE = True
    CATEGORY = "Muse Collective"
    DESCRIPTION = "Save any video (or image batch + sound) to any folder, in your choice of format."

    def save(self, folder, name, format, quality, save_workflow, video=None, images=None, audio=None, fps=24.0,
             prompt=None, extra_pnginfo=None, unique_id=None):
        if video is None and images is None:
            return {"ui": {"muse_saved": [{"error": "Nothing connected to save."}]}, "result": ("",)}
        started = time.time()
        path = save_video(video, images, audio, fps, folder, name, format, quality, save_workflow, prompt, extra_pnginfo)
        _SAVED_FOLDERS.add(os.path.normcase(os.path.abspath(path if os.path.isdir(path) else os.path.dirname(path))))
        item = {"path": path, "name": os.path.basename(path), "seconds": round(time.time() - started, 1),
                "token": "" if os.path.isdir(path) else _preview_token(path),
                "kind": (getattr(video, "muse_info", None) or {}).get("kind", "")}
        return {"ui": {"muse_saved": [item]}, "result": (path,)}



# ================================================================ Muse Save Image  [2026-11-27]
IMAGE_KEY = "MuseSaveImage"
IMAGE_SUBFOLDER = os.path.join("Muse Collective", "Saved images")
IMAGE_FORMATS = ("PNG", "JPG", "WebP")
IMAGE_TOKENS = "{name} {seed} {date} {time} {width} {height} {batch} {counter}"
_THUMBS = 16   # pictures shown on the node (every picture is still saved)


def _find_seed(prompt, unique_id, max_nodes=12):
    """The seed of the picture: walk back from this node's images input (Muse H3 Image Gen's request, or any node with
    a seed / noise_seed number). '' when there is none."""
    prompt = prompt or {}
    try:
        start = (prompt.get(str(unique_id)) or {}).get("inputs", {}).get("images")
    except AttributeError:
        return ""
    todo, seen = [start], set()
    while todo and len(seen) < max_nodes:
        link = todo.pop(0)
        if not (isinstance(link, (list, tuple)) and len(link) == 2) or str(link[0]) in seen:
            continue
        seen.add(str(link[0]))
        node = prompt.get(str(link[0])) or {}
        inputs = node.get("inputs") or {}
        if node.get("class_type") == "MuseH3ImageGen":
            try:
                seed = json.loads(inputs.get("request") or "{}").get("seed")
                if seed not in (None, ""):
                    return str(int(seed))
            except (ValueError, TypeError, AttributeError):
                pass
        for key in ("seed", "noise_seed"):
            if isinstance(inputs.get(key), int):
                return str(inputs[key])
        todo += [v for v in inputs.values() if isinstance(v, (list, tuple)) and len(v) == 2]
    return ""


def image_stem(pattern, values, counter):
    now = datetime.datetime.now()
    table = {"name": values.get("name") or "Image", "seed": str(values.get("seed") or ""),
             "date": now.strftime("%Y-%m-%d"), "time": now.strftime("%H-%M-%S"), "width": str(values.get("width", "")),
             "height": str(values.get("height", "")), "batch": f"{int(values.get('batch') or 1):03d}", "counter": f"{counter:03d}"}
    stem = re.sub(r"\{(\w+)\}", lambda m: table.get(m.group(1).lower(), m.group(0)), pattern)
    stem = re.sub(r"_{2,}", "_", _BAD.sub("-", stem)).strip(" ._-")
    return stem or "Image"


def image_target(folder, pattern, values, ext):
    """A file that doesn't exist yet: {counter} counts up; without it, _002, _003... are added when the name is taken."""
    has_counter = "{counter}" in pattern.lower()
    for n in range(1, 100000):
        stem = image_stem(pattern, values, n)
        if not has_counter and n > 1:
            stem = f"{stem}_{n:03d}"
        path = os.path.join(folder, stem + ext)
        if not os.path.exists(path):
            return path
    raise RuntimeError("Couldn't find a free file name in that folder.")


def _metadata_off():
    try:
        from comfy.cli_args import args
        return bool(getattr(args, "disable_metadata", False))
    except Exception:
        return False


def save_images(images, folder="", name="", fmt="PNG", quality=95, workflow=True, name_text="", prompt=None,
                extra_pnginfo=None, unique_id=None):
    """Every picture in the batch -> its own file. Returns (paths, thumbs)."""
    import numpy as np
    from PIL import Image
    from PIL.PngImagePlugin import PngInfo

    if images is None or images.shape[0] == 0:
        raise ValueError("Nothing to save: connect an image.")
    fmt = fmt if fmt in IMAGE_FORMATS else "PNG"
    quality = max(1, min(100, int(quality)))
    target_dir = str(folder or "").strip().strip('"') or os.path.join(folder_paths.get_output_directory(), IMAGE_SUBFOLDER)
    target_dir = os.path.abspath(os.path.expandvars(os.path.expanduser(target_dir)))
    os.makedirs(target_dir, exist_ok=True)
    pattern = str(name or "").strip() or "{name}_{date}_{counter}"
    ext = {"PNG": ".png", "JPG": ".jpg", "WebP": ".webp"}[fmt]
    keep = workflow and not _metadata_off()
    seed = _find_seed(prompt, unique_id)
    thumbs_dir = os.path.join(folder_paths.get_temp_directory(), "muse_save_image")
    os.makedirs(thumbs_dir, exist_ok=True)
    paths, thumbs = [], []
    for i in range(images.shape[0]):
        arr = (images[i, :, :, :3].clamp(0, 1) * 255.0).round().to("cpu").byte().numpy()
        pic = Image.fromarray(arr.astype(np.uint8))
        values = {"name": str(name_text or "").strip(), "seed": seed, "width": pic.width, "height": pic.height, "batch": i + 1}
        out = image_target(target_dir, pattern, values, ext)
        partial = out + ".partial"
        if fmt == "PNG":
            info = None
            if keep:
                info = PngInfo()
                if prompt is not None:
                    info.add_text("prompt", json.dumps(prompt))
                for key, value in (extra_pnginfo or {}).items():
                    info.add_text(key, json.dumps(value))
            pic.save(partial, format="PNG", pnginfo=info, compress_level=4)
        elif fmt == "JPG":
            pic.save(partial, format="JPEG", quality=quality, subsampling=0 if quality >= 90 else 2)
        else:
            exif = pic.getexif()
            if keep:   # ComfyUI's own WebP keys (drag the file onto ComfyUI to reopen the workflow)
                if prompt is not None:
                    exif[0x0110] = "prompt:{}".format(json.dumps(prompt))
                tag = 0x010f
                for key, value in (extra_pnginfo or {}).items():
                    exif[tag] = "{}:{}".format(key, json.dumps(value))
                    tag -= 1
            pic.save(partial, format="WEBP", quality=quality, lossless=quality >= 100, exif=exif)
        os.replace(partial, out)
        paths.append(out)
        if len(thumbs) < _THUMBS:
            small = pic.copy()
            small.thumbnail((384, 384))
            tname = f"thumb_{int(time.time() * 1000)}_{i}.jpg"
            small.save(os.path.join(thumbs_dir, tname), quality=85)
            thumbs.append({"filename": tname, "subfolder": "muse_save_image", "type": "temp"})
    log.info("[Muse Save Image] Saved %d picture(s) to %s (%s)", len(paths), target_dir, fmt)
    return paths, thumbs


class MuseSaveImage:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "images": ("IMAGE", {"tooltip": "The picture (or batch) to save - every picture gets its own file."}),
                "folder": ("STRING", {"default": "", "tooltip": "Where to save. Use Choose… to browse. Empty = ComfyUI's "
                                                                  "output folder, Muse Collective/Saved images."}),
                "name": ("STRING", {"default": "{name}_{date}_{counter}", "tooltip":
                         "File name. You can use " + IMAGE_TOKENS + ". A name that's taken gets _002, _003… - "
                         "nothing is ever overwritten."}),
                "format": (list(IMAGE_FORMATS), {"default": "PNG", "tooltip":
                           "PNG: full quality, keeps the workflow. JPG: small, no workflow. WebP: small, keeps the workflow."}),
                "quality": ("INT", {"default": 95, "min": 1, "max": 100, "tooltip":
                            "JPG / WebP quality (100 = WebP lossless). Not used by PNG."}),
                "save_workflow": ("BOOLEAN", {"default": True, "tooltip":
                                  "Keep the workflow inside PNG / WebP files: drag the picture onto ComfyUI to reopen it."}),
            },
            "optional": {
                "name_text": ("STRING", {"forceInput": True, "tooltip": "Text for {name} - e.g. a character's name or the "
                                                                         "original file name from another node."}),
            },
            "hidden": {"prompt": "PROMPT", "extra_pnginfo": "EXTRA_PNGINFO", "unique_id": "UNIQUE_ID"},
        }

    RETURN_TYPES = ("IMAGE", "STRING")
    RETURN_NAMES = ("images", "saved_paths")
    FUNCTION = "save"
    OUTPUT_NODE = True
    CATEGORY = "Muse Collective"
    DESCRIPTION = "Save pictures to any folder as PNG, JPG or WebP, with a name pattern, never overwriting, workflow kept."

    def save(self, images, folder, name, format, quality, save_workflow, name_text="", prompt=None, extra_pnginfo=None,
             unique_id=None):
        started = time.time()
        paths, thumbs = save_images(images, folder, name, format, quality, save_workflow, name_text, prompt,
                                    extra_pnginfo, unique_id)
        folder_saved = os.path.dirname(paths[0])
        _SAVED_FOLDERS.add(os.path.normcase(os.path.abspath(folder_saved)))
        item = {"count": len(paths), "folder": folder_saved, "first": paths[0], "names": [os.path.basename(x) for x in paths],
                "tokens": [_preview_token(x) for x in paths[:_THUMBS]], "thumbs": thumbs,
                "seconds": round(time.time() - started, 1)}
        return {"ui": {"muse_saved_images": [item]}, "result": (images, "\n".join(paths))}


class MuseSaveVideoOldName(MuseSaveVideo):
    """The names the node had inside the Director packages - kept so older workflows open. Hidden from search."""
    DEPRECATED = True


def _browse(path=""):
    """Folder picker: the drives, or the sub-folders of `path` (names only, no files)."""
    if not path:
        if os.name == "nt":
            import string
            out = []
            for d in (f"{c}:\\" for c in string.ascii_uppercase):
                if os.path.isdir(d):
                    try:
                        free = round(shutil.disk_usage(d).free / 1e9, 1)
                    except OSError:
                        free = None
                    out.append({"name": d, "path": d, "free_gb": free})
            return {"path": "", "parent": None, "folders": out}
        path = "/"
    path = os.path.abspath(path)
    try:
        names = sorted((n for n in os.listdir(path) if os.path.isdir(os.path.join(path, n)) and not n.startswith(("$", "."))),
                       key=str.lower)
    except OSError as e:
        raise RuntimeError(f"Can't open {path}: {e}")
    parent = os.path.dirname(path.rstrip("\\/"))
    if parent == path.rstrip("\\/") or (os.name == "nt" and len(path) <= 3):
        parent = ""
    try:
        free = round(shutil.disk_usage(path).free / 1e9, 1)
    except OSError:
        free = None
    return {"path": path, "parent": parent, "free_gb": free,
            "folders": [{"name": n, "path": os.path.join(path, n)} for n in names[:500]]}


def register_routes():
    try:
        from aiohttp import web
        from server import PromptServer
    except Exception:
        return
    routes = PromptServer.instance.routes

    @routes.post(ROUTE + "/open")
    async def _open(request):
        """Open folder - only a folder this node saved into, so a page can't open anything else."""
        try:
            body = await request.json()
            path = os.path.abspath(str(body.get("path") or ""))
            folder = path if os.path.isdir(path) else os.path.dirname(path)
            if os.path.normcase(folder) not in _SAVED_FOLDERS:
                return web.json_response({"error": "Only a folder this node saved into can be opened."}, status=400)
            if os.name != "nt":
                return web.json_response({"error": "Open folder works on Windows only.", "folder": folder}, status=400)
            if os.path.isfile(path):
                subprocess.Popen(["explorer", "/select,", path])
            else:
                os.startfile(folder)   # noqa: S606 - a folder this node saved into
            return web.json_response({"ok": True})
        except Exception as error:
            return web.json_response({"error": str(error)}, status=500)

    @routes.get(ROUTE + "/view")
    async def _view(request):
        """Play a file this node saved (only those - by token)."""
        path = _VIEW_FILES.get((request.query.get("token") or "").strip())
        if not path or not os.path.isfile(path):
            raise web.HTTPNotFound(text="That video is no longer available.")
        return web.FileResponse(path, headers={"Cache-Control": "no-store"})

    @routes.get(ROUTE + "/browse")
    async def _browse_route(request):
        try:
            return web.json_response(_browse(request.query.get("path", "")))
        except Exception as error:
            return web.json_response({"error": str(error)}, status=400)


def mappings():
    """The node, + the old names unless a Director package still has its own copy (then that copy keeps them)."""
    try:
        import nodes
        taken = set(nodes.NODE_CLASS_MAPPINGS)
    except Exception:
        taken = set()
    classes, names = {KEY: MuseSaveVideo, IMAGE_KEY: MuseSaveImage}, {KEY: "Muse Save Video", IMAGE_KEY: "Muse Save Image"}
    for old in OLD_KEYS:
        if old not in taken:
            classes[old] = MuseSaveVideoOldName
            names[old] = "Muse Save Video (old name)"
    return classes, names

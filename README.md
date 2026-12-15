# Muse Save Video

Two Muse Collective nodes for ComfyUI (category **Muse Collective**):

- **Muse Save Video** - save a VIDEO (for example the Muse Director's output) or an image batch with audio to any folder,
  in the same format (no re-encode) or in a format you choose.
- **Muse Save Image** - save a picture or a batch to any folder; every picture gets its own file.

## Settings

- **folder** - where to save. Use **Choose...** to browse. Empty = ComfyUI's output folder.
- **name** - file name pattern, e.g. `{project}_{date}_take{take}`.
- **format** / **quality** - output format and quality.
- **save_workflow** - store the workflow with the file.

## Install

Clone or unzip into `ComfyUI/custom_nodes/Muse-Save-Video`, restart ComfyUI and refresh the browser.
Needs FFmpeg on PATH or the `imageio-ffmpeg` Python package (installed by ComfyUI-VideoHelperSuite).

Licence: MIT - Muse Collective.

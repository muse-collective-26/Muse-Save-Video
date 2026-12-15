// [2026-11-27] Muse Save Video + Muse Save Image - their own package (Andy: "that should have been a standalone node"). The panel keeps the
// Director 2.1 look (its own msv- styles, Standard grey). The ComfyUI widgets stay (they are what the workflow saves)
// but are hidden; the panel edits them.
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const PKG = "Muse-Save-Video";
const KEYS = ["MuseSaveVideo", "MuseSaveVideoD21", "MuseSaveVideoH3S"];   // + the names it had inside the Director packages
const P = "msv";
const BROWSE = "/muse_save_video/browse";
const VIEW = "/muse_save_video/view";
const OPEN = "/muse_save_video/open";
const FIELDS = ["folder", "name", "format", "quality", "save_workflow", "fps"];

// All of the panel's styles (values copied from Director 2.1's panel, boxes, rows, switches and buttons), Standard grey.
const BG = "#12151c", AC = "#e0457b", AC2 = "#2dd4bf";
const CSS = `
.msv-root{--msv-border:rgb(from ${BG} calc(r + 37) calc(g + 37) calc(b + 37));display:flex;flex-direction:column;box-sizing:border-box;width:100%;
  background:linear-gradient(180deg, ${BG} 0%, rgb(from ${BG} calc(r - 8) calc(g - 9) calc(b - 10)) 100%);
  border:1px solid rgb(from ${BG} calc(r + 41) calc(g + 41) calc(b + 41));border-radius:14px;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:14px;line-height:1.45;color:#e4e4ea;}
.msv-root *{box-sizing:border-box;}
.msv-app-header{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:42px;padding:2px 6px 8px;border-bottom:1px solid rgb(from ${BG} calc(r + 30) calc(g + 30) calc(b + 30));}
.msv-brand{display:flex;align-items:center;gap:10px;min-width:0;}
.msv-brand-mark{display:grid;place-items:center;width:40px;height:40px;flex:0 0 40px;border-radius:8px;overflow:hidden;background:rgb(from ${BG} calc(r - 0.7) calc(g - 0.7) calc(b - 0.7));box-shadow:0 0 20px rgba(45,15,90,.5);}
.msv-brand-mark img{width:100%;height:100%;object-fit:cover;display:block;}
.msv-brand-title{color:#f4f1fa;font-size:19px;font-weight:750;letter-spacing:-.01em;}
.msv-header-status{display:none;}
.msv-box{min-width:0;background:linear-gradient(145deg, rgb(from ${BG} calc(r + 11) calc(g + 11) calc(b + 11) / .98), rgb(from ${BG} calc(r + 1) calc(g + 1) calc(b + 1) / .98));border:1px solid var(--msv-border);border-radius:10px;padding:10px 12px;}
.msv-box-generation{--msv-accent:#9b79ee;border-color:#64519a;}
.msv-box-reference{--msv-accent:hsl(from ${AC} calc(h - 6.8) calc(s + 6.6) calc(l + 10.4));border-color:hsl(from ${AC} calc(h - 13) calc(s - 40.4) calc(l - 18.2));}
.msv-box-streaming{--msv-accent:hsl(from ${AC2} calc(h + 0.8) calc(s + 3.6) calc(l + 9.6));border-color:hsl(from ${AC2} calc(h + 3.2) calc(s - 15.1) calc(l - 18.4));}
.msv-box-title{min-height:24px;display:flex;align-items:center;gap:8px;color:var(--msv-accent,#a9b4c8);font-size:13.5px;font-weight:700;letter-spacing:.055em;text-transform:uppercase;margin-bottom:4px;}
.msv-title-index{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:5px;color:#fff;background:var(--msv-accent,#6d778a);font-size:11px;font-weight:800;letter-spacing:0;}
.msv-box-row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:28px;padding:5px 0;border-top:1px solid rgba(255,255,255,.045);}
.msv-box-title + .msv-box-row{border-top:none;}
.msv-box-row > label{flex:0 0 96px;font-size:13.5px;color:#d8dce5;white-space:nowrap;}
.msv-box-select,.msv-box-number{background:rgb(from ${BG} calc(r - 8) calc(g - 8) calc(b - 8) / .55);border:1px solid rgb(from ${BG} calc(r + 36) calc(g + 36) calc(b + 36));border-radius:6px;color:#e4e4ea;font:inherit;font-size:13.5px;padding:4px 6px;min-height:28px;}
.msv-box-select option{background:rgb(from ${BG} calc(r + 8) calc(g + 5) calc(b + 6));color:#e4e4ea;}
.msv-box-select:focus,.msv-box-number:focus{outline:none;border-color:#4F8EF7;}
.msv-box-checkbox{appearance:none;flex:none;width:30px;height:17px;margin:0;border-radius:20px;background:rgb(from ${BG} calc(r + 48) calc(g + 48) calc(b + 48));position:relative;cursor:pointer;transition:.16s ease;}
.msv-box-checkbox::after{content:"";position:absolute;width:13px;height:13px;left:2px;top:2px;border-radius:50%;background:#e8edf5;transition:.16s ease;}
.msv-box-checkbox:checked{background:hsl(from ${AC} calc(h - 8.9) calc(s - 20) calc(l - 5.9));}
.msv-box-checkbox:checked::after{transform:translateX(13px);}
.msv-btn{min-height:34px;line-height:1.25;}
.msv-btn:hover{filter:brightness(1.12);}
.msv-panel{gap:10px;padding:12px;}
.msv-panel .msv-field{flex:1;min-width:0;max-width:none!important;width:100%;}
.msv-btn{background:rgb(from ${BG} calc(r + 22) calc(g + 22) calc(b + 22));border:1px solid rgb(from ${BG} calc(r + 57.7) calc(g + 57.7) calc(b + 57.7));color:#e6ebf7;border-radius:6px;padding:6px 12px;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap;}
.msv-btn:hover{border-color:hsl(from ${AC} h s calc(l + 10));}
.msv-btn.msv-pink{background:hsl(from ${AC} calc(h - 2.9) calc(s - 11.1) calc(l - 10));border-color:hsl(from ${AC} calc(h - 7.9) calc(s + 5.5) calc(l + 17.1));color:#fff;}
.msv-btn.msv-teal{background:hsl(from ${AC2} h calc(s - 20) calc(l - 22));border-color:${AC2};color:#eafffb;}
.msv-hint{color:#8994a8;font-size:11.5px;line-height:1.45;padding:2px 0 0;}
.msv-status{color:#c6cddc;font-size:12.5px;line-height:1.5;word-break:break-all;}
.msv-status b{color:${AC2};font-weight:650;}
.msv-status.msv-err b{color:#f87171;}
.msv-panel video{width:100%;max-height:230px;border-radius:8px;background:#000;display:block;margin-top:8px;}
.msv-shade{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:10000;display:flex;align-items:center;justify-content:center;}
.msv-dlg{width:min(520px,92vw);max-height:76vh;display:flex;flex-direction:column;gap:8px;padding:14px;background:${BG};border:1px solid rgb(from ${BG} calc(r + 42) calc(g + 42) calc(b + 42));border-radius:12px;color:#e4e4ea;font:13px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;}
.msv-dlg-head{font-size:15px;font-weight:700;color:#f4f1fa;}
.msv-where{color:#8994a8;word-break:break-all;}
.msv-list{overflow:auto;display:flex;flex-direction:column;gap:3px;min-height:160px;}
.msv-item{text-align:left;padding:6px 8px;border-radius:6px;border:1px solid transparent;background:rgb(from ${BG} calc(r + 10) calc(g + 10) calc(b + 10));color:#e4e4ea;cursor:pointer;font:inherit;}
.msv-item:hover{border-color:hsl(from ${AC} h s l);}
.msv-thumbs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-top:8px;}
.msv-thumbs img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:6px;background:#000;cursor:zoom-in;border:1px solid rgb(from ${BG} calc(r + 36) calc(g + 36) calc(b + 36));}
.msv-thumbs img:hover{border-color:${AC2};}
.msv-more{display:grid;place-items:center;aspect-ratio:1;border-radius:6px;background:rgb(from ${BG} calc(r + 10) calc(g + 10) calc(b + 10));color:#c6cddc;font-size:13px;}
`;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function button(label, cls, onClick) {
  const b = el("button", "msv-btn" + (cls ? " " + cls : ""), label);
  b.type = "button";
  b.addEventListener("pointerdown", (e) => e.stopPropagation());
  b.addEventListener("click", (e) => { e.stopPropagation(); onClick(); });
  return b;
}

function stopKeys(input) {
  for (const ev of ["keydown", "keyup", "pointerdown", "wheel"]) input.addEventListener(ev, (e) => e.stopPropagation());
  return input;
}

function hideWidget(widget) {   // the Director 2.1 way (muse_d21_seed_hunt_studio.js)
  if (!widget) return;
  widget.hidden = true;
  widget.options ??= {};
  widget.options.hidden = true;
  widget.computeSize = () => [0, -4];
  widget.draw = () => {};
  if (widget.element) widget.element.style.display = "none";
}

function chooseFolder(start, done) {
  const shade = el("div", "msv-shade");
  const dlg = el("div", "msv-dlg");
  const where = el("div", "msv-where", "");
  const list = el("div", "msv-list");
  const newName = stopKeys(el("input", `${P}-box-number msv-field`));
  newName.placeholder = "New folder name (optional)";
  let current = "";
  const close = () => shade.remove();
  const ok = button("Use this folder", "msv-pink", () => {
    if (!current) return;
    const name = newName.value.trim().replace(/[<>:"/\\|?*]/g, "_");
    done(name ? current.replace(/[\\/]+$/, "") + "\\" + name : current); close();
  });
  const row = el("div"); row.style.cssText = "display:flex;gap:8px;justify-content:flex-end";
  row.append(button("Cancel", "", close), ok);
  dlg.append(el("div", "msv-dlg-head", "Choose a folder"), where, list, newName, row);
  shade.append(dlg);
  shade.addEventListener("pointerdown", (e) => { e.stopPropagation(); if (e.target === shade) close(); });
  const item = (label, onClick) => { const b = button(label, "", onClick); b.className = "msv-item"; return b; };
  const go = async (path, fallback = false) => {
    list.textContent = "Loading…";
    try {
      const res = await api.fetchApi(BROWSE + "?path=" + encodeURIComponent(path || ""));
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || `HTTP ${res.status}`);
      current = data.path || "";
      where.textContent = current ? `${current}${data.free_gb != null ? `  ·  ${data.free_gb} GB free` : ""}` : "Pick a drive";
      list.textContent = "";
      if (data.path) list.append(item("⬆ Up", () => go(data.parent || "")));
      for (const f of data.folders) list.append(item(f.free_gb != null ? `${f.name}   (${f.free_gb} GB free)` : `📁 ${f.name}`, () => go(f.path)));
    } catch (error) { if (fallback) go(""); else list.textContent = error.message; }
  };
  document.body.append(shade);
  go(start && /^[A-Za-z]:\\/.test(start) ? start : "", true);
}

function box(kind, index, title) {
  const b = el("div", `${P}-box ${P}-box-${kind}`);
  const t = el("div", `${P}-box-title`);
  t.append(el("span", `${P}-title-index`, String(index)), el("span", null, title));
  b.append(t);
  return b;
}

function row(label, ...controls) {
  const r = el("div", `${P}-box-row`);
  r.append(el("label", null, label), ...controls);
  return r;
}

function buildPanel(node) {
  const w = Object.fromEntries(FIELDS.map((n) => [n, node.widgets?.find((x) => x.name === n)]));
  const set = (name, value) => { const x = w[name]; if (!x) return; x.value = value; x.callback?.(value); node.setDirtyCanvas(true, true); };
  const root = el("div", `${P}-root msv-panel`);

  // header: the Director's brand block
  const header = el("div", `${P}-app-header`);
  const brand = el("div", `${P}-brand`);
  const mark = el("div", `${P}-brand-mark`);
  const logo = el("img"); logo.src = `/extensions/${PKG}/muse_logo.jpg`; logo.alt = ""; mark.append(logo);
  const names = el("div"); names.append(el("div", `${P}-brand-title`, "Muse Save Video"),
    el("div", `${P}-header-status`, "Saves any video or image batch"));
  names.lastChild.style.textAlign = "left";
  brand.append(mark, names);
  const state = el("div", `${P}-header-status`, "Ready");
  header.append(brand, state);

  // 1 Where to save
  const where = box("streaming", 1, "Where to save");
  const folder = stopKeys(el("input", `${P}-box-number msv-field`)); folder.type = "text";
  folder.placeholder = "ComfyUI output › Muse Collective › Saved videos";
  folder.addEventListener("change", () => set("folder", folder.value));
  const choose = button("Choose…", "msv-pink", () => chooseFolder(folder.value, (p) => { folder.value = p; set("folder", p); }));
  const name = stopKeys(el("input", `${P}-box-number msv-field`)); name.type = "text";
  name.addEventListener("change", () => set("name", name.value));
  where.append(row("Folder", folder, choose), row("File name", name),
    el("div", "msv-hint", "Use {project} {kind} {take} {seed} {date} {time} {counter}. A name that's taken gets _002 - nothing is overwritten."));

  // 2 Format
  const fmtBox = box("generation", 2, "Format");
  const format = stopKeys(el("select", `${P}-box-select msv-field`));
  for (const v of (w.format?.options?.values || [])) format.append(new Option(v, v));
  format.addEventListener("change", () => { set("format", format.value); refreshQuality(); });
  const quality = stopKeys(el("input", `${P}-box-number`)); quality.type = "number"; quality.min = 0; quality.max = 40; quality.step = 1;
  quality.style.width = "90px";
  quality.addEventListener("change", () => set("quality", Math.max(0, Math.min(40, Math.round(Number(quality.value) || 0)))));
  const qualityRow = row("Quality (CRF)", quality, el("span", "msv-hint", "lower = better · 14 = the Director's film"));
  const workflow = stopKeys(el("input", `${P}-box-checkbox`)); workflow.type = "checkbox";
  workflow.addEventListener("change", () => set("save_workflow", workflow.checked));
  const fps = stopKeys(el("input", `${P}-box-number`)); fps.type = "number"; fps.min = 1; fps.max = 120; fps.step = 0.001;
  fps.style.width = "90px";
  fps.addEventListener("change", () => set("fps", Number(fps.value) || 24));
  const refreshQuality = () => { qualityRow.style.display = /H\.26/.test(format.value) ? "" : "none"; };
  fmtBox.append(row("Format", format), qualityRow,
    row("Keep workflow", workflow, el("span", "msv-hint", "drag the video onto ComfyUI to reopen it")),
    row("Frame rate", fps, el("span", "msv-hint", "only for an image batch")));

  // 3 Last save
  const last = box("reference", 3, "Last save");
  const status = el("div", "msv-status", "Nothing saved yet. Run the workflow: it saves when the video reaches this node.");
  const player = el("video"); player.controls = true; player.style.display = "none";
  for (const ev of ["pointerdown", "wheel"]) player.addEventListener(ev, (e) => e.stopPropagation());
  let lastPath = "";
  const open = button("Open folder", "msv-teal", async () => {
    if (!lastPath) { status.textContent = "Nothing saved yet in this session."; return; }
    try {
      const res = await api.fetchApi(OPEN, { method: "POST", body: JSON.stringify({ path: lastPath }) });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || `HTTP ${res.status}`);
    } catch (error) { status.classList.add("msv-err"); status.innerHTML = ""; status.append(el("b", null, "Couldn't open it: "), document.createTextNode(error.message)); }
  });
  const openRow = el("div"); openRow.style.cssText = "display:flex;justify-content:flex-end;margin-top:8px"; openRow.append(open);
  last.append(status, player, openRow);

  root.append(header, where, fmtBox, last);
  root.addEventListener("pointerdown", (e) => { if (["INPUT", "SELECT", "VIDEO"].includes(e.target.tagName)) e.stopPropagation(); });

  const load = () => {
    folder.value = w.folder?.value ?? "";
    name.value = w.name?.value ?? "";
    format.value = w.format?.value ?? format.value;
    quality.value = w.quality?.value ?? 14;
    workflow.checked = w.save_workflow?.value !== false;
    fps.value = w.fps?.value ?? 24;
    refreshQuality();
  };
  const show = (item) => {
    status.classList.toggle("msv-err", !!item.error);
    status.innerHTML = "";
    if (item.error) { status.append(el("b", null, "Not saved: "), document.createTextNode(item.error)); state.textContent = "Not saved"; return false; }
    lastPath = item.path || "";
    state.textContent = `Saved in ${item.seconds} s`;
    status.append(el("b", null, "Saved "), document.createTextNode(item.name), el("br"), document.createTextNode(item.path || ""));
    if (item.token) { player.src = api.apiURL(`${VIEW}?token=${encodeURIComponent(item.token)}`); player.style.display = ""; }
    else { player.removeAttribute("src"); player.style.display = "none"; }
    return !!item.token;
  };
  return { root, load, show, hide: () => FIELDS.forEach((n) => hideWidget(w[n])) };
}

// ================================================================ Muse Save Image  [2026-11-27]
// Andy: "an image version as well that can maybe do similar things to Pixaroma's save image node". Same look and parts.
const IMAGE_KEY = "MuseSaveImage";
const IMAGE_FIELDS = ["folder", "name", "format", "quality", "save_workflow"];
const SHOWN = 8;   // thumbnails on the node

function brandHeader(title, sub) {
  const header = el("div", `${P}-app-header`);
  const brand = el("div", `${P}-brand`);
  const mark = el("div", `${P}-brand-mark`);
  const logo = el("img"); logo.src = `/extensions/${PKG}/muse_logo.jpg`; logo.alt = ""; mark.append(logo);
  const names = el("div"); names.append(el("div", `${P}-brand-title`, title), el("div", `${P}-header-status`, sub));
  brand.append(mark, names);
  const state = el("div", `${P}-header-status`, "Ready");
  header.append(brand, state);
  return { header, state };
}

function buildImagePanel(node) {
  const w = Object.fromEntries(IMAGE_FIELDS.map((n) => [n, node.widgets?.find((x) => x.name === n)]));
  const set = (name, value) => { const x = w[name]; if (!x) return; x.value = value; x.callback?.(value); node.setDirtyCanvas(true, true); };
  const root = el("div", `${P}-root msv-panel`);
  const { header, state } = brandHeader("Muse Save Image", "Saves any picture or batch");

  // 1 Where to save
  const where = box("streaming", 1, "Where to save");
  const folder = stopKeys(el("input", `${P}-box-number msv-field`)); folder.type = "text";
  folder.placeholder = "ComfyUI output › Muse Collective › Saved images";
  folder.addEventListener("change", () => set("folder", folder.value));
  const choose = button("Choose…", "msv-pink", () => chooseFolder(folder.value, (p) => { folder.value = p; set("folder", p); }));
  const name = stopKeys(el("input", `${P}-box-number msv-field`)); name.type = "text";
  name.addEventListener("change", () => set("name", name.value));
  where.append(row("Folder", folder, choose), row("File name", name),
    el("div", "msv-hint", "Use {name} {seed} {date} {time} {width} {height} {batch} {counter}. {name} comes from the name_text "
      + "input (else \"Image\"). A name that's taken gets _002 - nothing is overwritten."));

  // 2 Format
  const fmtBox = box("generation", 2, "Format");
  const format = stopKeys(el("select", `${P}-box-select msv-field`));
  for (const v of (w.format?.options?.values || ["PNG", "JPG", "WebP"])) format.append(new Option(v, v));
  const quality = stopKeys(el("input", `${P}-box-number`)); quality.type = "number"; quality.min = 1; quality.max = 100; quality.step = 1;
  quality.style.width = "90px";
  quality.addEventListener("change", () => set("quality", Math.max(1, Math.min(100, Math.round(Number(quality.value) || 95)))));
  const qHint = el("span", "msv-hint");
  const qualityRow = row("Quality", quality, qHint);
  const workflow = stopKeys(el("input", `${P}-box-checkbox`)); workflow.type = "checkbox";
  workflow.addEventListener("change", () => set("save_workflow", workflow.checked));
  const wHint = el("span", "msv-hint");
  const refresh = () => {
    qualityRow.style.display = format.value === "PNG" ? "none" : "";
    qHint.textContent = format.value === "WebP" ? "100 = lossless" : "95 = very high";
    workflow.disabled = format.value === "JPG";
    wHint.textContent = format.value === "JPG" ? "JPG can't hold the workflow - use PNG or WebP" : "drag the picture onto ComfyUI to reopen it";
  };
  format.addEventListener("change", () => { set("format", format.value); refresh(); });
  fmtBox.append(row("Format", format), qualityRow, row("Keep workflow", workflow, wHint));

  // 3 Last save
  const last = box("reference", 3, "Last save");
  const status = el("div", "msv-status", "Nothing saved yet. Run the workflow: it saves when the picture reaches this node.");
  const grid = el("div", "msv-thumbs"); grid.style.display = "none";
  let lastPath = "";
  const open = button("Open folder", "msv-teal", async () => {
    if (!lastPath) { status.textContent = "Nothing saved yet in this session."; return; }
    try {
      const res = await api.fetchApi(OPEN, { method: "POST", body: JSON.stringify({ path: lastPath }) });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || `HTTP ${res.status}`);
    } catch (error) { status.classList.add("msv-err"); status.innerHTML = ""; status.append(el("b", null, "Couldn't open it: "), document.createTextNode(error.message)); }
  });
  const openRow = el("div"); openRow.style.cssText = "display:flex;justify-content:flex-end;margin-top:8px"; openRow.append(open);
  last.append(status, grid, openRow);

  root.append(header, where, fmtBox, last);
  root.addEventListener("pointerdown", (e) => { if (["INPUT", "SELECT", "IMG"].includes(e.target.tagName)) e.stopPropagation(); });

  const load = () => {
    folder.value = w.folder?.value ?? "";
    name.value = w.name?.value ?? "";
    format.value = w.format?.value ?? "PNG";
    quality.value = w.quality?.value ?? 95;
    workflow.checked = w.save_workflow?.value !== false;
    refresh();
  };
  const show = (item) => {
    status.classList.remove("msv-err");
    status.innerHTML = "";
    lastPath = item.first || "";
    state.textContent = `Saved in ${item.seconds} s`;
    const many = item.count > 1 ? `${item.count} pictures` : item.names?.[0] || "";
    status.append(el("b", null, "Saved "), document.createTextNode(many), el("br"), document.createTextNode(item.folder || ""));
    grid.replaceChildren();
    (item.thumbs || []).slice(0, SHOWN).forEach((th, i) => {
      const im = el("img");
      im.src = api.apiURL(`/view?filename=${encodeURIComponent(th.filename)}&subfolder=${encodeURIComponent(th.subfolder)}&type=${th.type}`);
      im.title = `${item.names?.[i] || ""} - click to open full size`;
      im.addEventListener("click", (e) => {
        e.stopPropagation();
        const tok = item.tokens?.[i];
        if (tok) window.open(api.apiURL(`${VIEW}?token=${encodeURIComponent(tok)}`), "_blank");
      });
      grid.append(im);
    });
    if (item.count > SHOWN) grid.append(el("div", "msv-more", `+${item.count - SHOWN} more`));
    grid.style.display = item.thumbs?.length ? "" : "none";
    return !!item.thumbs?.length;
  };
  return { root, load, show, hide: () => IMAGE_FIELDS.forEach((n) => hideWidget(w[n])) };
}

app.registerExtension({
  name: "MuseCollective.SaveImage",
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== IMAGE_KEY || !String(nodeData.python_module || "").includes(PKG)) return;
    const created = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      const r = created?.apply(this, arguments);
      this.color = "#2a2350"; this.bgcolor = "#0e1324";
      if (!document.getElementById("msv-css")) {
        const style = el("style"); style.id = "msv-css"; style.textContent = CSS; document.head.append(style);
      }
      const panel = buildImagePanel(this);
      panel.hide();
      panel.load();
      const widget = this.addDOMWidget("muse_save_image_panel", "muse_save_image_panel", panel.root, { serialize: false, hideOnZoom: false });
      // fixed heights per state (no measuring - avoids the DOM-widget resize loop)
      let tall = false;
      widget.computeSize = (width) => [width, tall ? 790 : 560];
      this._museSaveImg = panel;
      this._museSaveImgShow = (item) => {
        const want = panel.show(item);
        if (want !== tall) { tall = want; this.setSize([Math.max(this.size[0], 480), this.computeSize()[1]]); }
        this.setDirtyCanvas(true, true);
      };
      requestAnimationFrame(() => { this.setSize([Math.max(this.size[0], 480), this.computeSize()[1]]); this.setDirtyCanvas(true, true); });
      return r;
    };
    const configured = nodeType.prototype.onConfigure;
    nodeType.prototype.onConfigure = function () {
      const r = configured?.apply(this, arguments);
      this._museSaveImg?.load();
      return r;
    };
    const executed = nodeType.prototype.onExecuted;
    nodeType.prototype.onExecuted = function (message) {
      executed?.apply(this, arguments);
      const item = message?.muse_saved_images?.[0];
      if (item) this._museSaveImgShow?.(item);
    };
  },
});

app.registerExtension({
  name: "MuseCollective.SaveVideo",
  init() {
    if (!document.getElementById("msv-css")) {
      const style = el("style"); style.id = "msv-css"; style.textContent = CSS; document.head.append(style);
    }
  },
  async beforeRegisterNodeDef(nodeType, nodeData) {
    // only this package's node (an older Director package with its own copy keeps its own panel)
    if (!KEYS.includes(nodeData.name) || !String(nodeData.python_module || "").includes(PKG)) return;
    const created = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      const r = created?.apply(this, arguments);
      this.color = "#2a2350"; this.bgcolor = "#0e1324";
      const panel = buildPanel(this);
      panel.hide();
      panel.load();
      const widget = this.addDOMWidget("muse_save_video_panel", "muse_save_video_panel", panel.root, { serialize: false, hideOnZoom: false });
      // [2026-11-26] fixed heights per state (no measuring - avoids the DOM-widget resize loop)
      let tall = false;
      widget.computeSize = (width) => [width, tall ? 870 : 625];
      this._museSave = panel;
      this._museSaveShow = (item) => {
        const want = panel.show(item);
        if (want !== tall) { tall = want; this.setSize([Math.max(this.size[0], 480), this.computeSize()[1]]); }
        this.setDirtyCanvas(true, true);
      };
      requestAnimationFrame(() => { this.setSize([Math.max(this.size[0], 480), this.computeSize()[1]]); this.setDirtyCanvas(true, true); });
      return r;
    };
    const configured = nodeType.prototype.onConfigure;
    nodeType.prototype.onConfigure = function () {
      const r = configured?.apply(this, arguments);
      this._museSave?.load();
      return r;
    };
    const executed = nodeType.prototype.onExecuted;
    nodeType.prototype.onExecuted = function (message) {
      executed?.apply(this, arguments);
      const item = message?.muse_saved?.[0];
      if (item) this._museSaveShow?.(item);
    };
  },
});

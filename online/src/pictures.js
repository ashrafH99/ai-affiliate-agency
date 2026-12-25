// Pictures in chats: prepared in the browser, kept in the page's private storage, and pointed to from the message.
import { Problem, assets, explain } from "./core.js";

export const MAX = 4, LONGEST = 2048;
/** Only stored files and the bundled first cover may be shown, whatever a saved record says. */
export const srcOf = (x) => x.preview ?? (/^[\w-]+$/.test(x.id ?? "") ? `/_blob/${x.id}` : x.url === "thumb.jpg" ? "thumb.jpg" : "");
const encode = (c, type) => new Promise((ok) => c.toBlob(ok, type, 0.88));

/** Reads a chosen file. Photos are saved again, which shrinks them and removes hidden details such as location. */
export async function prepare(file) {
  const name = file.name || "picture";
  if (file.type && !file.type.startsWith("image/")) throw new Problem(`${name} is not a picture.`);
  if (file.size > 30e6) throw new Problem(`${name} is larger than 30 MB.`);
  const url = URL.createObjectURL(file), img = new Image(); img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Problem(`${name} could not be opened. Use a JPG, PNG, WebP or GIF picture.`); }
  const k = Math.min(1, LONGEST / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round((img.naturalWidth || 800) * k)), h = Math.max(1, Math.round((img.naturalHeight || 800) * k));
  if (file.type === "image/gif" && file.size < 8e6) return { key: crypto.randomUUID(), name, blob: file, preview: url, width: w, height: h };
  const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"), png = file.type === "image/png"; if (!png) { x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); } x.drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
  let blob = await encode(c, png ? "image/png" : "image/jpeg");
  if (png && blob?.size > 2e6) { const flat = document.createElement("canvas"); flat.width = w; flat.height = h; const f = flat.getContext("2d"); f.fillStyle = "#fff"; f.fillRect(0, 0, w, h); f.drawImage(c, 0, 0); blob = await encode(flat, "image/jpeg"); }
  if (!blob) throw new Problem(`${name} could not be prepared. Try a smaller picture.`);
  return { key: crypto.randomUUID(), name, blob, preview: URL.createObjectURL(blob), width: w, height: h };
}
/** Uploads what is not stored yet, so trying again never uploads a picture twice. */
export async function store(files, onStep) {
  const box = await assets; if (!box) throw new Problem("Pictures cannot be stored here. Open the dashboard from your own Claude account.");
  for (const [i, f] of files.entries()) {
    if (f.saved) continue; onStep(i);
    try { const r = await box.upload(f.blob); f.saved = { id: r.id, url: `/_blob/${r.id}`, name: f.name.slice(0, 120), type: f.blob.type, size: f.blob.size, width: f.width, height: f.height }; }
    catch (e) { throw new Problem(e?.code === "unsupported_type" && e.message ? e.message : e?.code === "quota_or_state" ? "Your storage is full. Delete some old videos, then try again." : `${f.name} could not be uploaded. ${e?.code ? "Check your connection and try again." : explain(e)}`); }
  }
  onStep(files.length); return files.map((f) => f.saved);
}
export async function open(images) {
  const out = []; for (const x of images) try { const r = await fetch(srcOf(x)); if (r.ok) out.push(await r.blob()); } catch { /* a picture that is gone is left out */ } return out;
}
export async function forget(images) { const box = await assets; for (const x of images) if (x.id && !x.shared) await box?.delete(x.id).catch(() => {}); }

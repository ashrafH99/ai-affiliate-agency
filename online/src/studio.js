// Small shared pieces for drawing and for checking a finished MP4.
import { ALL_FORMATS, BufferSource, Input, canEncodeVideo } from "mediabunny";

export const W = 1080, H = 1920, FPS = 30;
const clamp = (x) => Math.min(1, Math.max(0, x));
export const at = (t, from, len) => clamp((t - from) / len);
export const out = (x) => 1 - (1 - x) ** 3, inOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
export const back = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2);
export const plain = (s) => String(s).replace(/\p{Extended_Pictographic}|\uFE0F/gu, "").replace(/\s+/g, " ").trim();
export const bare = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export const canMakeVideo = () => canEncodeVideo("avc", { width: W, height: H, bitrate: 5e6 }).catch(() => false);

let fonts;
/** Anton for headlines, Fira Sans for captions, the same as in the CEO's own videos. */
export const loadFont = () => (fonts ??= Promise.all([["FilmHead", "Anton-Regular"], ["FilmSay", "FiraSans-Bold"], ["FilmSub", "FiraSans-Medium"]].map(async ([n, f]) => document.fonts.add(await new FontFace(n, `url(fonts/${f}.ttf)`).load()))));

/** Loads a picture. SVG goes through <img>, where scripts and outside links cannot run. */
export async function loadPicture(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const w = img.naturalWidth || 800, h = img.naturalHeight || 800, k = blob.type.includes("svg") ? 1080 / Math.max(w, h) : Math.min(1, 1080 / Math.max(w, h));
    const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c;
  } finally { URL.revokeObjectURL(url); }
}

/** Lets the page breathe without setTimeout, which browsers slow down in a background tab. */
export const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

/** Opens the finished file and measures it, so a broken file is never filed as completed. */
export async function inspect(blob, expected) {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(await blob.arrayBuffer()) });
  const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack(), duration = await input.computeDuration();
  if (!v || !a || v.displayWidth !== W || v.displayHeight !== H || Math.abs(duration - expected) > 0.6 || blob.size < 100_000) throw new Error("The finished file did not pass its check.");
  return { width: W, height: H, duration: Math.round(duration * 10) / 10, size: blob.size };
}

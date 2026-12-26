// Draws and encodes a finished vertical MP4 inside the browser. Nothing is sent to a rendering service.
import { ALL_FORMATS, BufferSource, BufferTarget, CanvasSource, EncodedAudioPacketSource, EncodedPacketSink, Input, Mp4OutputFormat, Output, canEncodeVideo } from "mediabunny";

export const W = 1080, H = 1920, FPS = 30, LENGTHS = [22, 26, 30];
export const LOOKS = [
  { wall: "#ffd766", tile: "#ffe08a", table: "#c98343", ink: "#1d2b2a", accent: "#c4301c", deep: "#0f7c74", pop: "#ffc83d" },
  { wall: "#c9ecdf", tile: "#d8f3e9", table: "#6fbba3", ink: "#17302c", accent: "#0b7468", deep: "#c9432e", pop: "#ffd766" },
  { wall: "#bfe0f5", tile: "#d0e9f8", table: "#6fa3c4", ink: "#142a3d", accent: "#1763a6", deep: "#173e63", pop: "#ffc83d" },
  { wall: "#ffc9b8", tile: "#ffd9cc", table: "#b5563f", ink: "#33191a", accent: "#b3261e", deep: "#7a2340", pop: "#ffd766" },
  { wall: "#ddd2f7", tile: "#e8e0fb", table: "#8a76c9", ink: "#251c45", accent: "#5a3fb8", deep: "#3b2a7a", pop: "#ffc83d" },
];
const clamp = (x) => Math.min(1, Math.max(0, x));
export const at = (t, from, len) => clamp((t - from) / len);
export const out = (x) => 1 - (1 - x) ** 3, inOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
export const back = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2);
export const plain = (s) => String(s).replace(/\p{Extended_Pictographic}|\uFE0F/gu, "").replace(/\s+/g, " ").trim();
export const bare = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export const canMakeVideo = () => canEncodeVideo("avc", { width: W, height: H, bitrate: 5e6 }).catch(() => false);

let font;
export const loadFont = () => (font ??= new FontFace("Studio", "url(fonts/Montserrat-ExtraBold.ttf)").load().then((f) => { document.fonts.add(f); }));

/** Loads a picture. SVG goes through <img>, where scripts and outside links cannot run. */
export async function loadPicture(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const w = img.naturalWidth || 800, h = img.naturalHeight || 800, k = Math.min(1, 1000 / Math.max(w, h)) * (blob.type.includes("svg") ? 1000 / Math.max(w, h) / Math.min(1, 1000 / Math.max(w, h)) : 1);
    const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c;
  } finally { URL.revokeObjectURL(url); }
}

/** Accepts a drawing only if it renders, leaves its corners clear and actually shows something. Returns it cropped to its content. */
export async function readDrawing(text) {
  const svg = String(text).match(/<svg[\s\S]*<\/svg>/i)?.[0];
  if (!svg || svg.length > 120_000) throw new Error("no usable drawing came back");
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml"), root = doc.documentElement;
  if (doc.querySelector("parsererror") || root.localName !== "svg") throw new Error("the drawing was not valid");
  doc.querySelectorAll("script,foreignObject,image,text,style,animate,animateTransform,set").forEach((e) => e.remove());
  root.setAttribute("xmlns", "http://www.w3.org/2000/svg"); if (!root.getAttribute("viewBox")) root.setAttribute("viewBox", "0 0 800 800");
  root.setAttribute("width", "1000"); root.setAttribute("height", "1000");
  const clean = new XMLSerializer().serializeToString(root), c = await loadPicture(new Blob([clean], { type: "image/svg+xml" }));
  const { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
  let l = c.width, r = -1, t = c.height, b = -1, n = 0;
  for (let y = 0; y < c.height; y += 4) for (let x = 0; x < c.width; x += 4) if (data[(y * c.width + x) * 4 + 3] > 20) { n++; if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
  const share = (n * 16) / (c.width * c.height);
  if (share < 0.04) throw new Error("the drawing was empty");
  if (share > 0.93) throw new Error("the drawing had a solid background");
  const o = document.createElement("canvas"); o.width = r - l + 4; o.height = b - t + 4; o.getContext("2d").drawImage(c, -l, -t);
  return { svg: clean, picture: o };
}

/** Scene lengths follow how long each line takes to read, then stretch to the nearest music length. */
export function timing(scenes) {
  const need = scenes.map((s) => 1.7 + 0.34 * plain(s.text).split(" ").length), sum = need.reduce((a, b) => a + b, 0);
  const total = LENGTHS.reduce((a, b) => (Math.abs(b - sum) < Math.abs(a - sum) ? b : a));
  return { total, each: need.map((n) => (n * total) / sum) };
}

function shade(ctx, x, y, w) { ctx.save(); ctx.globalAlpha = 0.16; ctx.fillStyle = "#101c1b"; ctx.beginPath(); ctx.ellipse(x, y, w, w * 0.12, 0, 0, 7); ctx.fill(); ctx.restore(); }
function room(ctx, look, floor = 1450) {
  ctx.fillStyle = look.wall; ctx.fillRect(0, 0, W, H); ctx.fillStyle = look.tile; ctx.beginPath();
  for (let y = 0; y < floor; y += 180) for (let x = 0; x < W; x += 180) ctx.roundRect(x + 7, y + 7, 166, 166, 18);
  ctx.fill(); ctx.fillStyle = look.table; ctx.fillRect(0, floor, W, H - floor);
}
/** Draws a picture standing on `foot`, inside a box. */
export function stand(ctx, pic, x, foot, maxW, maxH, k, { tilt = 0, lift = 0, photo = false } = {}) {
  if (k <= 0) return;
  const s = Math.min(maxW / pic.width, maxH / pic.height), w = pic.width * s, h = pic.height * s;
  shade(ctx, x, foot, (w / 2) * 0.9 * k); ctx.save(); ctx.translate(x, foot - lift); ctx.rotate(tilt); ctx.scale(k, k);
  if (photo) { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.roundRect(-w / 2 - 22, -h - 22, w + 44, h + 44, 40); ctx.fill(); ctx.beginPath(); ctx.roundRect(-w / 2, -h, w, h, 24); ctx.clip(); }
  ctx.drawImage(pic, -w / 2, -h, w, h); ctx.restore();
}
function headline(ctx, scene, t, look, light, instant) {
  const words = plain(scene.text).split(" "), hot = new Set(plain(scene.highlight ?? "").split(" ").map(bare).filter(Boolean));
  let size = 128, lines;
  for (; size >= 64; size -= 8) {
    ctx.font = `${size}px Studio`; lines = [[]];
    for (const w of words) { const cur = lines.at(-1); if (cur.length && ctx.measureText([...cur, w].join(" ")).width > 900) lines.push([w]); else cur.push(w); }
    if (lines.length <= 4 && lines.every((l) => ctx.measureText(l.join(" ")).width <= 920)) break;
  }
  ctx.textBaseline = "alphabetic"; const space = ctx.measureText(" ").width; let n = 0;
  lines.forEach((l, i) => { let x = 80; for (const w of l) {
    const k = instant ? 1 : out(at(t, 0.12 + n++ * 0.09, 0.22)); ctx.globalAlpha = k;
    ctx.fillStyle = hot.has(bare(w)) ? (light ? look.pop : look.accent) : light ? "#fff" : look.ink;
    ctx.fillText(w, x, 330 + i * size * 1.1 + (1 - k) * 24); x += ctx.measureText(w).width + space;
  } }); ctx.globalAlpha = 1;
}
export function bag(ctx, look, y, k, pic) {
  shade(ctx, 540, 1400, 230 * k); ctx.save(); ctx.translate(540, y); ctx.scale(k, k);
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 34; ctx.beginPath(); ctx.moveTo(-110, -150); ctx.lineTo(-110, -215); ctx.arc(0, -215, 110, Math.PI, 0); ctx.lineTo(110, -150); ctx.stroke();
  ctx.fillStyle = "#ffc83d"; ctx.beginPath(); ctx.moveTo(-240, -160); ctx.lineTo(240, -160); ctx.lineTo(288, 262); ctx.quadraticCurveTo(290, 290, 248, 290); ctx.lineTo(-248, 290); ctx.quadraticCurveTo(-290, 290, -288, 262); ctx.fill();
  const s = Math.min(330 / pic.width, 330 / pic.height); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 66, 192, 0, 7); ctx.fill();
  ctx.drawImage(pic, (-pic.width * s * 0.8) / 2, 66 - (pic.height * s * 0.8) / 2, pic.width * s * 0.8, pic.height * s * 0.8); ctx.restore();
}
function drawScene(ctx, scene, i, t, len, look, art) {
  const product = art.photo ?? art.product, photo = Boolean(art.photo), bob = Math.sin(t * 2.4) * 8, enter = back(at(t, 0.15, 0.45));
  if (scene.role === "cta") {
    ctx.fillStyle = look.deep; ctx.fillRect(0, 0, W, H); ctx.strokeStyle = "rgba(255,255,255,.1)"; ctx.lineWidth = 5;
    for (let j = 0; j < 7; j++) { ctx.beginPath(); ctx.arc(540, 1080, 180 + j * 150 + ((t * 60) % 150), 0, 7); ctx.stroke(); }
    bag(ctx, look, 1110 - Math.abs(Math.sin(t * 3.2)) * 34 * at(t, 0.5, 0.2), enter, product); return headline(ctx, scene, t, look, true);
  }
  if (scene.role === "product") {
    ctx.fillStyle = look.wall; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.translate(540, 1120); ctx.rotate(t * 0.12); ctx.fillStyle = look.tile;
    for (let j = 0; j < 12; j++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 1500, (j * Math.PI) / 6, (j * Math.PI) / 6 + Math.PI / 12); ctx.fill(); }
    ctx.restore(); stand(ctx, product, 540, 1500, 820, 780, enter, { lift: bob + 8, photo }); return headline(ctx, scene, t, look);
  }
  room(ctx, look);
  if (scene.role === "hook" || scene.role === "problem") {
    const first = i === 0, shake = Math.sin(t * 20) * 0.012 * at(t, 0.4, 0.2) * (1 - at(t, 1.2, 0.3)), grow = 1 + 0.05 * (t / len);
    stand(ctx, art.problem ?? product, 540, 1500, 860, 760, (first ? 1 : enter) * grow, { tilt: shake, photo: !art.problem && photo });
  } else if (scene.role === "use") stand(ctx, art.use ?? product, 540 + (1 - out(at(t, 0.1, 0.5))) * 900, 1500, 880, 780, 1 + 0.04 * (t / len), { lift: Math.max(0, bob), photo: !art.use && photo });
  else {
    stand(ctx, product, 540, 1500, 700, 640, enter, { tilt: Math.sin(t * 1.6) * 0.03, photo });
    const k = back(at(t, 0.55, 0.35)); if (k > 0) { ctx.save(); ctx.translate(880, 830); ctx.scale(k, k); ctx.fillStyle = look.accent; ctx.beginPath(); ctx.arc(0, 0, 84, 0, 7); ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 20; ctx.lineCap = ctx.lineJoin = "round"; ctx.beginPath(); ctx.moveTo(-36, 2); ctx.lineTo(-10, 28); ctx.lineTo(38, -28); ctx.stroke(); ctx.restore(); }
  }
  headline(ctx, scene, t, look, false, i === 0);
}
export function drawFrame(ctx, scenes, plan, time, look, art) {
  let i = 0, start = 0; while (i < scenes.length - 1 && time >= start + plan.each[i]) start += plan.each[i++];
  const t = time - start, k = i ? inOut(at(t, 0, 0.3)) : 1;
  if (k < 1) { ctx.save(); ctx.translate(0, -H * k * 0.35); drawScene(ctx, scenes[i - 1], i - 1, plan.each[i - 1] + t, plan.each[i - 1], look, art); ctx.restore(); }
  ctx.save(); ctx.translate(0, H * (1 - k)); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); drawScene(ctx, scenes[i], i, t, plan.each[i], look, art); ctx.restore();
}
/** Lets the page breathe without setTimeout, which browsers slow down in a background tab. */
export const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

export async function makeVideo({ scenes, art, seed, onProgress, signal }) {
  if (!(await canMakeVideo())) throw new Error("This browser cannot make videos. Open the dashboard in a current Chrome, Edge or Safari on a computer.");
  await loadFont();
  const plan = timing(scenes), look = LOOKS[seed % LOOKS.length], canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d", { alpha: false }), track = Math.floor(seed / 7) % 4;
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(await (await fetch(`music/${track}-${plan.total}.mp4`)).arrayBuffer()) });
  const music = await input.getPrimaryAudioTrack(), sink = new EncodedPacketSink(music), decoderConfig = await music.getDecoderConfig();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: "avc", bitrate: 5e6, keyFrameInterval: 2 }), audio = new EncodedAudioPacketSource("aac");
  output.addVideoTrack(video, { frameRate: FPS }); output.addAudioTrack(audio);
  await output.start();
  const packets = sink.packets(); let next = (await packets.next()).value, first = true, thumb;
  const frames = plan.total * FPS;
  try {
    for (let f = 0; f < frames; f++) {
      if (signal?.aborted) throw Object.assign(new Error("Stopped"), { code: "cancelled" });
      const time = f / FPS; drawFrame(ctx, scenes, plan, time, look, art); await video.add(time, 1 / FPS);
      while (next && next.timestamp <= time) { if (next.timestamp >= 0) { await audio.add(next, first ? { decoderConfig } : undefined); first = false; } next = (await packets.next()).value; }
      if (f === Math.min(45, frames - 1)) { const c = document.createElement("canvas"); c.width = 540; c.height = 960; c.getContext("2d").drawImage(canvas, 0, 0, 540, 960); thumb = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.86)); }
      if (f % 6 === 0) { onProgress?.(f / frames); await breathe(); }
    }
    await output.finalize();
  } catch (e) { if (output.state !== "finalized") await output.cancel().catch(() => {}); throw e; } finally { await packets.return?.(); }
  const blob = new Blob([output.target.buffer], { type: "video/mp4" });
  return { blob, thumb, ...(await inspect(blob, plan.total)) };
}
/** Opens the finished file and measures it, so a broken file is never filed as completed. */
export async function inspect(blob, expected) {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(await blob.arrayBuffer()) });
  const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack(), duration = await input.computeDuration();
  if (!v || !a || v.displayWidth !== W || v.displayHeight !== H || Math.abs(duration - expected) > 0.6 || blob.size < 100_000) throw new Error("The finished file did not pass its check.");
  return { width: W, height: H, duration: Math.round(duration * 10) / 10, size: blob.size };
}

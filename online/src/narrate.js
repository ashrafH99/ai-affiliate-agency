// Narrated explainer films. One narration sets the timing; pictures, camera and subtitles follow them.
import { ALL_FORMATS, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input, Mp4OutputFormat, Output } from "mediabunny";
import { Problem } from "./core.js";
import { FPS, H, LOOKS, W, at, back, bag, bare, breathe, canMakeVideo, inOut, inspect, loadFont, loadPicture, out, plain, stand } from "./studio.js";
import { CODEC, between, canAddVoice, decode, listen, mixdown, shape } from "./voice.js";

export const LAYOUTS = ["focus", "detail", "compare", "steps", "many"], EFFECTS = ["none", "glow", "flow", "swarm", "arrows"];
const LEAD = 0.12, GAP = 0.22, TAIL = 1.4, FLOOR = 1240;

/** Splits a line into words with times. Silence inside the recording is skipped, so subtitles wait when the narrator pauses. */
function wordTimes(say, line, seconds) {
  const ws = plain(say).split(" "), size = ws.map((w) => bare(w).length + 1.5), all = size.reduce((a, b) => a + b, 0), spoken = [];
  if (line) {
    const d = line.getChannelData(0), step = Math.round(line.sampleRate / 50), loud = [];
    for (let i = 0; i + step <= d.length; i += step) { let s = 0; for (let j = i; j < i + step; j++) s += d[j] ** 2; loud.push(Math.sqrt(s / step)); }
    const floor = loud.reduce((a, b) => Math.max(a, b), 0) * 0.07; loud.forEach((x, i) => { if (x > floor) spoken.push(i / 50); });
  }
  const when = (share) => (spoken.length ? spoken[Math.min(spoken.length - 1, Math.floor(share * spoken.length))] : share * seconds);
  let n = 0; return ws.map((w, i) => { const from = when(n / all); n += size[i]; return { w, from, stop: /[.!?,:;]$/.test(w) }; });
}
/** Short subtitle groups that never run across a pause in the sentence. */
function groups(words) {
  const gs = [[]]; for (const x of words) { const g = gs.at(-1); if (g.length && (g.length >= 4 || g.at(-1).stop || [...g, x].map((y) => y.w).join(" ").length > 22)) gs.push([x]); else g.push(x); } return gs;
}
/** Everything a film needs to know about time. One narration runs through the whole film, and every scene starts when its words do. Without a narration the time is estimated. */
export function direct(scenes, take, speed = 1, tone = 0) {
  const line = take && shape(take.line, speed, tone), k = take ? line.duration / take.line.duration : 1, marks = take?.marks.map((m) => m * k);
  let start = 0; const parts = scenes.map((s, i) => {
    const last = i === scenes.length - 1, d = line && between(line, marks[i], last ? line.duration : marks[i + 1]), piece = d && { sampleRate: line.sampleRate, getChannelData: () => d }, seconds = d ? d.length / line.sampleRate : (0.35 + 0.4 * plain(s.say).split(" ").length) / speed;
    const len = line ? (last ? LEAD + line.duration + TAIL : marks[i + 1]) - start : LEAD + seconds + (last ? TAIL : GAP), x = { ...s, start, len, groups: groups(wordTimes(s.subtitle || s.say, piece, seconds)) }; start += len; return x;
  });
  return { parts, line, total: Math.ceil(start * FPS) / FPS };
}

/* Drawing */
function backdrop(ctx, look, t, i) {
  if (look.science) {
    const g = ctx.createRadialGradient(540, 760, 80, 540, 860, 1250); g.addColorStop(0, look.tile); g.addColorStop(0.55, look.wall); g.addColorStop(1, look.deep); ctx.fillStyle = g; ctx.fillRect(-300, -300, W + 600, H + 600);
    for (let j = 0; j < 34; j++) { const y = ((j * 263 + i * 97 - t * (14 + (j % 5) * 9)) % 2100 + 2100) % 2100, x = (j * 397 + i * 131) % 1180 + Math.sin(t * 0.6 + j) * 26; ctx.globalAlpha = 0.1 + 0.16 * Math.abs(Math.sin(t * 0.9 + j)); ctx.fillStyle = "#c8f6ff"; ctx.beginPath(); ctx.arc(x - 50, y - 90, 2 + (j % 4) * 2.2, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1; return;
  }
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, look.tile); g.addColorStop(1, look.wall); ctx.fillStyle = g; ctx.fillRect(-300, -300, W + 600, H + 600);
  ctx.fillStyle = look.table; ctx.globalAlpha = 0.16;
  for (let j = 0; j < 5; j++) { ctx.beginPath(); ctx.arc(((j * 337 + i * 211) % 1300) - 100 + Math.sin(t * 0.5 + j) * 40, 180 + j * 205 + Math.cos(t * 0.4 + j) * 34, 110 + ((j * 71) % 120), 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1; ctx.beginPath(); ctx.ellipse(540, FLOOR + 560, 1250, 640, 0, 0, 7); ctx.fill();
}
/** The camera: a slow move through the scene, and a push in on its second half. Wide scenes stay inside the frame. */
function camera(ctx, i, t, len, wide) {
  if (wide) { const z = 0.97 + 0.05 * inOut(at(t, 0, len)); ctx.translate(540, 860); ctx.scale(z, z); return ctx.translate(-540, -860); }
  const k = inOut(at(t, 0, len)), push = len > 3 ? 0.09 * out(at(t, len * 0.52, 0.45)) : 0, [z, x, y] = [[1 + 0.12 * k, 0, 0], [1.14 - 0.12 * k, 0, 0], [1.1, 55 - 110 * k, 0], [1.1, -55 + 110 * k, 0], [1.06 + 0.08 * k, 0, 45 - 60 * k]][i % 5];
  ctx.translate(540, 860); ctx.scale(z + push, z + push); ctx.translate(-540 + x, -860 + y);
}
const halos = new WeakMap();
/** A soft light around a picture's own outline, worked out once per picture. */
function halo(p, color) {
  let h = halos.get(p); if (h) return h; const pad = 120, k = Math.min(1, 700 / Math.max(p.width, p.height)), w = p.width * k, y = p.height * k; h = document.createElement("canvas"); h.width = w + pad * 2; h.height = y + pad * 2; const x = h.getContext("2d");
  x.shadowColor = color; x.shadowBlur = 70; x.shadowOffsetX = 4000; for (let i = 0; i < 2; i++) x.drawImage(p, pad - 4000, pad, w, y); halos.set(p, Object.assign(h, { pad, k })); return h;
}
/** The size a picture really has when it stands on the floor. */
const boxOf = (p, w = 840, h = 800) => { const f = Math.min(w / p.width, h / p.height); return { w: p.width * f, h: p.height * f, top: FLOOR - p.height * f, f }; };
const veil = () => (veil.c ??= Object.assign(document.createElement("canvas"), { width: W, height: H }));
/** Motion that explains: light on the thing being named, something travelling, something spreading, or pressure from outside. */
function effect(ctx, s, t, look, p, front) {
  const b = boxOf(p), mid = b.top + b.h / 2, k = at(t, 0.35, 0.5);
  if (!front) { if (s.effect === "glow" || look.science) { const h = halo(p, "#5fe6ff"), a = s.effect === "glow" ? 0.55 + 0.45 * Math.sin(t * 4) ** 2 : 0.4, f = b.f / h.k; ctx.save(); ctx.globalAlpha = a * k; ctx.globalCompositeOperation = look.science ? "lighter" : "source-over"; ctx.drawImage(h, 540 - b.w / 2 - h.pad * f, b.top - h.pad * f, h.width * f, h.height * f); ctx.restore(); } return; }
  if (s.effect === "flow") {
    const y0 = Math.min(330, b.top - 60), y1 = b.top + b.h * 0.72, on = (u) => [540 + Math.sin(u * 7) * 70 * (1 - u * 0.4), y0 + (y1 - y0) * u], head = inOut(at(t, 0.4, s.len * 0.55));
    ctx.save(); ctx.lineCap = ctx.lineJoin = "round"; for (let j = 0; j < 9; j++) { const u = (j + ((t * 1.3) % 1)) / 9; if (u > head) continue; const [x, y] = on(u), [xn, yn] = on(u + 0.02), a = Math.atan2(yn - y, xn - x); ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.globalAlpha = Math.min(1, (head - u) * 6, u * 8); ctx.strokeStyle = "#ff3b30"; ctx.shadowColor = "#ff6a5e"; ctx.shadowBlur = 18; ctx.lineWidth = 20; ctx.beginPath(); ctx.moveTo(-20, -28); ctx.lineTo(14, 0); ctx.lineTo(-20, 28); ctx.stroke(); ctx.restore(); }
    const [x, y] = on(head); ctx.shadowColor = "#5fe6ff"; ctx.shadowBlur = 50; ctx.fillStyle = "#d9fbff"; ctx.globalAlpha = k; ctx.beginPath(); ctx.arc(x, y, 26 + Math.sin(t * 9) * 4, 0, 7); ctx.fill(); ctx.restore();
  }
  if (s.effect === "swarm") {
    const c = veil(), x = c.getContext("2d"), grow = inOut(at(t, 0.3, s.len * 0.75)); x.globalCompositeOperation = "source-over"; x.clearRect(0, 0, W, H); x.lineCap = "round";
    for (let j = 0; j < 150 * grow; j++) { const u = (j * 0.618034) % 1, q = (j * 0.754877) % 1, px = 540 + (u - 0.5) * b.w + Math.sin(t * 2 + j) * 12, py = FLOOR - q * b.h * (0.25 + 0.75 * grow) + Math.cos(t * 1.7 + j * 2) * 12, a = j + t * 0.7; x.strokeStyle = j % 4 ? "#ffd23d" : "#fff1a8"; x.lineWidth = 13; x.beginPath(); x.moveTo(px - Math.cos(a) * 10, py - Math.sin(a) * 10); x.lineTo(px + Math.cos(a) * 10, py + Math.sin(a) * 10); x.stroke(); }
    x.globalCompositeOperation = "destination-in"; x.drawImage(p, 540 - b.w / 2, b.top, b.w, b.h); ctx.drawImage(c, 0, 0);
  }
  if (s.effect === "arrows") for (const [sx, sy] of [[-1, -0.6], [1, -0.6], [-1, 0.45], [1, 0.45]]) {
    const push = 26 * Math.sin(t * 5), x = 540 + sx * Math.min(430, b.w / 2 + 90) + sx * push, y = mid + sy * b.h * 0.6 + sy * push; ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(mid - y, 540 - x)); ctx.globalAlpha = k; ctx.shadowColor = "#ff2d20"; ctx.shadowBlur = 34; ctx.fillStyle = "#ff4a3d"; ctx.beginPath(); ctx.moveTo(74, 0); ctx.lineTo(12, -52); ctx.lineTo(12, -21); ctx.lineTo(-74, -21); ctx.lineTo(-74, 21); ctx.lineTo(12, 21); ctx.lineTo(12, 52); ctx.fill(); ctx.restore();
  }
}
function mark(ctx, x, y, k, good, look) {
  if (k <= 0) return; ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.fillStyle = good ? "#0b7a2b" : "#c4301c"; ctx.beginPath(); ctx.arc(0, 0, 74, 0, 7); ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 18; ctx.lineCap = ctx.lineJoin = "round"; ctx.beginPath();
  if (good) { ctx.moveTo(-32, 2); ctx.lineTo(-9, 25); ctx.lineTo(33, -24); } else { ctx.moveTo(-25, -25); ctx.lineTo(25, 25); ctx.moveTo(25, -25); ctx.lineTo(-25, 25); } ctx.stroke(); ctx.restore();
}
/** Real footage fills the frame. */
function shot(ctx, m) { const w = m.picture.videoWidth || m.picture.width, h = m.picture.videoHeight || m.picture.height; if (!w) return; const k = Math.max(W / w, H / h) * 1.08; ctx.drawImage(m.picture, 540 - (w * k) / 2, 860 - (h * k) / 2, w * k, h * k); }
function set(ctx, s, i, t, look, pics) {
  const show = (s.show ?? [0]).map((n) => (pics[n]?.all ? { ...pics[n], picture: pics[n].all[i % pics[n].all.length] } : pics[n])).filter(Boolean), a = show[0] ?? pics[0], b = show[1], enter = !i ? 1 : look.science ? 0.86 + 0.14 * out(at(t, 0, 0.4)) : back(at(t, 0.08, 0.45)), bob = Math.sin(t * 2.2) * 9;
  const put = (p, x, foot, w, h, k, more) => stand(ctx, p.picture, x, foot, w, h, k, { photo: p.photo, ...more });
  if (s.role === "cta") return bag(ctx, look, 850 - Math.abs(Math.sin(t * 3)) * 28 * at(t, 0.5, 0.2), enter * 1.15, pics[0].picture);
  if (s.layout === "compare" && b) {
    ctx.fillStyle = look.table; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.roundRect(534, 420, 12, 760, 6); ctx.fill(); ctx.globalAlpha = 1;
    put(a, 285, FLOOR - 60, 440, 620, enter); put(b, 795, FLOOR - 60, 440, 620, back(at(t, s.len * 0.35, 0.45)));
    mark(ctx, 285, 420, back(at(t, 0.7, 0.35)), false, look); return mark(ctx, 795, 420, back(at(t, s.len * 0.35 + 0.5, 0.35)), true, look);
  }
  if (s.layout === "steps" && b) {
    const n = show.length, w = 960 / n; return show.forEach((p, j) => {
      const k = back(at(t, 0.1 + (s.len * 0.6 * j) / n, 0.45)), x = 60 + w * (j + 0.5), low = j % 2 ? 0 : 130; put(p, x, FLOOR - 20 - low, w * 0.94, 520, k, { lift: Math.max(0, bob) });
      if (k > 0) { ctx.save(); ctx.translate(x, 470 + (j % 2 ? 110 : 0)); ctx.scale(k, k); ctx.fillStyle = look.deep; ctx.beginPath(); ctx.arc(0, 0, 54, 0, 7); ctx.fill(); ctx.fillStyle = "#fff"; ctx.font = "60px Studio"; ctx.textAlign = "center"; ctx.fillText(String(j + 1), 0, 21); ctx.restore(); }
    });
  }
  if (s.layout === "many") {
    for (let j = 0; j < 9; j++) { const col = j % 3, row = Math.floor(j / 3), k = back(at(t, 0.05 + j * Math.min(0.22, (s.len * 0.5) / 9), 0.35)); put(a, 230 + col * 310 + (row % 2 ? 40 : -20), 610 + row * 270, 270, 270, k, { tilt: Math.sin(j * 5 + t * 1.5) * 0.12, photo: false }); } return;
  }
  if (!a.photo) effect(ctx, s, t, look, a.picture, false);
  put(a, 540, FLOOR, 840, 800, enter, { tilt: s.role === "hook" || s.role === "problem" ? Math.sin(t * 18) * 0.012 * at(t, 0.3, 0.2) * (1 - at(t, 1.1, 0.3)) : Math.sin(t * 1.5) * 0.018, lift: Math.max(0, bob) });
  if (!a.photo) effect(ctx, s, t, look, a.picture, true);
  if (s.layout === "detail") {
    const k = back(at(t, s.len * 0.25, 0.4)); if (k <= 0) return; const p = a.picture, f = Math.min(840 / p.width, 800 / p.height), u = inOut(at(t, s.len * 0.25, s.len * 0.7)), x = 540 + (u - 0.5) * p.width * f * 0.62, y = FLOOR - p.height * f * (0.68 - 0.3 * u), r = 190 * k;
    ctx.save(); ctx.strokeStyle = look.ink; ctx.lineWidth = 34; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x + r * 0.74, y + r * 0.74); ctx.lineTo(x + r * 1.35, y + r * 1.35); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = look.science && !a.photo ? look.wall : "#fff"; ctx.fill(); ctx.save(); ctx.clip(); ctx.translate(x, y); ctx.scale(2, 2); ctx.translate(-x, -y); ctx.drawImage(p, 540 - (p.width * f) / 2, FLOOR - p.height * f, p.width * f, p.height * f); ctx.restore();
    ctx.lineWidth = 20; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); ctx.restore();
  } else if (b) put(b, 850, FLOOR + 10, 380, 380, back(at(t, s.len * 0.45, 0.4)), { photo: b.photo });
}
function scene(ctx, s, i, t, look, pics) {
  ctx.save(); camera(ctx, i, t, s.len, ["compare", "steps", "many"].includes(s.layout) && !pics.media?.[i]);
  const m = pics.media?.[i]; if (m) { ctx.fillStyle = "#000"; ctx.fillRect(-300, -300, W + 600, H + 600); shot(ctx, m); return ctx.restore(); }
  if (s.role === "cta") { ctx.fillStyle = look.deep; ctx.fillRect(-300, -300, W + 600, H + 600); ctx.strokeStyle = "rgba(255,255,255,.1)"; ctx.lineWidth = 5; for (let j = 0; j < 8; j++) { ctx.beginPath(); ctx.arc(540, 850, 180 + j * 150 + ((t * 60) % 150), 0, 7); ctx.stroke(); } }
  else backdrop(ctx, look, t, i);
  set(ctx, s, i, t, look, pics); ctx.restore();
}
/** Subtitles in time with the voice. The word being said is coloured. */
function subtitles(ctx, s, t, look) {
  const now = t - LEAD, all = s.groups, gi = Math.max(0, all.findLastIndex((g) => g[0].from <= now + 0.04)), g = all[gi], hot = new Set(plain(s.highlight ?? "").split(" ").map(bare).filter(Boolean)), cur = Math.max(0, g.findLastIndex((x) => x.from <= now + 0.04));
  let size = look.science ? 78 : 104, rows; for (; size >= 56; size -= 6) { ctx.font = `${size}px Studio`; rows = [[]]; for (const x of g) { const r = rows.at(-1); if (r.length && ctx.measureText([...r, x].map((y) => y.w).join(" ")).width > 860) rows.push([x]); else r.push(x); } if (rows.length <= 2 && rows.every((r) => ctx.measureText(r.map((y) => y.w).join(" ")).width <= 900)) break; }
  const k = 0.88 + 0.12 * out(at(now, g[0].from, 0.14)), space = ctx.measureText(" ").width; let n = 0;
  ctx.save(); ctx.translate(540, 1420); ctx.scale(k, k); ctx.textBaseline = "alphabetic"; ctx.lineJoin = "round"; ctx.strokeStyle = "#101c1b"; ctx.lineWidth = size * (look.science ? 0.12 : 0.2);
  rows.forEach((r, i) => { const wide = ctx.measureText(r.map((y) => y.w).join(" ")).width, y = i * size * 1.14 - ((rows.length - 1) * size * 1.14) / 2; let x = -wide / 2; const spots = r.map((q) => { const p = x; x += ctx.measureText(q.w).width + space; return p; }); r.forEach((q, j) => ctx.strokeText(q.w, spots[j], y)); r.forEach((q, j) => { ctx.fillStyle = n++ === cur ? "#ffd23d" : hot.has(bare(q.w)) ? "#8ff0c8" : "#fff"; ctx.fillText(q.w, spots[j], y); }); });
  ctx.restore();
}
export function drawFilm(ctx, film, time, look, pics) {
  const SLOW = 0.34, ps = film.parts, i = Math.max(0, ps.findLastIndex((s) => s.start <= time)), s = ps[i], t = time - s.start, cut = look.science && i % 3 !== 1, k = i && !cut ? inOut(at(t, 0, SLOW)) : 1;
  if (k < 1) {
    const p = ps[i - 1], kind = i % 4, old = () => scene(ctx, p, i - 1, p.len + t, look, pics), now = () => scene(ctx, s, i, t, look, pics);
    ctx.save(); if (kind === 1) { ctx.translate(540, 860); ctx.scale(1 + k * 0.7, 1 + k * 0.7); ctx.translate(-540, -860); } if (kind === 2) ctx.translate(-W * 0.4 * k, 0); if (kind === 3) ctx.translate(0, -H * 0.35 * k); old(); ctx.restore();
    ctx.save(); ctx.beginPath(); if (kind === 0) ctx.arc(540, 860, 1400 * k, 0, 7); else if (kind === 1) { ctx.globalAlpha = k; ctx.rect(0, 0, W, H); } else if (kind === 2) ctx.rect(W * (1 - k), 0, W, H); else ctx.rect(0, H * (1 - k), W, H); ctx.clip();
    if (kind === 1) { const c = layer(); const x = c.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); scene(x, s, i, t, look, pics); ctx.drawImage(c, 0, 0); } else now(); ctx.restore();
  } else scene(ctx, s, i, t, look, pics);
  if (look.science) { const g = ctx.createLinearGradient(0, 1080, 0, H); g.addColorStop(0, "rgba(3,20,27,0)"); g.addColorStop(1, "rgba(3,20,27,.72)"); ctx.fillStyle = g; ctx.fillRect(0, 1080, W, H - 1080); }
  subtitles(ctx, s, t, look); const end = at(time, film.total - 0.35, 0.33); if (end > 0) { ctx.fillStyle = `rgba(0,0,0,${end})`; ctx.fillRect(0, 0, W, H); }
}
let spare; const layer = () => { if (!spare) { spare = document.createElement("canvas"); spare.width = W; spare.height = H; } return spare; };
const SCIENCE = { science: true, wall: "#14596b", tile: "#2c8ea3", table: "#35c3d6", ink: "#e8fbff", accent: "#ff4a3d", deep: "#062a36", pop: "#ffd23d" };
export const lookOf = (seed, kind) => (kind === "flat" ? LOOKS[seed % LOOKS.length] : SCIENCE);

/** The CEO's own photo or clip. A clip is stepped frame by frame for filming, and simply played in a preview. */
export async function loadMedia(blob, live) {
  if (blob.type.startsWith("image/")) return { picture: await loadPicture(blob) };
  if (live) { const el = document.createElement("video"); Object.assign(el, { muted: true, loop: true, playsInline: true, src: URL.createObjectURL(blob) }); await new Promise((ok, no) => { el.onloadeddata = ok; el.onerror = () => no(new Problem("That clip cannot be played in this browser. Use an MP4 clip.")); }); return { picture: el, start: () => el.play().catch(() => {}), close: () => { el.pause(); URL.revokeObjectURL(el.src); } }; }
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) }), track = await input.getPrimaryVideoTrack().catch(() => null); if (!track || !(await track.canDecode())) throw new Problem("That clip cannot be read in this browser. Use an MP4 clip.");
  const sink = new CanvasSink(track, track.displayWidth > W ? { width: W, fit: "contain", ...(track.displayHeight && { height: Math.round((W * track.displayHeight) / track.displayWidth) }) } : {}), length = await track.computeDuration(); let it, next, last = -1; const m = { picture: null };
  m.seek = async (time) => { const t = Math.max(0, time) % Math.max(0.1, length - 0.04); if (!it || t < last) { await it?.return?.(); it = sink.canvases(0); next = (await it.next()).value; } last = t; while (next && (!m.picture || next.timestamp <= t || !m.fresh)) { m.picture = next.canvas; m.fresh = true; next = (await it.next()).value; } };
  m.close = () => it?.return?.(); await m.seek(0); return m;
}
/** The whole soundtrack: the narration, over looping music that drops under the voice. */
async function soundtrack(film, track) {
  const music = await decode(await (await fetch(`music/${track}-30.mp4`)).arrayBuffer());
  return mixdown(film.total, film.line ? [{ at: LEAD, end: LEAD + film.line.duration, line: film.line }] : [], (mix, to) => {
    const fade = 1, every = music.duration - fade; for (let t = 0, n = 0; t < film.total; t += every, n++) { const s = mix.createBufferSource(), g = mix.createGain(); s.buffer = music; if (n) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + fade); } g.gain.setValueAtTime(1, t + every); g.gain.linearRampToValueAtTime(0, t + music.duration); s.connect(g).connect(to); s.start(t); }
    to.gain.setValueAtTime(1, Math.max(0, film.total - 0.9)); to.gain.linearRampToValueAtTime(0, film.total);
  });
}
/** Plays the real film with its sound on a small canvas, before it is made. `only` plays one scene. */
export async function preview(canvas, { scenes, take, pics, media, seed, track, speed, tone, style, only }, onEnd) {
  await loadFont(); const film = direct(scenes, take, speed, tone), look = lookOf(seed, style), ctx = canvas.getContext("2d", { alpha: false }), all = Object.assign([...pics], { media }); canvas.width = W / 2; canvas.height = H / 2;
  const from = only == null ? 0 : film.parts[only].start, to = only == null ? film.total : from + film.parts[only].len, full = await soundtrack(film, track), cut = new AudioBuffer({ length: Math.max(1, Math.round((to - from) * full.sampleRate)), numberOfChannels: 2, sampleRate: full.sampleRate });
  for (const c of [0, 1]) cut.copyToChannel(full.getChannelData(c).subarray(Math.round(from * full.sampleRate), Math.round(from * full.sampleRate) + cut.length), c);
  for (const m of Object.values(media)) m.start?.(); const heard = await listen(cut); let on = true; const stop = () => { if (!on) return; on = false; heard.stop(); for (const m of Object.values(media)) m.close?.(); onEnd?.(); };
  const tick = () => { if (!on) return; const t = heard.now(); if (!canvas.isConnected || t >= to - from) return stop(); ctx.setTransform(0.5, 0, 0, 0.5, 0, 0); drawFilm(ctx, film, Math.min(from + Math.max(0, t), to - 0.001), look, all); requestAnimationFrame(tick); }; tick(); return stop;
}

/** Makes the finished MP4: picture, narrator, and music that drops under the voice. */
export async function makeFilm({ scenes, take, pics, media, seed, track, speed, tone, style, onProgress, signal }) {
  if (!(await canMakeVideo())) throw new Problem("This browser cannot make videos. Open the dashboard in a current Chrome, Edge or Safari on a computer.");
  if (!(await canAddVoice())) throw new Problem("This browser cannot save a voice into a video. Open the dashboard in Chrome or Edge on Windows or Mac.");
  await loadFont();
  const film = direct(scenes, take, speed, tone), look = lookOf(seed, style), all = Object.assign([...pics], { media }), canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H; const ctx = canvas.getContext("2d", { alpha: false });
  const sound = await soundtrack(film, track);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() }), video = new CanvasSource(canvas, { codec: "avc", bitrate: 5e6, keyFrameInterval: 2 }), audio = new AudioBufferSource({ codec: CODEC, bitrate: 160_000 });
  output.addVideoTrack(video, { frameRate: FPS }); output.addAudioTrack(audio); await output.start(); const frames = Math.round(film.total * FPS); let thumb;
  try {
    const heard = audio.add(sound).then(() => audio.close()); heard.catch(() => {});
    for (let f = 0; f < frames; f++) {
      if (signal?.aborted) throw Object.assign(new Error("Stopped"), { code: "cancelled" });
      const now = f / FPS, here = film.parts.findLastIndex((s) => s.start <= now); for (const i of [here - 1, here]) if (media[i]?.seek && now - film.parts[i].start < film.parts[i].len + 0.4) await media[i].seek(now - film.parts[i].start);
      drawFilm(ctx, film, now, look, all); await video.add(f / FPS, 1 / FPS);
      if (f === Math.min(36, frames - 1)) { const c = document.createElement("canvas"); c.width = 540; c.height = 960; c.getContext("2d").drawImage(canvas, 0, 0, 540, 960); thumb = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.86)); }
      if (f % 6 === 0) { onProgress?.(f / frames); await breathe(); }
    }
    video.close(); await heard; await output.finalize();
  } catch (e) { if (output.state !== "finalized") await output.cancel().catch(() => {}); throw e; } finally { for (const m of Object.values(media)) m.close?.(); }
  const blob = new Blob([output.target.buffer], { type: "video/mp4" }); return { blob, thumb, cuts: film.parts.map((s) => s.len), ...(await inspect(blob, film.total)) };
}

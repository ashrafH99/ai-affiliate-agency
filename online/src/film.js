// The facts video, in the design of the CEO's own country videos: a title with the presenter, five numbered facts, a closing question. One narration sets all the timing.
import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output } from "mediabunny";
import { paint } from "./art.js";
import { Problem } from "./core.js";
import { badge, host } from "./host.js";
import { FPS, H, W, at, back, bare, breathe, canMakeVideo, inOut, inspect, loadFont, loadPicture, out, plain } from "./studio.js";
import { CODEC, between, canAddVoice, decode, level, listen, loudness, mixdown, shape } from "./voice.js";

const LEAD = 0.2, PAUSE = 0.45, TAIL = 1.9;

/* Time */
function wordTimes(say, line, from, to) {
  const ws = plain(say).split(" "), size = ws.map((w) => bare(w).length * (/\d/.test(w) ? 2.4 : 1) + 1.5), all = size.reduce((a, b) => a + b, 0), spoken = [];
  if (line) { const d = between(line, from, to), step = Math.round(line.sampleRate / 50), loud = []; for (let i = 0; i + step <= d.length; i += step) { let s = 0; for (let j = i; j < i + step; j++) s += d[j] ** 2; loud.push(Math.sqrt(s / step)); } const floor = loud.reduce((a, b) => Math.max(a, b), 0) * 0.07; loud.forEach((x, i) => { if (x > floor) spoken.push(i / 50); }); }
  const when = (share) => (spoken.length ? spoken[Math.min(spoken.length - 1, Math.floor(share * spoken.length))] : share * (to - from)); let n = 0;
  return ws.map((w, i) => { const x = when(n / all); n += size[i]; return { w, from: x, stop: /[.!?,:;]$/.test(w) }; });
}
/** A longer breath between facts, so each one lands. The words themselves are never cut. */
function breaths(take) {
  const { line, marks } = take, r = line.sampleRate, gap = Math.round(PAUSE * r), d = line.getChannelData(0), cuts = marks.slice(1).map((m) => Math.max(0, Math.round((m - 0.07) * r))), b = new AudioBuffer({ length: d.length + gap * cuts.length, numberOfChannels: 1, sampleRate: r }); let o = 0, a = 0;
  [...cuts, d.length].forEach((c) => { b.copyToChannel(d.subarray(a, c), 0, o); o += c - a + gap; a = c; }); return { line: b, marks: marks.map((m, i) => m + i * PAUSE) };
}
/** Everything the film needs to know about time. Without a narration it is estimated. */
export function direct(scenes, take, speed = 1) {
  const x = take && breaths(take), line = x && shape(x.line, speed), k = x ? line.duration / x.line.duration : 1; let start = 0, spoken = 0; const parts = scenes.map((s, i) => {
    const last = i === scenes.length - 1, guess = 0.3 + 0.38 * plain(s.say).split(" ").length, from = line ? x.marks[i] * k : spoken, to = line ? (last ? line.duration : x.marks[i + 1] * k - PAUSE * k) : from + guess, said = wordTimes(s.say, line, from, to);
    spoken = to + PAUSE; const end = last ? LEAD + to + TAIL : LEAD + (line ? x.marks[i + 1] * k : spoken) - 0.12, p = { ...s, i, start, len: Math.max(1, end - start) }; p.offset = LEAD + from - start; p.said = said.map((x, n) => ({ w: x.w, from: LEAD + from + x.from, until: LEAD + from + (said[n + 1]?.from ?? to - from) })); p.beat = s.cue ? cue(s, said, p.offset, p.len) : 1e9; start = end; return p;
  }), total = Math.ceil(start * FPS) / FPS, loud = [];
  if (line) { const d = line.getChannelData(0), n = line.sampleRate / FPS; let top = 0; for (let f = 0; f * n < d.length; f++) { let s = 0; const a = Math.floor(f * n), b = Math.min(d.length, Math.floor(a + n)); for (let j = a; j < b; j += 4) s += d[j] ** 2; loud.push(Math.sqrt(s / ((b - a) / 4 || 1))); top = Math.max(top, loud.at(-1)); } for (let f = 0; f < loud.length; f++) loud[f] = Math.min(1, (loud[f] / top) * 1.7); }
  return { parts, line, loud, total };
}
/** The second half of a fact starts when the narrator reaches its first words. */
function cue(s, said, offset, len) { const want = plain(s.cue).split(" ").map(bare).filter(Boolean).slice(0, 4), all = said.map((x) => bare(x.w)), k = want.length ? all.findIndex((_, n) => want.every((w, m) => all[n + m] === w)) : -1; return Math.min(Math.max(1.6, offset + (k > 0 ? said[k].from : (len - offset) * 0.5)), Math.max(1.6, len - 1.4)); }

/* Drawing */
const mixUp = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.split(" ")]));
/** Backgrounds, dark at the top so the headline is easy to read. One is picked for each scene. */
export const MOODS = mixUp({ royal: "#0a1f5c #1c3f96", berry: "#15234e #b73e5a", sea: "#122f5d #3c7eaf", teal: "#05354a #137d87", ice: "#2a426f #86a9cb", blossom: "#7a2a58 #dd819b", gold: "#5a3413 #d08838", night: "#171233 #58283a", plum: "#3b1a55 #7b3f9a", forest: "#063a2c #14734f", ruby: "#490f2e #a32a40", dusk: "#1c3c66 #c06a48" });
export const FRAMES = ["circle", "square", "band", "arch"], PATTERNS = ["waves", "diamonds", "stripes", "petals", "rays"];
export const ACCENTS = { gold: "#ffc142", lemon: "#ffe082", pink: "#ffd5df", mint: "#a8f0d0", sky: "#a5e1ff", coral: "#ffb09c" };
export const SHIRTS = { coral: "#d94768", red: "#e2493d", teal: "#168577", purple: "#7a45c4", yellow: "#f2b01e", blue: "#2f6fdb" };
const PAPER = "#fff1dc", INK = "#1c1330", CX = 540, CY = 886, R = 432;
const spot = (n) => 540 + (n - 3) * 92, text = (ctx, s, x, y, font, colour, align = "center") => { ctx.font = font; ctx.fillStyle = colour; ctx.textAlign = align; ctx.fillText(s, x, y); };
/** The largest size, up to `size`, that fits the width. */
function sized(ctx, s, face, size, width) { ctx.font = `${size}px ${face}`; return Math.min(size, Math.floor((size * width) / ctx.measureText(s).width)); }
const tiles = new Map();
function tile(kind) {
  if (tiles.has(kind)) return tiles.get(kind); const c = document.createElement("canvas"), x = c.getContext("2d"), draw = { waves: [72, 72], diamonds: [120, 120], petals: [160, 160], stripes: [150, 150] }[kind]; [c.width, c.height] = draw; x.strokeStyle = x.fillStyle = "#fff";
  if (kind === "waves") { x.lineWidth = 3; for (const [a, b] of [[36, 72], [0, 36], [72, 36]]) for (const r of [12, 23, 34]) { x.beginPath(); x.arc(a, b, r, Math.PI, 0); x.stroke(); } }
  if (kind === "diamonds") for (const [a, b] of [[30, 30], [90, 90]]) { x.beginPath(); x.moveTo(a, b - 26); x.lineTo(a + 26, b); x.lineTo(a, b + 26); x.lineTo(a - 26, b); x.fill(); }
  if (kind === "petals") for (const [a, b] of [[40, 40], [120, 120]]) for (let q = 0; q < 4; q++) { x.beginPath(); x.ellipse(a + Math.cos(q * 1.571 + 0.785) * 19, b + Math.sin(q * 1.571 + 0.785) * 19, 19, 7, q * 1.571 + 0.785, 0, 7); x.fill(); }
  if (kind === "stripes") { for (const o of [-150, 0, 150]) { x.beginPath(); x.moveTo(o + 40, 150); x.lineTo(o + 74, 150); x.lineTo(o + 224, 0); x.lineTo(o + 190, 0); x.fill(); } } tiles.set(kind, c); return c;
}
function backdrop(ctx, look, mood, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H), [a, b] = MOODS[mood]; g.addColorStop(0, a); g.addColorStop(1, b); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.globalAlpha = 0.055;
  if (look.pattern === "rays") { ctx.fillStyle = "#fff"; ctx.translate(CX, CY); ctx.rotate(t * 0.045); for (let j = 0; j < 12; j++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 1700, (j * Math.PI) / 6, (j * Math.PI) / 6 + 0.2); ctx.fill(); } }
  else { const c = tile(look.pattern), o = (t * 9) % c.width; ctx.translate(-o, -o); ctx.fillStyle = ctx.createPattern(c, "repeat"); ctx.fillRect(0, 0, W + c.width, H + c.height); } ctx.restore();
}
function outline(ctx, shape, grow = 0) {
  const r = R + grow, x = CX - r, y = CY - r; ctx.beginPath();
  if (shape === "circle") ctx.arc(CX, CY, r, 0, 7); else if (shape === "square") ctx.roundRect(x - 22, y + 24, r * 2 + 44, r * 2 - 30, 70 + grow); else if (shape === "band") ctx.rect(-40, y + 24, W + 80, r * 2 - 30);
  else { const top = CY - R + 10 - grow * 1.6, side = CY - R + 300, foot = CY + r - 6; ctx.moveTo(CX, top); ctx.bezierCurveTo(CX + 90, top + 170, CX + r, side - 150, CX + r, side); ctx.lineTo(CX + r, foot - 22); ctx.quadraticCurveTo(CX + r, foot, CX + r - 22, foot); ctx.lineTo(CX - r + 22, foot); ctx.quadraticCurveTo(CX - r, foot, CX - r, foot - 22); ctx.lineTo(CX - r, side); ctx.bezierCurveTo(CX - r, side - 150, CX - 90, top + 170, CX, top); }
}
/** The framed picture, with whatever `inside` draws in it. */
function framed(ctx, look, inside) {
  ctx.fillStyle = "rgba(14,8,34,.5)"; outline(ctx, look.frame, 11); ctx.fill(); ctx.save(); outline(ctx, look.frame); ctx.clip(); inside(); ctx.restore(); ctx.strokeStyle = ACCENTS[look.accent]; ctx.lineWidth = 7; outline(ctx, look.frame); ctx.stroke();
}
/** How the camera moves over a picture. Danial picks one for each scene. */
export const CAMERAS = { push: "slowly closer", pull: "slowly wider, revealing the place", left: "drifts to the left", right: "drifts to the right", rise: "drifts upwards", close: "holds, then moves in on the second half" };
function lens(camera, t, beat) {
  const k = inOut(at(t, 0, 13)), z = { pull: 1.095 - 0.07 * k, left: 1.075, right: 1.075, rise: 1.075, close: 1.025 + 0.085 * inOut(at(t, beat, 0.9)) }[camera] ?? 1.02 + 0.035 * (1 - Math.exp(-t / 6)), side = (k - 0.5) * 42; return [z, camera === "left" ? side : camera === "right" ? -side : 0, camera === "rise" ? side : 0];
}
const picture = (ctx, look, art, t, beat, camera) => { if (!art) return; const [z, x, y] = lens(camera, t, beat); ctx.save(); ctx.translate(CX + x, CY + y); ctx.scale(z, z); paint(ctx, art, t, look.frame === "band" ? 1090 : look.frame === "circle" ? 868 : 936, beat); ctx.restore(); };
function dots(ctx, look, n, t, all) {
  for (let j = 1; j <= 5; j++) { const here = j === n, on = all || j <= n, k = here ? 1 + 0.38 * back(at(t, 0.05, 0.4)) : 1; ctx.save(); ctx.translate(spot(j), 156); ctx.scale(k, k); if (here) { ctx.fillStyle = PAPER; ctx.beginPath(); ctx.arc(0, 0, 34, 0, 7); ctx.fill(); } ctx.fillStyle = on ? ACCENTS[look.accent] : "rgba(8,8,34,.5)"; ctx.beginPath(); ctx.arc(0, 0, here ? 29 : 34, 0, 7); ctx.fill(); text(ctx, String(j), 0, 14, "37px FilmHead", on ? INK : "rgba(255,241,220,.6)"); ctx.restore(); }
}
/** Two lines under the picture. Each pair rises in and gives way to the next. */
function captions(ctx, a, b, t, from, to) {
  if (t < from || t > to + 0.2) return; const up = out(at(t, from, 0.35)), gone = at(t, to, 0.2); ctx.save(); ctx.globalAlpha = up * (1 - gone); ctx.translate(0, (1 - up) * 26 - gone * 14); const s = sized(ctx, a, "FilmSay", 76, 980); text(ctx, a, 540, 1432, `${s}px FilmSay`, PAPER); if (b) { const z = sized(ctx, b, "FilmSub", 46, 940); ctx.globalAlpha *= 0.92; text(ctx, b, 540, 1502, `${z}px FilmSub`, PAPER); } ctx.restore();
}
/** A small label inside the picture, for a year or a second figure. */
function tag(ctx, look, words, t, from, to = 1e9) { if (!words) return; const k = back(at(t, from, 0.36)) * (1 - at(t, to, 0.16)); if (k <= 0) return; ctx.save(); ctx.translate(CX, look.frame === "circle" ? 604 : look.frame === "arch" ? 690 : 580); ctx.scale(k, k); ctx.font = "54px FilmSay"; const w = ctx.measureText(words).width + 56; ctx.fillStyle = ACCENTS[look.accent]; ctx.beginPath(); ctx.roundRect(-w / 2, -44, w, 84, 14); ctx.fill(); text(ctx, words, 0, 17, "54px FilmSay", INK); ctx.restore(); }
/** Counts up to a plain number. Years and words simply stand there. */
function figure(big, k) { const m = big.match(/^(\D*)(\d[\d,]*)(\.\d+)?(\D*)$/); if (!m || k >= 1) return big; const n = Number(m[2].replace(/,/g, "") + (m[3] ?? "")); if (n < 2 || (!m[2].includes(",") && !m[3] && n > 699 && n < 2200)) return big; const v = n * k ** 2.2, d = (m[3] ?? ".").length - 1; return `${m[1]}${v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: m[2].includes(",") })}${m[4]}`; }
/** The figure stands large in cream, with its words small in the accent colour. All of it sits on one line. */
function headline(ctx, look, s, t) {
  const words = [s.before, s.big, s.unit].map((x) => (x ?? "").toUpperCase()), wide = (k) => { ctx.font = `${160 * k}px FilmHead`; const b = ctx.measureText(words[1]).width; ctx.font = `${82 * k}px FilmHead`; const a = words[0] ? ctx.measureText(words[0]).width + 24 * k : 0, c = words[2] ? ctx.measureText(words[2]).width + 24 * k : 0; return [a, b, c]; };
  let k = 1; const full = wide(1).reduce((a, b) => a + b); if (full > 1000) k = 1000 / full; const [a, b, c] = wide(k), x = 540 - (a + b + c) / 2, y = 401 - (1 - k) * 20, colour = ACCENTS[look.accent]; if (words[0]) text(ctx, words[0], x, y, `${82 * k}px FilmHead`, colour, "left"); text(ctx, figure(words[1], at(t, 0.1, 1.9)), x + a + b, y, `${160 * k}px FilmHead`, PAPER, "right"); if (words[2]) text(ctx, words[2], x + a + b + c, y, `${82 * k}px FilmHead`, colour, "right");
}
/** The country's real flag, moving in the wind. */
function flag(ctx, img, t, x, y, w) {
  const h = w * 0.68, n = 60, pole = ctx.createLinearGradient(x - 14, 0, x, 0); pole.addColorStop(0, "#d8cdb4"); pole.addColorStop(1, "#b7aa8c"); ctx.fillStyle = pole; ctx.fillRect(x - 14, y - 26, 13, 900); for (let i = 0; i < n; i++) { const u = i / n, p = u * 6.2 - t * 3.4, dy = Math.sin(p) * 17 * u ** 0.6; ctx.drawImage(img, (img.width * i) / n, 0, img.width / n, img.height, x + u * w, y + dy, w / n + 1, h); const s = Math.cos(p) * 0.2 * Math.min(1, u * 3); ctx.fillStyle = s > 0 ? `rgba(255,255,255,${s * 0.6})` : `rgba(0,0,0,${-s})`; ctx.fillRect(x + u * w, y + dy, w / n + 1, h); }
}
/** The opening and the ending share one design: the title, the presenter waving, and the flag when the topic is a country. */
function cover(ctx, film, s, t, art, talk, end) {
  const { look } = film; dots(ctx, look, 0, t, end); const pop = end ? out(at(t, 0.1, 0.4)) : 1; ctx.save(); ctx.globalAlpha = pop; text(ctx, s.title.toUpperCase(), 540, 323, `${sized(ctx, s.title.toUpperCase(), "FilmHead", 126, 1000)}px FilmHead`, PAPER); text(ctx, s.title2.toUpperCase(), 540, 434, `${sized(ctx, s.title2.toUpperCase(), "FilmHead", 104, 1000)}px FilmHead`, ACCENTS[look.accent]); ctx.restore();
  framed(ctx, look, () => { picture(ctx, look, art, t + 3, 0, s.camera === "close" ? "push" : s.camera); if (film.flag) flag(ctx, film.flag, t, look.frame === "circle" ? 210 : 190, 620, 420); ctx.save(); ctx.translate(706, 1046); host(ctx, t, talk, { shirt: SHIRTS[look.shirt], wave: true }); ctx.restore(); if (art?.front) { ctx.save(); ctx.translate(CX, CY); paint(ctx, art.front, t + 3, 936); ctx.restore(); } });
  captions(ctx, s.cap, s.sub, t, end ? 0.5 : -1, 1e9);
}
function scene(ctx, film, s, t, arts, talk) {
  const { look } = film, last = film.parts.length - 1; backdrop(ctx, look, look.moods[s.i % 6], t); if (!s.i || s.i === last) return cover(ctx, film, s, t, arts[0], talk, s.i > 0);
  dots(ctx, look, s.i, t); headline(ctx, look, s, t); framed(ctx, look, () => { picture(ctx, look, arts[s.i], t, s.beat, s.camera); tag(ctx, look, s.tag, t, 1.1, s.beat); tag(ctx, look, s.tag2, t, s.beat + 0.25); }); badge(ctx, 128, 1222, back(at(t, 0.3, 0.4)), t, talk, SHIRTS[look.shirt], ACCENTS[look.accent]); captions(ctx, s.cap, s.sub, t, 0.4, s.beat); captions(ctx, s.cap2, s.sub2, t, s.beat + 0.12, 1e9);
}
/** One frame. The next scene opens as a circle from the middle of the picture. */
export function drawFilm(ctx, film, time, arts) {
  const ps = film.parts, i = Math.max(0, ps.findLastIndex((s) => s.start <= time)), s = ps[i], t = time - s.start, k = i ? inOut(at(t, 0, 0.55)) : 1, f = Math.floor((time - LEAD) * FPS), talk = film.line ? ((film.loud[f - 1] ?? 0) + (film.loud[f] ?? 0) + (film.loud[f + 1] ?? 0)) / 3 : 0; ctx.textBaseline = "alphabetic";
  if (k < 1) { scene(ctx, film, ps[i - 1], ps[i - 1].len + t, arts, talk); ctx.save(); ctx.beginPath(); ctx.arc(CX, CY, 1180 * k, 0, 7); ctx.clip(); scene(ctx, film, s, t, arts, talk); ctx.restore(); } else scene(ctx, film, s, t, arts, talk);
}
let flags; /** The flag for a two-letter country code, or nothing. */
export async function flagOf(code) { if (!code) return null; flags ??= fetch("flags.json").then((r) => (r.ok ? r.json() : {})).catch(() => { flags = undefined; return {}; }); const svg = (await flags)?.[String(code).toLowerCase()]; return svg ? loadPicture(new Blob([svg], { type: "image/svg+xml" })) : null; }
/** Fills in anything missing from the design of a video, always the same way for the same video. */
export function lookOf(look = {}, seed = 0) { const pick = (all, v, n) => (all.includes(v) ? v : all[(seed + n) % all.length]), names = Object.keys(MOODS), first = names[seed % 6], used = new Set(), moods = [...Array(6).keys()].map((i) => { let m = names.includes(look.moods?.[i]) ? look.moods[i] : i ? names[(seed + i * 5) % names.length] : first; while (used.has(m)) m = names[(names.indexOf(m) + 1) % names.length]; used.add(m); return m; }); return { frame: pick(FRAMES, look.frame, 0), pattern: pick(PATTERNS, look.pattern, 1), accent: pick(Object.keys(ACCENTS), look.accent, 0), shirt: pick(Object.keys(SHIRTS), look.shirt, 2), moods }; }

/* Sound */
function effects(mix, film) {
  const bus = mix.createGain(); bus.gain.value = 0.5; bus.connect(mix.destination); const noise = mix.createBuffer(1, mix.sampleRate, mix.sampleRate), d = noise.getChannelData(0); let seed = 7; for (let i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = seed / 1073741823 - 1; }
  const whoosh = (t) => { const s = mix.createBufferSource(), f = mix.createBiquadFilter(), g = mix.createGain(); s.buffer = noise; f.type = "bandpass"; f.Q.value = 1.1; f.frequency.setValueAtTime(350, t); f.frequency.exponentialRampToValueAtTime(3200, t + 0.32); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32, t + 0.16); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42); s.connect(f).connect(g).connect(bus); s.start(t, 0, 0.45); };
  const tone = (t, a, b, len, loud, type = "sine") => { const o = mix.createOscillator(), g = mix.createGain(); o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + len * 0.5); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(bus); o.start(t); o.stop(t + len + 0.02); };
  for (const s of film.parts) { if (s.i) whoosh(s.start); if (s.big) { tone(s.start + 0.5, 420, 760, 0.14, 0.2); tone(s.start + 1.95, 1046, 1046, 0.5, 0.14, "triangle"); if (s.beat < s.len) tone(s.start + s.beat + 0.1, 520, 940, 0.14, 0.24); } }
}
async function soundtrack(film, track) {
  const music = await decode(await (await fetch(`music/${track}-30.mp4`)).arrayBuffer());
  return level(await mixdown(film.total, film.line ? [{ at: LEAD, end: LEAD + film.line.duration, line: film.line }] : [], (mix, to) => {
    effects(mix, film); const fade = 1, every = music.duration - fade; for (let t = 0, n = 0; t < film.total; t += every, n++) { const s = mix.createBufferSource(), g = mix.createGain(); s.buffer = music; if (n) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + fade); } g.gain.setValueAtTime(1, t + every); g.gain.linearRampToValueAtTime(0, t + music.duration); s.connect(g).connect(to); s.start(t); }
    to.gain.setValueAtTime(1, Math.max(0, film.total - 0.9)); to.gain.linearRampToValueAtTime(0, film.total);
  }));
}
/** Everything the film needs besides its pictures. */
const staged = async ({ scenes, take, speed, look, country }) => Object.assign(direct(scenes, take, speed), { look, flag: await flagOf(country) });
/** The storyboard: every scene drawn by the film itself, each fact with its first and its second caption. */
export async function storyboard({ arts, ...plan }) {
  await loadFont(); const film = await staged(plan), last = film.parts.length - 1, shots = film.parts.flatMap((s, i) => (i && i < last ? [[i, "a", Math.min(s.beat, s.len) - 0.15], [i, "b", s.len - 0.1]] : [[i, "", s.len * 0.7]]));
  const c = document.createElement("canvas"), x = c.getContext("2d", { alpha: false }), w = 300, h = 533, per = 6, bar = 40; c.width = w * per; c.height = (h + bar) * Math.ceil(shots.length / per); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); const one = document.createElement("canvas"), o = one.getContext("2d", { alpha: false }); one.width = W; one.height = H;
  shots.forEach(([i, k, t], n) => { const s = film.parts[i]; drawFilm(o, film, s.start + Math.max(0.6, t), arts); const px = w * (n % per), py = (h + bar) * Math.floor(n / per); x.drawImage(one, px, py + bar, w - 6, h); x.fillStyle = "#111"; x.font = "28px FilmHead"; x.textAlign = "left"; x.textBaseline = "alphabetic"; x.fillText(`Scene ${i}${k}`, px + 6, py + 30); });
  return new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
}
/** Plays the real film with sound on a small canvas. `only` plays one scene. */
export async function preview(canvas, { arts, track, only, ...plan }, onEnd) {
  await loadFont(); const film = await staged(plan), id = canvas.id; let ctx; const onto = (c) => { canvas = c; ctx = c.getContext("2d", { alpha: false }); c.width = W / 2; c.height = H / 2; }; onto(canvas);
  const from = only == null ? 0 : film.parts[only].start, to = only == null ? film.total : from + film.parts[only].len, full = await soundtrack(film, track), cut = new AudioBuffer({ length: Math.max(1, Math.round((to - from) * full.sampleRate)), numberOfChannels: 2, sampleRate: full.sampleRate }); for (const c of [0, 1]) cut.copyToChannel(full.getChannelData(c).subarray(Math.round(from * full.sampleRate), Math.round(from * full.sampleRate) + cut.length), c);
  const heard = await listen(cut); let on = true; const stop = () => { if (!on) return; on = false; heard.stop(); onEnd?.(); }, tick = () => { if (!on) return; const t = heard.now(); if (!canvas.isConnected) { const next = id && document.getElementById(id); if (next) onto(next); } if (!canvas.isConnected || t >= to - from) return stop(); ctx.setTransform(0.5, 0, 0, 0.5, 0, 0); drawFilm(ctx, film, Math.min(from + Math.max(0, t), to - 0.001), arts); requestAnimationFrame(tick); }; tick(); return stop;
}
/** What the narration measures: words a second in each scene, and the longest silence in it. */
function heard(film) {
  const { line, parts } = film; if (!line) return null; const d = line.getChannelData(0), step = Math.round(line.sampleRate / 50), loud = []; for (let i = 0; i + step <= d.length; i += step) { let s = 0; for (let j = i; j < i + step; j += 2) s += d[j] ** 2; loud.push(Math.sqrt(s / (step / 2))); }
  const floor = loud.reduce((a, b) => Math.max(a, b), 0) * 0.04; let run = 0, silence = 0; for (const x of loud.slice(0, loud.findLastIndex((x) => x > floor))) { run = x > floor ? 0 : run + 1; silence = Math.max(silence, run / 50); }
  const words = parts.map((s) => plain(s.say).split(" ").length), rates = parts.map((s, i) => { const a = Math.max(0, Math.round((s.start + s.offset - LEAD) * 50)), b = i < parts.length - 1 ? Math.round((s.start + s.len - LEAD) * 50) : loud.length, n = loud.slice(a, b).filter((x) => x > floor).length / 50; return Math.round((words[i] / Math.max(0.5, n)) * 10) / 10; }); return { silence: Math.round(silence * 100) / 100, rates, words: words.reduce((a, b) => a + b, 0) };
}
/** Makes the finished MP4 and measures it. */
export async function makeFilm({ arts, track, onProgress, signal, ...plan }) {
  if (!(await canMakeVideo())) throw new Problem("This browser cannot make videos. Open the studio in a current Chrome or Edge on a computer."); if (!(await canAddVoice())) throw new Problem("This browser cannot save a voice into a video. Open the studio in Chrome or Edge on Windows or Mac.");
  await loadFont(); const film = await staged(plan), canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H; const ctx = canvas.getContext("2d", { alpha: false }), sound = await soundtrack(film, track);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() }), video = new CanvasSource(canvas, { codec: "avc", bitrate: 2.7e6, keyFrameInterval: 2 }), audio = new AudioBufferSource({ codec: CODEC, bitrate: 160_000 }); output.addVideoTrack(video, { frameRate: FPS }); output.addAudioTrack(audio); await output.start();
  const frames = Math.round(film.total * FPS), cover = Math.min(frames - 1, Math.round(0.5 * FPS)); let thumb;
  try {
    const heard = audio.add(sound).then(() => audio.close()); heard.catch(() => {});
    for (let f = 0; f < frames; f++) {
      if (signal?.aborted) throw Object.assign(new Error("Stopped"), { code: "cancelled" }); drawFilm(ctx, film, f / FPS, arts); await video.add(f / FPS, 1 / FPS);
      if (f === cover) { const c = document.createElement("canvas"); c.width = 540; c.height = 960; c.getContext("2d").drawImage(canvas, 0, 0, 540, 960); thumb = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.86)); }
      if (f % 6 === 0) { onProgress?.(f / frames); await breathe(); }
    }
    video.close(); await heard; await output.finalize();
  } catch (e) { if (output.state !== "finalized") await output.cancel().catch(() => {}); throw e; }
  const blob = new Blob([output.target.buffer], { type: "video/mp4" }); return { blob, thumb, starts: film.parts.map((s) => s.start), sound: { ...loudness(sound), ...heard(film) }, ...(await inspect(blob, film.total)) };
}

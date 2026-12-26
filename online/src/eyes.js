// How the staff really watch a video: the finished file is opened, its pictures are taken at known times, its sound is measured and its speech is written down. What fails is listed, never guessed.
import { ALL_FORMATS, BlobSource, CanvasSink, Input } from "mediabunny";
import { list, put, store } from "./core.js";
import { breathe } from "./studio.js";
import { decode, loudness } from "./voice.js";

export const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
export const fileOf = (v) => v.url ?? (v.asset ? `/_blob/${v.asset}` : "");
const GAP = 0.5, WIDTH = 270, open = new Map();

let worker, count = 0; const waiting = new Map();
const listenTo = (sound, onShare) => new Promise((yes, no) => {
  worker ??= (() => { const w = new Worker(new URL("ear.js", document.baseURI), { type: "module" }); w.onerror = () => { for (const x of waiting.values()) x.no(new Error("the listener stopped")); waiting.clear(); w.terminate(); worker = null; }; w.onmessage = ({ data }) => { const x = waiting.get(data.n); if (data.share != null) return x?.share(data.share); waiting.delete(data.n); data.error ? x?.no(new Error(data.error)) : x?.yes(data.lines); }; return w; })();
  const n = ++count; waiting.set(n, { yes, no, share: onShare }); worker.postMessage({ n, sound }, [sound.buffer]);
});
const resample = async (b, rate, channels) => { const mix = new OfflineAudioContext(channels, Math.ceil(b.duration * rate), rate), s = mix.createBufferSource(); s.buffer = b; s.connect(mix.destination); s.start(); return mix.startRendering(); };
/** The voice's middle pitch, and how much it moves, in semitones. A flat reading moves little. */
export function melody(d, rate = 16000) {
  const notes = [], size = 640; for (let i = 0; i + size + 200 < d.length; i += 1600) { let e = 0; for (let j = 0; j < size; j++) e += d[i + j] ** 2; if (e / size < 0.0012) continue; let top = 0, lag = 0; for (let k = 40; k <= 130; k++) { let s = 0, q = 0; for (let j = 0; j < size; j += 2) { s += d[i + j] * d[i + j + k]; q += d[i + j + k] ** 2; } const c = s / Math.sqrt((e / 2) * q || 1); if (c > top) { top = c; lag = k; } } if (top > 0.72) notes.push(rate / lag); }
  if (notes.length < 20) return null; notes.sort((a, b) => a - b); const at = (p) => notes[Math.floor(p * (notes.length - 1))]; return { pitch: Math.round(at(0.5)), moves: Math.round(12 * Math.log2(at(0.9) / at(0.1)) * 10) / 10 };
}
/** Small copies of the picture every half second, and the moments the scene changes. */
async function look(blob, onStep, signal) {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) }), track = await input.getPrimaryVideoTrack(); if (!track || !(await track.canDecode())) throw new Error("this browser cannot open its pictures"); const duration = await input.computeDuration(), first = await track.getFirstTimestamp(), times = [...Array(Math.max(1, Math.floor((duration - 0.1) / GAP))).keys()].map((i) => first + 0.25 + i * GAP);
  const sink = new CanvasSink(track, { width: WIDTH, height: Math.round((WIDTH * track.displayHeight) / track.displayWidth), fit: "fill", poolSize: 0 }), frames = [], tiny = document.createElement("canvas"), x = tiny.getContext("2d", { willReadFrequently: true }); tiny.width = 27; tiny.height = 48; let was, n = 0; const jumps = [];
  for await (const f of sink.canvasesAtTimestamps(times)) { if (signal?.aborted) throw { code: "cancelled" }; const t = times[n++]; if (!f) continue; x.drawImage(f.canvas, 0, 0, 27, 48); const d = x.getImageData(0, 0, 27, 48).data; let s = 0; if (was) for (let i = 0; i < d.length; i += 4) s += Math.abs(d[i] - was[i]) + Math.abs(d[i + 1] - was[i + 1]) + Math.abs(d[i + 2] - was[i + 2]); was = d; frames.push({ t, canvas: f.canvas }); jumps.push(s / (27 * 48 * 3)); if (n % 6 === 0) { onStep(t, duration); await breathe(); } }
  if (!frames.length) throw new Error("no picture could be read from it"); const cuts = []; jumps.forEach((j, i) => { if (j > 13 && j >= Math.max(...jumps.slice(Math.max(0, i - 3), i + 4))) if (!cuts.length || frames[i].t - cuts.at(-1) > 2) cuts.push(Math.round((frames[i].t - GAP / 2) * 10) / 10); }); const quiet = jumps.slice(1).filter((j) => j < 0.35).length / Math.max(1, jumps.length - 1);
  return { frames, cuts, duration: Math.round(duration * 10) / 10, width: track.displayWidth, height: track.displayHeight, frozen: Math.round(quiet * 100) };
}
/** Opens the real file of a video. The pictures stay in memory, and what was measured and heard is kept for next time. */
const looking = new Map();
/** Colleagues who open the same file at the same time share one look at it. */
export async function inspect(v, how = {}) {
  const key = `${v.id} ${fileOf(v)}`, busy = looking.get(key);
  if (busy) { busy.told.add(how.onStep); try { return await busy.run; } catch (e) { if (e?.code !== "cancelled" || how.signal?.aborted) throw e; return inspect(v, how); } }
  const told = new Set([how.onStep]), run = inspectFile(v, { ...how, onStep: (t) => told.forEach((f) => f?.(t)) }).finally(() => looking.delete(key)); looking.set(key, { run, told }); return run;
}
async function inspectFile(v, { onStep, signal }) {
  const key = fileOf(v); if (!key) return { title: v.title, key, frames: [], lines: [], cuts: [], missing: ["there is no finished video file yet"] };
  const had = open.get(v.id); if (had?.key === key) return had; const old = await (await store)?.doc(`art/seen-${v.id}`).get().catch(() => null), kept = old?.exists && old.data().key === key ? old.data() : null, m = { title: v.title, key, frames: [], lines: [], cuts: [], missing: [], at: Date.now() };
  onStep("opening the file"); let blob; try { const r = await fetch(key); if (!r.ok) throw 0; blob = await r.blob(); } catch { m.missing.push("the video file could not be opened, so nothing in it was seen or heard"); return m; }
  try { Object.assign(m, await look(blob, (t, all) => onStep(`watching, ${clock(t)} of ${clock(all)}`), signal)); } catch (e) { if (e?.code) throw e; m.missing.push(`the pictures: ${e?.message || "they could not be read"}`); }
  if (kept) Object.assign(m, { lines: kept.lines, sound: kept.sound, duration: m.duration ?? kept.duration }); else {
    let sound; try { onStep("measuring the sound"); sound = await decode(await blob.arrayBuffer()); m.sound = loudness(await resample(sound, 48000, 2)); m.duration ??= Math.round(sound.duration * 10) / 10; } catch { m.missing.push("the sound: this browser could not open it"); }
    if (sound) try { const d = (await resample(sound, 16000, 1)).getChannelData(0).slice(); Object.assign(m.sound, melody(d)); onStep("listening to the narration"); m.lines = await Promise.race([listenTo(d, (x) => onStep(`listening to the narration, ${Math.round(x * 100)}%`)), new Promise((_, no) => signal?.addEventListener("abort", () => no({ code: "cancelled" }), { once: true }))]); if (!m.lines.length) m.missing.push("the narration: no speech was recognised"); } catch (e) { if (e?.code) throw e; m.missing.push("the narration: it could not be written down here"); }
    if (m.sound && m.lines.length) await put("art", { id: `seen-${v.id}`, key, lines: m.lines, sound: m.sound, duration: m.duration, at: m.at }).catch(() => {});
  }
  open.set(v.id, m); for (const k of [...open.keys()].slice(0, -6)) open.delete(k); return m;
}
/** What was heard in a file the last time someone watched it. */
export async function heardBefore(v) { const d = open.get(v.id) ?? (await (await store)?.doc(`art/seen-${v.id}`).get().then((x) => (x.exists ? x.data() : null)).catch(() => null)); return d?.key === fileOf(v) && d.lines.length ? d.lines.map((l) => `[${clock(l.from)}] ${l.text}`).join("\n") : ""; }
/** The frames nearest to these moments, on one sheet with the time under each. */
export function sheet(m, times, columns) {
  const pick = times.map((t) => m.frames.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a))), h = pick[0].canvas.height, c = document.createElement("canvas"), x = c.getContext("2d"), foot = 34; c.width = columns * (WIDTH + 6); c.height = Math.ceil(pick.length / columns) * (h + foot); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.font = "600 26px sans-serif"; x.textAlign = "center"; x.fillStyle = "#111";
  pick.forEach((f, i) => { const a = (i % columns) * (WIDTH + 6), b = Math.floor(i / columns) * (h + foot); x.drawImage(f.canvas, a, b); x.fillText(clock(f.t), a + WIDTH / 2, b + h + 26); }); return new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
}
/** Sheets of ten frames each, spread evenly over the video. */
export const sheets = (m, n) => Promise.all([...Array(n).keys()].map((k) => sheet(m, [...Array(10).keys()].map((i) => ((k * 10 + i + 0.5) / (n * 10)) * m.duration), 5)));
const lengthsOf = (m) => [0, ...m.cuts].map((c, i, all) => Math.round(((all[i + 1] ?? m.duration) - c) * 10) / 10);
/** What was measured, in words the staff can use. */
export function report(m) {
  const gaps = m.lines.slice(1).map((l, i) => [l.from - m.lines[i].to, m.lines[i].to]).sort((a, b) => b[0] - a[0])[0], words = m.lines.reduce((n, l) => n + l.text.split(/\s+/).length, 0), near = m.cuts.map((c) => Math.min(...m.lines.map((l) => Math.abs(l.from - c)))).filter(Number.isFinite);
  return `File opened: ${m.width ? `${m.width} by ${m.height}, ` : ""}${m.duration ?? "?"} seconds.${m.frames.length ? ` ${m.frames.length} frames looked at. The picture changes completely at ${m.cuts.map((c) => `${clock(c)}`).join(", ") || "no point"}, so scenes last ${lengthsOf(m).join(", ")} seconds. In ${m.frozen}% of the half seconds nothing moves.` : ""}
${m.sound ? `Sound: ${m.sound.lufs} LUFS, highest peak ${m.sound.peak} dB.${m.sound.pitch ? ` Voice around ${m.sound.pitch} Hz, moving over ${m.sound.moves} semitones.` : ""}${m.lines.length ? ` About ${Math.round((words / m.duration) * 60)} words a minute.${gaps ? ` Longest gap between sentences ${gaps[0].toFixed(1)} seconds, at ${clock(gaps[1])}.` : ""}${near.length ? ` A sentence starts within ${Math.max(...near).toFixed(1)} seconds of every scene change.` : ""}` : ""}` : ""}
${m.lines.length ? `What the narrator says, written down by speech recognition from the real sound. It misspells names, so a strange name is no proof of a wrong pronunciation:\n${m.lines.map((l) => `[${clock(l.from)}] ${l.text}`).join("\n")}` : ""}
${m.missing.length ? `COULD NOT BE INSPECTED: ${m.missing.join("; ")}.` : "Pictures and sound were both inspected."}`;
}
const NUMBERS = "zero one two three four five six seven eight nine ten".split(" "), tokens = (t) => String(t).toLowerCase().normalize("NFKD").replace(/[^a-z0-9\s]/g, "").split(/\s+/).filter(Boolean).map((w) => (NUMBERS.includes(w) ? String(NUMBERS.indexOf(w)) : w));
/** How much of a written text was understood by the listener, and the longer words that were not. */
export function understood(m, text) { const heard = new Map(); for (const w of tokens(m.lines.map((l) => l.text).join(" "))) heard.set(w, (heard.get(w) ?? 0) + 1); const all = tokens(text), lost = all.filter((w) => { const n = heard.get(w) ?? 0; if (n) heard.set(w, n - 1); return !n; }); return { share: Math.round((1 - lost.length / Math.max(1, all.length)) * 100), lost: [...new Set(lost.filter((w) => w.length > 3))].slice(0, 12) }; }
export const forgetSeen = (id) => open.delete(id);

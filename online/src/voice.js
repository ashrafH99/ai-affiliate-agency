// Narration: one recording for the whole video, mixed over the music in this browser.
import { ALL_FORMATS, AudioBufferSource, BufferSource, BufferTarget, EncodedPacketSink, EncodedVideoPacketSource, Input, Mp4OutputFormat, Output, canEncodeAudio } from "mediabunny";
import { Problem } from "./core.js";
import { inspect, timing } from "./studio.js";

export const CODEC = "aac";
const RATE = 48000, LEAD = 0.15, GAP = 0.08;
export const canAddVoice = () => canEncodeAudio(CODEC, { numberOfChannels: 2, sampleRate: RATE, bitrate: 160_000 }).catch(() => false);
/** How long each scene is on screen. */
export const lengths = (v) => v.cuts ?? timing(v.script.scenes).each;

let speaker; const player = () => (speaker ??= new AudioContext());
export const decode = (bytes) => player().decodeAudioData(bytes);
/** Turns a recording into one clean narration: silence cut from both ends and an even volume. */
export async function readLine(blob, longest) {
  if (blob.size > 60e6) throw new Problem("That recording is larger than 60 MB.");
  let raw; try { raw = await player().decodeAudioData(await blob.arrayBuffer()); } catch { throw new Problem("That recording could not be read. Try recording again, or use an MP3, M4A or WAV file."); }
  const n = raw.length, mono = new Float32Array(n);
  for (let c = 0; c < raw.numberOfChannels; c++) { const d = raw.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / raw.numberOfChannels; }
  return clean(mono, raw.sampleRate, longest);
}
export function clean(mono, rate, longest) {
  const n = mono.length, step = Math.round(rate / 50), loud = [];
  for (let i = 0; i + step <= n; i += step) { let s = 0; for (let j = i; j < i + step; j++) s += mono[j] ** 2; loud.push(Math.sqrt(s / step)); }
  const top = loud.reduce((a, b) => Math.max(a, b), 0), floor = Math.max(0.004, top * 0.06), first = loud.findIndex((x) => x > floor), last = loud.findLastIndex((x) => x > floor);
  if (top < 0.01 || last - first < 8) throw new Problem("No voice was heard. Check the microphone and speak a little closer.");
  const from = Math.max(0, (first - 4) * step), to = Math.min(n, (last + 7) * step), seconds = (to - from) / rate;
  if (seconds > longest) throw new Problem(`That narration is ${Math.round(seconds)} seconds long and can be up to ${Math.round(longest)}. Make it shorter, or read it a little faster.`);
  const spoken = loud.slice(first, last + 1).filter((x) => x > floor), level = Math.sqrt(spoken.reduce((a, x) => a + x * x, 0) / spoken.length); let peak = 0;
  for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(mono[i]));
  const gain = Math.min(0.13 / level, 0.95 / peak), line = new AudioBuffer({ length: to - from, numberOfChannels: 1, sampleRate: rate }), out = line.getChannelData(0), fade = Math.round(rate * 0.01);
  for (let i = 0; i < out.length; i++) out[i] = mono[from + i] * gain * Math.min(1, i / fade, (out.length - i) / fade);
  line.cut = from / rate; return line;
}
/** Where each line starts inside one narration, in seconds. It looks for pauses and expects longer text to take longer to say. It always finds a place, even without a pause. */
export function marksOf(d, rate, sizes) {
  const N = sizes.length, step = Math.round(rate / 50), loud = []; if (N < 2) return [0];
  for (let i = 0; i + step <= d.length; i += step) { let s = 0; for (let j = i; j < i + step; j++) s += d[j] ** 2; loud.push(Math.sqrt(s / step)); }
  const floor = Math.max(0.002, loud.reduce((a, b) => Math.max(a, b), 0) * 0.05), first = Math.max(0, loud.findIndex((x) => x > floor)), last = Math.max(first + N, loud.findLastIndex((x) => x > floor)), gaps = [], all = sizes.reduce((a, b) => a + b, 0);
  for (let i = first; i <= last; i++) if (loud[i] <= floor) { let j = i; while (loud[j] <= floor) j++; if (j - i >= 4) gaps.push({ at: (i + j) / 2, on: j, len: j - i }); i = j; }
  let sum = 0; const guess = sizes.slice(0, -1).map((x) => { sum += x; const at = first + ((last + 1 - first) * sum) / all; return { at, on: at, len: 0 }; }), typical = [...gaps].sort((a, b) => b.len - a.len)[N - 2]?.len || 8;
  const spots = [{ at: first, on: first, len: 0 }, ...[...gaps, ...guess].sort((a, b) => a.at - b.at), { at: last + 1, len: 0 }], unit = (last + 1 - first) / all, M = spots.length, best = Array.from({ length: N + 1 }, () => Array(M).fill(Infinity)), from = Array.from({ length: N + 1 }, () => Array(M).fill(0)); best[0][0] = 0;
  for (let k = 1; k <= N; k++) for (let m = k; m < M; m++) for (let q = k - 1; q < m; q++) { const len = spots[m].at - spots[q].at; if (len <= 0) continue; const cost = best[k - 1][q] + ((len / unit / sizes[k - 1] - 1) ** 2) * 2 + (m < M - 1 ? (spots[m].len ? Math.max(0, 1 - spots[m].len / typical) : 1.5) : 0); if (cost < best[k][m]) { best[k][m] = cost; from[k][m] = q; } }
  const cuts = [M - 1]; for (let k = N; k > 0; k--) cuts.unshift(from[k][cuts[0]]); return cuts.slice(0, N).map((c, i) => (i ? (spots[c].on * step) / rate : 0));
}
/** The CEO's own recording of the whole narration, for these lines. */
export async function ownTake(blob, says) { const line = await readLine(blob, 150); return { line, marks: marksOf(line.getChannelData(0), line.sampleRate, says.map((t) => t.length)), says }; }
/** The samples between two moments, without the silence at the end. */
export function between(line, from, to) { const r = line.sampleRate, d = line.getChannelData(0); let a = Math.round(from * r), b = Math.min(d.length, Math.round(to * r)); while (b > a + r / 10 && Math.abs(d[b - 1]) < 0.004) b--; return d.subarray(a, Math.max(a + 1, b)); }
/** Changes the pace without changing the pitch, by laying short overlapping pieces closer together or further apart. */
function stretch(d, pace, rate) {
  if (Math.abs(pace - 1) < 0.005) return d; const size = Math.round(rate * 0.04), hop = size >> 1, seek = Math.round(rate * 0.01), out = new Float32Array(Math.ceil(d.length / pace) + size); let prev = 0;
  for (let n = 0; n * hop < out.length - size; n++) {
    let pos = Math.round(n * hop * pace); if (n) { const want = prev + hop; let top = -Infinity, pick = pos; for (let c = Math.max(0, pos - seek); c <= pos + seek; c += 3) { let s = 0; for (let j = 0; j < hop; j += 4) s += (d[c + j] ?? 0) * (d[want + j] ?? 0); if (s > top) { top = s; pick = c; } } pos = pick; }
    for (let j = 0; j < size; j++) out[n * hop + j] += (d[pos + j] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * j) / size)); prev = pos;
  } return out.slice(0, Math.round(d.length / pace));
}
/** The narrator's chosen speed, and tone in semitones. The recording itself is never changed. */
export function shape(line, speed = 1, tone = 0) {
  if (speed === 1 && !tone) return line; const rate = line.sampleRate, d = line.getChannelData(0), k = 2 ** (tone / 12); let x = d;
  if (tone) { x = new Float32Array(Math.floor(d.length / k)); for (let i = 0; i < x.length; i++) { const p = i * k, a = Math.floor(p); x[i] = d[a] + ((d[a + 1] ?? d[a]) - d[a]) * (p - a); } }
  const y = stretch(x, speed / k, rate), b = new AudioBuffer({ length: y.length, numberOfChannels: 1, sampleRate: rate }); b.copyToChannel(y, 0); return b;
}
/** A line as a small compressed file in text form, about 8 KB a second. */
export async function packLine(line) {
  if (!(await canAddVoice())) throw new Problem("This browser cannot save a voice. Open the dashboard in Chrome or Edge on Windows or Mac.");
  const mix = new OfflineAudioContext(1, Math.ceil(line.duration * RATE), RATE), s = mix.createBufferSource(); s.buffer = line; s.connect(mix.destination); s.start();
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() }), a = new AudioBufferSource({ codec: CODEC, bitrate: 64_000 }); out.addAudioTrack(a); await out.start(); await a.add(await mix.startRendering()); await out.finalize();
  let t = ""; const b = new Uint8Array(out.target.buffer); for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(t);
}
export async function unpackLine(text) { const t = atob(text), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); const raw = await player().decodeAudioData(b.buffer); if (raw.numberOfChannels === 1) return raw; const x = new AudioBuffer({ length: raw.length, numberOfChannels: 1, sampleRate: raw.sampleRate }); x.copyToChannel(raw.getChannelData(0), 0); return x; }
/** Plays a finished mix. `now` tells the picture where the sound is. */
export async function listen(sound) { const a = player(); await a.resume(); const s = a.createBufferSource(), t0 = a.currentTime + 0.05; s.buffer = sound; s.connect(a.destination); s.start(t0); return { now: () => a.currentTime - t0, stop: () => { try { s.stop(); } catch { /* already over */ } } }; }

/** Records until stopped, or until `limit` seconds. */
export async function record(limit, onEnd) {
  let stream; try { if (!navigator.mediaDevices?.getUserMedia) throw 0; stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { throw new Problem(e?.name === "NotFoundError" ? "No microphone was found. You can use an audio file instead." : "The microphone is not available here. Allow it if you were asked, or use an audio file instead."); }
  const parts = [], rec = new MediaRecorder(stream), timer = setTimeout(() => rec.state === "recording" && rec.stop(), limit * 1000);
  rec.ondataavailable = (e) => parts.push(e.data);
  rec.onstop = () => { clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()); onEnd(new Blob(parts, { type: rec.mimeType })); };
  rec.start(); return { stop: () => rec.state === "recording" && rec.stop() };
}

/** Lays one narration over a video whose scenes already have fixed lengths. It waits where the picture needs it, and reads up to a quarter faster if it is too long. */
export function schedule(v, take) {
  const scenes = lengths(v), total = scenes.reduce((a, b) => a + b, 0), pieces = scenes.map((_, i) => { const d = between(take.line, take.marks[i], take.marks[i + 1] ?? take.line.duration), b = new AudioBuffer({ length: d.length, numberOfChannels: 1, sampleRate: take.line.sampleRate }); b.copyToChannel(d, 0); return b; });
  for (const speed of [1, 1.06, 1.12, 1.18, 1.25]) { let scene = 0, free = 0; const out = scenes.map((len, i) => { const line = shape(pieces[i], speed), at = Math.max(scene + LEAD, free), end = at + line.duration; free = end + GAP; scene += len; return { at, end, line }; }); if (out.at(-1).end <= total - 0.1) return out; }
  throw new Problem(`This narration is too long for a ${Math.round(total)} second video. Read it faster, or say less.`);
}
/** Mixes spoken lines over music. `music` connects its own sound to the node it is given; that sound drops while someone speaks. */
export async function mixdown(duration, said, music) {
  const mix = new OfflineAudioContext(2, Math.round(duration * RATE), RATE), low = mix.createGain(), bed = mix.createGain(), press = mix.createDynamicsCompressor();
  bed.connect(low).connect(mix.destination); press.connect(mix.destination); music(mix, bed); low.gain.setValueAtTime(0.8, 0);
  said.forEach(({ at, end, line }, i) => {
    if (!i || at - said[i - 1].end > 0.5) { low.gain.setValueAtTime(0.8, Math.max(0, at - 0.15)); low.gain.linearRampToValueAtTime(0.22, at + 0.05); }
    if (!said[i + 1] || said[i + 1].at - end > 0.5) { low.gain.setValueAtTime(0.22, end); low.gain.linearRampToValueAtTime(0.8, end + 0.3); }
    const s = mix.createBufferSource(); s.buffer = line; s.connect(press); s.start(at);
  });
  return mix.startRendering();
}
/** Adds the narration to a finished video. The picture is copied untouched. */
export async function addVoice(blob, v, take) {
  if (!(await canAddVoice())) throw new Problem("This browser cannot save a voice into a video. Open the dashboard in Chrome or Edge on Windows or Mac.");
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(await blob.arrayBuffer()) }), picture = await input.getPrimaryVideoTrack(), duration = await input.computeDuration(), own = await decode(await blob.arrayBuffer());
  const sound = await mixdown(duration, schedule(v, take), (mix, to) => { const s = mix.createBufferSource(); s.buffer = own; s.connect(to); s.start(); }), output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const video = new EncodedVideoPacketSource("avc"), audio = new AudioBufferSource({ codec: CODEC, bitrate: 160_000 }), decoderConfig = await picture.getDecoderConfig();
  output.addVideoTrack(video, { frameRate: 30 }); output.addAudioTrack(audio); await output.start();
  try {
    await Promise.all([(async () => { let first = true; for await (const p of new EncodedPacketSink(picture).packets()) { await video.add(p, first ? { decoderConfig } : undefined); first = false; } video.close(); })(), audio.add(sound).then(() => audio.close())]);
    await output.finalize();
  } catch (e) { if (output.state !== "finalized") await output.cancel().catch(() => {}); throw e; }
  const file = new Blob([output.target.buffer], { type: "video/mp4" }); return { blob: file, ...(await inspect(file, duration)) };
}

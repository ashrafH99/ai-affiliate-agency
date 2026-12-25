// The CEO's own voice on a finished video. Lines are recorded one by one and mixed over the music in this browser.
import { ALL_FORMATS, AudioBufferSource, BufferSource, BufferTarget, EncodedPacketSink, EncodedVideoPacketSource, Input, Mp4OutputFormat, Output, canEncodeAudio } from "mediabunny";
import { Problem } from "./core.js";
import { inspect, timing } from "./studio.js";

const CODEC = "aac", RATE = 48000, LEAD = 0.15, GAP = 0.08;
export const canAddVoice = () => canEncodeAudio(CODEC, { numberOfChannels: 2, sampleRate: RATE, bitrate: 160_000 }).catch(() => false);
/** How long each scene is on screen. */
export const lengths = (v) => v.cuts ?? timing(v.script.scenes).each;
/** The longest a line may be. It may run slightly into the next scene. */
export const room = (v, i) => { const all = lengths(v); return all[i] - LEAD + (i < all.length - 1 ? 0.4 : -0.1); };

let speaker; const player = () => (speaker ??= new AudioContext());
/** Turns a recording into one clean line: silence cut from both ends and an even volume. */
export async function readLine(blob, longest) {
  if (blob.size > 20e6) throw new Problem("That recording is larger than 20 MB.");
  let raw; try { raw = await player().decodeAudioData(await blob.arrayBuffer()); } catch { throw new Problem("That recording could not be read. Try recording again, or use an MP3, M4A or WAV file."); }
  const n = raw.length, mono = new Float32Array(n);
  for (let c = 0; c < raw.numberOfChannels; c++) { const d = raw.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / raw.numberOfChannels; }
  const step = Math.round(raw.sampleRate / 50), loud = [];
  for (let i = 0; i + step <= n; i += step) { let s = 0; for (let j = i; j < i + step; j++) s += mono[j] ** 2; loud.push(Math.sqrt(s / step)); }
  const top = loud.reduce((a, b) => Math.max(a, b), 0), floor = Math.max(0.004, top * 0.06), first = loud.findIndex((x) => x > floor), last = loud.findLastIndex((x) => x > floor);
  if (top < 0.01 || last - first < 8) throw new Problem("No voice was heard. Check the microphone and speak a little closer.");
  const from = Math.max(0, (first - 4) * step), to = Math.min(n, (last + 7) * step), seconds = (to - from) / raw.sampleRate;
  if (seconds > longest) throw new Problem(`That took ${seconds.toFixed(1)} seconds and this scene has room for ${longest.toFixed(1)}. Read it a little faster.`);
  const spoken = loud.slice(first, last + 1).filter((x) => x > floor), level = Math.sqrt(spoken.reduce((a, x) => a + x * x, 0) / spoken.length); let peak = 0;
  for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(mono[i]));
  const gain = Math.min(0.13 / level, 0.95 / peak), line = new AudioBuffer({ length: to - from, numberOfChannels: 1, sampleRate: raw.sampleRate }), out = line.getChannelData(0), fade = Math.round(raw.sampleRate * 0.01);
  for (let i = 0; i < out.length; i++) out[i] = mono[from + i] * gain * Math.min(1, i / fade, (out.length - i) / fade);
  return line;
}
export async function play(line) { const a = player(); await a.resume(); const s = a.createBufferSource(); s.buffer = line; s.connect(a.destination); s.start(); }

/** Records until stopped, or until `limit` seconds. */
export async function record(limit, onEnd) {
  let stream; try { if (!navigator.mediaDevices?.getUserMedia) throw 0; stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { throw new Problem(e?.name === "NotFoundError" ? "No microphone was found. You can use an audio file instead." : "The microphone is not available here. Allow it if you were asked, or use an audio file instead."); }
  const parts = [], rec = new MediaRecorder(stream), timer = setTimeout(() => rec.state === "recording" && rec.stop(), limit * 1000);
  rec.ondataavailable = (e) => parts.push(e.data);
  rec.onstop = () => { clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()); onEnd(new Blob(parts, { type: rec.mimeType })); };
  rec.start(); return { stop: () => rec.state === "recording" && rec.stop() };
}

/** Where each line starts. A line never talks over the one before it. */
export function schedule(v, lines) {
  let scene = 0, free = 0; const out = [];
  lengths(v).forEach((len, i) => { const l = lines[i]; if (l) { const at = Math.max(scene + LEAD, free); out.push({ at, end: at + l.duration, line: l }); free = at + l.duration + GAP; } scene += len; });
  return out;
}
/** Mixes the lines over the video's own music. The picture is copied untouched. */
export async function addVoice(blob, v, lines) {
  if (!(await canAddVoice())) throw new Problem("This browser cannot save a voice into a video. Open the dashboard in Chrome or Edge on Windows or Mac.");
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(await blob.arrayBuffer()) }), picture = await input.getPrimaryVideoTrack(), duration = await input.computeDuration();
  const music = await player().decodeAudioData(await blob.arrayBuffer()), mix = new OfflineAudioContext(2, Math.round(duration * RATE), RATE), bed = mix.createBufferSource(), low = mix.createGain(), press = mix.createDynamicsCompressor();
  bed.buffer = music; bed.connect(low).connect(mix.destination); bed.start(); press.connect(mix.destination);
  const said = schedule(v, lines); low.gain.setValueAtTime(0.8, 0);
  said.forEach(({ at, end, line }, i) => {
    if (!i || at - said[i - 1].end > 0.5) { low.gain.setValueAtTime(0.8, Math.max(0, at - 0.15)); low.gain.linearRampToValueAtTime(0.22, at + 0.05); }
    if (!said[i + 1] || said[i + 1].at - end > 0.5) { low.gain.setValueAtTime(0.22, end); low.gain.linearRampToValueAtTime(0.8, end + 0.3); }
    const s = mix.createBufferSource(); s.buffer = line; s.connect(press); s.start(at);
  });
  const sound = await mix.startRendering(), output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const video = new EncodedVideoPacketSource("avc"), audio = new AudioBufferSource({ codec: CODEC, bitrate: 160_000 }), decoderConfig = await picture.getDecoderConfig();
  output.addVideoTrack(video, { frameRate: 30 }); output.addAudioTrack(audio); await output.start();
  try {
    await Promise.all([(async () => { let first = true; for await (const p of new EncodedPacketSink(picture).packets()) { await video.add(p, first ? { decoderConfig } : undefined); first = false; } video.close(); })(), audio.add(sound).then(() => audio.close())]);
    await output.finalize();
  } catch (e) { if (output.state !== "finalized") await output.cancel().catch(() => {}); throw e; }
  const file = new Blob([output.target.buffer], { type: "video/mp4" }); return { blob: file, ...(await inspect(file, duration)) };
}

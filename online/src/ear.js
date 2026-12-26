// Runs beside the page as a worker: writes down what is really said in a video, with times, using OpenAI's Whisper (tiny, English). Nothing leaves this browser.
import * as ort from "onnxruntime-web/wasm";

const RATE = 16000, SIZE = 400, HOP = 160, FRAMES = 3000, MELS = 80, BINS = 201, START = 50257, END = 50256, PLAIN = 50362, TIME = 50363, at = (path) => new URL(path, self.location.href);
const bytes = async (path) => { const r = await fetch(at(path)); if (!r.ok) throw new Error(`${path}: ${r.status}`); return new Uint8Array(await r.arrayBuffer()); };
let kept; const load = () => (kept ??= (async () => {
  ort.env.wasm.numThreads = 1; ort.env.logLevel = "error"; ort.env.wasm.wasmBinary = await bytes("voices/engine.wasm"); const open = async (n) => ort.InferenceSession.create(await bytes(`ear/${n}.onnx`), { executionProviders: ["wasm"], logSeverityLevel: 3 });
  const [encoder, decoder, vocab] = [await open("encoder"), await open("decoder"), JSON.parse(new TextDecoder().decode(await bytes("ear/vocab.json")))], words = []; for (const [w, i] of Object.entries(vocab)) words[i] = w; return { encoder, decoder, words };
})().catch((e) => { kept = undefined; throw e; }));

/* The sound as Whisper expects it: a log mel spectrogram of 30 seconds. */
const hz = (m) => (m < 15 ? (m * 200) / 3 : 1000 * Math.exp(((m - 15) * Math.log(6.4)) / 27)), top = 15 + (Math.log(8) * 27) / Math.log(6.4);
let tables; const table = () => (tables ??= (() => {
  const cos = new Float32Array(BINS * SIZE), sin = new Float32Array(BINS * SIZE), mel = []; for (let k = 0; k < BINS; k++) for (let n = 0; n < SIZE; n++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / SIZE), a = (2 * Math.PI * ((k * n) % SIZE)) / SIZE; cos[k * SIZE + n] = w * Math.cos(a); sin[k * SIZE + n] = w * Math.sin(a); }
  for (let m = 0; m < MELS; m++) { const [a, b, c] = [0, 1, 2].map((i) => hz(((m + i) * top) / (MELS + 1))), row = []; for (let k = 0; k < BINS; k++) { const f = (k * RATE) / SIZE, w = Math.max(0, Math.min((f - a) / (b - a), (c - f) / (c - b))); if (w > 0) row.push([k, (w * 2) / (c - a)]); } mel.push(row); } return { cos, sin, mel };
})());
function picture(sound) {
  const { cos, sin, mel } = table(), out = new Float32Array(MELS * FRAMES).fill(-10), n = sound.length, frame = new Float32Array(SIZE), power = new Float32Array(BINS); let peak = -10;
  for (let t = 0; t < FRAMES; t++) {
    let any = false; for (let i = 0; i < SIZE; i++) { const p = Math.abs(t * HOP - SIZE / 2 + i); frame[i] = p < n ? sound[p] : 0; if (frame[i]) any = true; } if (!any) continue;
    for (let k = 0; k < BINS; k++) { let a = 0, b = 0; const o = k * SIZE; for (let i = 0; i < SIZE; i++) { a += frame[i] * cos[o + i]; b += frame[i] * sin[o + i]; } power[k] = a * a + b * b; }
    for (let m = 0; m < MELS; m++) { let s = 0; for (const [k, w] of mel[m]) s += power[k] * w; const v = Math.log10(Math.max(s, 1e-10)); out[m * FRAMES + t] = v; if (v > peak) peak = v; }
  }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], peak - 8) + 4) / 4; return out;
}
/** The next token. Times come in pairs and never go back, as in Whisper's own rules. */
function choose(row, said) {
  const last = said.at(-1) >= TIME, before = said.length < 2 || said.at(-2) >= TIME, latest = said.findLast((x) => x >= TIME) ?? TIME; let word = -1, a = -Infinity, time = -1, b = -Infinity, sum = 0, most = -Infinity;
  for (let i = 0; i < row.length; i++) if (row[i] > most) most = row[i];
  for (let i = 0; i <= END; i++) { if (i === END ? false : last && !before) break; if (row[i] > a) { a = row[i]; word = i; } } if (last && !before && row[END] > a) { a = row[END]; word = END; }
  if (!(last && before)) for (let i = Math.max(TIME, latest + (last ? 0 : 1)); i < Math.min(row.length, said.length ? row.length : TIME + 51); i++) { sum += Math.exp(row[i] - most); if (row[i] > b) { b = row[i]; time = i; } }
  if (!said.length) return time; return time >= 0 && sum > Math.exp(a - most) ? time : word >= 0 ? word : time;
}
const letters = (() => { const own = [...Array(94).keys()].map((i) => i + 33).concat([...Array(12).keys()].map((i) => i + 161), [...Array(82).keys()].map((i) => i + 174)), map = new Map(own.map((b) => [String.fromCharCode(b), b])); let n = 0; for (let b = 0; b < 256; b++) if (!own.includes(b)) map.set(String.fromCharCode(256 + n++), b); return map; })();
const spell = (ids, words) => new TextDecoder().decode(Uint8Array.from(ids.flatMap((i) => [...(words[i] ?? "")].map((c) => letters.get(c) ?? 32))));
/** Every sentence that is heard, with when it starts and ends. */
export async function hear(sound, onShare = () => {}) {
  const { encoder, decoder, words } = await load(), all = []; let from = 0;
  while (from < sound.length - RATE * 0.3) {
    const past = Object.fromEntries([0, 1, 2, 3].flatMap((l) => ["decoder", "encoder"].flatMap((w) => ["key", "value"].map((k) => [`past_key_values.${l}.${w}.${k}`, new ort.Tensor("float32", new Float32Array(0), [1, 6, 0, 64])])))), part = sound.subarray(from, from + RATE * 30), { last_hidden_state } = await encoder.run({ input_features: new ort.Tensor("float32", picture(part), [1, MELS, FRAMES]) }), said = []; let pairs = 0;
    while (said.length < 200) { const r = await decoder.run({ input_ids: new ort.Tensor("int64", BigInt64Array.of(BigInt(said.at(-1) ?? START)), [1, 1]), encoder_hidden_states: last_hidden_state, use_cache_branch: new ort.Tensor("bool", Uint8Array.of(said.length ? 1 : 0), [1]), ...past }), next = choose(r.logits.data, said); for (const k of Object.keys(past)) if (!said.length || k.includes("decoder")) past[k] = r[k.replace("past_key_values", "present")]; if (next === END) break; said.push(next); if (said.length > 24 && said.slice(-6).join() === said.slice(-12, -6).join() && said.slice(-6).join() === said.slice(-18, -12).join()) break; onShare(Math.min(1, (from + ((said.findLast((x) => x >= TIME) ?? TIME) - TIME) * 0.02 * RATE) / sound.length)); }
    let open = null, text = []; const base = from / RATE; let done = 0; for (const x of said) if (x >= TIME) { const t = (x - TIME) * 0.02; if (open != null && text.length) { all.push({ from: Math.round((base + open) * 100) / 100, to: Math.round((base + t) * 100) / 100, text: spell(text, words).trim() }); done = t; pairs++; text = []; open = null; } else open = t; } else if (x < END) text.push(x);
    if (text.length && (!pairs || from + RATE * 30 >= sound.length)) all.push({ from: Math.round((base + (open ?? 0)) * 100) / 100, to: Math.round((base + part.length / RATE) * 100) / 100, text: spell(text, words).trim() });
    from += pairs && done > 1 && from + RATE * 30 < sound.length ? Math.round(done * RATE) : RATE * 30;
  } return all.filter((x) => x.text);
}
let queue = Promise.resolve();
if (typeof WorkerGlobalScope !== "undefined") self.onmessage = ({ data }) => { queue = queue.then(async () => { try { self.postMessage({ n: data.n, lines: await hear(data.sound, (share) => self.postMessage({ n: data.n, share })) }); } catch (e) { self.postMessage({ n: data.n, error: String(e?.message ?? e) }); } }); };

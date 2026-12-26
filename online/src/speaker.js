// Runs beside the page as a worker: turns narration into speech with Supertonic 3. Nothing leaves this browser.
import * as ort from "onnxruntime-web/wasm";
import { normalize } from "../vendor/kucing/g2p/ms_norm.js";

const RATE = 44100, HOP = 512 * 6, WIDTH = 24 * 6, STEPS = 16, at = (path) => new URL(`voices/${path}`, self.location.href);
const bytes = async (path) => { const r = await fetch(at(path)); if (!r.ok) throw new Error(`${path}: ${r.status}`); return new Uint8Array(await r.arrayBuffer()); };
const kept = new Map(), once = (key, make) => { if (!kept.has(key)) { const p = make(); kept.set(key, p); p.catch(() => kept.delete(key)); } return kept.get(key); };
const engine = () => once("engine", async () => { ort.env.wasm.numThreads = 1; ort.env.logLevel = "error"; ort.env.wasm.wasmBinary = await bytes("engine.wasm"); return JSON.parse(new TextDecoder().decode(await bytes("parts.json"))); });
const model = (name) => once(name, async () => {
  const n = (await engine())[name], all = await Promise.all([...Array(n).keys()].map((i) => bytes(`${name}-${i}.onnx`))), whole = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let o = 0; for (const b of all) { whole.set(b, o); o += b.length; }
  return ort.InferenceSession.create(whole, { executionProviders: ["wasm"], logSeverityLevel: 3 });
});
/** The ten voices are two tables, one for the sound and one for the timing. */
const style = (index) => once(`style ${index}`, async () => {
  const b = await bytes("voice.bin"), [n, a, c, , d, e] = [0, 1, 2, 3, 4, 5].map((i) => Number(new DataView(b.buffer).getBigInt64(i * 8, true))), all = new Float32Array(b.buffer, 48), one = a * c, two = d * e;
  return { ttl: new ort.Tensor("float32", all.slice(index * one, (index + 1) * one), [1, a, c]), dp: new ort.Tensor("float32", all.slice(n * one + index * two, n * one + (index + 1) * two), [1, d, e]) };
});
const ringgit = (t) => t.replace(/\bRM\s?([\d,]+)(?:\.(\d{2}))?/g, (_, a, b) => `${a} ringgit${Number(b) ? ` ${Number(b)} sen` : ""}`);
/** The voice has no Malay of its own. Indonesian is the closest it knows, and numbers are written out in Malay first. */
function letters(text, language) {
  const t = (language === "ms" ? normalize(text) : ringgit(text)).normalize("NFKD").replace(/\p{Extended_Pictographic}/gu, "").replace(/[–‑—]/g, "-").replace(/[“”]/g, '"').replace(/[‘’´`]/g, "'").replace(/[_[\]|/#→←*]/g, " ").replace(/\s+([,.!?;:])/g, "$1").replace(/\s+/g, " ").trim(), tag = language === "ms" ? "id" : "en";
  if (!/\p{L}/u.test(t)) throw new Error("nothing to say"); return `<${tag}>${/[.!?;:,'")…]$/.test(t) ? t : `${t}.`}</${tag}>`;
}
const noise = () => Math.sqrt(-2 * Math.log(Math.max(1e-4, Math.random()))) * Math.cos(2 * Math.PI * Math.random());
async function read({ index, language, text, speed, n }) {
  const f32 = (d, dims) => new ort.Tensor("float32", d, dims), said = letters(text, language), who = await style(index), table = await once("letters", async () => new Int32Array((await bytes("unicode_indexer.bin")).buffer));
  const ids = BigInt64Array.from(said, (c) => BigInt(table[c.codePointAt(0)] ?? -1)), text_ids = new ort.Tensor("int64", ids, [1, ids.length]), text_mask = f32(new Float32Array(ids.length).fill(1), [1, 1, ids.length]);
  const seconds = (await (await model("duration")).run({ text_ids, style_dp: who.dp, text_mask })).duration.data[0] / speed, { text_emb } = await (await model("text")).run({ text_ids, style_ttl: who.ttl, text_mask });
  const long = Math.ceil((seconds * RATE) / HOP), latent_mask = f32(new Float32Array(long).fill(1), [1, 1, long]), net = await model("vector"); let x = Float32Array.from({ length: WIDTH * long }, noise);
  for (let i = 0; i < STEPS; i++) { x = (await net.run({ noisy_latent: f32(x, [1, WIDTH, long]), text_emb, style_ttl: who.ttl, latent_mask, text_mask, current_step: f32(Float32Array.of(i), [1]), total_step: f32(Float32Array.of(STEPS), [1]) })).denoised_latent.data; self.postMessage({ n, share: (i + 1) / (STEPS + 1) }); }
  const wav = (await (await model("vocoder")).run({ latent: f32(x, [1, WIDTH, long]) })).wav_tts.data, end = Math.min(wav.length, Math.round(seconds * RATE)); let a = 0, b = end - 1; while (a < b && Math.abs(wav[a]) < 0.008) a++; while (b > a && Math.abs(wav[b]) < 0.008) b--;
  if (b - a < RATE / 10) throw new Error("silence"); const out = wav.slice(Math.max(0, a - 600), Math.min(end, b + 3000)), fade = Math.min(out.length, 2600); for (let i = 0; i < fade; i++) out[out.length - fade + i] *= (1 - i / fade) ** 1.5; return out;
}
let queue = Promise.resolve();
self.onmessage = ({ data }) => { queue = queue.then(async () => { try { const sound = await read(data); self.postMessage({ n: data.n, sound }, [sound.buffer]); } catch (e) { self.postMessage({ n: data.n, error: String(e?.message ?? e) }); } }); };

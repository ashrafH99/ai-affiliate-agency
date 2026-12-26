// Runs beside the page as a worker: turns one line of text into speech. Nothing leaves this browser.
import * as ort from "onnxruntime-web/wasm";
import { fromUrl } from "misaki-js";
import { chunk, createG2P, normalize } from "../vendor/kucing/g2p/index.js";

const RATE = 24000, at = (path) => new URL(`voices/${path}`, self.location.href);
const bytes = async (path) => { const r = await fetch(at(path)); if (!r.ok) throw new Error(`${path}: ${r.status}`); return new Uint8Array(await r.arrayBuffer()); };
const kept = new Map(), once = (key, make) => { if (!kept.has(key)) { const p = make(); kept.set(key, p); p.catch(() => kept.delete(key)); } return kept.get(key); };
const model = (file) => once(file, async () => {
  await once("engine", async () => { ort.env.wasm.numThreads = 1; ort.env.logLevel = "error"; ort.env.wasm.wasmBinary = await bytes("engine.wasm"); });
  return ort.InferenceSession.create(await bytes(`${file}.onnx`), { executionProviders: ["wasm"], logSeverityLevel: 3 });
});
let malay; const english = fromUrl(at("en/"));
const ringgit = (t) => t.replace(/\bRM\s?([\d,]+)(?:\.(\d{2}))?/g, (_, a, b) => `${a} ringgit${Number(b) ? ` ${Number(b)} sen` : ""}`);
const parts = (text) => text.split(/(?<=[.!?…])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
async function read({ file, lang, index, text, speed, pause }) {
  const net = await model(file), say = lang === "ms" ? ((malay ??= createG2P()), (s) => malay.phonemize(s)) : await english(lang);
  const g = (malay ??= createG2P()), pieces = parts(lang === "ms" ? normalize(text) : ringgit(text)).map(say).filter((s) => /\p{L}/u.test(s)).flatMap((s) => chunk(s, 400)), said = [];
  if (!pieces.length) throw new Error("nothing to say");
  for (const p of pieces) {
    const ids = g.tokens(p), feed = { input_ids: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]), speed: new ort.Tensor("float32", [speed], [1]) };
    if (index != null) feed.voice = new ort.Tensor("int64", [BigInt(index)], [1]); said.push((await net.run(feed)).waveform.data);
  }
  const gap = Math.round(pause * RATE), out = new Float32Array(said.reduce((n, a) => n + a.length + gap, -gap)); let o = 0, top = 0;
  for (const a of said) { out.set(a, o); o += a.length + gap; } for (const x of out) top = Math.max(top, Math.abs(x)); if (top > 0) for (let i = 0; i < out.length; i++) out[i] *= 0.7 / top; return out;
}
let queue = Promise.resolve();
self.onmessage = ({ data }) => { queue = queue.then(async () => { try { const sound = await read(data); self.postMessage({ n: data.n, sound }, [sound.buffer]); } catch (e) { self.postMessage({ n: data.n, error: String(e?.message ?? e) }); } }); };

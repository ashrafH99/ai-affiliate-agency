// Downloads the free narrator voice into online/voices (not kept in git), checks it, and does nothing if it is already there.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";

const dir = new URL("voices/", import.meta.url).pathname, NAME = "sherpa-onnx-supertonic-3-tts-int8-2026-05-11", SUM = "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427";
const URL_ = `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${NAME}.tar.bz2`;
/** The dashboard can hold files up to 32 MB, so a larger model is stored in pieces and joined in the browser. */
const PIECE = 30e6, MODELS = { duration: "duration_predictor", text: "text_encoder", vector: "vector_estimator", vocoder: "vocoder" };
export async function getVoices() {
  const home = `${dir}${SUM.slice(0, 12)}/`; if ((await readdir(home).catch(() => [])).length) return home;
  const work = `${dir}work/`, half = `${dir}half/`; await rm(work, { recursive: true, force: true }); await rm(half, { recursive: true, force: true }); await mkdir(work, { recursive: true }); await mkdir(half);
  const r = await fetch(URL_); if (!r.ok) throw new Error(`The narrator voice could not be downloaded (${r.status}).`); const b = Buffer.from(await r.arrayBuffer());
  if (createHash("sha256").update(b).digest("hex") !== SUM) throw new Error("The narrator voice is not the expected file.");
  await writeFile(`${work}m.tar.bz2`, b); execFileSync("tar", ["xjf", "m.tar.bz2"], { cwd: work });
  const from = `${work}${NAME}/`, parts = {};
  for (const [short, long] of Object.entries(MODELS)) { const m = await readFile(`${from}${long}.int8.onnx`), n = Math.ceil(m.length / PIECE); parts[short] = n; for (let i = 0; i < n; i++) await writeFile(`${half}${short}-${i}.onnx`, m.subarray(i * PIECE, (i + 1) * PIECE)); }
  for (const f of ["voice.bin", "unicode_indexer.bin"]) await writeFile(`${half}${f}`, await readFile(`${from}${f}`));
  await writeFile(`${half}parts.json`, JSON.stringify(parts)); await rename(half, home); await rm(work, { recursive: true, force: true }); return home;
}

/** The free speech recogniser the staff use to hear what a video says: OpenAI's Whisper, tiny and English only. */
const EAR = "https://huggingface.co/Xenova/whisper-tiny.en/resolve/79fb389fc764e7c395bd330e9531d9d32ada7049/", EARS = [["encoder.onnx", "onnx/encoder_model_quantized.onnx", "8cc3c6f8563d1b3fbd2c5af9f64c2bed8b020bc593c402d1ef53b9f08fbf1b90"], ["decoder.onnx", "onnx/decoder_model_merged_quantized.onnx", "dbb2e063b7fbc41d9803b9698f93ecb035c50cbb3fb87b56cb131e4a5eb99059"], ["vocab.json", "vocab.json", "f6bd25a65e4e63ca31360e9fb11c7e4f9a391a78385d640acd814092dd6eee4f"]];
export async function getEar() {
  const home = `${dir}ear/`; await mkdir(home, { recursive: true });
  for (const [name, path, sum] of EARS) { if (await readFile(home + name).then((b) => createHash("sha256").update(b).digest("hex") === sum, () => false)) continue; const r = await fetch(EAR + path); if (!r.ok) throw new Error(`The speech recogniser could not be downloaded (${r.status}).`); const b = Buffer.from(await r.arrayBuffer()); if (createHash("sha256").update(b).digest("hex") !== sum) throw new Error("The speech recogniser is not the expected file."); await writeFile(home + name, b); }
  return home;
}

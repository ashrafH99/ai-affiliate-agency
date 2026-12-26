// Downloads the free narrator voices into online/voices (not kept in git), checks each file, and does nothing if they are already there.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const dir = new URL("voices/", import.meta.url).pathname, KUCING = "onnx/model_quantized.onnx";
const FILES = [
  ["elena", "Suarify/kucing-tts-elena-0.2", "0afa424e065480db7a5634d8a6dcfbf2ad5b4350", KUCING, "613547d8a0e889482583f9fe80d949358fed405912454a02730f2dfd67eef5e3"],
  ["seri", "Suarify/kucing-tts-seri-0.1", "9ecf447447b0dd2cb9e21ca0164623bb03f7122c", KUCING, "a99d9cd0f521e58b09472dc6467cc6e31ff80743394f5770855b8c7a31c04ecd"],
  ["danial", "Suarify/kucing-tts-danial-0.1", "15fb880a03c7191de835d689c84448849881d461", KUCING, "341b145174d8c6590a3a17c5232ae8e1040c8431f6d9eb3f219f9416a86b52ab"],
  ["omar", "Suarify/kucing-tts-omar-0.1", "e0386ddbe466715b4ede88506a1179ec02017cc9", KUCING, "76a6356fd002794465628c3c9e74926600eb7ca54d4183990ba3341beca57413"],
  ["arif", "Suarify/kucing-tts-arif-0.1", "79980c6c81d0ad1bf5dd5b2398c2a8c0bdb583dd", KUCING, "c03f4d33e64c3e2117988b28f1c8f65c6a11eba0fd6f0f3568cce814627e336c"],
  ["paradee", "sahilmahendrakar/Paradee-8M-v1.3", "b569f5efb789af5ba643a44af348427242ceb784", "onnx/paradee_int8.onnx", "f68ed87562d040693dd0dd34e99c11b35ca24294e2149b840503bd1f25a2199f"],
];
const right = (b, sum) => createHash("sha256").update(b).digest("hex") === sum;
export async function getVoices() {
  await mkdir(dir, { recursive: true });
  await Promise.all(FILES.map(async ([name, repo, commit, path, sum]) => {
    const file = `${dir}${name}.onnx`; if (right(await readFile(file).catch(() => ""), sum)) return;
    const r = await fetch(`https://huggingface.co/${repo}/resolve/${commit}/${path}`); if (!r.ok) throw new Error(`The voice ${name} could not be downloaded (${r.status}).`);
    const b = Buffer.from(await r.arrayBuffer()); if (!right(b, sum)) throw new Error(`The voice ${name} is not the expected file.`); await writeFile(file, b);
  })); return dir;
}

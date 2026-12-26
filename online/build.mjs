// Builds the online dashboard into online/dist. Run: npm run online:build
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { getEar, getVoices } from "./voices.mjs";

const root = new URL("..", import.meta.url).pathname, here = `${root}online/`, out = `${here}dist/`;
await rm(out, { recursive: true, force: true }); await mkdir(`${out}fonts`, { recursive: true });
await build({ entryPoints: [`${here}src/app.js`], outfile: `${out}app.js`, bundle: true, format: "esm", target: "es2023", legalComments: "inline", tsconfig: `${root}tsconfig.json` });
await build({ entryPoints: [`${here}src/speaker.js`, `${here}src/ear.js`], outdir: out, bundle: true, format: "esm", target: "es2023", platform: "browser", legalComments: "inline" });
const lib = `${root}node_modules/`; await cp(await getVoices(), `${out}voices`, { recursive: true }); await cp(`${here}samples`, `${out}voices/samples`, { recursive: true }); await cp(`${lib}onnxruntime-web/dist/ort-wasm-simd-threaded.wasm`, `${out}voices/engine.bin`); await cp(`${here}vendor/supertonic/LICENSE`, `${out}voices/LICENSE.txt`);
await writeFile(`${out}app.css`, (await postcss([tailwind({ base: root })]).process(await readFile(`${here}online.css`, "utf8"), { from: `${here}online.css` })).css);
await cp(`${here}index.html`, `${out}index.html`); await cp(`${here}music`, `${out}music`, { recursive: true });
await cp(`${here}mine`, `${out}mine`, { recursive: true }); // the videos themselves are not in git, only their covers
await cp(await getEar(), `${out}ear`, { recursive: true }); await cp(`${here}benchmark.jpg`, `${out}benchmark.jpg`);
await cp(`${here}first-video`, out, { recursive: true });
for (const f of ["Anton-Regular", "FiraSans-Bold", "FiraSans-Medium"]) await cp(`${root}assets/fonts/${f}.ttf`, `${out}fonts/${f}.ttf`);
await cp(`${here}vendor/flags/flags.json`, `${out}flags.json`);
await cp(`${root}src/app/fonts/bricolage-grotesque-latin-wght-normal.woff2`, `${out}fonts/head.woff2`); await cp(`${root}src/app/fonts/instrument-sans-latin-wght-normal.woff2`, `${out}fonts/body.woff2`);
// Compressed without any loss, so that everything fits in the 256 MB one page may hold. unpack.js opens them.
await Promise.all(["voices/engine.bin", "voices/vocoder-0.onnx", "voices/vector-0.onnx", "voices/vector-2.onnx", "ear/encoder.onnx", "ear/decoder.onnx"].map(async (f) => writeFile(out + f, await promisify(gzip)(await readFile(out + f), { level: 9 }))));

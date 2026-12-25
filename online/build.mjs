// Builds the online dashboard into online/dist. Run: npm run online:build
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const root = new URL("..", import.meta.url).pathname, here = `${root}online/`, out = `${here}dist/`;
await rm(out, { recursive: true, force: true }); await mkdir(`${out}fonts`, { recursive: true });
await build({ entryPoints: [`${here}src/app.js`], outfile: `${out}app.js`, bundle: true, format: "esm", target: "es2023", legalComments: "inline", tsconfig: `${root}tsconfig.json` });
await writeFile(`${out}app.css`, (await postcss([tailwind({ base: root })]).process(await readFile(`${here}online.css`, "utf8"), { from: `${here}online.css` })).css);
await cp(`${here}index.html`, `${out}index.html`); await cp(`${here}music`, `${out}music`, { recursive: true });
await cp(`${here}first-video`, out, { recursive: true });
await cp(`${root}assets/fonts/Montserrat-ExtraBold.ttf`, `${out}fonts/Montserrat-ExtraBold.ttf`);
await cp(`${root}src/app/fonts/bricolage-grotesque-latin-wght-normal.woff2`, `${out}fonts/head.woff2`); await cp(`${root}src/app/fonts/instrument-sans-latin-wght-normal.woff2`, `${out}fonts/body.woff2`);

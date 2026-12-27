// The library of real 3D models and scans (Objaverse, each under CC BY or CC0). Searching it, fetching one, and saying whose work it is.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { promisify } from "node:util";
import { gunzipSync } from "node:zlib";
const run = promisify(execFile);
let rows; const all = () => (rows ??= gunzipSync(readFileSync(new URL("models.tsv.gz", import.meta.url))).toString().split("\n").map((l) => { const [uid, dir, name, cats, tags, licence, by, likes, faces, pictures, moves] = l.split("\t"), low = name.toLowerCase(); return { uid, dir, name, cats, tags, licence, by, likes: +likes, faces: +faces, pictures: +pictures, moves: +moves, low, text: ` ${low} ${tags.toLowerCase()} ` }; }));
/** Made-up characters, brands and toys have no place in a documentary, and neither do models of real people. */
const NOT = /\b(anime|chibi|cartoon|stylized|stylised|lowpoly|low.?poly|voxel|minecraft|roblox|pokemon|pikachu|star.?wars|marvel|disney|lego|fortnite|among us|fnaf|sonic|mario|zelda|fan.?art|fanart|mlp|furry|vrchat|vtuber|hentai|nsfw|naked|nude|sexy|weapon skin|game.?character|warhammer|batman|spider.?man|transformers|gundam|dragon.?ball|naruto|genshin|undertale|pixar|simpsons|halo|overwatch|portrait|bust of|celebrity|president)\b/i;
export function find(words, n = 12) {
  const q = String(words).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2), one = q.map((w) => new RegExp(`\\b${w.replace(/(ies|es|s)$/, "")}(s|es|ies|y)?\\b`)); if (!q.length) return []; const out = [];
  for (const r of all()) { if (NOT.test(r.text)) continue; let s = 0, hit = 0; for (const x of one) { const a = x.test(r.low), b = a || x.test(r.text); if (b) hit++; s += a ? 3 : b ? 1 : 0; } if (!hit || (q.length > 1 && hit < Math.ceil(q.length / 2))) continue; s = (s / q.length) * 2 + hit / q.length * 2 + Math.log10(r.likes + 1) * 1.1 + (r.pictures ? 1 : -0.6) + (/photogrammetry|scan|museum|realistic|heritage|pbr/i.test(r.text) ? 1.2 : 0) + (r.faces > 400000 ? -1 : r.faces < 3000 ? -0.5 : 0) - Math.max(0, r.low.split(" ").length - 6) * 0.15; out.push([s, r]); }
  return out.sort((a, b) => b[0] - a[0]).slice(0, n).map(([, { low, text, dir, ...r }]) => r);
}
/** Brings a model here once. */
export async function fetchModel(uid, dir) { const r = all().find((x) => x.uid === uid); if (!r) throw new Error(`There is no model ${uid} in the library.`); mkdirSync(dir, { recursive: true }); const to = `${dir}/${uid}.glb`; if (!existsSync(to)) { for (let n = 0; ; n++) try { await run("curl", ["-fsSL", "--max-time", "120", "-o", `${to}.part`, `https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/${r.dir}/${uid}.glb`]); renameSync(`${to}.part`, to); break; } catch (e) { if (n > 2) throw new Error(`The model "${r.name}" could not be fetched: ${String(e.stderr || e.message).slice(0, 200)}`); await new Promise((ok) => setTimeout(ok, 1500 * (n + 1))); } } return { uid, file: `${uid}.glb`, name: r.name, by: r.by, licence: r.licence }; }
/** The line that has to be published with the film. */
export const credit = (list) => list.map((m) => `"${m.name}" by ${m.by} (${m.licence === "cc0" ? "CC0" : "CC BY 4.0"})`).join(", ");
if (process.argv[1]?.endsWith("models.mjs") && process.argv[2]) for (const m of find(process.argv.slice(2).join(" "), 10)) console.log(m.uid, m.name, "|", m.by, m.likes, m.faces, m.pictures, m.moves);

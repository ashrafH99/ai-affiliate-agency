// Illustrations. Each is an SVG scene in layers, so parts can move, and can arrive as the narrator gets to them.
import { at, back, loadPicture } from "./studio.js";

export const MOVES = ["still", "float", "sway", "spin", "pulse", "slide", "rise"];
const SIZE = 800, NS = "http://www.w3.org/2000/svg";
/** Accepts a drawing only if it renders, fills the frame and shows more than flat colour. */
export async function readArt(text, fills = true) {
  const svg = String(text).match(/<svg[\s\S]*<\/svg>/i)?.[0]; if (!svg || svg.length > 90_000) throw new Error("no usable drawing came back");
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml"), root = doc.documentElement; if (doc.querySelector("parsererror") || root.localName !== "svg") throw new Error("the drawing was not valid SVG");
  doc.querySelectorAll("script,foreignObject,image,text,style,animate,animateTransform,animateMotion,set,a").forEach((e) => e.remove()); root.setAttribute("xmlns", NS); root.setAttribute("viewBox", "0 0 800 800"); root.setAttribute("width", SIZE); root.setAttribute("height", SIZE);
  const text2 = (nodes) => { const x = root.cloneNode(false); for (const n of nodes) x.append(n.cloneNode(true)); return new XMLSerializer().serializeToString(x); };
  const defs = [...root.children].filter((e) => e.localName === "defs" || /Gradient$|clipPath|mask|pattern|filter|symbol/.test(e.localName)), parts = [];
  for (const e of root.children) { if (defs.includes(e)) continue; const move = MOVES.includes(e.getAttribute("data-move")) ? e.getAttribute("data-move") : "still", step = Number(e.getAttribute("data-step")) || 0, until = e.getAttribute("data-until") === "2" && step < 2, last = parts.at(-1); if (move === "still" && last?.move === "still" && last.step === step && !step && !until && !last.until) last.nodes.push(e); else if (parts.length < 16) parts.push({ move, step: Math.min(2, Math.max(0, step)), until, nodes: [e] }); else last.nodes.push(e); }
  if (!parts.length) throw new Error("the drawing was empty");
  const clean = text2(root.children), whole = await loadPicture(new Blob([clean], { type: "image/svg+xml" })), { data, width, height } = whole.getContext("2d").getImageData(0, 0, whole.width, whole.height), seen = new Map(); let full = 0, n = 0;
  for (let y = 0; y < height; y += 10) for (let x = 0; x < width; x += 10) { if (Math.hypot(x - width / 2, y - height / 2) > width * 0.48) continue; const i = (y * width + x) * 4; n++; if (data[i + 3] > 200) full++; const c = (data[i] >> 5) * 64 + (data[i + 1] >> 5) * 8 + (data[i + 2] >> 5); seen.set(c, (seen.get(c) ?? 0) + 1); }
  if (fills && full / n < 0.9) throw new Error("the background did not fill the whole 800 by 800 picture"); if (fills && (Math.max(...seen.values()) / n > 0.86 || seen.size < 5)) throw new Error("the drawing was almost empty");
  const layers = []; for (const p of parts) { const picture = parts.length === 1 ? whole : await loadPicture(new Blob([text2([...defs, ...p.nodes])], { type: "image/svg+xml" })); layers.push({ move: p.move, step: p.step, until: p.until, picture, ...middle(p.move === "still" && !p.step && !p.until ? null : picture) }); }
  return { svg: clean, layers, whole };
}
/** Where a moving part turns around: the middle of what it shows. */
function middle(c) {
  if (!c) return { x: 0.5, y: 0.5, foot: 1 }; const { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height); let l = c.width, r = 0, t = c.height, b = 0;
  for (let y = 0; y < c.height; y += 6) for (let x = 0; x < c.width; x += 6) if (data[(y * c.width + x) * 4 + 3] > 20) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; } return r ? { x: (l + r) / 2 / c.width, y: (t + b) / 2 / c.height, foot: b / c.height } : { x: 0.5, y: 0.5, foot: 1 };
}
/** Draws the scene as a square of side `size`, centred on 0,0. Step 1 parts pop in one after another at the start, step 2 parts at time `beat`, when parts marked "until" leave. */
export function paint(ctx, art, t, size, beat = 0) {
  const order = [0, 0, 0]; art.layers.forEach((l, i) => {
    const from = l.step ? (l.step === 2 ? beat : 0.45) + order[l.step]++ * 0.28 : -9, grow = back(at(t, from, 0.42)) * (l.until ? 1 - at(t, beat, 0.22) : 1); if (grow <= 0) return;
    const p = t + i * 1.7; let x = 0, y = 0, turn = 0, k = 1, py = l.step ? l.y + (l.foot - l.y) * 0.8 : l.y;
    if (l.move === "float") { y = Math.sin(p * 2) * 0.018; x = Math.cos(p * 1.1) * 0.006; } if (l.move === "sway") { turn = Math.sin(p * 1.9) * 0.07; py = l.foot; } if (l.move === "spin") turn = t * 0.9; if (l.move === "pulse") k = 1 + 0.06 * Math.sin(p * 3.4);
    if (l.move === "slide") x = Math.sin(t * 0.75 - 1.2) * 0.07; if (l.move === "rise") y = 0.16 * (1 - Math.min(1, Math.max(0, t - Math.max(0, from)) / 0.9)) ** 3 - 0.01 * Math.sin(p * 2);
    ctx.save(); ctx.translate((l.x - 0.5 + x) * size, (py - 0.5 + y) * size); ctx.rotate(turn); ctx.scale(k * grow, k * grow); ctx.drawImage(l.picture, -l.x * size, -py * size, size, size); ctx.restore();
  });
}

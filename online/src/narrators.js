// The free AI narrator, Supertonic 3. The whole narration is read as one piece, in this browser, by speaker.js.
import { Problem } from "./core.js";
import { clean, decode, listen, marksOf } from "./voice.js";

export const NARRATORS = Object.fromEntries([...Array(10).keys()].map((index) => [`v${index}`, { name: `Voice ${index}`, sex: index < 5 ? "female" : "male", index }]));
export const OWN = "own", FIRST = "v1";
/** The narrators, for a menu. */
export const choices = () => ({ ...Object.fromEntries([FIRST, ...Object.keys(NARRATORS).filter((k) => k !== FIRST)].map((k) => [k, [k === FIRST ? `${NARRATORS[k].name}, as in your country videos` : `${NARRATORS[k].name}, ${NARRATORS[k].sex}`]])), [OWN]: ["My own recording"] });
/** The chosen narrator, or the first one. */
export const fitting = (id) => (id === OWN || Object.hasOwn(NARRATORS, id ?? "") ? id : FIRST);
const PACE = { conversational: [1, 0.25], documentary: [0.95, 0.35], enthusiastic: [1.06, 0.18], calm: [0.93, 0.35] }, RATE = 44100, PIECE = 280;

let team = [], count = 0; const waiting = new Map();
const lost = () => { for (const w of waiting.values()) w.no(new Problem("The AI narrator could not start in this browser. Use Chrome or Edge on a computer, or use your own recording.")); waiting.clear(); team.forEach((w) => w.terminate()); team = []; };
/** A computer with memory to spare reads two parts at once. */
function start() {
  if (team.length) return; const n = (navigator.deviceMemory ?? 0) >= 8 && navigator.hardwareConcurrency >= 4 ? 2 : 1;
  team = Array.from({ length: n }, () => { const w = new Worker(new URL("speaker.js", document.baseURI), { type: "module" }); w.onerror = lost; w.onmessage = ({ data }) => {
    const x = waiting.get(data.n); if (data.share != null) return x?.share(data.share); waiting.delete(data.n);
    if (data.error) { console.error("narrator:", data.error); x?.no(Object.assign(new Problem("The AI narrator could not read this narration on this device, which may be short of memory. The background shift tries again on its own computer."), { again: true })); } else x?.yes(data.sound); }; return w; });
}
const ended = (t) => (/[.!?…,;:]$/.test(t) ? t : `${t}.`);
/** Reads every line as one flowing narration. The voice speaks several sentences in one breath, so its tone carries on from line to line. */
export async function speak(...a) { try { return await read(...a); } catch (e) { if (!e?.again || a[4]?.aborted) throw e; /* A reader that failed once keeps its full memory, so it starts afresh. */ lost(); return read(...a); } }
async function read(id, says, language, delivery, signal, onShare, aloud = (t) => t) {
  const [speed, pause] = PACE[delivery] ?? PACE.conversational, parts = [[]]; let size = 0; for (const t of says.map((x) => ended(aloud(x)))) { if (size && size + t.length > PIECE) { parts.push([]); size = 0; } parts.at(-1).push(t); size += t.length + 1; }
  const shares = parts.map(() => 0), mine = []; let stop; const halt = new Promise((_, no) => { stop = () => { mine.forEach((n) => waiting.delete(n)); lost(); no({ code: "cancelled" }); }; }); halt.catch(() => {}); if (signal?.aborted) { stop(); return halt; } signal?.addEventListener("abort", stop, { once: true });
  let sounds; try {
    sounds = await Promise.race([halt, Promise.all(parts.map((p, i) => new Promise((yes, no) => { const n = ++count; mine.push(n); waiting.set(n, { yes, no, share: (x) => { shares[i] = x; onShare?.(shares.reduce((a, b) => a + b, 0) / parts.length); } }); try { start(); team[i % team.length].postMessage({ n, index: NARRATORS[id].index, language, text: p.join(" "), speed }); } catch { lost(); } })))]);
  } finally { signal?.removeEventListener("abort", stop); }
  const gap = Math.round(pause * RATE), all = new Float32Array(sounds.reduce((n, s) => n + s.length + gap, -gap)), marks = []; let o = 0;
  sounds.forEach((s, i) => { all.set(s, o); marks.push(...marksOf(s, RATE, parts[i].map((t) => t.length)).map((m) => m + o / RATE)); o += s.length + gap; });
  const line = clean(all, RATE, Infinity); return { line, marks: marks.map((m, i) => (i ? Math.max(0, m - line.cut) : 0)), by: id, says };
}
export async function sample(id, language) { const r = await fetch(`voices/samples/${id}-${language}.wav`); if (!r.ok) throw new Problem("The sample could not be played."); return listen(await decode(await r.arrayBuffer())); }

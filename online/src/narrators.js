// The free AI narrators. Their speech is made in this browser by speaker.js.
import { Problem } from "./core.js";
import { clean, decode, listen, shape } from "./voice.js";

export const NARRATORS = {
  elena: { name: "Elena", sex: "female", language: "ms", about: "calm and clear", file: "elena", lang: "ms" }, seri: { name: "Seri", sex: "female", language: "ms", about: "soft", file: "seri", lang: "ms" },
  omar: { name: "Omar", sex: "male", language: "ms", about: "deep", file: "omar", lang: "ms" }, arif: { name: "Arif", sex: "male", language: "ms", about: "deep", file: "arif", lang: "ms" }, danial: { name: "Danial", sex: "male", language: "ms", about: "high", file: "danial", lang: "ms" },
  heart: { name: "Heart", sex: "female", language: "en", about: "American", file: "paradee", lang: "us", index: 0 }, isabella: { name: "Isabella", sex: "female", language: "en", about: "British", file: "paradee", lang: "gb", index: 1 },
  puck: { name: "Puck", sex: "male", language: "en", about: "American", file: "paradee", lang: "us", index: 2 }, fable: { name: "Fable", sex: "male", language: "en", about: "British", file: "paradee", lang: "gb", index: 3 },
};
export const OWN = "own";
/** The narrators for one language, for a menu. */
export const choices = (language) => ({ ...Object.fromEntries(Object.entries(NARRATORS).filter(([, n]) => n.language === language).map(([k, n]) => [k, [`${n.name}, ${n.sex}, ${n.about}`]])), [OWN]: ["My own recording"] });
/** The chosen narrator, or the first that speaks the language. */
export const fitting = (id, language) => (id === OWN || (Object.hasOwn(NARRATORS, id ?? "") && NARRATORS[id].language === language) ? id : Object.keys(choices(language))[0]);
const PACE = { conversational: [1, 0.16], documentary: [0.94, 0.3], enthusiastic: [1.08, 0.1], calm: [0.92, 0.28] };

let worker, count = 0; const waiting = new Map();
const lost = () => { for (const w of waiting.values()) w.no(new Problem("The AI narrator could not start in this browser. Use Chrome or Edge on a computer, or record the lines yourself.")); waiting.clear(); worker?.terminate(); worker = null; };
function start() {
  if (worker) return worker; worker = new Worker(new URL("speaker.js", document.baseURI), { type: "module" }); worker.onerror = lost;
  worker.onmessage = ({ data }) => { const w = waiting.get(data.n); waiting.delete(data.n); if (data.error) { console.error("narrator:", data.error); w?.no(new Problem("The AI narrator could not read this line. Try again, or record it yourself.")); } else w?.yes(data.sound); };
  return worker;
}
/** One spoken line, ready for the film. `longest` keeps an opening line short by reading it a little faster. */
export async function speak(id, text, delivery, longest, signal) {
  const { file, lang, index } = NARRATORS[id], [speed, pause] = PACE[delivery] ?? PACE.conversational, n = ++count;
  const sound = await new Promise((yes, no) => {
    const stop = () => { waiting.delete(n); no({ code: "cancelled" }); }; if (signal?.aborted) return stop(); signal?.addEventListener("abort", stop, { once: true }); waiting.set(n, { yes, no });
    try { start().postMessage({ n, file, lang, index, text, speed, pause }); } catch { lost(); }
  });
  let line = clean(sound, 24000, 60); if (line.duration > longest) line = shape(line, Math.min(1.25, line.duration / longest)); line.by = id; return line;
}
export async function sample(id) { const r = await fetch(`voices/samples/${id}.wav`); if (!r.ok) throw new Problem("The sample could not be played."); return listen(await decode(await r.arrayBuffer())); }

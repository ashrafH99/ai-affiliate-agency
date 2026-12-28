// The production of one video. Aina researches, Farah checks the facts, Sofea writes, Danial directs, Kavin records, draws and edits, and Farah decides whether it may leave.
import { readArt } from "./art.js";
import { Problem, TEAM, ai, assets, data, drop, explain, isFacts, list, log, num, put, store, str, today } from "./core.js";
import { ACCENTS, CAMERAS, FRAMES, MOODS, PATTERNS, SHIRTS, direct, lookOf, makeFilm, storyboard } from "./film.js";
import { DONE, LIMITS, STALE, STANDARD_TEXT, TONE, PICTURE_TEXT } from "./house.js";
import { NARRATORS, OWN, fitting, speak } from "./narrators.js";
import { loadFont, plain } from "./studio.js";
import { packLine, unpackLine } from "./voice.js";
import { review } from "./quality.js";
import { freeDay, syncVideo } from "./plan.js";
import { close, huddle } from "./team.js";
import * as doc from "./doc.js";
import { ask, counted, job, notify, optional, other, search, step, twice, write } from "./work.js";

/** The stages of one video, in order: a key, the name, who does it. */
export const STAGES = [["idea", "Research", "researcher"], ["agreed", "Team discussion", "analyst"], ["facts", "Fact check", "content"], ["script", "Script and posting texts", "copywriter"], ["direction", "Creative direction", "creative"], ["voice", "Narration", "producer"], ["pictures", "Pictures", "producer"], ["board", "Farah's storyboard check", "content"], ["video", "Video rendering", "producer"], ["stored", "Video download", "producer"], ["approval", "Farah's approval", "content"], ["slot", "Scheduling", "analyst"]];
export const STEPS = STAGES.map(([, name, who]) => [name, who]);
export const DELIVERIES = { conversational: ["Natural and conversational"], enthusiastic: ["Lively"], documentary: ["Documentary"], calm: ["Calm"] };
const [SHORT, LONG] = LIMITS.seconds, WORDS = LIMITS.words, ROUNDS = 5, DAILY = 12;
const words = (t) => plain(t).split(" ").filter(Boolean).length;
export const facts = () => [...data.videos.values()].filter(isFacts).sort((a, b) => b.created - a.created);
export const ownVideos = () => [...data.videos.values()].filter((v) => v.kind === "mine").sort((a, b) => b.created - a.created);
export const earlierVideos = () => [...data.videos.values()].filter((v) => !isFacts(v) && v.kind !== "mine").sort((a, b) => b.created - a.created);
export const ideas = () => facts().filter((v) => v.stage === "idea").sort((a, b) => a.order - b.order);
/** Approved and not finished, in the order they are made: what the CEO sent back, what is already begun, then what goes out first. */
export const queue = () => facts().filter((v) => v.stage === "approved").sort((a, b) => (b.fixing ? 1 : 0) - (a.fixing ? 1 : 0) || (b.started ? 1 : 0) - (a.started ? 1 : 0) || String(a.target ?? "").localeCompare(String(b.target ?? "")) || a.approved - b.approved);
export const completed = () => facts().filter((v) => v.stage === "completed");
/** Finished for good: nothing left to decide, correct or put in. */
export const vault = () => completed().filter((v) => !toApprove().includes(v) && !(v.stale && !v.published) && !v.failed);
const dayOf = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
/** How far a video has come, counted in stages. A stage counts only when all before it are done. */
/** What Farah confirmed on the storyboard. Any later change to the words on screen, the script or a picture needs a new yes. */
const boardKey = (v) => { let n = 2166136261; for (const c of JSON.stringify([v.script?.scenes.map(({ sent, redrawn, doubt, ...s }) => s), v.look, v.drawn])) n = Math.imul(n ^ c.charCodeAt(0), 16777619); return (n >>> 0).toString(36); };
const boarded = (v) => doc.isDoc(v) ? Boolean(v.board?.doc) : Boolean(v.script && v.drawn && v.board?.key === boardKey(v));
export const reached = (v) => { const made = v.asset && !v.stale, n = [true, v.approved || v.stage === "completed", v.facts, v.script && v.captions, (v.direction && !v.replan) || v.drawn, v.voiced, v.drawn, made || boarded(v), made || v.rendered, made, made && (v.qc?.approved || v.overruled), v.slot || v.published].findIndex((x) => !x); return n < 0 ? STAGES.length : n; };
/** Writes down when a stage started, finished or failed, and how often it was tried. */
export function mark(v, key, status, error = "") { const was = v.steps?.[key] ?? {}, now = Date.now(); v.steps = { ...v.steps, [key]: { ...was, status, ...(status === "doing" ? { from: now, runs: (was.runs ?? 0) + 1, error: "" } : { at: now, error }) } }; }
const doing = (v) => STAGES.find(([k]) => v.steps?.[k]?.status === "doing")?.[0];

/* Not repeating ourselves */
const COMMON = new Set("the a an of in on to and or for with that you your will things thing facts fact about know knew didn never world most five incredible amazing surprising strange strangest unbelievable from are is was were have has had their they this these its not than more no but who what why how".split(" "));
const keys = (t) => new Set(plain(t).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2 && !COMMON.has(w)).map((w) => w.replace(/(ies|es|s)$/, "")));
export const alike = (a, b) => { const A = keys(a), B = keys(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size); };
const samePage = (u) => { try { const x = new URL(u); return `${x.hostname.replace(/^www\./, "")}${x.pathname.replace(/\/$/, "")}`; } catch { return ""; } };
/** Keeps only addresses the search really returned. */
export const real = (urls, found) => { const all = new Map(found.map((f) => [samePage(f.url), f])); return [...new Map(list(urls).map((u) => all.get(samePage(str(u?.url ?? u, 600)))).filter(Boolean).map((f) => [samePage(f.url), f])).values()]; };

/* Working together */
let post = async () => {}; /** Where a note from one colleague to another also goes: the team group. */
export const onNote = (f) => (post = f);
/** One colleague hands work to another, or sends it back. It is kept with the video and shown in the team group. */
export async function tell(v, from, to, text) { const t = str(text, 500); if (!t) return; v.notes = [...list(v.notes), { from, to, text: t, at: Date.now() }].slice(-30); await post(from, `${TEAM[to] ? `${TEAM[to].name}, ` : ""}${t}`); }
/** What the CEO said about this video before it was made: requested changes, and the talk about it in its own group. */
export const wishes = (v) => { const said = [...data.chats.values()].filter((c) => c.about === v.id).flatMap((c) => c.messages.filter((m) => m.a === "ceo" && m.t).map((m) => m.t.slice(0, 300))).slice(-8), all = [...list(v.asks).map((x) => x.wish), ...said]; return all.length ? `The CEO said this about the video, so respect it: ${all.join(" / ")}\n` : ""; };
export const strategy = (v) => (v.review ? `Mei Ling's strategy: ${v.review.angle} What keeps people watching: ${v.review.keeps} Weak point to fix: ${v.review.weakness} ${v.review.improve}\n` : "");

/* Research and the second check */
const known = (v) => [...DONE.flatMap(([c, f]) => f.split("; ").map((x) => `${c}: ${x}`)), ...facts().filter((x) => x !== v && x.facts).flatMap((x) => x.facts.map((f) => f.text))];
async function research(v, signal, need = 8, avoid = []) {
  step(`Aina is researching "${v.title}"`); const { value, found } = await twice(() => search("researcher", `We are making this video: "${v.title}". ${v.about}\nIdeas so far: ${v.points.join(" | ")}
${strategy(v)}${v.better ? `The team agreed to make it stronger like this: ${v.better}\n` : ""}${wishes(v)}Search the web and collect ${need} facts for it that would surprise people. Check the ideas above first and keep the ones that hold up. Prefer official bodies, museums, universities, encyclopedias, scientific journals and established news. Use the newest figure you can find, and say its year when it changes over time. Each fact must stand alone, be about a different thing, and be stated by the page you give.${avoid.length ? `\nDo not use these: ${avoid.join(" | ")}` : ""}
Return only JSON: {"facts":[{"label":"the subject, 1 to 3 words","text":"the fact in one or two exact sentences, with figures in digits","urls":["1 to 3 exact pages you found that state it"]}]}`, signal));
  return list(value?.facts).map((f) => ({ label: str(f?.label, 40), text: str(f?.text, 400), sources: real(f?.urls, found) })).filter((f) => f.label && f.text && f.sources.length && !known(v).some((k) => alike(k, f.text) > 0.8) && !avoid.some((k) => alike(k, f.text) > 0.8));
}
export async function verify(v, candidates, signal) {
  step(`Farah is checking ${candidates.length} facts again`); const { value, found } = await twice(() => search("content", `Check each statement below yourself with a new web search. Look for a different page from the one given, and try to prove it wrong.\n${candidates.map((f, i) => `${i + 1}. ${f.text} (from ${f.sources[0].url})`).join("\n")}
"right" is true only if a reliable page you found states it. If a detail is off or out of date, correct the text and set "right" to true for the corrected text. If sources disagree or it is a myth, set it to false.
Return only JSON: {"checks":[{"number":1,"right":true,"text":"the statement, corrected if needed, figures in digits","urls":["the exact pages you found that state it"],"surprise":1-10,"note":"what you corrected or why it fails, or empty"}]}`, signal));
  const good = [], bad = []; for (const [i, f] of candidates.entries()) { const c = list(value?.checks).find((x) => Number(x?.number) === i + 1), pages = real(c?.urls, found), text = str(c?.text, 400) || f.text; if (c?.right === true && pages.length) good.push({ label: f.label, text, note: str(c.note, 300), surprise: num(c.surprise, 1, 10) ?? 5, twice: true, sources: [...new Map([...pages, ...f.sources].map((s) => [samePage(s.url), s])).values()].slice(0, 4) }); else bad.push({ text: f.text, note: str(c?.note, 300) || "No page confirmed it." }); }
  return { good, bad };
}

/* The script */
const digits = (t) => (plain(t).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => String(Number(n.replace(/,/g, ""))));
/** A figure may be spoken rounded, such as "more than 14,000" for 14,125. */
const rounded = (n, d) => { const x = Number(d), y = Number(n); if (x < 11) return false; for (const k of [1, 2, 3]) { const p = 10 ** (Math.floor(Math.log10(x)) + 1 - k); if ([Math.floor(x / p) * p, Math.round(x / p) * p, Math.ceil(x / p) * p].some((z) => Math.abs(z - y) < 1e-9)) return true; } return false; };
/** Figures a source gives in words: "three" is 3, and "never" or "no" is 0. */
const COUNT = "zero one two three four five six seven eight nine ten eleven twelve".split(" ");
const inWords = (t) => plain(t).toLowerCase().split(/[^a-z]+/).flatMap((w) => (COUNT.includes(w) ? [String(COUNT.indexOf(w))] : ["no", "none", "never", "not", "nobody"].includes(w) ? ["0"] : []));
/** Every figure in the script must be in that fact. "Number 4" only counts the facts. */
export const strange = (text, fact) => { const ok = [...digits(fact), ...inWords(fact)]; return digits(plain(text).replace(/\bnumber [1-5]\b/gi, "").replace(/\b1 to 5\b/g, "")).filter((n) => !ok.includes(n) && !ok.some((d) => rounded(n, d))); };
export const shown = (s) => [s.say, s.before, s.big, s.unit, s.cap, s.sub, s.tag, s.cap2, s.sub2, s.tag2].filter(Boolean).join(" . ");
/** The words on screen, per kind of scene, with the longest each may be. */
export const FIELDS = { open: { title: ["First line of the title", 20], title2: ["Second line of the title", 20], cap: ["Caption", 32], sub: ["Small caption", 40] }, fact: { before: ["Word before the figure, optional", 9, true], big: ["The figure", 9], unit: ["What it counts", 18, true], cap: ["First caption", 32], sub: ["Under it", 42], tag: ["Label in the picture, optional", 16, true], cap2: ["Second caption", 32], sub2: ["Under it", 42], tag2: ["Second label, optional", 16, true], cue: ["The second caption appears at these spoken words", 60] }, end: { title: ["First line of the title", 20], title2: ["Second line of the title", 20], cap: ["Caption, optional", 32, true], sub: ["Small caption, optional", 40, true] } };
const spokenAt = (cue, say) => { const f = (t) => ` ${plain(t).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "")} `; return f(say).includes(f(cue)) && !f(say).startsWith(f(cue)); };
/** What is wrong with one scene, in words the writer can act on. */
function faults(s, name, fact, all) {
  const bad = []; if (!s.say) bad.push(`${name} has nothing to say`); for (const [k, [, max, free]] of Object.entries(FIELDS[s.role])) { if (!s[k] && !free) bad.push(`${name} is missing "${k}"`); if ((s[k] ?? "").length > max) bad.push(`"${k}" of ${name} is longer than ${max} characters`); }
  const odd = strange(shown(s), fact ? fact.text : `${all} 5`); if (odd.length) bad.push(`${name} uses ${odd.join(", ")}, which ${fact ? "its source does" : "the sources do"} not give`); if (s.role === "fact") { if (words(s.say) > 40) bad.push(`${name} is longer than 40 words`); if (s.cue && !spokenAt(s.cue, s.say)) bad.push(`"cue" of ${name} must be copied from the middle of its narration`); } return bad;
}
const readScene = (r, role) => Object.assign({ role, say: str(r?.say, 420) }, Object.fromEntries(Object.keys(FIELDS[role]).map((k) => [k, str(r?.[k], 90)])));
function readScript(r, v) {
  const all = v.facts.map((f) => f.text).join(" "), wrong = [], used = new Set(), open = { ...readScene(r?.open, "open"), picture: str(r?.open?.picture, 700) }, end = readScene(r?.end, "end"); wrong.push(...faults(open, "the opening", null, all), ...faults(end, "the ending", null, all));
  const five = list(r?.facts).slice(0, 5).map((x, i) => { const n = (num(x?.fact, 1, v.facts.length) ?? 0) - 1; if (n < 0 || used.has(n)) wrong.push("each of the five facts must be used once"); used.add(n); const s = { ...readScene(x, "fact"), fact: n, label: str(x?.label, 34) || v.facts[n]?.label || "", picture: str(x?.picture, 900) }; if (v.facts[n]) wrong.push(...faults(s, `fact ${i + 1}`, v.facts[n])); if (!s.picture) wrong.push(`fact ${i + 1} has no picture`); return s; }), scenes = [open, ...five, end], total = scenes.reduce((a, s) => a + words(s.say), 0);
  if (five.length !== 5) wrong.push("needs exactly five facts"); if (words(open.say.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? open.say) > LIMITS.hook) wrong.push(`the hook, the first sentence, must be ${LIMITS.hook} words or fewer`); for (const s of scenes) { const m = s.say.match(STALE); if (m) wrong.push(`"${m[0]}" sounds generic, so say it differently`); } const caps = scenes.flatMap((s) => [s.cap, s.cap2]).filter(Boolean).map((x) => x.toLowerCase()); if (new Set(caps).size < caps.length) wrong.push("two captions are the same"); if (words(open.say) > 30) wrong.push("the opening must be 30 words or fewer"); if (!/\?/.test(end.say)) wrong.push("the ending must ask a question"); if (total < WORDS[0] || total > WORDS[1]) wrong.push(`the narration has ${total} words and needs ${WORDS[0]} to ${WORDS[1]}`); if (!open.picture) wrong.push("the opening needs a picture"); if (new Set(five.map((s) => s.picture.toLowerCase())).size < five.length) wrong.push("every picture must be different");
  return { scenes, wrong: [...new Set(wrong)] };
}
const RULES = `- ${TONE}
- State only what the checked fact says. Write figures in digits. You may round a figure when you say it, such as "more than 14,000" for 14,125, and you may leave things out, but never add a claim, a comparison or a result of your own.
- Each fact has two halves. The first sets it up. The second is the twist, the scale or the reaction. "cue" is the first 2 to 5 words of the second half, copied exactly from "say": there the second caption and the second part of the picture appear.
- Headline: "big" is a figure or one strong word, at most 9 characters (14,125 or ZERO or BLUE). "before" is empty or one short word, such as OVER, ONLY, NEARLY or SINCE. "unit" says what is counted, at most 18 characters (ISLANDS, TONNES OF GOLD). Together they read as one line.
- "cap" and "cap2" are captions of 2 to 5 words, at most 32 characters, in sentence case. "sub" and "sub2" add one detail each, at most 42 characters. "tag" and "tag2" are optional labels inside the picture, at most 16 characters, such as "SINCE 1964". Leave them empty unless they add something.
- "picture" describes one illustration in English: the setting first, then the main subject, then exactly what appears when the narrator reaches the second half. It shows this fact and nothing else. No text, numbers, flags or logos in it, and no real, recognisable person. Every picture is different.
${PICTURE_TEXT}`;
async function script(v, signal, wish = "", who = "The CEO") {
  step(`Sofea is writing "${v.title}"`); const brief = `Write the narration and the words on screen for this video: "${v.title}". The opening idea is: ${v.hook}\nIt should run about ${v.seconds} seconds, so aim for 160 words in all, never fewer than ${WORDS[0]} or more than ${WORDS[1]}. That is about 20 to 27 words for each fact. Count them.
${strategy(v)}${wishes(v)}${STANDARD_TEXT}
CHECKED FACTS, the only claims you may make:\n${v.facts.map((f, i) => `${i + 1}. ${f.text}`).join("\n")}
${wish ? `This is a rewrite. ${who} asked for: ${wish}\nChange what that needs, and keep what already works.\nThe last version was: ${JSON.stringify(v.script?.scenes ?? [])}\n` : ""}Structure, always the same:
- The opening hooks in its first sentence, at most ${LIMITS.hook} words, because people decide in three seconds. It says what the five facts are about and teases number five. Its title is in two short lines, such as "5 JAPAN FACTS" and "YOU WILL LOVE". Its caption teases number five, and the small caption is "Watch until the end". Its picture is only the background: ${v.country ? "the country's best-known landscape, because the presenter and the flag stand in front of it" : "a scene that sums up the topic, with its main object on the left, because the presenter stands on the right"}.
- The five facts, the best one last. They begin loosely, like the examples: "So,", "Next,", "Okay,", "Number 4.", "Okay, number 5."
- The ending is two short questions. ${v.country ? 'The last one is "And tell me, which country should I do next?"' : 'The last one asks what we should do next.'} Its title is in two short lines, such as "WHICH ONE" and "SURPRISED YOU?". Its caption is "Comment a number, 1 to 5" and its small caption stays empty. Never ask people to follow. This is only the default for the end card. If the CEO's standing rules say what it may show, they win: write exactly those words across title and title2, and leave its cap and sub empty.
Rules:\n${RULES}
Return only JSON: {"open":{"say":"","title":"","title2":"","cap":"","sub":"","picture":""},"facts":[{"fact":1,"label":"the subject, 1 to 3 words","say":"","before":"","big":"","unit":"","cap":"","sub":"","tag":"","cue":"","cap2":"","sub2":"","tag2":"","picture":""}],"end":{"say":"","title":"","title2":"","cap":"","sub":""}}`;
  const again = (raw, why) => twice(() => ask("copywriter", `${brief}\n\n${why} Your last version: ${JSON.stringify(raw)}\nFix every one and return the full JSON again.`, signal));
  const settle = async (raw) => { let r = readScript(raw, v); for (let n = 0; n < 3 && r.wrong.length; n++) { step(`Sofea is fixing "${v.title}"`); raw = await again(raw, `Your last version had these problems: ${r.wrong.join("; ")}.`); r = readScript(raw, v); } if (r.wrong.length) throw new Problem(`The script did not pass its checks: ${r.wrong.join("; ")}.`); return [raw, r]; };
  let [raw, r] = await settle(await twice(() => ask("copywriter", brief, signal)));
  const judge = (s) => { step(`Farah is comparing the script with its sources`); return twice(() => ask("content", `Compare each scene with its checked fact. Report only real problems: a claim the fact does not support, a changed meaning, or an exaggeration. Leaving something out, rounding a figure openly, a joke or a personal reaction such as "Honestly, same." is fine. So are a loose or playful paraphrase, a name left for the screen, and a connection to the topic that the title already makes. If you decide something is acceptable, leave it out. "serious" is true only when a viewer would come away believing something untrue.\n${s.scenes.map((x, i) => (x.role === "fact" ? `Scene ${i}: says "${x.say}" Shows: ${shown({ ...x, say: "" })}. Checked fact: ${v.facts[x.fact].text}` : `Scene ${i}: says "${x.say}" Shows "${x.title} ${x.title2}", "${x.cap}"`)).join("\n")}\n\nReturn only JSON: {"problems":[{"scene":1,"problem":"one sentence","serious":true}]}, with an empty list if all is well.`, signal)).then((x) => list(x?.problems).filter((p) => p?.serious !== false).map((p) => `scene ${num(p?.scene, 0, 6) ?? "?"}: ${str(p?.problem, 240)}`)); };
  // A claim its source does not support always stops the video, but Sofea gets three tries to put it right.
  let issues = await judge(r); for (let n = 0; n < 3 && issues.length; n++) { step(`Sofea is correcting "${v.title}"`); [raw, r] = await settle(await again(raw, `Farah found these problems in your last version: ${issues.join("; ")}.`)); issues = await judge(r); }
  if (issues.length) throw new Problem(`The script still says things its sources do not: ${issues.join("; ")}`);
  return { scenes: r.scenes };
}
/** Danial reviews the script, sends back what is flat, and writes the brief that Kavin produces from. */
async function direction(v, signal, again = false) {
  step(again ? "Danial is reading the new script" : "Danial is reviewing the script and planning the look"); const S = v.script.scenes, brief = `Direct the video "${v.title}". This is Sofea's script, scene by scene:
${S.map((s, i) => `${i}. says "${s.say}" Shows: ${shown({ ...s, say: "" }) || `${s.title} ${s.title2}`}.${s.cue ? ` The second half starts at "${s.cue}".` : ""}${s.picture ? ` Her idea for the picture: ${s.picture}` : ""}`).join("\n")}
${strategy(v)}${wishes(v)}${STANDARD_TEXT}
First review the script as a strict director. ${again ? "Sofea has already corrected it once, so report only what is still seriously wrong." : "Does the hook land, does every fact have a twist, does anything repeat or drag?"} Send back only what really weakens the video, and at most three scenes. The facts themselves are checked, so do not ask for new ones.
Then plan the visuals. For scenes 0 to 5 write the illustration that Kavin will draw: the setting, the main subject, and what appears when the narrator reaches the second half. It must show exactly that fact. Change Sofea's idea wherever yours is stronger. Vary the subject, place and time of day, so no two scenes feel alike.
${PICTURE_TEXT}
 No text, numbers, flags, logos or real people in a picture. ${v.country ? "In scene 0 a presenter and the country's flag stand in front, so it is scenery only." : "In scene 0 the presenter stands on the right, so the main object is on the left."}
camera, for each scene: ${Object.entries(CAMERAS).map(([k, t]) => `${k} (${t})`).join(", ")}. Choose what helps the story, and vary it.
The design comes from the studio's set. It should suit the topic, and differ from our last videos: ${completed().filter((x) => x !== v).slice(0, 4).map((x) => (x.look ? `${x.title}: ${x.look.frame}, ${x.look.accent}` : "")).filter(Boolean).join("; ") || "none yet"}.
frame, the shape around the pictures: ${FRAMES.join(", ")}. pattern, faint in the background: ${PATTERNS.join(", ")}. accent: ${Object.keys(ACCENTS).join(", ")}. shirt, which the presenter wears: ${Object.keys(SHIRTS).join(", ")}. moods, the background of scenes 0 to 5, six different ones: ${Object.keys(MOODS).join(", ")}.
music: ${TRACKS.map((t, i) => `${i} is ${t}`).join(", ")}.
delivery, how the narrator reads this one, agreed with Kavin. It should fit the topic: ${Object.entries(DELIVERIES).map(([k, [t]]) => `${k} (${t.toLowerCase()})`).join(", ")}. The CEO's own videos are lively, so choose something else only when the topic asks for it.
Return only JSON: {"delivery":"","problems":[{"scene":1,"problem":"what is weak and what you want instead, one or two sentences"}],"concept":"the visual idea of the whole video, one or two sentences","mood":"three or four words","frame":"","pattern":"","accent":"","shirt":"","moods":["","","","","",""],"music":0,"scenes":[{"scene":0,"picture":"","camera":"push","purpose":"what this scene does for the story, a few words"}],"brief":"your message to Kavin, two or three sentences in your own voice: what matters most in this one"}`;
  const read = (r) => ({ problems: list(r?.problems).map((p) => ({ scene: num(p?.scene, 0, 6), problem: str(p?.problem, 300) })).filter((p) => p.scene != null && p.problem).slice(0, 3), concept: str(r?.concept, 500), mood: str(r?.mood, 80), delivery: Object.hasOwn(DELIVERIES, r?.delivery) ? r.delivery : "", brief: str(r?.brief, 600), music: num(r?.music, 0, 3) ?? 0, look: lookOf(r ?? {}, [...v.id].reduce((a, c) => a + c.charCodeAt(0), 0)), scenes: [0, 1, 2, 3, 4, 5].map((i) => { const x = list(r?.scenes).find((y) => Number(y?.scene) === i); return { picture: str(x?.picture, 900), camera: Object.hasOwn(CAMERAS, x?.camera) ? x.camera : "push", purpose: str(x?.purpose, 160) }; }) });
  const ok = (d) => d.concept && d.brief && d.scenes.every((s) => s.picture) && new Set(d.scenes.map((s) => s.picture.toLowerCase())).size === 6; let d = read(await twice(() => ask("creative", brief, signal))); if (!ok(d)) d = read(await twice(() => ask("creative", `${brief}\nYour last answer was incomplete. Give all six scenes, each with a different picture, the concept and the brief.`, signal))); if (!ok(d)) throw new Problem("Danial's direction came back incomplete. Try again."); return d;
}
/** Script to direction, with one real round of changes between Danial and Sofea. */
async function directed(v, signal, keep) {
  let d = await direction(v, signal); if (d.problems.length) {
    const note = d.problems.map((p) => `scene ${p.scene}: ${p.problem}`).join("; "); await tell(v, "creative", "copywriter", `not there yet. ${d.problems.map((p) => p.problem).join(" ")}`); await keep(); v.script = await script(v, signal, note, "Danial, the Creative Director,"); v.recaption = true; await tell(v, "copywriter", "creative", `fair. I changed ${d.problems.length === 1 ? "that scene" : "those scenes"}, have another look.`); d = await direction(v, signal, true);
  }
  for (const [i, s] of d.scenes.entries()) Object.assign(v.script.scenes[i], { picture: s.picture, camera: s.camera, purpose: s.purpose }); v.look = d.look; v.direction = { concept: d.concept, mood: d.mood, brief: d.brief, music: d.music, at: Date.now() }; if (d.delivery && !v.chosen && !v.voiced) { v.delivery = d.delivery; v.cast = Date.now(); } await tell(v, "creative", "producer", d.brief); log("creative", `Directed "${v.title}"`);
}

/* Pictures */
const STYLE = `STUDIO STYLE, the same for every picture in every video:
- Flat vector illustration like a premium animated explainer. Clean shapes with NO outlines. Depth comes from two or three tones per object, soft linear gradients in skies and water, and overlapping layers from far to near.
- A complete scene, not an icon: sky or room, far background, middle ground, foreground. Rich, slightly dusky, harmonious colours, with one warm accent.
- Fills the whole 800 by 800 square edge to edge. The picture is cut to a circle, a square or a wide band, so keep everything that matters within 290 units of the centre at 400,400. Leave the lower left corner calm, because the presenter's small portrait covers it, and the top 130 units calm, because a label can stand there.
- The main subject is large, 380 to 560 units across, recognisable at a glance, with correct proportions and parts that join up. People are simple rounded cartoon figures with dot eyes, never a real person.`;
async function draw(v, i, signal, note = "") {
  const s = v.script.scenes[i], text = `Draw one picture as SVG for the video "${v.title}".\nWhat it shows: ${s.picture}\n${s.role === "fact" ? `The fact it must represent accurately: ${v.facts[s.fact].text}\nThe narrator says: ${s.say}\nThe second half starts at: "${s.cue}"` : `It is the background of the opening. ${v.country ? "A flag stands on the left and the presenter on the right, in front of it, so show" : "The presenter stands on the right, in front of it, so keep the main object on the left and show"} the scenery large and simple, with nothing important at the lower right. Use only data-step 0.`}\n${STYLE}
${v.direction ? `Danial's direction for the whole video: ${v.direction.concept} Mood: ${v.direction.mood}. This scene: ${s.purpose || "tells its fact"}. Camera: ${CAMERAS[s.camera] ?? CAMERAS.push}.\n` : ""}Rules: viewBox="0 0 800 800". The first element is a full 800 by 800 background. Build the picture from 6 to 14 top-level <g> layers, back to front. Give each layer two attributes:
data-step: "0" is there from the start, "1" pops in one after another as the scene opens, "2" pops in when the narrator reaches the second half. A layer that must be gone in the second half, such as a ban sign that is lifted, also gets data-until="2". The setting is 0. Use 2 to 5 layers with step 1 and 1 to 4 with step 2, so the picture tells the story as it is told.
data-move: "still", "float" (drifts up and down), "sway" (rocks around its foot, for trees, animals, people), "spin" (turns around its own middle), "pulse" (grows and shrinks, for glows), "slide" (moves sideways, for trains, boats, clouds) or "rise" (comes up into place). At least three layers move.
Each layer with step 1 or 2, or that moves, holds one whole object, and what is behind it must be complete.
Only path, rect, circle, ellipse, polygon, polyline, line, g and gradients, with attributes, not style blocks. No text, letters, numbers or logos. Under 16,000 characters.${note ? `\nYour last picture was sent back: ${note}` : ""}\nReturn only the SVG.`; let why = "";
  for (let n = 0; ; n++) { const t = await write("producer", why ? `${text}\nYour last try could not be used because ${why}. Correct that.` : text, signal); try { return await readArt(t); } catch (e) { why = e.message; if (n) throw new Problem(`Kavin could not draw the picture for scene ${i + 1}: ${why}.`); } }
}
const saved = async (id) => { const d = await (await store)?.doc(`art/${id}`).get(); return d?.exists ? d.data() : null; };
const artId = (v, i) => `${v.id}-pic-${i}`;
const loaded = new Map();
/** The six pictures. Each is saved by itself, so only a missing one is drawn. */
export async function pictures(v, signal, make = true) {
  const all = []; for (const [i, s] of v.script.scenes.entries()) { if (!s.picture) continue; const id = artId(v, i); let a = loaded.get(id); if (a?.what !== s.picture) { a = null; const d = await saved(id).catch(() => null); if (d && d.what === s.picture) try { a = { ...(await readArt(d.svg)), what: s.picture }; } catch { /* drawn again below */ } }
    if (!a) { if (!make) throw new Problem("A picture is missing. Press New picture on its scene."); step(`Kavin is drawing picture ${i + 1} of 6`); const art = await draw(v, i, signal, s.sent); await put("art", { id, what: s.picture, svg: art.svg }); a = { ...art, what: s.picture }; } loaded.set(id, a); all[i] = a; }
  if (v.script.scenes[0].front && all[0]) { const d = await saved(artId(v, "front")).catch(() => null); if (d) all[0] = { ...all[0], front: await readArt(d.svg, false) }; } return all;
}
const jpeg = (c) => new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
/** Danial checks the pictures against his brief, and Kavin redraws the ones he turns down. */
async function lookOver(v, arts, signal) {
  const canSee = (await (await ai)?.limits().catch(() => null))?.images; if (!canSee) return; await loadFont();
  for (let round = 0, which = arts.map((_, i) => i); round < 2 && which.length; round++) {
    step(round ? "Danial is checking the new pictures" : "Danial is checking all the pictures"); const c = document.createElement("canvas"), x = c.getContext("2d"), side = 420; c.width = side * 3; c.height = side * Math.ceil(which.length / 3); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    which.forEach((i, k) => { const cx = side * (k % 3) + side / 2, cy = side * Math.floor(k / 3) + side / 2; x.save(); x.beginPath(); x.arc(cx, cy, side / 2 - 12, 0, 7); x.clip(); x.drawImage(arts[i].whole, cx - side / 2 + 12, cy - side / 2 + 12, side - 24, side - 24); x.restore(); x.fillStyle = "#1b1f3b"; x.font = "44px FilmHead"; x.textAlign = "left"; x.fillText(String(i), side * (k % 3) + 14, side * Math.floor(k / 3) + 50); });
    const r = await optional(async () => ask("creative", `The attached sheet shows illustrations for "${v.title}", each with its number in the corner. In the video they are framed, and here they are cut to circles.\n${which.map((i) => `${i}: ${v.script.scenes[i].picture}`).join("\n")}\nThey show the last moment, with every part in place. Look at each one as a strict art director, through the eyes of a viewer who never read the brief. The brief is a guide, so a detail that is left out or simplified is fine. Send back only a picture whose subject is not recognisable or too small, shows the wrong thing, has broken or floating parts, or is cut off badly by the circle. Small imperfections are fine.\nReturn only JSON: {"redraw":[{"number":1,"problem":"what to fix, one or two concrete sentences"}]}, with an empty list if all are good.`, signal, { images: [await jpeg(c)] }));
    const bad = list(r?.redraw).map((b) => ({ i: num(b?.number, 0, 5), note: str(b?.problem, 400) })).filter((b) => b.i != null && which.includes(b.i) && b.note).slice(0, 4); if (round) { for (const b of bad) v.script.scenes[b.i].doubt = b.note; return; } if (bad.length) await tell(v, "creative", "producer", `I'm sending back ${bad.length === 1 ? "one picture" : `${bad.length} pictures`}. ${SCENES(bad[0].i)}: ${bad[0].note}`);
    for (const b of bad) { step(`Kavin is redrawing picture ${b.i + 1}`); const art = await draw(v, b.i, signal, b.note), id = artId(v, b.i); await put("art", { id, what: v.script.scenes[b.i].picture, svg: art.svg }); arts[b.i] = { ...art, what: v.script.scenes[b.i].picture, front: arts[b.i]?.front }; loaded.set(id, arts[b.i]); } which = bad.map((b) => b.i);
  }
}

/** What always stands before the opening picture, which the ending uses again. Nobody can move it, so the picture has to suit it. */
const infront = (v) => `${v.script?.scenes[0].front ? `In front of everything, in the opening and the ending, stands a fixed row the CEO asked for: ${v.script.scenes[0].front} It is right as it is, cut off by the frame on purpose, and it is not part of the picture you judge or plan. ` : ""}${v.country ? "The country's flag always covers the left half and the presenter the right half, from a third of the way down, and neither can be moved or made smaller. So it is simple scenery that sums up the topic, with nothing in the middle or lower part that has to be seen whole. Something that matters can only stand small in the top third." : "The presenter always covers the right half and cannot be moved. So the main subject stands whole in the left half, and nothing that has to be seen whole or counted reaches the right half."}`;
/** Farah confirms the storyboard before anything is rendered. What is wrong is changed first, and Farah looks again. */
async function checkBoard(v, take, arts, signal, keep) {
  if (boarded(v)) return take; mark(v, "board", "doing"); await keep(); const canSee = (await (await ai)?.limits().catch(() => null))?.images; let still = "";
  for (let round = 0; round < 3; round++) {
    step("Kavin is putting the storyboard together"); const images = canSee ? [await storyboard({ ...plan(v, take), arts })] : []; await tell(v, "producer", "content", round ? "that's changed. New storyboard is with you, have another look." : `the storyboard of "${v.title}" is with you: every picture, every caption and the end card. I don't render before your yes.`);
    step(round ? "Farah is checking the new storyboard" : "Farah is checking the storyboard"); const S = v.script.scenes, r = await twice(() => ask("content", `Kavin sends you the storyboard of "${v.title}" before rendering. ${images.length ? `The attached sheet shows every scene as it will be filmed. For a fact, a is while the first caption shows and b at the end of the scene, with the second caption. The presenter, the flag and the numbered dots belong to the studio's design. ${infront(v)} If something important is covered in scene 0 or in the ending, ask for another picture in scene 0, never for a moved flag or presenter.` : "Pictures cannot be shown to you here, so judge the words."}\n${S.map((s, i) => `Scene ${i}: narrator says "${s.say}" On screen: ${[s.title, s.title2, s.before, s.big, s.unit, s.tag, s.tag2, s.cap, s.sub, s.cap2, s.sub2].filter(Boolean).join(" / ")}${s.picture ? ` Picture: ${s.picture}` : ""}`).join("\n")}\nChecked facts:\n${v.facts.map((f) => `- ${f.text}`).join("\n")}\nCheck that every picture shows what is said and is whole and recognisable, that every caption and figure is right, spelled right, readable and not covered, that the end card is right, and that the CEO's standing rules are kept. Movement, sound and pace come later, in the finished video. Stop only what a viewer would notice; small imperfections are fine.${round ? ` You sent back last time: ${still}` : ""}\nReturn only JSON: {"confirmed":true or false,"message":"what you write to Kavin in the chat, one or two natural sentences","fix":[{"scene":0,"part":"picture or text","problem":"what is wrong and what it should be, concrete"}]}. fix is empty when you confirm.`, signal, { images }));
    const bad = list(r?.fix).map((b) => ({ i: num(b?.scene, 0, S.length - 1), part: /pic/i.test(b?.part) ? "picture" : "text", note: str(b?.problem, 400) })).filter((b) => b.i != null && b.note).map((b) => (b.part === "picture" && b.i === S.length - 1 ? { ...b, i: 0 } : b)).filter((b, n, all) => all.findIndex((x) => x.i === b.i && x.part === b.part) === n).slice(0, 5);
    if (r?.confirmed === true && !bad.length) { v.board = { key: boardKey(v), at: Date.now() }; await tell(v, "content", "producer", str(r.message, 300) || "storyboard confirmed. You can render."); log("content", `Confirmed the storyboard of "${v.title}"`); mark(v, "board", "done"); await keep(); return take; }
    still = bad.map((b) => `Scene ${b.i}, ${b.part}: ${b.note}`).join(" ") || str(r?.message, 300) || "no reason given"; await tell(v, "content", "producer", str(r?.message, 300) || still); log("content", `Sent the storyboard of "${v.title}" back: ${still}`); if (round === 2) break;
    for (const b of bad) if (b.part === "text") await rephrase(v, b.i, b.note, signal); else { const i = Math.min(5, b.i), id = artId(v, i); if (round || !i) S[i].picture = await replan(v, i, b.note, signal); step(`Kavin is redrawing picture ${i + 1}`); const art = await draw(v, i, signal, b.note); await put("art", { id, what: S[i].picture, svg: art.svg }); arts[i] = { ...art, what: S[i].picture, front: arts[i]?.front }; loaded.set(id, arts[i]); v.drawn = Date.now(); }
    if (!(await loadTake(v))) { await narrate(v, signal); v.voiced = true; } take = await loadTake(v); await keep();
  }
  throw new Problem(`Farah has not confirmed the storyboard yet, so nothing was rendered: ${still}`);
}

/* The narration */
const PIECE = 100_000; export const spoken = (v) => v.script.scenes.map((s) => s.say); const same = (a, b) => list(a).join("\n") === b.join("\n");
export async function clearTake(id, keep = 0) { const d = await saved(id).catch(() => null); if (!d) return; await Promise.all([...Array(d.pieces).keys()].filter((k) => k >= keep).map((k) => drop("art", `${id}-${k}`))); if (!keep) await drop("art", id); }
/** The saved narration by the chosen narrator, if the words are still the same. */
export async function loadTake(v) { const id = `${v.id}-${v.voice === OWN ? "own" : "voice"}`, d = await saved(id); if (!d || !same(d.says, spoken(v)) || (d.by && (d.by !== v.voice || d.delivery !== v.delivery))) return null; const all = await Promise.all([...Array(d.pieces).keys()].map((k) => saved(`${id}-${k}`))); if (all.some((p) => p?.at !== d.at)) return null; return { line: await unpackLine(all.map((p) => p.sound).join("")), marks: d.marks, says: d.says, at: d.at, ...(d.by && { by: d.by, delivery: d.delivery }) }; }
export async function saveTake(v, take) { const id = `${v.id}-${take.by ? "voice" : "own"}`, sound = await packLine(take.line), at = take.at = Date.now(), pieces = Math.ceil(sound.length / PIECE); await clearTake(id, pieces); for (let k = 0; k < pieces; k++) await put("art", { id: `${id}-${k}`, at, sound: sound.slice(k * PIECE, (k + 1) * PIECE) }); await put("art", { id, at, pieces, says: take.says, marks: take.marks, ...(take.by && { by: take.by, delivery: take.delivery }) }); }
/** Names the voice may trip over, written the way they sound. Only the voice reads them: the screen keeps the right spelling. */
export const aloud = (v) => (t) => list(v.sounds).reduce((x, { word, as }) => x.replaceAll(new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "giu"), as), t);
export const readSounds = (all) => list(all).map((x) => ({ word: str(x?.word, 50), as: str(x?.as, 80) })).filter((x) => /\p{L}/u.test(x.word) && /^[\p{L}\p{M}\s'’.-]+$/u.test(x.as) && x.word.toLowerCase() !== x.as.toLowerCase()).slice(0, 12);
async function pronounce(v, signal) {
  step("Kavin is preparing the pronunciation"); const r = await optional(async () => ask("producer", `An English text-to-speech voice will read this narration:\n${spoken(v).join("\n")}\nList only the foreign names and unusual words it would probably say wrong, and write each one with plain English letters the way it should sound, such as "Thingvellir" as "Thing-vet-leer". Leave out ordinary English words and well-known names such as Japan or Guinness. ${v.soundNote ? `This was said about the last recording: ${v.soundNote} ` : ""}If nothing is difficult, return an empty list.\nReturn only JSON: {"sounds":[{"word":"exactly as written","as":""}]}`, signal)); const all = spoken(v).join(" ").toLowerCase(); v.sounds = readSounds(r?.sounds).filter((x) => all.includes(x.word.toLowerCase())); v.soundsFor = spoken(v).join("\n");
}
export async function narrate(v, signal) {
  if (v.voice === OWN) throw new Problem("Record your narration on the video's page first, or choose an AI voice."); if (!v.soundsByHand && v.soundsFor !== spoken(v).join("\n")) { await pronounce(v, signal); await put("videos", v); } const title = `Kavin is recording ${NARRATORS[v.voice].name}. The first time takes longer, because the voice has to load`; step(title, 0);
  const take = { ...(await speak(v.voice, spoken(v), "en", v.delivery, signal, (x) => step(title, x), aloud(v))), delivery: v.delivery }; await saveTake(v, take); log("producer", `Recorded the narration of "${v.title}" with ${NARRATORS[v.voice].name}`); return take;
}
/** The natural pace, nudged by at most a tenth so the video stays between 45 and 75 seconds. */
export function pace(v, take) { const t = direct(v.script.scenes, take).total; return t > LONG ? Math.min(1.1, t / (LONG - 0.5)) : t < SHORT ? Math.max(0.92, t / (SHORT + 0.5)) : 1; }
/** What the film is made from. */
export const plan = (v, take) => ({ scenes: v.script.scenes, take, track: musicOf(v), speed: take ? pace(v, take) : 1, look: lookOf(v.look, 1), country: v.country });
/** The studio's own music, for Danial to choose from. */
export const TRACKS = ["warm and curious, mid-tempo", "bright and cheerful, mid-tempo", "wistful and mysterious, the quickest", "calm and wide, the slowest"];
export const musicOf = (v) => v.music ?? data.settings.music ?? v.direction?.music ?? [...v.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 4;

/* The posting texts */
export const PLATFORMS = { tiktok: "TikTok", instagram: "Instagram Reels", youtube: "YouTube Shorts" };
/** The hashtags for one platform, or every one of them. Older videos have a single list. */
export const list5 = (c, k) => [...new Set(k ? (c?.tags?.[k] ?? list(c?.hashtags)) : c?.tags ? Object.values(c.tags).flat() : list(c?.hashtags))];
const EMPTY = /^(fyp|foryou|foryoupage|viral|viralvideo|trending|trend|explore|explorepage|xyzbca)$/, tidy = (t) => str(t, 40).toLowerCase().replace(/[^\p{L}\p{N}_]/gu, "");
/** Eight words in a row that the narrator also says. */
const echo = (text, said) => { const f = (t) => plain(t).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean), a = f(text), b = ` ${f(said).join(" ")} `; return a.some((_, i) => i + 8 <= a.length && b.includes(` ${a.slice(i, i + 8).join(" ")} `)); };
/** Title, captions for three platforms, researched hashtags and pinned comment. */
export async function caption(v, signal, wish = "") {
  step(`Sofea is writing the posting texts for "${v.title}"`); const said = v.script.scenes.map((s) => s.say).join(" "), all = v.facts.map((f) => f.text).join(" "), brief = `Write the posting texts for this video.\nWorking title: ${v.title}\nNarration: ${said}\nChecked facts: ${all}\n${strategy(v)}${wish ? `This is a rewrite. Change this: ${wish}\nThe last version was: ${JSON.stringify(v.captions ?? {})}\n` : ""}Write like a real person who runs a small facts account. A caption makes people curious and adds something the narrator does not say, taken from the checked facts. Do not repeat the narration, do not give away the best part, and use no fact or figure from anywhere else. No clichés, no wall of emojis, no clickbait that the video does not answer.
Hashtags: search the web for the tags people really use for this subject on TikTok, Instagram and YouTube. For each platform choose 3 to 5 that fit this video exactly, mixing niche ones with one or two broad ones. No generic tags such as fyp or viral. Do not claim that a tag is trending unless a page you found says so.
Return only JSON: {"title":"an engaging title for the video, at most 70 characters","tiktok":"1 or 2 short lines and a question, at most 200 characters","instagram":"3 to 5 short lines with line breaks, a question at the end, at most 600 characters","youtube":"a title-like first line, then 2 sentences, at most 400 characters","pinned":"the comment we pin: it starts a conversation or adds one checked detail, at most 200 characters","tags":{"tiktok":["without #"],"instagram":[""],"youtube":[""]},"tagNotes":[{"tag":"","kind":"niche or broad","why":"why it fits, a few words"}]}. Put no hashtags in the captions, and never ask people to follow.`;
  const read = ({ value: r, found }) => {
    const c = { title: str(r?.title, 100), tiktok: str(r?.tiktok, 400), instagram: str(r?.instagram, 1200), youtube: str(r?.youtube, 800), pinned: str(r?.pinned, 300), tags: Object.fromEntries(Object.keys(PLATFORMS).map((k) => [k, [...new Set(list(r?.tags?.[k]).map(tidy).filter((t) => t && !EMPTY.test(t)))].slice(0, 5)])), tagNotes: list(r?.tagNotes).map((t) => ({ tag: tidy(t?.tag), kind: /broad/i.test(t?.kind) ? "broad" : "niche", why: str(t?.why, 140) })).filter((t) => t.tag), pages: found.slice(0, 4) }, text = [c.title, c.tiktok, c.instagram, c.youtube, c.pinned].join(" "), bad = [];
    for (const k of ["title", "tiktok", "instagram", "youtube", "pinned"]) if (!c[k]) bad.push(`"${k}" is missing`); for (const [k, name] of Object.entries(PLATFORMS)) { if (c.tags[k].length < 3) bad.push(`${name} needs at least 3 fitting hashtags`); if (echo(c[k], said)) bad.push(`the ${name} caption repeats the narration`); }
    const used = c.tagNotes.filter((t) => list5(c).includes(t.tag)); if (!used.some((t) => t.kind === "broad") || !used.some((t) => t.kind === "niche")) bad.push("the hashtags need both niche and broad ones, each explained in tagNotes"); const odd = strange(text, `${all} ${said} ${v.title} 5`), old = text.match(STALE); if (odd.length) bad.push(`${odd.join(", ")} is not in the video or its facts`); if (old) bad.push(`"${old[0]}" sounds generic`); if (new Set([c.tiktok, c.instagram, c.youtube]).size < 3) bad.push("each platform needs its own version"); return { c, bad };
  };
  let r = read(await twice(() => search("copywriter", brief, signal))); for (let n = 0; n < 2 && r.bad.length; n++) r = read(await twice(() => search("copywriter", `${brief}\nYour last answer had these problems: ${r.bad.join("; ")}. Your last answer: ${JSON.stringify(r.c)}\nCorrect them and return the full JSON again.`, signal))); if (r.bad.length) throw new Problem(`The posting texts did not pass their checks: ${r.bad.join("; ")}. Try again.`); return r.c;
}
export async function recaption(v, wish, signal) { const before = counted(); v.captions = await caption(v, signal, wish || "a clearly different version"); v.recaption = false; v.replies = (v.replies ?? 0) + counted() - before; await put("videos", v); }

/* Farah sends work back */
/** The team talks it through, and each task is really done by the person it was given to. What must be remade is marked on the video. */
async function correct(v, signal, keep) {
  const tasks = v.plan?.length ? v.plan.map((id) => data.tasks.get(id)).filter((t) => t?.status === "doing") : [], todo = v.plan?.length ? tasks : await huddle(v, signal); v.plan = todo.map((t) => t.id); await keep();
  const by = (...k) => todo.filter((t) => t.status === "doing" && k.includes(t.kind)), at = (t) => t.scene ?? 0; let scenes = v.script.scenes;
  for (const t of by("facts")) { const s = scenes[at(t)], f = s?.role === "fact" ? v.facts[s.fact] : null; if (!f) { t.kind = "text"; continue; } step(`Aina is checking the fact in scene ${at(t)} again`); const { good, bad } = await verify(v, [f], signal); if (!good.length) { v.dropped = [...list(v.dropped), ...bad].slice(-12); t.kind = "swap"; await tell(v, "researcher", "content", `you were right, ${f.label} does not hold up. I'm taking it out and finding another one.`); continue; } Object.assign(f, good[0], { label: f.label }); await rephrase(v, at(t), `The checked fact is now: ${f.text} ${t.text}`, signal); await close(t, `Checked again. It stands as: ${f.text}`); await keep(); }
  for (const t of by("swap").sort((a, b) => at(b) - at(a))) { if (scenes[at(t)]?.role !== "fact" || !(await swap(v, at(t), t.text, signal))) { t.kind = "idea"; continue; } scenes = v.script.scenes; await close(t, "Replaced by another checked fact."); await keep(); }
  const write = by("text", "hook", "measured").filter((t) => t.to === "copywriter" || t.kind !== "measured");
  if (write.length > 2 || write.some((t) => t.kind === "measured")) { const old = v.script.scenes, next = await script(v, signal, write.map((t) => `scene ${at(t)}: ${t.text}`).join("; "), "The team, after talking with Farah,"); carry(old, next.scenes); v.script = next; v.recaption = true; } else for (const t of write) await rephrase(v, at(t), t.text, signal);
  for (const t of write) await close(t, "Rewritten."); if (write.length) await keep();
  const posting = by("posting"); if (posting.length) { v.captions = await caption(v, signal, posting.map((t) => t.text).join("; ")); for (const t of posting) await close(t, "New posting texts written."); await keep(); }
  for (const t of by("idea", "picture")) { const i = Math.min(5, at(t)), s = v.script.scenes[i]; if (!s?.picture || s.sent) { await close(t, "Covered by the new picture of this scene."); continue; } if (t.kind === "idea" || s.redrawn || s.picture.length > 420) { s.picture = await replan(v, i, t.text, signal); delete s.redrawn; } else { s.redrawn = true; loaded.delete(artId(v, i)); await drop("art", artId(v, i)).catch(() => {}); } s.sent = t.text; v.drawn = 0; await close(t, t.kind === "idea" ? `New idea for the picture: ${s.picture.slice(0, 200)}` : "Sent to be drawn again."); }
  const again = by("voice"); if (again.length) { await clearTake(`${v.id}-voice`); v.voiced = false; v.soundsFor = ""; v.soundNote = again.map((t) => t.text).join(" "); for (const t of again) await close(t, "Recording it again."); }
  for (const t of todo.filter((x) => x.status === "doing")) await close(t, "Cutting it again."); v.stale = Boolean(v.asset); v.voiced &&= Boolean(await loadTake(v).catch(() => null)); delete v.plan; await keep();
}
/** One fact leaves the video and another checked one takes its place. The other scenes keep their pictures. */
async function swap(v, i, wish, signal) {
  const S = v.script.scenes, gone = S[i].fact, was = v.facts[gone]; if (v.facts.length < 6) { const avoid = [...v.facts, ...list(v.dropped)].map((f) => f.text), next = await research(v, signal, 4, avoid); if (!next.length) return false; const { good } = await verify(v, next, signal); if (!good.length) return false; v.facts.push(...good.sort((a, b) => b.surprise - a.surprise).slice(0, 2)); }
  v.facts.splice(gone, 1); v.dropped = [...list(v.dropped), { text: was.text, note: "Swapped for another fact by the team." }].slice(-12); for (const s of S) if (s.role === "fact") s.fact = s.fact === gone ? -1 : s.fact - (s.fact > gone ? 1 : 0); const kept = S.filter((s) => s.fact >= 0).map((s) => s.fact + 1), old = S.map((s) => ({ ...s }));
  const next = await script(v, signal, `scene ${i}, about ${was.label}, is taken out. Use another checked fact in its place and keep the facts numbered ${kept.join(", ")}, with their words. ${wish}`, "The team"); carry(old, next.scenes); v.script = next; v.recaption = true; v.drawn = 0; return true;
}
const SCENES = (i) => (!i ? "Opening" : i === 6 ? "Ending" : `Fact ${i}`);
/** Scenes whose fact stayed keep their direction, so only what changed is drawn again. */
const carry = (old, next) => { for (const x of next) { const was = old.find((y) => y.role === x.role && y.fact === x.fact); if (was) Object.assign(x, { picture: was.picture, camera: was.camera, purpose: was.purpose }); } };

/** The words of the end card when the CEO's rules in Settings fix them, such as: The end card of every video says only "Follow for the next country". */
export const endWords = (rules) => /end card[^"“”.]*\bonly\s*["“]([^"“”]{3,60})["”]/i.exec(rules ?? "")?.[1].trim().replace(/[.!]+$/, "") ?? "";
/** Puts exactly those words on the end card and nothing else. The narration stays. */
export function endCard(v) {
  const want = endWords(data.settings.rules), s = v.script?.scenes.at(-1); if (!want || s?.role !== "end") return false; const now = [s.title, s.title2, s.cap, s.sub].filter(Boolean).join(" "); if (now.toLowerCase() === want.toLowerCase()) return false;
  const w = want.split(/\s+/), sizes = w.slice(1).map((_, i) => Math.max(w.slice(0, i + 1).join(" ").length, w.slice(i + 1).join(" ").length) + (/^(the|a|an|for|of|to)$/i.test(w[i]) && w[i + 1] && !/^(the|a|an)$/i.test(w[i + 1]) ? 9 : 0)), cut = w.length > 1 ? sizes.lastIndexOf(Math.min(...sizes)) + 1 : 1;
  Object.assign(s, { title: w.slice(0, cut).join(" ").toUpperCase(), title2: w.slice(cut).join(" ").toUpperCase(), cap: "", sub: "" }); return true;
}

/* Production */
/** Waits for the CEO, or for the computer that can film. */
export const held = (v) => (v.waits === "film" ? !doc.canFilm() : Boolean(v.waits));
/** When a stopped video is taken up again without anybody pressing a button. */
const LATER = [5, 15, 30, 60, 120];
export const ready = (v) => !v.paused && !held(v) && !(v.retry > Date.now());
/** Makes an agreed video and keeps improving it until Farah approves it. Every finished step is saved, so it always carries on where it stopped. */
export async function produce(v, signal) {
  if (!["approved", "completed"].includes(v.stage)) throw new Problem("The team has not agreed on this idea yet."); const before = counted(); v.failed = ""; v.held = false; delete v.paused; delete v.retry; v.started ??= Date.now(); const keep = async () => { await put("videos", v); await syncVideo(v); notify(); };
  try {
    await keep(); if (v.asset && v.qc && !v.qc.approved && (!v.stale || v.fixing || v.plan?.length)) { await (doc.isDoc(v) ? doc.correct : correct)(v, signal, keep); delete v.fixing; await keep(); }
    for (let round = 0; ; round++) {
      if ((await (doc.isDoc(v) ? doc.work : work)(v, signal, keep)) === "wait") { v.replies = (v.replies ?? 0) + counted() - before; await keep(); return v; }
      if (!v.qc) { mark(v, "approval", "doing"); await keep(); const was = v.lastQc; v.qc = was ? { ...was } : null; let qc; try { qc = await (doc.isDoc(v) ? doc.review : review)(v, signal, list(v.rounds).length); } catch (e) { v.qc = null; throw e; } v.qc = qc; delete v.lastQc; v.checked = (v.checked ?? 0) + 1; v.checks = [...list(v.checks).filter((t) => t > Date.now() - 864e5), Date.now()]; mark(v, "approval", v.qc.approved ? "done" : "back"); if (v.qc.approved) await tell(v, "content", "producer", v.qc.message); log("content", v.qc.approved ? `Approved "${v.title}"` : `Sent "${v.title}" back: ${v.qc.message}`); await keep(); }
      if (v.qc.approved) break;
      const today = list(v.checks).filter((t) => t > Date.now() - 864e5).length;
      if (round >= ROUNDS || today >= DAILY) { v.held = true; v.retry = today >= DAILY ? Math.min(...v.checks) + 864e5 : Date.now() + 60 * 60_000; throw new Problem(`Farah has checked it ${v.checked} times and it is still not good enough: ${v.qc.message} The team takes a break, so this one video does not use up your Claude plan, and goes on by itself later.`); }
      await (doc.isDoc(v) ? doc.correct : correct)(v, signal, keep);
    }
    v.stage = "completed"; v.finished ??= Date.now(); delete v.tries; await postTime(v, signal); await planSlot(v); v.replies = (v.replies ?? 0) + counted() - before; await keep(); return v;
  } catch (e) {
    v.replies = (v.replies ?? 0) + counted() - before; if (e?.code === "cancelled") { if (signal?.reason === "elsewhere") throw e; v.paused = true; const k = doing(v); if (k) mark(v, k, "stopped"); }
    else { v.failed = explain(e); doc.diary(v, "content", v.failed, false); const k = doing(v); if (k) mark(v, k, "failed", v.failed); if (e?.code === "rate_limited") v.retry = Date.now() + 10 * 60_000; else if (!v.held) { v.tries = (v.tries ?? 0) + 1; v.retry = Date.now() + LATER[Math.min(v.tries, LATER.length) - 1] * 60_000; } }
    await put("videos", v).then(() => syncVideo(v)).catch(() => {}); throw e;
  }
}

/* The publishing calendar */
const clock = (t) => new Date(t).toLocaleTimeString("en-GB", { timeZone: "Asia/Kuala_Lumpur", hour: "2-digit", minute: "2-digit" });
/** Mei Ling recommends the hour for this one video. Without an answer it is the usual hour from Settings. */
async function postTime(v, signal) {
  if (v.post) return; step("Mei Ling is choosing the best time to post"); const usual = data.settings.postAt || "19:00", near = completed().filter((x) => x !== v && x.slot && !x.published).map((x) => `"${x.title}" on ${x.slot} at ${x.slotAt}`).join(", ");
  try { const r = await twice(() => ask("analyst", `Recommend at what time of day the CEO should post this finished video on TikTok, Instagram and YouTube: "${v.title}". ${v.about} Audience: ${v.audience}. Planned day: ${v.target}. The CEO posts by hand from Malaysia, and usually at ${usual}. Already planned: ${near || "nothing"}.\nThink about when this audience is awake and free, what day of the week it is, and whether the topic suits a lunch break, an evening or bedtime. We have no view figures, so this is an estimate and you say so honestly.\nReturn only JSON: {"time":"HH:MM in Malaysian time, between 07:00 and 23:00","why":"one short sentence"}`, signal)); if (/^(0[7-9]|1\d|2[0-3]):[0-5]\d$/.test(r?.time ?? "")) v.post = { at: r.time, why: str(r.why, 300) }; } catch (e) { if (e?.code === "cancelled") throw e; }
}
/** One day for each video, the first free one. Everything approved by Farah gets a place by itself, and never two. */
export async function planSlot(v) {
  if (v.published || (v.slot && (v.ok || v.slot >= today()))) return; const again = v.slot, at = v.post?.at ?? (data.settings.postAt || "19:00"), first = clock(Date.now()) > at ? new Date(Date.parse(`${today()}T00:00:00Z`) + 864e5).toISOString().slice(0, 10) : today(), day = freeDay(v.target >= first ? v.target : first, v);
  v.slot = day; v.target = day; v.slotAt = at; mark(v, "slot", "doing"); mark(v, "slot", "done"); if (!again) await tell(v, "analyst", "", `I would post "${v.title}" on ${day} at ${at}. Now it only needs the CEO's yes.`); log("analyst", `${again ? "Moved" : "Scheduled"} "${v.title}" ${again ? "to" : "for"} ${day}, ${at}`, true, { kind: "slot", target: `video-${v.id}` });
}
/** Finished, approved by Farah, and waiting for the CEO. */
export const toApprove = () => completed().filter((v) => v.qc?.approved && !v.ok && !v.published && !v.stale);
export async function finalYes(v) { if (!v.qc?.approved || v.stale) throw new Problem("Farah has not approved this version yet."); v.ok = Date.now(); await planSlot(v); await put("videos", v); await syncVideo(v); log("content", `The CEO approved "${v.title}" for ${v.slot}`); }
/** The CEO wants something changed. The team talks it over, changes it, and Farah checks it again. */
export async function sendBack(v, wish) { const t = str(wish, 600); if (!t) throw new Problem("Say what should be different first."); if (!v.asset || !v.script) throw new Problem("Only a video the team made can be changed."); Object.assign(v, { stage: "approved", fixing: true, failed: "", held: false, asks: [...list(v.asks), { wish: t, at: Date.now() }].slice(-6), qc: { checks: v.qc?.checks ?? [], scores: v.qc?.scores ?? {}, approved: false, ceo: t, message: `The CEO wants changes: ${t}`, problems: [] } }); delete v.ok; delete v.retry; delete v.paused; delete v.plan; await put("videos", v); await syncVideo(v); log("content", `The CEO sent "${v.title}" back: ${t}`); }
/** Work through the open tasks on a finished video, then let Farah check it again. Only after the CEO said so. */
export async function fix(v, tasks, signal) {
  if (!v.asset || !v.script) throw new Problem("Only a video the team made can be changed. Your own finished MP4s have no script or pictures in the studio to change."); const kind = (t) => t.kind ?? (t.to === "producer" ? (/voice|pronun|narrat|sound|audio|loud|pace|pause/i.test(t.text) ? "voice" : "picture") : t.to === "creative" ? "idea" : t.to === "researcher" ? "facts" : /caption|hashtag|pinned|call to action|title/i.test(t.text) && t.scene == null ? "posting" : "text"), todo = tasks.filter((t) => t.video === v.id && t.to !== "content"); if (!todo.length) throw new Problem("There are no open tasks for this video.");
  for (const t of todo) { t.kind = kind(t); t.status = "doing"; await put("tasks", t); } v.plan = todo.map((t) => t.id); v.stage = "approved"; delete v.ok; v.qc = { ...(v.qc ?? { checks: [], scores: {} }), approved: false, message: "", problems: todo.map((t) => ({ scene: t.scene ?? 0, area: t.kind, who: t.to, serious: true, problem: t.text, fix: "" })) }; v.fixing = true; await put("videos", v); await produce(v, signal);
}
/** Everything up to the finished file. Only what is missing or marked as changed is made. */
async function work(v, signal, keep) {
  if (!v.facts) {
    mark(v, "facts", "doing");     let good = list(v.again), bad = list(v.dropped), next = v.candidates; for (let round = 0; round < 3 && good.length < 5; round++) { if (!next) next = await research(v, signal, round || good.length ? 6 : 8, [...good, ...bad].map((f) => f.text)); if (!next.length) { next = null; continue; } v.candidates = next; await keep(); const r = await verify(v, next, signal); good = [...good, ...r.good]; bad = [...bad, ...r.bad]; next = null; }
    if (good.length < 5) { v.candidates = null; throw new Problem(`Only ${good.length} of the facts could be confirmed by a second source. A video needs five, so it was stopped. Try again, or drop this idea.`); }
    v.facts = good.sort((a, b) => b.surprise - a.surprise).slice(0, 6); v.dropped = bad.slice(0, 8); delete v.again; await tell(v, "researcher", "copywriter", `${v.facts.length} facts are confirmed for this one. The strongest is ${v.facts[0].label}: ${v.facts[0].text}`); log("content", `Confirmed ${good.length} facts for "${v.title}"${bad.length ? ` and dropped ${bad.length}` : ""}`); mark(v, "facts", "done"); await keep();
  }
  if (!v.script || !v.captions) { mark(v, "script", "doing"); await keep(); } if (!v.script) { v.script = await script(v, signal); log("copywriter", `Wrote the script for "${v.title}"`); await keep(); }
  if (!v.captions) { v.captions = await caption(v, signal); v.recaption = false; log("copywriter", `Wrote the posting texts for "${v.title}"`); await tell(v, "copywriter", "creative", `script and posting texts for "${v.title}" are ready for you. It opens with: ${v.script.scenes[0].say}`); mark(v, "script", "done"); await keep(); }
  if (!v.direction && !v.drawn) { mark(v, "direction", "doing"); await keep(); await directed(v, signal, keep); mark(v, "direction", "done"); await keep(); } v.look ??= lookOf({}, 1);
  // The team records with the studio's narrator, in the delivery they agreed on. If the CEO asked for it in Settings, they wait for the CEO's choice.
  if (data.settings.askVoice && !v.chosen && !v.asset) { v.waits = "voice"; await tell(v, "producer", "", `the script for "${v.title}" is ready. Pick a voice and a delivery on Today, then I record it and make the video.`); await keep(); return "wait"; } delete v.waits;
  let take = await loadTake(v); if (!take) { mark(v, "voice", "doing"); await keep(); take = await narrate(v, signal); mark(v, "voice", "done"); } v.voiced = true; await keep();
  if (!v.drawn) { mark(v, "pictures", "doing"); await keep(); } const arts = await pictures(v, signal); if (!v.drawn) { await lookOver(v, arts, signal); v.drawn = Date.now(); for (const s of v.script.scenes) delete s.sent; log("producer", `Drew the pictures for "${v.title}"`); mark(v, "pictures", "done"); await keep(); }
  if (!v.asset || v.stale) { if (endCard(v)) await keep(); take = await checkBoard(v, take, arts, signal, keep); }
  if (v.recaption) { v.captions = await caption(v, signal, "the script has changed since, so make the texts fit it"); v.recaption = false; await keep(); }
  if (!v.asset || v.stale) {
    const box = await assets; if (!box) throw new Problem("Finished videos cannot be stored here. Open the studio from your own Claude account."); step("Kavin is editing the video", 0); mark(v, "video", "doing"); await keep(); const file = await makeFilm({ ...plan(v, take), arts, signal, onProgress: (x) => step("Kavin is editing the video", x) }); step("Kavin is saving the video"); mark(v, "video", "done"); mark(v, "stored", "doing"); v.rendered = true; await keep(); const clip = await box.upload(file.blob), thumb = await box.upload(file.thumb), old = [v.asset, v.thumb];
    Object.assign(v, { asset: clip.id, thumb: thumb.id, duration: file.duration, size: file.size, width: file.width, height: file.height, starts: file.starts, sound: file.sound, spokenBy: v.voice, stale: false, lastQc: v.qc && !v.qc.approved ? v.qc : undefined, qc: null }); delete v.rendered; mark(v, "stored", "done"); await keep(); for (const a of old) if (a) await box.delete(a).catch(() => {}); await tell(v, "producer", "content", `"${v.title}" is cut, ${file.duration} seconds, one take by ${v.voice === OWN ? "the CEO" : NARRATORS[v.voice].name}. Your turn.`); log("producer", `Edited "${v.title}" (${file.duration} seconds)`); await keep();
  }
  return arts;
}

/* Changes */
const changed = async (v, more = {}) => { Object.assign(v, more); delete v.overruled; delete v.ok; if (v.asset) v.stale = true; if (v.script) v.voiced = Boolean(await loadTake(v).catch(() => null)); await put("videos", v); };
export { changed };
export async function editScene(v, i, x) {
  const s = v.script.scenes[i], next = { ...s, say: str(x.say, 420) || s.say, ...Object.fromEntries(Object.entries(FIELDS[s.role]).map(([k, [, , free]]) => [k, x[k] == null ? s[k] : str(x[k], 90) || (free ? "" : s[k])])) }, bad = faults(next, "this scene", s.role === "fact" ? v.facts[s.fact] : null, v.facts.map((f) => f.text).join(" ")); if (bad.length) throw new Problem(`${bad[0][0].toUpperCase()}${bad[0].slice(1)}.`);
  const spokenToo = next.say !== s.say; v.script.scenes[i] = next; await changed(v, spokenToo ? { recaption: true } : {});
}
/** Danial plans another picture for one scene. */
async function replan(v, i, wish, signal) { const s = v.script.scenes[i]; step(`Danial is planning a new picture for scene ${i + 1}`); const r = await twice(() => ask("creative", `Plan a different illustration for one scene of "${v.title}".\nIt says: ${s.say}\nThe picture so far: ${s.picture}\n${wish ? `Asked for: ${wish}\n` : ""}Other pictures in the video: ${v.script.scenes.filter((x) => x !== s && x.picture).map((x) => x.picture).join(" | ")}\nSay the setting, the main subject, and what appears when the narrator reaches "${s.cue ?? ""}". It must show exactly this fact, with no text, flags or real people. If the last one asked for too much, make it much simpler.${i ? "" : ` This is the opening. ${infront(v)} This wins over anything that was asked for.`}\n${PICTURE_TEXT}\nReturn only JSON: {"picture":"the new illustration, described in English"}`, signal)), want = str(r?.picture, 900); if (!want) throw new Problem("Danial's plan came back empty. Try again."); return want; }
/** Sofea rewrites the words of one scene. */
async function rephrase(v, i, wish, signal) {
  const s = v.script.scenes[i], f = s.role === "fact" ? v.facts[s.fact] : null, keys = ["say", ...Object.keys(FIELDS[s.role])], brief = `Rewrite one scene of "${v.title}".\nThe whole narration:\n${v.script.scenes.map((x, n) => `${n}. ${x.say}${n === i ? "   <-- this one" : ""}`).join("\n")}\n${f ? `Its checked fact, the only claim you may make: ${f.text}\n` : ""}The scene now: ${JSON.stringify(Object.fromEntries(keys.map((k) => [k, s[k]])))}\n${wish ? `Asked for: ${wish}\n` : ""}Keep about ${words(s.say)} words. If only the words on screen have to change, return "say" exactly as it is, so the narration does not have to be recorded again.${s.role === "end" ? ' On the end card "cap" and "sub" may be empty. If the CEO\'s rules allow only one text there, write it across title and title2 and leave both empty.' : ""}\n${RULES}\nReturn only JSON with the same fields: {${keys.map((k) => `"${k}":""`).join(",")}}`;
  step(`Sofea is rewriting scene ${i + 1}`); let r = await twice(() => ask("copywriter", brief, signal)); try { await editScene(v, i, r); } catch (e) { r = await twice(() => ask("copywriter", `${brief}\nYour last answer had this problem: ${e.message} Correct it.`, signal)); await editScene(v, i, r); }
  if (endCard(v)) await put("videos", v);
}
/** One scene only: a new picture or new words. */
export async function remake(v, i, what, wish, signal) {
  const s = v.script.scenes[i], before = counted();
  if (what === "picture") { if (!s.picture) throw new Problem("The ending uses the five pictures again, so it has none of its own."); const old = s.picture; s.picture = await replan(v, i, wish, signal); s.sent = wish; try { await pictures(v, signal); } catch (e) { s.picture = old; delete s.sent; throw e; } delete s.sent; delete s.doubt; v.replies = (v.replies ?? 0) + counted() - before; await changed(v); }
  else { await rephrase(v, i, wish, signal); v.replies = (v.replies ?? 0) + counted() - before; await put("videos", v); }
}
export async function rewrite(v, wish, signal) { const next = await script(v, signal, wish || "a clearly different way to tell it, with a new hook"); if (!wish) carry(v.script.scenes, next.scenes); v.script = next; if (wish) delete v.direction; await changed(v, { drawn: 0, recaption: true }); }
/** Removes a video and everything stored for it. Its topic stays in the history, so it is not suggested again. */
export async function eraseFiles(v) { const box = await assets; await doc.eraseShots(v); for (const x of list(v.versions)) for (const a of [x.asset, x.thumb]) if (a && a !== v.asset && a !== v.thumb) await box?.delete(a).catch(() => {}); if (v.script) { await Promise.all([...v.script.scenes.keys()].map((i) => drop("art", artId(v, i)).catch(() => {})), drop("art", artId(v, "front")).catch(() => {})); for (const k of ["voice", "own"]) await clearTake(`${v.id}-${k}`).catch(() => {}); } for (const a of [v.asset, v.thumb]) if (a) await box?.delete(a).catch(() => {}); }
/** What stays of a deleted video, so its topic is not suggested again. */
export function stub(v) { const stub = { stage: v.stage === "approved" ? "rejected" : "deleted", decided: Date.now() }; for (const k of ["id", "kind", "day", "order", "created", "title", "hook", "about", "why", "audience", "points", "seconds", "score", "potential", "now", "country", "sources", "review", "pick", "asks", "voice", "delivery"]) if (v[k] !== undefined) stub[k] = v[k]; return stub; }
export async function remove(v) { await eraseFiles(v); const s = stub(v); await put("videos", s); data.videos.set(v.id, s); }
/** Clears a deleted video of the affiliate days, with its drawings and voice. */
export const removeOld = async (v) => { const box = await assets; if (v.script) await Promise.all([...Array(26).keys()].map((n) => drop("art", `${v.id}-${n}`)).concat(list(v.script.scenes).map((s, i) => drop("art", `${v.id}-line-${i}`)), ["voice", "own"].map((k) => clearTake(`${v.id}-${k}`))).map((x) => x.catch(() => {}))); for (const a of [v.asset, v.thumb]) if (a) await box?.delete(a).catch(() => {}); await drop("videos", v.id); };

const ideaLine = (v) => `"${v.title}" (hook: ${v.hook} Facts: ${v.points.join("; ")}${v.review ? ` Mei Ling: ${VERDICT[v.review.verdict]}. ${v.review.reason} Weak point: ${v.review.weakness}` : ""}${v.pick ? " This is the one she recommends." : ""}${list(v.asks).length ? ` The CEO asked for: ${v.asks.at(-1).wish}` : ""})`, VERDICT = { strong: "strong", work: "needs work", weak: "weak" };
/** What the team knows about the company, for the chats. `about` is the video a group was opened for. */
export const companyFile = (chat = "group", about = "") => {
  const talk = chat === "group" || chat.startsWith("g-"), agreed = [...data.decisions.values()].filter((d) => d.at >= data.settings.since && (d.chat === chat || d.chat === "group" || String(d.chat).startsWith("g-"))).sort((a, b) => b.at - a.at).slice(0, 8), done = completed(), S = data.settings, topic = data.videos.get(about), now = [...facts()].filter((v) => list(v.notes).length).sort((a, b) => b.notes.at(-1).at - a.notes.at(-1).at)[0];
  return `Today: ${today()}. The team works around the clock and makes every approved video as soon as it can. The schedule only says when the CEO should post. Finished today: ${completed().filter((v) => dayOf(v.finished) === today()).map((v) => `"${v.title}"`).join(", ") || "none yet"}.
How we work: the team runs by itself, also in the background while the CEO is away. Aina brings five ideas, Mei Ling reviews them, the team talks and proposes the best to the CEO, and once the CEO approves one production starts at once: Sofea writes, Danial directs, Kavin records and makes the video, Farah approves it or sends it back, and then the team discusses her notes and corrects it until she approves. Mei Ling recommends a day and a time to post each video. The CEO decides on the proposals, gives the final yes and posts them. When no video waits, they look for new ideas, hold a planning meeting once a day and do their own tasks. Nothing waits for a set hour.
On the calendar: ${completed().filter((v) => v.slot && !v.published).map((v) => `"${v.title}" on ${v.slot} at ${v.slotAt}, ${v.ok ? "approved by the CEO" : "waiting for the CEO's final yes"}`).join("; ") || "nothing yet"}.
In progress: ${job.busy ? `${job.title}, ${job.step}` : other.title ? `${other.title}, ${other.step || "working"} (${other.cloud ? "in the background" : "in another window"})` : "nothing is running"}.
${topic ? `THIS GROUP WAS OPENED TO DISCUSS: ${ideaLine(topic)} Status: ${topic.stage === "idea" ? "waiting to be chosen" : topic.stage}.\n` : ""}${data.want?.n > 0 ? `ORDERED by the CEO and still to be found by Aina: ${data.want.n} more ideas${data.want.theme ? ` about ${data.want.theme}` : ""}.\n` : ""}Ideas not chosen yet: ${ideas().map(ideaLine).join(" / ") || "none"}.
Being made or waiting in line: ${queue().map((v) => `"${v.title}" at ${STEPS[Math.min(STEPS.length - 1, reached(v))][0].toLowerCase()}${v.waits === "film" ? ", waiting for the render computer" : v.waits ? ", waiting for the CEO to choose the voice" : ""}${v.failed ? `, stopped: ${v.failed}` : ""}`).join("; ") || "none"}.
Finished: ${done.slice(0, 10).map((v) => `"${v.title}" [${v.published ? `published ${v.published}` : "not published yet"}${v.stale ? ", has changes that are not in the MP4 yet" : ""}]`).join("; ") || "none yet"}.
${now ? `Latest notes between colleagues on "${now.title}": ${now.notes.slice(-8).map((n) => `${TEAM[n.from]?.name ?? "Someone"}${TEAM[n.to] ? ` to ${TEAM[n.to].name}` : ""}: ${n.text.slice(0, 220)}`).join(" / ")}\n` : ""}Made by the CEO before the studio, and our quality benchmark: ${DONE.map(([c]) => c).join(", ")}.
Scenes of the newest finished video: ${done[0]?.script.scenes.map((s, i) => `${i}: ${s.label ?? s.title}${s.big ? ` / ${s.big}` : ""}`).join("; ") ?? "none"}.
Turned down before: ${facts().filter((v) => v.stage === "rejected").slice(0, 10).map((v) => `"${v.title}" (id ${v.id})`).join(", ") || "none"}.
Standing rules from the CEO: ${S.rules || "none"}. Likes: ${S.topics || "anything surprising"}. Avoid: ${S.avoid || "nothing noted"}.
Saved decisions${talk ? "" : " from the group chats and this chat"}: ${agreed.map((d) => `${d.title}: ${d.decisions.join("; ")}`).join(" / ") || "none"}.`;
};

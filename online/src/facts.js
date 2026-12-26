// The daily facts pipeline: three researched ideas, the CEO's approval, then one finished video.
import { readArt } from "./art.js";
import { Problem, ai, assets, data, drop, explain, isFacts, list, log, num, put, store, str, today, when } from "./core.js";
import { ACCENTS, FRAMES, MOODS, PATTERNS, SHIRTS, direct, lookOf, makeFilm } from "./film.js";
import { DONE, TONE } from "./house.js";
import { NARRATORS, OWN, fitting, speak } from "./narrators.js";
import { loadFont, plain } from "./studio.js";
import { packLine, unpackLine } from "./voice.js";
import { ask, counted, job, notify, optional, search, step, twice, write } from "./work.js";

export const STEPS = ["Research", "Fact check", "Script", "Pictures", "Narration", "Video", "Quality check", "Captions"];
export const DELIVERIES = { conversational: ["Natural and conversational"], enthusiastic: ["Lively"], documentary: ["Documentary"], calm: ["Calm"] };
const SHORT = 45, LONG = 75, WORDS = [125, 178];
const words = (t) => plain(t).split(" ").filter(Boolean).length;
export const facts = () => [...data.videos.values()].filter(isFacts).sort((a, b) => b.created - a.created);
export const ownVideos = () => [...data.videos.values()].filter((v) => v.kind === "mine").sort((a, b) => b.created - a.created);
export const earlierVideos = () => [...data.videos.values()].filter((v) => !isFacts(v) && v.kind !== "mine").sort((a, b) => b.created - a.created);
export const ideas = () => facts().filter((v) => v.stage === "idea").sort((a, b) => a.order - b.order);
/** Approved and not finished. The first one is the next to be made. */
export const queue = () => facts().filter((v) => v.stage === "approved").sort((a, b) => (b.started ? 1 : 0) - (a.started ? 1 : 0) || a.approved - b.approved);
export const completed = () => facts().filter((v) => v.stage === "completed");
const dayOf = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
export const madeToday = () => completed().find((v) => dayOf(v.finished) === today());
/** How far a video has come, 0 to 8. */
export const reached = (v) => (v.captions ? 8 : v.qc ? 7 : v.asset ? 6 : v.voiced ? 5 : v.drawn ? 4 : v.script ? 3 : v.facts ? 2 : v.candidates ? 1 : 0);

/* Not repeating ourselves */
const COMMON = new Set("the a an of in on to and or for with that you your will things thing facts fact about know knew didn never world most five incredible amazing surprising strange strangest unbelievable from are is was were have has had their they this these its not than more no but who what why how".split(" "));
const keys = (t) => new Set(plain(t).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2 && !COMMON.has(w)).map((w) => w.replace(/(ies|es|s)$/, "")));
export const alike = (a, b) => { const A = keys(a), B = keys(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size); };
const samePage = (u) => { try { const x = new URL(u); return `${x.hostname.replace(/^www\./, "")}${x.pathname.replace(/\/$/, "")}`; } catch { return ""; } };
/** Keeps only addresses the search really returned. */
const real = (urls, found) => { const all = new Map(found.map((f) => [samePage(f.url), f])); return [...new Map(list(urls).map((u) => all.get(samePage(str(u?.url ?? u, 600)))).filter(Boolean).map((f) => [samePage(f.url), f])).values()]; };

/* Ideas */
export async function findIdeas(theme, signal) {
  const old = facts(), titles = [...old.slice(0, 80).map((v) => v.title), ...DONE.map(([c]) => `5 ${c} facts`)], used = [...DONE.map(([c, f]) => `${c}: ${f}`), ...old.filter((v) => v.facts).slice(0, 25).flatMap((v) => v.facts.map((f) => f.label))].join("; "), S = data.settings;
  step("Aina is searching the web for topics"); const { value, found } = await twice(() => search("researcher", `Today is ${when(Date.now(), { day: "numeric", month: "long", year: "numeric" })}. Search the web for topics for our next video with five facts. The series so far is one country at a time, such as "5 Japan Facts You Will Love" and "5 Indonesia Facts That Sound Fake", and it can also be a theme, such as "5 Countries With The Strangest Laws".
${theme ? `The CEO asked for this kind of topic: ${theme}\n` : ""}${S.topics ? `The CEO likes: ${S.topics}\n` : ""}${S.avoid ? `Never suggest: ${S.avoid}\n` : ""}Find 6 different topics. Unless the CEO asked for something else, 3 or 4 are countries that we have not covered, from different parts of the world, and the rest are themes, such as animals, the human body, space, history, food, the sea, inventions or traditions. For each one, look for something that makes it interesting now: recent news, a new discovery, a season or anniversary, or a subject many people search for. Then find five specific, surprising facts that a good source states, each with a number, a name or a clear picture in it.
Leave out politics, religion disputes, medical advice, gore, and anything you cannot source. Not generic: the topic must have an angle that makes people curious.
Already used or turned down, so find something else: ${titles.join("; ") || "none"}
${used ? `Facts already used: ${used}\n` : ""}Return only JSON: {"topics":[{"topic":"","angle":"what makes it surprising","now":"why now, as the page you found says it, or an honest 'evergreen'","country":"the two-letter ISO code if the topic is one country, or empty","facts":["five short facts"],"urls":["2 to 4 exact pages you found"]}]}`, signal));
  const topics = list(value?.topics).map((t) => ({ topic: str(t?.topic, 160), angle: str(t?.angle, 300), now: str(t?.now, 300), country: /^[a-z]{2}$/i.test(t?.country ?? "") ? t.country.toLowerCase() : "", facts: list(t?.facts).map((f) => str(f, 240)).filter(Boolean).slice(0, 6), pages: real(t?.urls, found) })).filter((t) => t.topic && t.facts.length >= 5 && t.pages.length && !titles.some((x) => alike(x, t.topic) >= 0.67));
  if (topics.length < 3) throw new Problem("Aina found fewer than three topics with real sources that are new to us. Try again, or give a theme.");
  step("Mei Ling is choosing the best three"); const brief = `Aina researched these topics:\n${topics.map((t, i) => `${i + 1}. ${t.topic}. Angle: ${t.angle}. Why now: ${t.now}. Facts: ${t.facts.join(" | ")}`).join("\n")}\n\nChoose the best three, which must differ from each other, and write each one up for the CEO. The title is at most 8 words, starts with the number 5, and is specific, in the manner of "5 Thailand Facts Tourists Miss". The hook is one spoken sentence of at most 16 words that opens a question. Use only facts from the list. Judge honestly: the score is your opinion, where 5 is ordinary and 9 is rare.
Return only JSON: {"ideas":[{"number":1,"title":"5 ...","hook":"","about":"two sentences on the topic","why":"why people would watch it to the end, one or two sentences","audience":"who, specifically","points":["the five facts to explore, one short sentence each"],"seconds":45 to 75,"score":1-10,"potential":"one or two sentences on its potential and how timely it is"}]}`;
  const read = (r) => list(r?.ideas).map((x) => { const t = topics[(num(x?.number, 1, topics.length) ?? 0) - 1]; return t && { t, title: str(x.title, 90), hook: str(x.hook, 200), about: str(x.about, 500), why: str(x.why, 400), audience: str(x.audience, 200), points: list(x.points).map((p) => str(p, 240)).filter(Boolean).slice(0, 5), seconds: Math.round(num(x.seconds, SHORT, LONG) ?? 60), score: num(x.score, 1, 10), potential: str(x.potential, 400) }; }).filter((x, i, all) => x && x.title && x.hook && x.about && x.why && x.audience && x.potential && x.points.length === 5 && x.score && all.findIndex((y) => y?.t === x.t) === i && !titles.some((y) => alike(y, x.title) >= 0.8)).slice(0, 3);
  let best = read(await twice(() => ask("analyst", brief, signal))); if (best.length < 3) best = read(await twice(() => ask("analyst", `${brief}\n\nYour last answer was incomplete. Give three different ideas with every field filled in, exactly five points each, and titles unlike these: ${titles.slice(0, 40).join("; ") || "none"}.`, signal))); if (best.length < 3) throw new Problem("Mei Ling's recommendations came back incomplete. Try again.");
  for (const v of ideas()) { v.stage = "passed"; v.decided = Date.now(); await put("videos", v); }
  for (const [order, { t, ...x }] of best.entries()) { const v = { id: crypto.randomUUID(), kind: "facts", stage: "idea", day: today(), order, created: Date.now() + order, ...x, now: t.now, country: t.country, sources: t.pages.slice(0, 4), voice: fitting(S.voice), delivery: S.delivery }; await put("videos", v); data.videos.set(v.id, v); }
  S.asked = today(); await put("settings", { ...S, id: "main" }); log("analyst", `Recommended three ideas: ${best.map((x) => `"${x.title}"`).join(", ")}`);
}
export async function decide(v, yes) {
  if (v.stage !== "idea") throw new Problem("This idea has already been decided."); v.stage = yes ? "approved" : "rejected"; v.decided = Date.now(); if (yes) { v.approved = Date.now(); v.voice = fitting(data.settings.voice); v.delivery = data.settings.delivery; } await put("videos", v); log("analyst", `The CEO ${yes ? "approved" : "rejected"} "${v.title}"`);
}

/* Research and the second check */
const known = (v) => [...DONE.flatMap(([c, f]) => f.split("; ").map((x) => `${c}: ${x}`)), ...facts().filter((x) => x !== v && x.facts).flatMap((x) => x.facts.map((f) => f.text))];
async function research(v, signal, need = 8, avoid = []) {
  step(`Aina is researching "${v.title}"`); const { value, found } = await twice(() => search("researcher", `The CEO approved this video: "${v.title}". ${v.about}\nIdeas so far: ${v.points.join(" | ")}
Search the web and collect ${need} facts for it that would surprise people. Check the ideas above first and keep the ones that hold up. Prefer official bodies, museums, universities, encyclopedias, scientific journals and established news. Use the newest figure you can find, and say its year when it changes over time. Each fact must stand alone, be about a different thing, and be stated by the page you give.${avoid.length ? `\nDo not use these: ${avoid.join(" | ")}` : ""}
Return only JSON: {"facts":[{"label":"the subject, 1 to 3 words","text":"the fact in one or two exact sentences, with figures in digits","urls":["1 to 3 exact pages you found that state it"]}]}`, signal));
  return list(value?.facts).map((f) => ({ label: str(f?.label, 40), text: str(f?.text, 400), sources: real(f?.urls, found) })).filter((f) => f.label && f.text && f.sources.length && !known(v).some((k) => alike(k, f.text) > 0.8) && !avoid.some((k) => alike(k, f.text) > 0.8));
}
async function verify(v, candidates, signal) {
  step(`Farah is checking ${candidates.length} facts again`); const { value, found } = await twice(() => search("content", `Check each statement below yourself with a new web search. Look for a different page from the one given, and try to prove it wrong.\n${candidates.map((f, i) => `${i + 1}. ${f.text} (from ${f.sources[0].url})`).join("\n")}
"right" is true only if a reliable page you found states it. If a detail is off or out of date, correct the text and set "right" to true for the corrected text. If sources disagree or it is a myth, set it to false.
Return only JSON: {"checks":[{"number":1,"right":true,"text":"the statement, corrected if needed, figures in digits","urls":["the exact pages you found that state it"],"surprise":1-10,"note":"what you corrected or why it fails, or empty"}]}`, signal));
  const good = [], bad = []; for (const [i, f] of candidates.entries()) { const c = list(value?.checks).find((x) => Number(x?.number) === i + 1), pages = real(c?.urls, found), text = str(c?.text, 400) || f.text; if (c?.right === true && pages.length) good.push({ label: f.label, text, note: str(c.note, 300), surprise: num(c.surprise, 1, 10) ?? 5, sources: [...new Map([...pages, ...f.sources].map((s) => [samePage(s.url), s])).values()].slice(0, 4) }); else bad.push({ text: f.text, note: str(c?.note, 300) || "No page confirmed it." }); }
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
const strange = (text, fact) => { const ok = [...digits(fact), ...inWords(fact)]; return digits(plain(text).replace(/\bnumber [1-5]\b/gi, "").replace(/\b1 to 5\b/g, "")).filter((n) => !ok.includes(n) && !ok.some((d) => rounded(n, d))); };
const shown = (s) => [s.say, s.before, s.big, s.unit, s.cap, s.sub, s.tag, s.cap2, s.sub2, s.tag2].filter(Boolean).join(" . ");
/** The words on screen, per kind of scene, with the longest each may be. */
export const FIELDS = { open: { title: ["First line of the title", 20], title2: ["Second line of the title", 20], cap: ["Caption", 32], sub: ["Small caption", 40] }, fact: { before: ["Word before the figure, optional", 9, true], big: ["The figure", 9], unit: ["What it counts", 18, true], cap: ["First caption", 32], sub: ["Under it", 42], tag: ["Label in the picture, optional", 16, true], cap2: ["Second caption", 32], sub2: ["Under it", 42], tag2: ["Second label, optional", 16, true], cue: ["The second caption appears at these spoken words", 60] }, end: { title: ["First line of the question", 20], title2: ["Second line of the question", 20], cap: ["Caption", 32], sub: ["Small caption", 40] } };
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
  if (five.length !== 5) wrong.push("needs exactly five facts"); if (words(open.say) > 30) wrong.push("the opening must be 30 words or fewer"); if (!/\?/.test(end.say)) wrong.push("the ending must ask a question"); if (total < WORDS[0] || total > WORDS[1]) wrong.push(`the narration has ${total} words and needs ${WORDS[0]} to ${WORDS[1]}`); if (!open.picture) wrong.push("the opening needs a picture"); if (new Set(five.map((s) => s.picture.toLowerCase())).size < five.length) wrong.push("every picture must be different");
  return { scenes, wrong: [...new Set(wrong)] };
}
const RULES = `- ${TONE}
- State only what the checked fact says. Write figures in digits. You may round a figure when you say it, such as "more than 14,000" for 14,125, and you may leave things out, but never add a claim, a comparison or a result of your own.
- Each fact has two halves. The first sets it up. The second is the twist, the scale or the reaction. "cue" is the first 2 to 5 words of the second half, copied exactly from "say": there the second caption and the second part of the picture appear.
- Headline: "big" is a figure or one strong word, at most 9 characters (14,125 or ZERO or BLUE). "before" is empty or one short word, such as OVER, ONLY, NEARLY or SINCE. "unit" says what is counted, at most 18 characters (ISLANDS, TONNES OF GOLD). Together they read as one line.
- "cap" and "cap2" are captions of 2 to 5 words, at most 32 characters, in sentence case. "sub" and "sub2" add one detail each, at most 42 characters. "tag" and "tag2" are optional labels inside the picture, at most 16 characters, such as "SINCE 1964". Leave them empty unless they add something.
- "picture" describes one illustration in English: the setting first, then the main subject, then exactly what appears when the narrator reaches the second half. It shows this fact and nothing else. No text, numbers, flags or logos in it, and no real, recognisable person. Every picture is different.`;
async function script(v, signal, wish = "") {
  step(`Sofea is writing "${v.title}"`); const brief = `Write the narration and the words on screen for this video: "${v.title}". The opening idea is: ${v.hook}\nIt should run about ${v.seconds} seconds, so ${WORDS[0]} to ${WORDS[1]} words in all, about 20 to 32 words for each fact.
CHECKED FACTS, the only claims you may make:\n${v.facts.map((f, i) => `${i + 1}. ${f.text}`).join("\n")}
${wish ? `This is a rewrite. The CEO asked for: ${wish}\nThe last version was: ${JSON.stringify(v.script?.scenes ?? [])}\n` : ""}Structure, always the same:
- The opening says what the five facts are about and teases number five. Its title is in two short lines, such as "5 JAPAN FACTS" and "YOU WILL LOVE". Its caption teases number five, and the small caption is "Watch until the end". Its picture is only the background: ${v.country ? "the country's best-known landscape, because the presenter and the flag stand in front of it" : "a scene that sums up the topic, with its main object on the left, because the presenter stands on the right"}.
- The five facts, the best one last. They begin loosely, like the examples: "So,", "Next,", "Okay,", "Number 4.", "Okay, number 5."
- The ending is two short questions. ${v.country ? 'The last one is "And tell me, which country should I do next?"' : 'The last one asks what we should do next.'} Its title is in two short lines, such as "WHICH ONE" and "SURPRISED YOU?". Its caption is "Comment a number, 1 to 5" and the small caption is "${v.country ? "Follow for the next country" : "Follow for more facts"}".
Rules:\n${RULES}
Return only JSON: {"open":{"say":"","title":"","title2":"","cap":"","sub":"","picture":""},"facts":[{"fact":1,"label":"the subject, 1 to 3 words","say":"","before":"","big":"","unit":"","cap":"","sub":"","tag":"","cue":"","cap2":"","sub2":"","tag2":"","picture":""}],"end":{"say":"","title":"","title2":"","cap":"","sub":""}}`;
  let raw = await twice(() => ask("copywriter", brief, signal)), r = readScript(raw, v); for (let n = 0; n < 2 && r.wrong.length; n++) { step(`Sofea is fixing "${v.title}"`); raw = await twice(() => ask("copywriter", `${brief}\n\nYour last version had these problems: ${r.wrong.join("; ")}. Your last version: ${JSON.stringify(raw)}\nFix every one and return the full JSON again.`, signal)); r = readScript(raw, v); } if (r.wrong.length) throw new Problem(`The script did not pass its checks: ${r.wrong.join("; ")}.`);
  const judge = (s) => { step(`Farah is comparing the script with its sources`); return twice(() => ask("content", `Compare each scene with its checked fact. Report only real problems: a claim the fact does not support, a changed meaning, or an exaggeration. Leaving something out, rounding a figure openly, a joke or a personal reaction such as "Honestly, same." is fine.\n${s.scenes.map((x, i) => (x.role === "fact" ? `Scene ${i}: says "${x.say}" Shows: ${shown({ ...x, say: "" })}. Checked fact: ${v.facts[x.fact].text}` : `Scene ${i}: says "${x.say}" Shows "${x.title} ${x.title2}", "${x.cap}"`)).join("\n")}\n\nReturn only JSON: {"problems":[{"scene":1,"problem":"one sentence"}]}, with an empty list if all is well.`, signal)).then((x) => list(x?.problems).map((p) => `scene ${num(p?.scene, 0, 6) ?? "?"}: ${str(p?.problem, 240)}`)); };
  let issues = await judge(r); if (issues.length) { step(`Sofea is correcting "${v.title}"`); raw = await twice(() => ask("copywriter", `${brief}\n\nFarah found these problems in your last version: ${issues.join("; ")}. Your last version: ${JSON.stringify(raw)}\nCorrect them and return the full JSON again.`, signal)); const next = readScript(raw, v); if (next.wrong.length) throw new Problem(`The script did not pass its checks: ${next.wrong.join("; ")}.`); r = next; issues = await judge(r); if (issues.length) throw new Problem(`The script still says things its sources do not: ${issues.join("; ")}`); }
  return { scenes: r.scenes };
}
/** Danial picks the design of the video once, from the studio's own set, so it stays the same from the first scene to the last. */
async function design(v, signal) {
  step("Danial is choosing the design"); const r = await optional(async () => ask("creative", `Choose the design of the video "${v.title}" from the studio's set. It should suit the topic, and differ from our last videos: ${completed().slice(0, 4).map((x) => (x.look ? `${x.title}: ${x.look.frame}, ${x.look.accent}` : "")).filter(Boolean).join("; ") || "none yet"}.
frame, the shape around the pictures: ${FRAMES.join(", ")}. pattern, faint in the background: ${PATTERNS.join(", ")}. accent: ${Object.keys(ACCENTS).join(", ")}. shirt, which the presenter wears: ${Object.keys(SHIRTS).join(", ")}.
moods, the background of each scene, six different ones in this order: ${v.script.scenes.slice(0, 6).map((s, i) => `${i + 1}. ${s.picture.slice(0, 140)}`).join(" ")} Pick from: ${Object.keys(MOODS).join(", ")}.
Return only JSON: {"frame":"","pattern":"","accent":"","shirt":"","moods":["","","","","",""]}`, signal)); return lookOf(r ?? {}, [...v.id].reduce((a, c) => a + c.charCodeAt(0), 0));
}

/* Pictures */
const STYLE = `STUDIO STYLE, the same for every picture in every video:
- Flat vector illustration like a premium animated explainer. Clean shapes with NO outlines. Depth comes from two or three tones per object, soft linear gradients in skies and water, and overlapping layers from far to near.
- A complete scene, not an icon: sky or room, far background, middle ground, foreground. Rich, slightly dusky, harmonious colours, with one warm accent.
- Fills the whole 800 by 800 square edge to edge. The picture is cut to a circle, a square or a wide band, so keep everything that matters within 290 units of the centre at 400,400. Leave the lower left corner calm, because the presenter's small portrait covers it, and the top 130 units calm, because a label can stand there.
- The main subject is large, 380 to 560 units across, recognisable at a glance, with correct proportions and parts that join up. People are simple rounded cartoon figures with dot eyes, never a real person.`;
async function draw(v, i, signal, note = "") {
  const s = v.script.scenes[i], text = `Draw one picture as SVG for the video "${v.title}".\nWhat it shows: ${s.picture}\n${s.role === "fact" ? `The fact it must represent accurately: ${v.facts[s.fact].text}\nThe narrator says: ${s.say}\nThe second half starts at: "${s.cue}"` : `It is the background of the opening. ${v.country ? "A flag stands on the left and the presenter on the right, in front of it, so show" : "The presenter stands on the right, in front of it, so keep the main object on the left and show"} the scenery large and simple, with nothing important at the lower right. Use only data-step 0.`}\n${STYLE}
Rules: viewBox="0 0 800 800". The first element is a full 800 by 800 background. Build the picture from 6 to 14 top-level <g> layers, back to front. Give each layer two attributes:
data-step: "0" is there from the start, "1" pops in one after another as the scene opens, "2" pops in when the narrator reaches the second half. A layer that must be gone in the second half, such as a ban sign that is lifted, also gets data-until="2". The setting is 0. Use 2 to 5 layers with step 1 and 1 to 4 with step 2, so the picture tells the story as it is told.
data-move: "still", "float" (drifts up and down), "sway" (rocks around its foot, for trees, animals, people), "spin" (turns around its own middle), "pulse" (grows and shrinks, for glows), "slide" (moves sideways, for trains, boats, clouds) or "rise" (comes up into place). At least three layers move.
Each layer with step 1 or 2, or that moves, holds one whole object, and what is behind it must be complete.
Only path, rect, circle, ellipse, polygon, polyline, line, g and gradients, with attributes, not style blocks. No text, letters, numbers or logos. Under 16,000 characters.${note ? `\nYour last picture was sent back: ${note}` : ""}\nReturn only the SVG.`; let why = "";
  for (let n = 0; ; n++) { const t = await write("creative", why ? `${text}\nYour last try could not be used because ${why}. Correct that.` : text, signal); try { return await readArt(t); } catch (e) { why = e.message; if (n) throw new Problem(`Danial could not draw the picture for scene ${i + 1}: ${why}.`); } }
}
const saved = async (id) => { const d = await (await store)?.doc(`art/${id}`).get(); return d?.exists ? d.data() : null; };
const artId = (v, i) => `${v.id}-pic-${i}`;
const loaded = new Map();
/** The six pictures. Each is saved by itself, so only a missing one is drawn. */
export async function pictures(v, signal, make = true) {
  const all = []; for (const [i, s] of v.script.scenes.entries()) { if (!s.picture) continue; const id = artId(v, i); let a = loaded.get(id); if (a?.what !== s.picture) { a = null; const d = await saved(id).catch(() => null); if (d && d.what === s.picture) try { a = { ...(await readArt(d.svg)), what: s.picture }; } catch { /* drawn again below */ } }
    if (!a) { if (!make) throw new Problem("A picture is missing. Press New picture on its scene."); step(`Danial is drawing picture ${i + 1} of 6`); const art = await draw(v, i, signal, s.sent); await put("art", { id, what: s.picture, svg: art.svg }); a = { ...art, what: s.picture }; } loaded.set(id, a); all[i] = a; } return all;
}
const jpeg = (c) => new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
/** Danial looks at the pictures he drew and redraws the ones that miss. */
async function lookOver(v, arts, signal) {
  const canSee = (await (await ai)?.limits().catch(() => null))?.images; if (!canSee) return; await loadFont();
  for (let round = 0, which = arts.map((_, i) => i); round < 2 && which.length; round++) {
    step(round ? "Danial is checking the new pictures" : "Danial is checking all the pictures"); const c = document.createElement("canvas"), x = c.getContext("2d"), side = 420; c.width = side * 3; c.height = side * Math.ceil(which.length / 3); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    which.forEach((i, k) => { const cx = side * (k % 3) + side / 2, cy = side * Math.floor(k / 3) + side / 2; x.save(); x.beginPath(); x.arc(cx, cy, side / 2 - 12, 0, 7); x.clip(); x.drawImage(arts[i].whole, cx - side / 2 + 12, cy - side / 2 + 12, side - 24, side - 24); x.restore(); x.fillStyle = "#1b1f3b"; x.font = "44px FilmHead"; x.textAlign = "left"; x.fillText(String(i), side * (k % 3) + 14, side * Math.floor(k / 3) + 50); });
    const r = await optional(async () => ask("creative", `The attached sheet shows illustrations for "${v.title}", each with its number in the corner. In the video they are framed, and here they are cut to circles.\n${which.map((i) => `${i}: ${v.script.scenes[i].picture}`).join("\n")}\nThey show the last moment, with every part in place. Look at each one as a strict art director. Send back only a picture that is not recognisable, shows the wrong thing, has broken or floating parts, or is cut off badly by the circle. Small imperfections are fine.\nReturn only JSON: {"redraw":[{"number":1,"problem":"what to fix, one or two concrete sentences"}]}, with an empty list if all are good.`, signal, { images: [await jpeg(c)] }));
    const bad = list(r?.redraw).map((b) => ({ i: num(b?.number, 0, 5), note: str(b?.problem, 400) })).filter((b) => b.i != null && which.includes(b.i) && b.note).slice(0, 4); if (round) { for (const b of bad) v.script.scenes[b.i].doubt = b.note; return; }
    for (const b of bad) { step(`Danial is redrawing picture ${b.i + 1}`); const art = await draw(v, b.i, signal, b.note), id = artId(v, b.i); await put("art", { id, what: v.script.scenes[b.i].picture, svg: art.svg }); arts[b.i] = { ...art, what: v.script.scenes[b.i].picture }; loaded.set(id, arts[b.i]); } which = bad.map((b) => b.i);
  }
}

/* The narration */
const PIECE = 100_000; export const spoken = (v) => v.script.scenes.map((s) => s.say); const same = (a, b) => list(a).join("\n") === b.join("\n");
async function clearTake(id, keep = 0) { const d = await saved(id).catch(() => null); if (!d) return; await Promise.all([...Array(d.pieces).keys()].filter((k) => k >= keep).map((k) => drop("art", `${id}-${k}`))); if (!keep) await drop("art", id); }
/** The saved narration by the chosen narrator, if the words are still the same. */
export async function loadTake(v) { const id = `${v.id}-${v.voice === OWN ? "own" : "voice"}`, d = await saved(id); if (!d || !same(d.says, spoken(v)) || (d.by && (d.by !== v.voice || d.delivery !== v.delivery))) return null; const all = await Promise.all([...Array(d.pieces).keys()].map((k) => saved(`${id}-${k}`))); if (all.some((p) => p?.at !== d.at)) return null; return { line: await unpackLine(all.map((p) => p.sound).join("")), marks: d.marks, says: d.says, at: d.at, ...(d.by && { by: d.by, delivery: d.delivery }) }; }
export async function saveTake(v, take) { const id = `${v.id}-${take.by ? "voice" : "own"}`, sound = await packLine(take.line), at = take.at = Date.now(), pieces = Math.ceil(sound.length / PIECE); await clearTake(id, pieces); for (let k = 0; k < pieces; k++) await put("art", { id: `${id}-${k}`, at, sound: sound.slice(k * PIECE, (k + 1) * PIECE) }); await put("art", { id, at, pieces, says: take.says, marks: take.marks, ...(take.by && { by: take.by, delivery: take.delivery }) }); }
export async function narrate(v, signal) {
  if (v.voice === OWN) throw new Problem("Record your narration on the video's page first, or choose an AI voice."); const title = `Arjun is recording ${NARRATORS[v.voice].name}. The first time takes longer, because the voice has to load`; step(title, 0);
  const take = { ...(await speak(v.voice, spoken(v), "en", v.delivery, signal, (x) => step(title, x))), delivery: v.delivery }; await saveTake(v, take); log("performance", `Recorded the narration of "${v.title}" with ${NARRATORS[v.voice].name}`); return take;
}
/** The natural pace, nudged by at most a tenth so the video stays between 45 and 75 seconds. */
export function pace(v, take) { const t = direct(v.script.scenes, take).total; return t > LONG ? Math.min(1.1, t / (LONG - 0.5)) : t < SHORT ? Math.max(0.92, t / (SHORT + 0.5)) : 1; }
/** What the film is made from. */
export const plan = (v, take) => ({ scenes: v.script.scenes, take, track: musicOf(v), speed: take ? pace(v, take) : 1, look: lookOf(v.look, 1), country: v.country, ai: v.voice !== OWN });
export const musicOf = (v) => v.music ?? data.settings.music ?? [...v.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 4;

/* Checking and captions */
async function inspectFilm(v, file, signal) {
  const checks = [["1080 by 1920, with picture and sound", file.width === 1080 && file.height === 1920], [`Between 45 and 75 seconds (${file.duration})`, file.duration >= SHORT - 0.5 && file.duration <= LONG + 0.5], ["Every fact has a source that was checked twice", v.facts.length >= 5 && v.script.scenes.every((s) => s.role !== "fact" || v.facts[s.fact].sources.length > 0)], ["Every figure on screen is in its source", v.script.scenes.every((s) => s.role !== "fact" || !strange(shown(s), v.facts[s.fact].text).length)], ["Five different pictures for five facts", new Set(v.script.scenes.map((s) => s.picture).filter(Boolean)).size === 6]]; let issues = v.script.scenes.flatMap((s, i) => (s.doubt ? [{ scene: i, problem: s.doubt }] : [])), seen = false;
  if ((await (await ai)?.limits().catch(() => null))?.images && file.stills.length === 7) { step("Farah is watching the finished video"); const c = document.createElement("canvas"), x = c.getContext("2d"); c.width = 360 * 4; c.height = 640 * 2; file.stills.forEach((s, i) => x.drawImage(s, 360 * (i % 4), 640 * Math.floor(i / 4), 360, 640));
    const r = await optional(async () => ask("content", `These are seven stills from the finished video "${v.title}", in order: scene 0 is the opening, 1 to 5 are the facts and 6 is the ending. The numbers at the top, the presenter and the empty space at the bottom, where the apps put their buttons, belong to the design.\n${v.script.scenes.map((s, i) => `${i}: ${s.big ? `${s.before} ${s.big} ${s.unit}, "${s.cap2}", "${s.sub2}". Picture: ${s.picture}` : `${s.title} ${s.title2}`}`).join("\n")}\nReport only what a viewer would notice as a mistake: text cut off or covered, text that does not match, or a picture that is wrong or broken.\nReturn only JSON: {"problems":[{"scene":1,"problem":"one sentence"}]}, with an empty list if it is good.`, signal, { images: [await jpeg(c)] })); if (r) { seen = true; issues = [...issues, ...list(r.problems).map((p) => ({ scene: num(p?.scene, 0, 6) ?? 0, problem: str(p?.problem, 300) })).filter((p) => p.problem)]; } }
  return { checks, issues: issues.slice(0, 8), seen, at: Date.now() };
}
async function caption(v, signal) {
  step(`Sofea is writing the captions for "${v.title}"`); const said = v.script.scenes.map((s) => s.say).join(" "), all = v.facts.map((f) => f.text).join(" "), brief = `Write the posting texts for this finished video.\nTitle: ${v.title}\nNarration: ${said}\nUse no fact or figure that is not in the narration. No clickbait that the video does not answer.
Return only JSON: {"title":"the suggested video title, at most 70 characters","tiktok":"1 or 2 short lines and a question, at most 200 characters","instagram":"3 to 5 short lines with line breaks, a question at the end, at most 600 characters","youtube":"a title-like first line, then 2 sentences, at most 400 characters","hashtags":["6 to 10 relevant ones, without #"]}. Put no hashtags in the captions.`;
  const read = (r) => { const c = { title: str(r?.title, 100), tiktok: str(r?.tiktok, 400), instagram: str(r?.instagram, 1200), youtube: str(r?.youtube, 800), hashtags: [...new Set(list(r?.hashtags).map((t) => str(t, 40).toLowerCase().replace(/[^\p{L}\p{N}_]/gu, "")).filter(Boolean))].slice(0, 12) }; return c.title && c.tiktok && c.instagram && c.youtube && c.hashtags.length >= 4 && !strange(`${c.title} ${c.tiktok} ${c.instagram} ${c.youtube}`, `${all} ${said} ${v.title} 5`).length ? c : null; };
  const c = read(await twice(() => ask("copywriter", brief, signal))) ?? read(await twice(() => ask("copywriter", `${brief}\nYour last answer was incomplete or used a figure that is not in the video. Correct that.`, signal))); if (!c) throw new Problem("The captions came back incomplete. Try again. The video itself is finished."); return c;
}

/* Production */
/** Makes an approved video. Every finished step is saved, so trying again carries on where it stopped. */
export async function produce(v, signal) {
  if (!["approved", "completed"].includes(v.stage)) throw new Problem("Approve this idea first. Nothing is made without your approval."); const before = counted(); v.failed = ""; v.started ??= Date.now(); const keep = async () => { await put("videos", v); notify(); };
  try {
    await keep();
    if (!v.facts) {
      let good = [], bad = list(v.dropped), next = v.candidates; for (let round = 0; round < 3 && good.length < 5; round++) { if (!next) next = await research(v, signal, round ? 6 : 8, [...good, ...bad].map((f) => f.text)); if (!next.length) { next = null; continue; } v.candidates = next; await keep(); const r = await verify(v, next, signal); good = [...good, ...r.good]; bad = [...bad, ...r.bad]; next = null; }
      if (good.length < 5) { v.candidates = null; throw new Problem(`Only ${good.length} of the facts could be confirmed by a second source. A video needs five, so it was stopped. Try again, or drop this idea.`); }
      v.facts = good.sort((a, b) => b.surprise - a.surprise).slice(0, 6); v.dropped = bad.slice(0, 8); log("content", `Confirmed ${good.length} facts for "${v.title}"${bad.length ? ` and dropped ${bad.length}` : ""}`); await keep();
    }
    if (!v.script) { v.script = await script(v, signal); log("copywriter", `Wrote the script for "${v.title}"`); await keep(); }
    const arts = await pictures(v, signal); if (!v.look) { v.look = await design(v, signal); await keep(); } if (!v.drawn) { await lookOver(v, arts, signal); v.drawn = Date.now(); log("creative", `Drew the pictures for "${v.title}"`); await keep(); }
    let take = await loadTake(v); if (!take) take = await narrate(v, signal); v.voiced = true; await keep();
    if (!v.asset || v.stale) {
      const box = await assets; if (!box) throw new Problem("Finished videos cannot be stored here. Open the studio from your own Claude account."); step("Kavin is editing the video", 0); const file = await makeFilm({ ...plan(v, take), arts, signal, onProgress: (x) => step("Kavin is editing the video", x) }); step("Kavin is saving the video"); const clip = await box.upload(file.blob), thumb = await box.upload(file.thumb), old = [v.asset, v.thumb];
      Object.assign(v, { asset: clip.id, thumb: thumb.id, duration: file.duration, size: file.size, width: file.width, height: file.height, starts: file.starts, spokenBy: v.voice, stale: false, qc: null }); await keep(); for (const a of old) if (a) await box.delete(a).catch(() => {}); log("producer", `Edited "${v.title}" (${file.duration} seconds)`);
      v.qc = await inspectFilm(v, file, signal); log("content", v.qc.issues.length ? `Checked "${v.title}" and left ${v.qc.issues.length} note${v.qc.issues.length > 1 ? "s" : ""}` : `Checked "${v.title}". No problems found`); await keep();
    }
    if (!v.captions || v.recaption) { v.captions = await caption(v, signal); v.recaption = false; }
    v.stage = "completed"; v.finished ??= Date.now(); v.replies = (v.replies ?? 0) + counted() - before; await keep(); return v;
  } catch (e) { v.replies = (v.replies ?? 0) + counted() - before; if (e?.code !== "cancelled") v.failed = explain(e); await put("videos", v).catch(() => {}); throw e; }
}

/* Changes */
const changed = async (v, more = {}) => { Object.assign(v, more); if (v.asset) v.stale = true; if (v.script) v.voiced = Boolean(await loadTake(v).catch(() => null)); await put("videos", v); };
export { changed };
export async function editScene(v, i, x) {
  const s = v.script.scenes[i], next = { ...s, say: str(x.say, 420) || s.say, ...Object.fromEntries(Object.entries(FIELDS[s.role]).map(([k, [, , free]]) => [k, x[k] == null ? s[k] : str(x[k], 90) || (free ? "" : s[k])])) }, bad = faults(next, "this scene", s.role === "fact" ? v.facts[s.fact] : null, v.facts.map((f) => f.text).join(" ")); if (bad.length) throw new Problem(`${bad[0][0].toUpperCase()}${bad[0].slice(1)}.`);
  const spokenToo = next.say !== s.say; v.script.scenes[i] = next; await changed(v, spokenToo ? { recaption: true } : {});
}
/** One scene only: a new picture or new words. */
export async function remake(v, i, what, wish, signal) {
  const s = v.script.scenes[i], before = counted();
  if (what === "picture") { if (!s.picture) throw new Problem("The ending uses the five pictures again, so it has none of its own."); step(`Danial is planning a new picture for scene ${i + 1}`); const r = await twice(() => ask("creative", `Plan a different illustration for one scene of "${v.title}".\nIt says: ${s.say}\nThe picture so far: ${s.picture}\n${wish ? `The CEO asked for: ${wish}\n` : ""}Other pictures in the video: ${v.script.scenes.filter((x) => x !== s && x.picture).map((x) => x.picture).join(" | ")}\nSay the setting, the main subject, and what appears when the narrator reaches "${s.cue ?? ""}". It must show exactly this fact, with no text, flags or real people.\nReturn only JSON: {"picture":"the new illustration, described in English"}`, signal)), want = str(r?.picture, 900); if (!want) throw new Problem("Danial's plan came back empty. Try again."); const old = s.picture; s.picture = want; s.sent = wish; try { await pictures(v, signal); } catch (e) { s.picture = old; delete s.sent; throw e; } delete s.sent; delete s.doubt; }
  else { step(`Sofea is rewriting scene ${i + 1}`); const f = s.role === "fact" ? v.facts[s.fact] : null, keys = ["say", ...Object.keys(FIELDS[s.role])], brief = `Rewrite one scene of "${v.title}".\nThe whole narration:\n${v.script.scenes.map((x, n) => `${n}. ${x.say}${n === i ? "   <-- this one" : ""}`).join("\n")}\n${f ? `Its checked fact, the only claim you may make: ${f.text}\n` : ""}The scene now: ${JSON.stringify(Object.fromEntries(keys.map((k) => [k, s[k]])))}\n${wish ? `The CEO asked for: ${wish}\n` : ""}Keep about ${words(s.say)} words.\n${RULES}\nReturn only JSON with the same fields: {${keys.map((k) => `"${k}":""`).join(",")}}`; let r = await twice(() => ask("copywriter", brief, signal)); try { await editScene(v, i, r); } catch (e) { r = await twice(() => ask("copywriter", `${brief}\nYour last answer had this problem: ${e.message} Correct it.`, signal)); await editScene(v, i, r); } v.replies = (v.replies ?? 0) + counted() - before; return void (await put("videos", v)); }
  v.replies = (v.replies ?? 0) + counted() - before; await changed(v);
}
export async function rewrite(v, wish, signal) { const s = await script(v, signal, wish || "a clearly different way to tell it, with a new hook"), old = v.script.scenes; for (const x of s.scenes) if (x.role === "fact") { const was = old.find((y) => y.fact === x.fact); if (was && !wish) x.picture = was.picture; } v.script = s; await changed(v, { drawn: 0, recaption: true }); }
/** Removes a video and everything stored for it. Its topic stays in the history, so it is not suggested again. */
export async function remove(v) { const box = await assets; if (v.script) { await Promise.all([...v.script.scenes.keys()].map((i) => drop("art", artId(v, i)).catch(() => {}))); for (const k of ["voice", "own"]) await clearTake(`${v.id}-${k}`).catch(() => {}); } for (const a of [v.asset, v.thumb]) if (a) await box?.delete(a).catch(() => {}); const stub = { stage: v.stage === "approved" ? "rejected" : "deleted", decided: Date.now() }; for (const k of ["id", "kind", "day", "order", "created", "title", "hook", "about", "why", "audience", "points", "seconds", "score", "potential", "now", "country", "sources", "voice", "delivery"]) if (v[k] !== undefined) stub[k] = v[k]; await put("videos", stub); data.videos.set(v.id, stub); }
/** Clears a deleted video of the affiliate days, with its drawings and voice. */
export const removeOld = async (v) => { const box = await assets; if (v.script) await Promise.all([...Array(26).keys()].map((n) => drop("art", `${v.id}-${n}`)).concat(list(v.script.scenes).map((s, i) => drop("art", `${v.id}-line-${i}`)), ["voice", "own"].map((k) => clearTake(`${v.id}-${k}`))).map((x) => x.catch(() => {}))); for (const a of [v.asset, v.thumb]) if (a) await box?.delete(a).catch(() => {}); await drop("videos", v.id); };

/** What the team knows about the company, for the chats. */
export const companyFile = (chat = "group") => {
  const agreed = [...data.decisions.values()].filter((d) => d.at >= data.settings.since && (d.chat === "group" || d.chat === chat)).sort((a, b) => b.at - a.at).slice(0, 5), done = completed(), S = data.settings;
  return `Today: ${today()}. Target: one finished video a day. Today's video: ${madeToday() ? `finished, "${madeToday().title}"` : "not made yet"}.
In progress: ${job.busy ? `${job.title}, ${job.step}` : "nothing is running"}.
Ideas waiting for the CEO: ${ideas().map((v) => `"${v.title}" (hook: ${v.hook} Facts: ${v.points.join("; ")})`).join(" / ") || "none"}.
Approved, not finished: ${queue().map((v) => `"${v.title}"${v.failed ? ` stopped: ${v.failed}` : ""}`).join("; ") || "none"}.
Finished: ${done.slice(0, 10).map((v) => `"${v.title}" [${v.published ? `published ${v.published}` : "not published yet"}${v.stale ? ", has changes that are not in the MP4 yet" : ""}]`).join("; ") || "none yet"}.
Made by the CEO before the studio: ${DONE.map(([c]) => c).join(", ")}.
Scenes of the newest finished video: ${done[0]?.script.scenes.map((s, i) => `${i}: ${s.label ?? s.title}${s.big ? ` / ${s.big}` : ""}`).join("; ") ?? "none"}.
Turned down before: ${facts().filter((v) => v.stage === "rejected").slice(0, 10).map((v) => `"${v.title}"`).join(", ") || "none"}.
Standing rules from the CEO: ${S.rules || "none"}. Likes: ${S.topics || "anything surprising"}. Avoid: ${S.avoid || "nothing noted"}.
Saved decisions: ${agreed.map((d) => `${d.title}: ${d.decisions.join("; ")}`).join(" / ") || "none"}.`;
};

// Narrated explainers: research, a spoken story, a storyboard, one narration, then the film.
import { checkScript, similarity } from "../../src/lib/compliance";
import { Problem, assets, canSearch, data, drop, explain, list, log, num, put, rm, store, str } from "./core.js";
import { FIRST, NARRATORS, OWN, fitting, speak } from "./narrators.js";
import { EFFECTS, LAYOUTS, loadMedia, makeFilm } from "./narrate.js";
import { loadPicture, readDrawing } from "./studio.js";
import { packLine, unpackLine } from "./voice.js";
import { ask, counted, drawing, facts, job, notify, openSlots, optional, searchWeb, seedOf, step, words } from "./work.js";

export const STYLES = {
  explainer: ["AI Narrator Explainer", "A curious question answered step by step. The product only arrives once the viewer understands the problem."],
  documentary: ["Educational Documentary", "A measured short documentary: where this problem comes from and how it works, told with sourced facts and vivid detail."],
  review: ["Product Review", "A fair look at the product from its recorded facts: what it does, who it suits, and one honest limit."],
  story: ["Problem and Solution Story", "Follow one relatable person through one situation, in the third person, until the product changes how it ends."],
  advert: ["Direct Product Advertisement", "Quick and product-led: the problem in one breath, then what the product does and shows, without pressure or hype."],
};
export const DELIVERIES = { conversational: ["Natural and conversational", "like a friend explaining something over coffee"], documentary: ["Educational documentary", "clear and curious, with pauses before the important words"], enthusiastic: ["Enthusiastic storytelling", "lively and playful, with rising energy"], calm: ["Calm and professional", "steady, warm and unhurried"] };
export const LANGUAGES = { ms: ["Malaysian Malay", "natural spoken Bahasa Melayu Malaysia", "beg kuning"], en: ["English", "natural spoken English for Malaysians", "the yellow basket"] };
export const LOOK = { science: ["Glowing science, like your example"], flat: ["Bright and flat"] };
export const SECONDS = { 30: [6, 8, 52, 82], 45: [8, 10, 84, 120], 60: [9, 13, 116, 162], 90: [13, 18, 175, 238] };
export const DEFAULT_OPTS = { style: "auto", language: "ms", delivery: "conversational", narrator: FIRST, seconds: 45, look: "science", music: null, speed: 1, tone: 0 };
export function readOpts(o) {
  const pick = (map, x, d) => (Object.hasOwn(map, x ?? "") ? x : d);
  return { style: pick(STYLES, o.style, "auto"), language: pick(LANGUAGES, o.language, "ms"), delivery: pick(DELIVERIES, o.delivery, "conversational"), look: pick(LOOK, o.look, "science"), narrator: fitting(o.narrator), seconds: Number(pick(SECONDS, String(o.seconds), 45)), music: [0, 1, 2, 3].includes(Number(o.music)) && o.music !== "" && o.music != null ? Number(o.music) : null, speed: num(o.speed, 0.8, 1.25) ?? 1, tone: num(o.tone, -3, 3) ?? 0 };
}
export const optsOf = (v) => { const o = { ...DEFAULT_OPTS, ...v.opts }; const narrator = fitting(o.narrator); return narrator === o.narrator ? o : { ...o, narrator, speed: 1, tone: 0 }; };
export const musicOf = (v) => optsOf(v).music ?? Math.floor(seedOf(v) / 7) % 4;

/* Research */
const samePage = (u) => { try { const x = new URL(u); return `${x.hostname.replace(/^www\./, "")}${x.pathname.replace(/\/$/, "")}`; } catch { return ""; } };
/** Learns about the buyer and the topic. A fact is kept only if the search really returned its page. */
async function study(v, p, signal) {
  step(`Aina is researching "${v.productName}" and its buyers`); const search = await canSearch();
  const brief = `We are making a narrated educational video for Malaysian TikTok that ends with this product: ${v.productName}.\nWhat we know: ${facts(p).join(" | ")}${v.topic ? `\nThe CEO wants it to explain: ${v.topic}` : ""}
Find out who buys this and why, how the market sells it, which everyday problem it answers, and why that problem happens: the science, cause or history behind it. Then recommend the video style that suits this product and audience best: ${Object.entries(STYLES).map(([k, [, t]]) => `${k} (${t})`).join("; ")}
Return only JSON: {"audience":"one sentence","market":"one or two sentences","pains":["2 to 5 real problems, one short sentence each"],"selling":["2 to 5 selling points taken only from what we know"],"style":"one of ${Object.keys(STYLES).join(", ")}","style_why":"one sentence"${search ? ',"facts":[{"text":"one interesting, checkable fact about the problem or topic, not praise for the product","url":"the exact page it came from"}]} with 4 to 8 facts. Prefer universities, government, manufacturers and established publications. Never suggest that the product treats or prevents a health condition' : "}"}`;
  const { value, found } = search ? await searchWeb("researcher", `Search the web first. ${brief}`, signal) : { value: await ask("researcher", brief, signal), found: [] }, pages = new Set(found.map(samePage));
  const lines = (x) => list(x).map((t) => str(t, 240)).filter(Boolean).slice(0, 5);
  v.study = { audience: str(value?.audience, 300), market: str(value?.market, 400), pains: lines(value?.pains), selling: lines(value?.selling), style: Object.hasOwn(STYLES, value?.style ?? "") ? value.style : "explainer", why: str(value?.style_why, 300), facts: list(value?.facts).map((f) => ({ text: str(f?.text, 300), url: str(f?.url, 500) })).filter((f) => f.text && f.url.startsWith("https://") && pages.has(samePage(f.url))).slice(0, 8), at: Date.now() };
  if (!v.study.audience || !v.study.pains.length) { v.study = null; throw new Problem("Aina's research came back incomplete. Try again."); }
  if (optsOf(v).style === "auto") v.opts = { ...optsOf(v), style: v.study.style }; await put("videos", v);
  log("researcher", `Researched the buyers of "${v.productName}" and kept ${v.study.facts.length} sourced fact${v.study.facts.length === 1 ? "" : "s"}`);
}

/* The story */
const PARTS = ["hook", "problem", "explanation", "solution", "cta"];
/** Every claim and figure must come from the product's facts or the sourced research. */
const claims = (v, text) => { const p = data.products.get(v.product); return checkScript(text, [v.productName, ...(p ? facts(p) : []), ...list(v.study?.facts).map((f) => f.text), p?.price_myr ? `${p.price_myr} ${rm(p.price_myr)}` : ""]).violations; };
const teaches = (v) => (["explainer", "documentary"].includes(optsOf(v).style) && optsOf(v).seconds > 30 ? 3 : 2);
const readScene = (x, count) => { const say = str(x?.say, 260); return { role: x?.part, say, text: say, highlight: str(x?.highlight, 40), layout: LAYOUTS.includes(x?.layout) ? x.layout : "focus", effect: EFFECTS.includes(x?.effect) ? x.effect : "none", show: [...new Set(list(x?.show).map(Number))].filter((n) => Number.isInteger(n) && n >= 0 && n <= count).slice(0, 3) }; };
function readStory(r, v) {
  const o = optsOf(v), [few, most, short, long] = SECONDS[o.seconds], lines = (x, n, max) => list(x).map((t) => str(t, max)).filter(Boolean).slice(0, n), wrong = [];
  const pictures = lines(r?.pictures, 9, 400), scenes = list(r?.scenes).slice(0, 20).map((x) => readScene(x, pictures.length)).filter((x) => x.say);
  const s = { hooks: lines(r?.hooks, 5, 140), hook: 0, scenes, pictures, captions: lines(r?.captions, 3, 600), ctas: lines(r?.ctas, 3, 120), hashtags: [...new Set(lines(r?.hashtags, 10, 40).map((t) => t.toLowerCase().replace(/[^\p{L}\p{N}_]/gu, "")).filter(Boolean))], redraw: r?.redraw === true };
  const order = scenes.map((x) => PARTS.indexOf(x.role)), total = scenes.reduce((a, x) => a + words(x.say), 0), said = scenes.map((x) => x.say).join(" "), early = o.style === "review" || o.style === "advert" ? ["hook"] : ["hook", "problem", "explanation"];
  if (scenes.length < few || scenes.length > most) wrong.push(`needs ${few} to ${most} scenes`); if (order.includes(-1) || order.some((n, i) => i && n < order[i - 1]) || PARTS.some((x) => !scenes.some((c) => c.role === x))) wrong.push("the parts must run hook, problem, explanation, solution, cta, with every part present");
  if (words(scenes[0]?.say ?? "") > 9) wrong.push("the first line must be 9 words or fewer, so it is said within 3 seconds"); if (scenes.some((x) => words(x.say) > 24)) wrong.push("every line must be 24 words or fewer");
  if (total < short || total > long) wrong.push(`the narration has ${total} words and needs ${short} to ${long}`); if (scenes.filter((x) => x.role === "explanation").length < teaches(v)) wrong.push(`needs at least ${teaches(v)} explanation scenes`);
  if (scenes.some((x) => early.includes(x.role) && x.say.toLowerCase().includes(v.productName.toLowerCase()))) wrong.push("the product is named too early");
  if (pictures.length < 4) wrong.push("needs 4 to 9 pictures"); if (scenes.some((x) => !x.show.length)) wrong.push("every scene must show at least one listed picture"); if (scenes.some((x, i) => i && x.layout === scenes[i - 1].layout && String(x.show) === String(scenes[i - 1].show))) wrong.push("two scenes in a row may not look the same");
  if (!s.captions.length || s.hashtags.length < 3) wrong.push("needs captions and hashtags"); wrong.push(...claims(v, [said, ...s.hooks, ...s.captions, ...s.ctas].join("\n")));
  const twin = [...data.videos.values()].find((x) => (x.of ?? x.id) !== (v.of ?? v.id) && x.script && similarity(x.script.scenes.map((c) => c.text).join(" "), said) > 0.5); if (twin) wrong.push(`is too similar to "${twin.title}"`);
  if (!s.hooks.length) s.hooks = [scenes[0]?.say ?? ""]; else if (scenes[0]) s.hook = Math.max(0, s.hooks.indexOf(scenes[0].say)); return { s, wrong };
}
const setting = (v) => { const o = optsOf(v), k = v.study, p = data.products.get(v.product); return `Language: ${LANGUAGES[o.language][1]}. Style: ${STYLES[o.style]?.join(". ")}\nDelivery: ${DELIVERIES[o.delivery].join(", ")}.
Product: ${v.productName}\nPRODUCT FACTS (the only claims you may make about it):\n${(p ? facts(p) : []).map((f) => `- ${f}`).join("\n") || "- none recorded"}
Audience: ${k.audience}\nTheir problems: ${k.pains.join("; ")}
SOURCED FACTS for the explanation:\n${k.facts.map((f) => `- ${f.text}`).join("\n") || "- none. Explain only what everyone can see for themselves, and state no figures."}`; };
const CRAFT = `- One person reads all the lines aloud in a single take, so together they must flow like one natural talk to a friend. Write for the ear: contractions, short sentences mixed with longer ones, and a comma or question mark wherever a person would pause or lift their voice. Each line leads into the next. No headings, no emoji, no lists read aloud, no sales talk, nothing that sounds like customer service.
- Never claim or imply that anyone here used or tested the product, and never claim personal experience, testimonials, guarantees, medical effects or urgency. Write every figure in digits, and use only figures from the facts above.
- Drawings are simple and flat, described in English: objects, places, cutaways, close-ups and simple diagrams, and for the body a simple organ or process diagram. No people, text or logos. A creature or object may have two big expressive cartoon eyes when that makes the story funnier, and it should then return as the same character. Picture 0 is always the real product.
- "show" lists the picture numbers in a scene. They must show what is being said at that moment. "layout": focus (one picture), detail (a magnifier moves over one picture, good for product close-ups), compare (two pictures, wrong then right), steps (2 or 3 pictures appear one after another, good for demonstrations), many (one picture multiplies).
- "effect" is motion that explains what is said while it is said: flow (arrows and a glowing dot travel down into the picture, for something entering or moving), swarm (glowing particles multiply inside the picture, for growing, spreading or filling), arrows (red arrows press in from outside, for pressure, danger or attack), glow (the picture lights up, for something switching on), or none. Use effects in most explanation scenes, with focus or detail.
- "highlight": the one to three key words in that line.`;
async function tell(v, signal) {
  step(`Sofea is writing the narration for "${v.title}"`); const before = v.previous && data.videos.get(v.previous), o = optsOf(v), [few, most, short, long] = SECONDS[o.seconds];
  const brief = `Write a narrated TikTok video of about ${o.seconds} seconds. One narrator talks the whole time while moving pictures show exactly what is being said.
${setting(v)}
${v.topic ? `The CEO wants it to explain: ${v.topic}\n` : ""}${data.settings.lessons ? `What past results taught us: ${data.settings.lessons}\n` : ""}${v.request && before?.script ? `\nThis is a revision. The previous narration was:\n${before.script.scenes.map((x) => `${x.role}: ${x.say ?? x.text}`).join("\n")}\nPrevious pictures: ${JSON.stringify(before.script.pictures ?? [])}\nThe CEO asked for: ${v.request}\nMake that change clearly and keep what already worked. Keep the same pictures unless the change needs new ones.\n` : ""}
Story, in this order:
- hook: one line of at most 9 words, said within 3 seconds, that opens a question the viewer needs answered.
- problem: the situation, told concretely.
- explanation: at least ${teaches(v)} scenes that teach why it happens, step by step, each building on the last, with one surprising turn.
- solution: the product arrives as the natural answer. Show the real product, a close-up and how it is used.
- cta: invite people to look at it in ${LANGUAGES[o.language][2]}, without pressure.
Rules:
- ${few} to ${most} scenes, ${short} to ${long} words in total, at most 24 words a line.
${CRAFT}
- "pictures": 4 to 9 drawings, numbered from 1 in your order. Change the look in every scene.
Return only JSON: {"title":"short title","hooks":["the hook you used, then 4 different ones"],"pictures":["..."],"scenes":[{"part":"hook","say":"","highlight":"","show":[1],"layout":"focus","effect":"none"}],"captions":["3 captions without hashtags"],"ctas":["3 calls to action"],"hashtags":["5 to 8, without #"]${v.request ? ',"redraw":true only if the pictures changed' : ""}}`;
  let raw = await ask("copywriter", brief, signal), r = readStory(raw, v);
  if (r.wrong.length) { step(`Sofea is fixing "${v.title}"`); raw = await ask("copywriter", `${brief}\n\nYour last version had these problems: ${r.wrong.join("; ")}. Your last version: ${JSON.stringify(raw)}\nFix every one and return the full JSON again.`, signal); r = readStory(raw, v); }
  if (r.wrong.length) throw new Problem(`The narration did not pass its checks: ${r.wrong.join("; ")}.`);
  const judge = (s) => { step(`Danial is reviewing "${v.title}"`); return optional(async () => {
    const x = await ask("creative", `Review this narrated TikTok video. Be strict: 5 is ordinary, 8 is genuinely good. Mark down anything robotic, repetitive or too much like an advert.\n${setting(v)}\n${s.scenes.map((c) => `${c.role}: ${c.say}`).join("\n")}\n\nReturn only JSON: {"hook":0-10,"story":0-10,"language":0-10,"product":0-10,"cta":0-10,"note":"the most useful improvement, one or two sentences"}`, signal);
    const parts = Object.fromEntries(["hook", "story", "language", "product", "cta"].map((n) => [n, num(x?.[n], 0, 10)])); return Object.values(parts).includes(null) ? null : { total: Math.round(Object.values(parts).reduce((a, b) => a + b, 0) * 2), parts, note: str(x.note, 400) };
  }).then((q) => q ?? null); };
  let quality = await judge(r.s);
  if (quality && quality.total < 75) { step(`Sofea is improving "${v.title}"`); const again = await ask("copywriter", `${brief}\n\nDanial reviewed this version: ${JSON.stringify(raw)}\nHis notes: ${quality.note}\nImprove it and return the full JSON again.`, signal), better = readStory(again, v), q = better.wrong.length ? null : await judge(better.s); if (q && q.total > quality.total) { raw = again; r = better; quality = q; } }
  if (v.version === 1) v.title = str(raw?.title, 90) || v.title; v.quality = quality; v.script = r.s; v.stage = "written"; v.error = ""; await put("videos", v); log("copywriter", `Wrote the narration for "${v.title}"`);
}

const GLOW = "Style: a glowing scientific cutaway on what will be a dark teal background. Luminous semi-transparent shells in pale cyan with bright rim light on every edge, the important inner part solid and warm coloured (amber, coral, gold), soft radial and linear gradients for real volume, small white highlights, fine inner detail lines. Everyday objects get the same see-through treatment, so their inside is visible. Instantly recognisable at small size. Use light and saturated colours only, never dark outlines. Think carefully about real proportions and how the parts join.";
/* Pictures. Each drawing and each narrator line is its own saved document, so only what changed is made again. */
const saved = async (id) => { const d = await (await store)?.doc(`art/${id}`).get(); return d?.exists ? d.data() : null; };
const earlier = (v) => (v.previous ? data.videos.get(v.previous) : null);
export async function pictures(v, signal, draw = true) {
  const shots = list(data.products.get(v.product)?.media), wanted = [`${v.productName}, the product alone`, ...v.script.pictures], pics = [];
  for (const [n, what] of wanted.entries()) {
    if (!n && shots.length) { const all = []; for (const m of shots) try { const r = await fetch(`/_blob/${m.id}`); if (r.ok) all.push(await loadPicture(await r.blob())); } catch { /* a photo that is gone is left out */ } if (all.length) { pics.push({ picture: all[0], all, photo: true }); continue; } }
    const id = `${v.id}-${n}`; let have = await saved(id); if (have && n && have.what !== what) have = null;
    if (!have && v.previous) { const old = await saved(`${v.previous}-${n}`); if (old && (!n || old.what === what)) have = old; }
    if (have) { try { const d = await readDrawing(have.svg); if (have.id !== id) await put("art", { id, what, svg: d.svg }); pics.push({ picture: d.picture }); continue; } catch { /* draw it again */ } }
    if (!draw) throw new Problem("A picture for this video is missing. Redraw it from its scene.");
    step(`Kavin is drawing picture ${n + 1} of ${wanted.length} for "${v.title}"`); const d = await drawing({}, what, v, signal, optsOf(v).look === "science" ? GLOW : undefined); await put("art", { id, what, svg: d.svg }); pics.push({ picture: d.picture });
  }
  return pics;
}
/** The CEO's own photos and clips, by scene. */
export async function footage(v, live) {
  const all = {}; for (const [i, s] of v.script.scenes.entries()) if (s.media) { const r = await fetch(`/_blob/${s.media.id}`); if (!r.ok) throw new Problem(`The footage for scene ${i + 1} could not be opened. Remove it or add it again.`); all[i] = await loadMedia(await r.blob(), live); } return all;
}

/* The narrator */
const PIECE = 100_000, spokenText = (v) => v.script.scenes.map((s) => s.say ?? s.text), same = (a, b) => list(a).join("\n") === b.join("\n");
/** Removes one saved narration with all its pieces. */
async function clearTake(id, keep = 0) { const d = await saved(id).catch(() => null); if (!d) return; await Promise.all([...Array(d.pieces).keys()].filter((k) => k >= keep).map((k) => drop("art", `${id}-${k}`))); if (!keep) await drop("art", id); }
/** Old recordings were kept line by line. They become one narration. */
async function joined(v) {
  const found = []; for (const [i, s] of v.script.scenes.entries()) { let d; for (let x = v; x && !d; x = earlier(x)) d = await saved(`${x.id}-line-${i}`); if (!d || d.by || d.say !== s.say) return null; found.push(await unpackLine(d.sound)); }
  const rate = found[0].sampleRate, gap = Math.round(rate * 0.22), marks = []; let n = 0; for (const l of found) { marks.push(n / rate); n += l.length + gap; }
  const line = new AudioBuffer({ length: n - gap, numberOfChannels: 1, sampleRate: rate }); found.forEach((l, i) => line.copyToChannel(l.getChannelData(0), 0, Math.round(marks[i] * rate))); return { line, marks, says: spokenText(v) };
}
/** The saved narration by the chosen narrator. It counts only while the story still says the same words. */
export async function loadTake(v) {
  const { narrator } = optsOf(v), kind = narrator === OWN ? "own" : "voice";
  for (let x = v; x; x = earlier(x)) { const id = `${x.id}-${kind}`, d = await saved(id); if (!d) continue; if (!same(d.says, spokenText(v)) || (d.by && d.by !== narrator)) return null; const all = await Promise.all([...Array(d.pieces).keys()].map((k) => saved(`${id}-${k}`))); if (all.some((p) => p?.at !== d.at)) return null; return { line: await unpackLine(all.map((p) => p.sound).join("")), marks: d.marks, says: d.says, ...(d.by && { by: d.by }) }; }
  return narrator === OWN ? joined(v) : null;
}
export async function saveTake(v, take) {
  const id = `${v.id}-${take.by ? "voice" : "own"}`, sound = await packLine(take.line), at = Date.now(), pieces = Math.ceil(sound.length / PIECE); await clearTake(id, pieces);
  for (let k = 0; k < pieces; k++) await put("art", { id: `${id}-${k}`, at, sound: sound.slice(k * PIECE, (k + 1) * PIECE) }); await put("art", { id, at, pieces, says: take.says, marks: take.marks, ...(take.by && { by: take.by }) });
}
/** The AI narrator reads the whole video in one go. */
export async function narrated(v, id, signal) {
  const { language, delivery } = optsOf(v), title = `${NARRATORS[id].name} is reading the narration. The first time takes longer, because the voice has to open.`; step(title, 0);
  const take = await speak(id, spokenText(v), language, delivery, signal, (x) => step(title, x)); if (v.kind) await saveTake(v, take); log("producer", `${NARRATORS[id].name} read the narration of "${v.title}"`); return take;
}

/* The work */
async function guarded(v, signal, work) {
  const before = counted(), used = () => { v.replies = (v.replies ?? 0) + counted() - before; };
  try { await work(); used(); Object.assign(v, { stage: "voice", failed: false, error: "" }); await put("videos", v); notify(); }
  catch (e) { if (e instanceof Problem || !e?.code) { used(); Object.assign(v, { stage: v.script ? (v.stage === "voice" ? "voice" : "written") : "planned", failed: v.stage !== "voice", error: v.stage === "voice" ? "" : explain(e) }); await put("videos", v).catch(() => {}); log("operations", `"${v.title}" stopped: ${explain(e)}`, false); } throw e; }
}
export const storyboard = (v, signal) => guarded(v, signal, async () => { if (!v.study) await study(v, data.products.get(v.product) ?? { facts: [] }, signal); if (!v.script || v.stage === "planned") await tell(v, signal); await pictures(v, signal); log("producer", `"${v.title}" is ready for its narrator`); });
export async function explainer(p, topic, opts, signal) {
  const v = { id: crypto.randomUUID(), kind: "explainer", topic, opts: readOpts(opts), product: p.id, productName: p.name, title: topic || p.name, format: "educational", hook_style: "curiosity_gap", concept: { angle: topic || "Why the problem happens, told as a story", audience: p.view?.audience ?? "", storyline: "" }, stage: "planned", status: "pending", favourite: false, version: 1, planned_for: openSlots(1)[0], created: Date.now() };
  data.videos.set(v.id, v); await put("videos", v); await storyboard(v, signal); return v;
}
/** Opens a finished film for editing as a new version. The finished one stays as it is. */
export async function draftOf(v) {
  const root = v.of ?? v.id, family = [...data.videos.values()].filter((x) => (x.of ?? x.id) === root), open = family.find((x) => x.stage === "voice" && x.previous === v.id); if (open) return open;
  const { posted_at, post_url, results, downloaded, decided, request, asset, thumb, cuts, duration, size, finished, ...same } = structuredClone(v), next = { ...same, id: crypto.randomUUID(), of: root, previous: v.id, version: 1 + Math.max(...family.map((x) => x.version)), stage: "voice", status: "pending", voice: false, favourite: false, replies: 0, created: Date.now() };
  await put("videos", next); data.videos.set(next.id, next); return next;
}
/** Writes the whole narration again, with the same research. */
export const rewrite = (v, request, signal) => guarded(v, signal, async () => { const old = v.script, asked = v.request; v.request = request || "A clearly different way to tell it, with a new hook."; const link = v.previous; data.videos.set(`${v.id}-old`, { ...v, script: old }); v.previous = `${v.id}-old`; try { await tell(v, signal); } finally { data.videos.delete(`${v.id}-old`); v.previous = link; if (asked) v.request = asked; else delete v.request; } await pictures(v, signal); });
/** Saves the CEO's own edit of one scene. The claim rules still apply. */
export async function editScene(v, i, change) {
  const say = str(change.say, 260), subtitle = str(change.subtitle, 260), s = v.script.scenes[i]; if (!say) throw new Problem("Write what the narrator says."); if (words(say) > 28) throw new Problem("Keep the line to 28 words, so the picture changes often enough.");
  const wrong = claims(v, `${say}\n${subtitle}`); if (wrong.length) throw new Problem(`This line would break the claim rules: ${wrong.join("; ")}.`);
  Object.assign(s, { say, text: say, highlight: str(change.highlight, 40), layout: LAYOUTS.includes(change.layout) ? change.layout : s.layout, effect: EFFECTS.includes(change.effect) ? change.effect : s.effect }); if (subtitle && subtitle !== say) s.subtitle = subtitle; else delete s.subtitle; await put("videos", v);
}
/** One scene only: new words, a new picture, or both. */
export const remakeScene = (v, i, what, wish, signal) => guarded(v, signal, async () => {
  const all = v.script.scenes, s = all[i]; step(what === "picture" ? `Kavin is planning a new picture for scene ${i + 1}` : `Sofea is rewriting scene ${i + 1}`);
  const brief = `${what === "picture" ? "Plan a better picture for one scene" : "Rewrite one scene"} of this narrated video.\n${setting(v)}\nThe whole story:\n${all.map((x, n) => `${n + 1}. ${x.role}: ${x.say}${n === i ? "   <-- this scene" : ""}`).join("\n")}\nPictures so far: ${v.script.pictures.map((x, n) => `${n + 1}. ${x}`).join(" | ")}\n${wish ? `The CEO asked for: ${wish}\n` : ""}Rules:\n${CRAFT}
${what === "picture" ? 'Return only JSON: {"picture":"the new drawing, described in English, showing exactly what this line says and different from the pictures so far"}' : `Keep its place in the story, and its length close to ${words(s.say)} words${i ? "" : ", never more than 9"}. Use the pictures so far.\nReturn only JSON: {"say":"","highlight":"","show":[1],"layout":"focus","effect":"none"}`}`;
  const r = await ask(what === "picture" ? "producer" : "copywriter", brief, signal);
  if (what === "picture") { const want = str(r?.picture, 400); if (!want) throw new Problem("Kavin's plan came back incomplete. Try again."); if (v.script.pictures.length >= 24) throw new Problem("This video already has 24 pictures. Start a new version of the narration instead."); v.script.pictures.push(want); try { await pictures(v, signal); } catch (e) { v.script.pictures.pop(); throw e; } s.show = [v.script.pictures.length, ...s.show.slice(1)]; }
  else { const x = readScene({ ...r, part: s.role }, v.script.pictures.length), wrong = claims(v, x.say); if (!x.say || words(x.say) > (i ? 26 : 9)) wrong.push("it is too long or empty"); if (wrong.length) throw new Problem(`The new line did not pass its checks: ${wrong.join("; ")}. Try again.`); all[i] = { ...x, show: x.show.length ? x.show : s.show, ...(s.media && { media: s.media }) }; }
});
/** Films the story to its narration. */
export async function film(v, take, signal) {
  if (!take) throw new Problem("This video needs its narration first."); const box = await assets; if (!box) throw new Problem("Finished videos cannot be stored here. Open the dashboard from your own Claude account.");
  const pics = await pictures(v, signal), media = await footage(v, false), o = optsOf(v); step(`Kavin is filming "${v.title}"`, 0); const file = await makeFilm({ scenes: v.script.scenes, take, pics, media, seed: seedOf(v), track: musicOf(v), speed: o.speed, tone: o.tone, style: o.look, signal, onProgress: (x) => step(job.step, x) });
  step(`Farah is filing "${v.title}"`); const clip = await box.upload(file.blob), thumb = await box.upload(file.thumb), old = earlier(v);
  Object.assign(v, { stage: "completed", status: "pending", voice: true, spoken: [take.by ?? OWN], asset: clip.id, thumb: thumb.id, cuts: file.cuts, duration: file.duration, size: file.size, width: file.width, height: file.height, finished: Date.now(), failed: false, error: "" }); await put("videos", v);
  if (old?.stage === "completed" && old.status === "pending") { old.status = "revision_requested"; await put("videos", old); }
  log("producer", `Finished the narrated video "${v.title}" (${file.duration}s)`); log("content", `Filed "${v.title}" in the Video Bank for your decision`); return v;
}
/** Clears the drawings, narration and footage of a deleted film, unless another version still uses them. */
export async function tidy(v) {
  if (!v.kind || !v.script || [...data.videos.values()].some((x) => x.previous === v.id)) return; const box = await assets, used = new Set([...data.videos.values()].filter((x) => x !== v && x.kind).flatMap((x) => list(x.script?.scenes).map((s) => s.media?.id)));
  await Promise.all([...Array(v.script.pictures.length + 1).keys()].map((n) => drop("art", `${v.id}-${n}`)).concat(v.script.scenes.map((s, i) => drop("art", `${v.id}-line-${i}`)), ["voice", "own"].map((k) => clearTake(`${v.id}-${k}`))).map((x) => x.catch(() => {})));
  for (const s of v.script.scenes) if (s.media && !used.has(s.media.id)) await box?.delete(s.media.id).catch(() => {});
}

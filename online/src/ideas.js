// Five researched ideas: Aina suggests and Mei Ling judges. Then the team agrees on one, or the CEO picks one first.
import { Problem, data, list, log, num, put, str, today, when } from "./core.js";
import { alike, facts, ideas, real } from "./facts.js";
import { DONE, LIMITS } from "./house.js";
import { findings, freeDay, plus, reserve, syncVideo } from "./plan.js";
import { fitting } from "./narrators.js";
import { ask, search, step, twice } from "./work.js";

export const FIVE = 5;
export const VERDICTS = { strong: "Strong", work: "Needs work", weak: "Weak" };
const SHAPE = `{"title":"at most 8 words, starts with the number 5, specific, in the manner of '5 Thailand Facts Tourists Miss'","topic":"the main topic in one or two sentences, with the unexpected angle","why":"why people would stop and watch to the end, one or two sentences","facts":["exactly five short, surprising facts, each stated by a page you found"],"hook":"one spoken opening sentence of at most ${LIMITS.hook} words that makes people need the answer","audience":"who would watch, specifically","appeal":1-10,"appealWhy":"one honest sentence on how wide the appeal is. It is your estimate","now":"why now, as a page you found says it, or 'evergreen'","country":"the two-letter ISO code if the topic is one country, or empty","urls":["2 to 4 exact pages you found"]}`;
const readIdea = (t, found) => { const x = { title: str(t?.title, 90), about: str(t?.topic, 500), why: str(t?.why, 400), points: list(t?.facts).map((f) => str(f, 240)).filter(Boolean).slice(0, 5), hook: str(t?.hook, 200), audience: str(t?.audience, 200), score: num(t?.appeal, 1, 10), potential: str(t?.appealWhy, 400), now: str(t?.now, 300), country: /^[a-z]{2}$/i.test(t?.country ?? "") ? t.country.toLowerCase() : "", sources: real(t?.urls, found).slice(0, 4) }; return x.title && x.about && x.why && x.hook && x.audience && x.score && x.points.length === 5 && x.sources.length ? x : null; };

/** Aina's five ideas. She searches again for what is missing, and never fills a gap with something she has no source for. */
async function suggest(theme, titles, used, signal, size) {
  const S = data.settings, best = [];
  for (let round = 0; round < 3 && best.length < size; round++) {
    const need = size - best.length; step(round ? `Aina is looking for ${need} more idea${need > 1 ? "s" : ""}` : `Aina is researching ${size === FIVE ? "five" : size} new idea${size === 1 ? "" : "s"}`);
    const { value, found } = await twice(() => search("researcher", `Today is ${when(Date.now(), { day: "numeric", month: "long", year: "numeric" })}. Search the web for topics for our next video with five facts, and recommend ${need + 1} video ideas to the team. The series so far is one country at a time, such as "5 Japan Facts You Will Love", and it can also be a theme.
${theme ? `The CEO asked for this kind of topic: ${theme}\n` : ""}${S.topics ? `The CEO likes: ${S.topics}\n` : ""}${S.avoid ? `Never suggest: ${S.avoid}\n` : ""}Make them really different from each other. Unless the CEO asked for something else, at most half are countries, none that we covered, and the rest come from different fields: a discovery, a mystery, science, history, technology, geography, animals, food or a trend. Go past the topics everyone makes videos about. Look for little-known material, or an angle that makes an ordinary subject extraordinary.
Leave out politics, religion disputes, medical advice, gore, and anything you cannot source.
Already used, waiting or turned down, so find something else: ${[...titles, ...best.map((x) => x.title)].join("; ") || "none"}
${used ? `Facts already used: ${used}\n` : ""}${findings() ? `What the team found out for itself lately. Use it if it helps:\n${findings()}\n` : ""}Return only JSON: {"ideas":[${SHAPE}]}`, signal));
    for (const x of list(value?.ideas).map((t) => readIdea(t, found))) if (x && best.length < size && ![...titles, ...best.map((y) => y.title)].some((y) => alike(y, x.title) >= 0.75)) best.push(x);
  }
  return best;
}
const describe = (v, i) => `${i + 1}. "${v.title}". ${v.about} Aina's reason: ${v.why} Hook: ${v.hook} Facts: ${v.points.join(" | ")} Audience: ${v.audience}. Aina's appeal estimate: ${v.score} out of 10.`;
/** Mei Ling's review. Every idea gets a weakness, and she may not call everything strong. */
async function judge(all, signal, one = "") {
  const brief = `Aina recommends ${all.length === 1 ? "this idea" : `these ${all.length} ideas`}:\n${all.map(describe).join("\n")}\n${one}
Judge ${all.length === 1 ? "it" : "each one"} before the team talks about ${all.length === 1 ? "it" : "them"}. Search the web for how much this has been covered already, in short videos and articles, and what people ask about it. Then decide. Be honest and willing to disagree with Aina. ${all.length > 1 ? "They cannot all be strong. " : ""}Every idea has a weakness, so name the real one. Say what you found and what is only your opinion. Never claim that something is trending unless a page you found says so.
Return only JSON: {"reviews":[{"number":1,"verdict":"strong, work or weak","interest":1-10,"competition":"low, medium or high","market":"one sentence on what is already out there, or that you could not find out","angle":"the best storytelling angle, one sentence","keeps":"what keeps people watching until the end, one sentence","seconds":${LIMITS.seconds[0]} to 75,"weakness":"its weakest point, one sentence","improve":"how to make it better, one concrete sentence","reason":"your verdict in one or two sentences, in your own voice"}]${all.length > 1 ? ',"pick":the number of the one we should make,"why":"two or three sentences to the team: why this one, and why not the runner-up"' : ""}}`;
  const read = ({ value, found }) => { const rs = all.map((_, i) => { const r = list(value?.reviews).find((x) => Number(x?.number) === i + 1), x = r && { verdict: { strong: "strong", weak: "weak" }[str(r.verdict).toLowerCase()] ?? "work", interest: num(r.interest, 1, 10), competition: ["low", "medium", "high"].find((c) => str(r.competition).toLowerCase().includes(c)) ?? "", market: str(r.market, 300), angle: str(r.angle, 300), keeps: str(r.keeps, 300), seconds: Math.round(num(r.seconds, LIMITS.seconds[0], 75) ?? 62), weakness: str(r.weakness, 300), improve: str(r.improve, 300), reason: str(r.reason, 400), at: Date.now() }; return x && x.interest && x.angle && x.keeps && x.weakness && x.improve && x.reason ? x : null; }), pick = all.length > 1 ? (num(value?.pick, 1, all.length) ?? 0) - 1 : 0, why = str(value?.why, 700); return { rs, pick, why, sources: found.slice(0, 4), bad: rs.some((x) => !x) ? "some reviews were incomplete" : all.length > 2 && rs.every((x) => x.verdict === "strong") ? "you called every idea strong, and they cannot all be" : all.length > 1 && (pick < 0 || !why) ? "you did not recommend one idea and explain it" : all.length > 1 && rs[pick].verdict === "weak" ? "you recommended an idea that you called weak" : "" }; };
  let r = read(await twice(() => search("analyst", brief, signal))); if (r.bad) r = read(await twice(() => search("analyst", `${brief}\n\nYour last answer could not be used: ${r.bad}. Answer again.`, signal))); if (r.bad) throw new Problem(`Mei Ling's review came back wrong: ${r.bad}. Try again.`); return r;
}
/** `extra` adds to the ideas that are already waiting instead of replacing the ones the team passed over. */
export async function findIdeas(theme, signal, size = FIVE, extra = false) {
  const old = facts(), titles = [...old.slice(0, 80).map((v) => v.title), ...DONE.map(([c]) => `5 ${c} facts`)], used = [...DONE.map(([c, f]) => `${c}: ${f}`), ...old.filter((v) => v.facts).slice(0, 25).flatMap((v) => v.facts.map((f) => f.label))].join("; "), S = data.settings;
  const best = await suggest(theme, titles, used, signal, size); if (best.length < Math.min(3, size)) throw new Problem("Aina found too few ideas with real sources that are new to us. Try again, or give a theme.");
  step(`Mei Ling is reviewing ${best.length === 1 ? "the idea" : `all ${best.length} ideas`}`); const { rs, pick, why, sources } = await judge(best, signal);
  if (!extra) for (const v of ideas()) if (!v.proposal || v.proposal.at < Date.now() - 7 * 864e5) { v.stage = "passed"; v.decided = Date.now(); await put("videos", v); await syncVideo(v); }
  const rank = best.map((_, i) => i).sort((a, b) => (b === pick) - (a === pick) || ({ strong: 2, work: 1, weak: 0 })[rs[b].verdict] - ({ strong: 2, work: 1, weak: 0 })[rs[a].verdict] || rs[b].interest - rs[a].interest);
  for (const [order, i] of rank.entries()) { const v = { id: crypto.randomUUID(), kind: "facts", stage: "idea", day: today(), order, created: Date.now() + order, ...best[i], seconds: rs[i].seconds, review: rs[i], ...(i === pick && { pick: why, looked: sources }), voice: fitting(S.voice), delivery: S.delivery }; await put("videos", v); data.videos.set(v.id, v); }
  S.asked = today(); await put("settings", { ...S, id: "main" }); log("researcher", best.length === size ? `Brought ${size} idea${size === 1 ? "" : "s"}` : `Found only ${best.length} ideas with real sources today`); log("analyst", `Reviewed them and recommends "${best[pick].title}"`);
}
/** The CEO asked for ideas in a chat. The order is kept until it is carried out, here or by the background shift. */
export async function order(n, theme) { const w = data.want, left = w?.n > 0 ? w.n : 0; data.want = { id: "want", n: Math.max(left, Math.min(20, n || FIVE)), theme: theme || (left ? w.theme : ""), at: Date.now(), tries: 0 }; await put("settings", data.want); globalThis.dispatchEvent?.(new Event("ordered")); }
/** Works through the order, five at a time, and saves after each lot. */
export async function deliver(signal) {
  const was = data.want.at; let got = 0;
  try { while (data.want.n > 0) { const have = ideas().length; await findIdeas(data.want.theme, signal, Math.min(FIVE, data.want.n), true); const more = Math.max(1, ideas().length - have); got += more; data.want = { ...data.want, n: Math.max(0, data.want.n - more), ...(data.want.at === was && { tries: 0 }) }; await put("settings", data.want); } }
  catch (e) { if (e?.code !== "cancelled" && !signal?.aborted) { data.want = { ...data.want, tries: (data.want.tries ?? 0) + 1 }; await put("settings", data.want); } throw e; } // Only a real failure counts, not a window that was closed.
  return `${got} new ideas for the CEO.`;
}
/** `by` says why the team chose it. Without it, the CEO decided. */
export async function decide(v, yes, by) {
  if (v.stage !== "idea") throw new Problem("This idea has already been decided."); v.stage = yes ? "approved" : "rejected"; v.decided = Date.now(); if (yes) { v.approved = Date.now(); reserve(v); v.voice = fitting(data.settings.voice); v.delivery = data.settings.delivery; if (by) Object.assign(v, { why2: by.why, better: by.better }); v.steps = { ...v.steps, idea: { status: "done", at: v.created }, agreed: { status: "done", at: Date.now(), from: Date.now() } }; } await put("videos", v); await syncVideo(v); if (yes) log("analyst", `Planned "${v.title}": made on ${v.make}, out on ${v.target}`, true, { kind: "slot", target: `video-${v.id}` }); if (!by) log("analyst", `The CEO ${yes ? "chose" : "rejected"} "${v.title}"`);
}
/** The team puts its best ideas before the CEO, each with a day it could go out. */
export async function present(picks, talked) {
  const days = facts().filter((v) => v.stage === "idea" && v.proposal).map((v) => v.proposal.day); for (const { v, ...p } of picks) { const first = plus(today(), 1), want = /^\d{4}-\d\d-\d\d$/.test(p.day) && p.day >= first && p.day <= plus(today(), 14) ? p.day : first, day = freeDay(want, v, days); days.push(day); v.proposal = { ...p, day, at: Date.now() }; } for (const v of talked) { v.talked = true; await put("videos", v); await syncVideo(v); }
}
/** The CEO asked for changes: Aina reworks the idea with new research, and Mei Ling judges it again. */
export async function revise(v, wish, signal) {
  if (v.stage !== "idea") throw new Problem("This idea has already been decided."); if (!wish) throw new Problem("Say what should be different first.");
  step(`Aina is reworking "${v.title}"`); const others = facts().filter((x) => x !== v).slice(0, 60).map((x) => x.title), brief = `Rework this video idea: ${describe(v, 0)}\n${v.review ? `Mei Ling said: ${v.review.weakness} ${v.review.improve}\n` : ""}The CEO asked for this change: ${wish}\nSearch the web again and do exactly what the CEO asked. Keep what still fits. Do not turn it into one of these: ${others.join("; ") || "none"}\nReturn only JSON: {"ideas":[${SHAPE}]}`;
  const get = async (note = "") => { const { value, found } = await twice(() => search("researcher", brief + note, signal)); return readIdea(list(value?.ideas)[0], found); }; const x = (await get()) ?? (await get("\nYour last answer was incomplete, or its pages were not ones your search found. Give every field and exactly five facts.")); if (!x) throw new Problem("Aina could not rework this with real sources. The idea stays as it was.");
  step(`Mei Ling is reviewing "${x.title}" again`); const { rs } = await judge([x], signal, `The CEO asked for this change: ${wish}\n`);
  Object.assign(v, x, { review: rs[0], seconds: rs[0].seconds, asks: [...list(v.asks), { wish, at: Date.now() }].slice(-6) }); delete v.pick; delete v.looked; if (v.proposal) v.proposal = { ...v.proposal, why: rs[0].reason, better: rs[0].improve, concept: "", engagement: "", at: Date.now() }; await put("videos", v); await syncVideo(v); log("researcher", `Reworked "${v.title}" as the CEO asked`);
}

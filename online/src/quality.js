// Farah's desk: the finished video is measured, compared with the CEO's own five videos, and approved or sent back to the person responsible.
import { ai, list, num, str } from "./core.js";
import { list5, shown, spoken, strange } from "./facts.js";
import { inspect, report, sheets, understood } from "./eyes.js";
import { LIMITS, STANDARD_TEXT, STALE } from "./house.js";
import { FIRST, NARRATORS, OWN } from "./narrators.js";
import { ask, step, twice } from "./work.js";

const inside = (x, [a, b]) => x != null && x >= a && x <= b;
export const lengths = (v) => list(v.starts).map((s, i, all) => Math.round(((all[i + 1] ?? v.duration) - s) * 10) / 10);
/** Roughly how many syllables somebody says. Words alone are misleading, because a line of tiny words always looks rushed. */
export const syllables = (t) => t.toLowerCase().split(/[\s-]+/).reduce((n, w) => { const d = w.match(/\d/g); if (d) return n + Math.round(d.length * 1.6); const x = w.normalize("NFD").replace(/[^a-z]/g, "").replace(/([^aeiouyl])e$/, "$1").replace(/([^td])ed$/, "$1d"); return n + (x ? Math.max(1, (x.match(/[aeiouy]+/g) ?? []).length) : 0); }, 0);
/** What can be measured. Each check names who has to fix it. */
export function measure(v, m) {
  const S = v.script.scenes, len = lengths(v), s = { ...v.sound, ...m?.sound }, heard = m?.lines.length ? understood(m, spoken(v).join(" ")) : null, mine = v.voice === OWN, pace = list(s.rates).map((x, i) => Math.round((x * syllables(S[i]?.say ?? "")) / Math.max(1, (S[i]?.say ?? "").trim().split(/\s+/).length) * 10) / 10), hurried = pace.map((x, i) => (x < 2.2 || x > 7.5 ? i : null)).filter((x) => x != null), facts = S.filter((x) => x.role === "fact"), odd = len.map((n, i) => (inside(n, i === 0 ? LIMITS.opening : i === len.length - 1 ? LIMITS.ending : LIMITS.fact) ? null : i)).filter((x) => x != null);
  return [
    ["1080 by 1920, with picture and sound", v.width === 1080 && v.height === 1920 && (!m || (m.frames.length && m.sound)), "producer"],
    ...(heard ? [[`The words are clear: speech recognition understood ${heard.share}% of the script`, heard.share >= 75, "producer"]] : []),
    [`Length ${v.duration} seconds, like your videos (61 to 75)`, inside(v.duration, LIMITS.seconds), "copywriter"],
    [`Scene lengths as in your videos: ${len.join(", ")} seconds`, !odd.length, "copywriter", odd],
    [`Loudness ${s.lufs} LUFS, yours are about -14`, inside(s.lufs, LIMITS.lufs) && s.peak <= -0.5, "producer"],
    [mine ? "One narration, your own recording" : `One narration by one narrator, ${NARRATORS[v.voice].name}${v.voice === FIRST ? ", as in your videos" : ""}`, v.spokenBy === v.voice, "producer"],
    [`No dead air, longest pause ${s.silence} seconds`, s.silence <= LIMITS.silence, "producer"],
    [`The narrator speaks at a natural pace in every scene: ${pace.join(", ")} syllables a second, and 3 to 7 is natural`, pace.length === S.length && !hurried.length, "producer", hurried],
    ["Every fact used has a source and a second check", facts.length === 5 && facts.every((x) => v.facts[x.fact]?.sources.length), "researcher"],
    ["Every figure on screen and in the narration is in its source", facts.every((x) => !strange(shown(x), v.facts[x.fact].text).length), "copywriter"],
    ["A different picture for every fact", new Set(S.map((x) => x.picture).filter(Boolean)).size === 6, "creative"],
    ["Title, captions, hashtags, call to action and pinned comment are ready", Boolean(v.captions?.title && v.captions.cta && v.captions.pinned && list5(v.captions).length), "copywriter"],
    ["No worn-out phrases", !S.some((x) => STALE.test(x.say)), "copywriter"],
  ].map(([text, ok, who, scenes]) => ({ text, ok: Boolean(ok), who, ...(scenes?.length && { scenes }) }));
}
const AREAS = { facts: "accuracy", voice: "narration", picture: "pictures", text: "captions and spelling", editing: "editing and pace", hook: "hook and storytelling", posting: "posting texts" };
const FIXER = { facts: "researcher", voice: "producer", picture: "producer", idea: "creative", text: "copywriter", editing: "producer", hook: "copywriter", posting: "copywriter" };
/** Farah's review. She sees the new video beside the CEO's five, and says what must change and who does it. */
export async function review(v, signal, round) {
  const title = round ? "Farah is checking the corrected video" : "Farah is watching the finished video"; step(title); const m = await inspect(v, { signal, onStep: (t) => step(`${title}: ${t}`) }), checks = measure(v, m), S = v.script.scenes, max = (await (await ai)?.limits().catch(() => null))?.images?.maxCount ?? 0, canSee = m.frames.length > 0 && max > 0; let images = [], ref = 0;
  if (canSee) { images = await sheets(m, Math.min(2, max)); if (max > images.length) { const r = await fetch("benchmark.jpg").catch(() => null); if (r?.ok) { images.push(await r.blob()); ref = 1; } } } step(round ? "Farah is judging the corrected video" : "Farah is comparing it with your five videos");
  const brief = `Decide whether this finished video may go to the CEO: "${v.title}".
${canSee ? `You opened the finished MP4. ${images.length - ref === 1 ? "Picture 1 shows" : "Pictures 1 and 2 show"} frames from it in order, with the time under each. A frame can fall in the middle of a transition, which is not a fault.${ref ? " The last picture is the benchmark: five rows, one for each of the CEO's own videos. The new video must hold up beside them in the quality of its pictures, how clearly they show the subject, the text and the composition. Compare them honestly. Our presenter and layout follow the same design, and the topics differ on purpose." : ""} The numbers at the top, the presenter, the flag beside her in the opening and the ending, and the empty space at the bottom belong to the design of every video, so never ask for them to go. Pictures are flat, simple cartoons on purpose. Judge them as a viewer who never read the brief: is the subject big, recognisable at once and right for what is said? A detail of the brief that was left out or simplified is not a problem.` : "You cannot see pictures now, so judge only the words and the measurements."}
THE FILE:
${report(m)}
${STANDARD_TEXT}
SCENES, starting at ${list(v.starts).map((t) => t.toFixed(1)).join(", ")} seconds:\n${S.map((s, i) => `${i}. Narration: "${s.say}" On screen: ${s.role === "fact" ? `${[s.before, s.big, s.unit].filter(Boolean).join(" ")} / ${s.cap} / ${s.sub} / ${s.cap2} / ${s.sub2}${s.tag ? ` / ${s.tag}` : ""}${s.tag2 ? ` / ${s.tag2}` : ""}. Checked fact: ${v.facts[s.fact].text}` : `${s.title} ${s.title2} / ${s.cap} / ${s.sub}`}${s.picture ? ` Picture: ${s.picture}` : ""}${s.doubt ? ` Danial was not happy with this picture: ${s.doubt}` : ""}`).join("\n")}
POSTING TEXTS: title "${v.captions.title}". TikTok: ${v.captions.tiktok} Instagram: ${v.captions.instagram} YouTube: ${v.captions.youtube} Call to action: ${v.captions.cta} Pinned comment: ${v.captions.pinned} Hashtags: ${list5(v.captions).join(", ")}
MEASURED: ${checks.map((c) => `${c.ok ? "passed" : "FAILED"}: ${c.text}`).join("; ")}. You did not hear the voice yourself, so never call a scene rushed or slow when the pace check passed. Speech recognition misspells names, so only a passage that came out as something else entirely is a sign of an unclear voice.
${round ? `This is check ${round + 1}. You sent back: ${list(v.qc?.problems).filter((p) => p.serious).map((p) => `scene ${p.scene}: ${p.problem}`).join("; ")}. First see whether that was fixed. Bring up something new only if it is serious.\n` : ""}Look at accuracy against the checked facts, spelling, captions, whether each picture shows what is being said, the hook, the storytelling, repetition and the posting texts. "serious" is true when a viewer would notice it as wrong or weak, or when it is clearly below the benchmark. Taste and tiny details are not serious. Do not approve because the work is done, and do not invent problems to look strict.
area is one of: ${Object.keys(FIXER).join(", ")}. "picture" means the drawing is badly made, "idea" means the picture shows the wrong thing and needs a new concept.
Return only JSON: {"problems":[{"scene":0-6,"area":"","serious":true,"problem":"exactly what is wrong, one sentence","fix":"exactly what to change, one sentence"}],"scores":{${Object.keys(AREAS).filter((k) => k !== "voice" && (canSee || k !== "picture")).map((k) => `"${k}":1-10`).join(",")}},"message":"your verdict to the team, one or two sentences in your own voice"}`;
  const read = (r) => ({ problems: list(r?.problems).map((p) => ({ scene: num(p?.scene, 0, 6) ?? 0, area: Object.hasOwn(FIXER, p?.area) ? p.area : "text", serious: p?.serious === true, problem: str(p?.problem, 300), fix: str(p?.fix, 300) })).filter((p) => p.problem && !(p.area === "voice" && !m.lines.length)).map((p) => ({ ...p, who: FIXER[p.area] })).slice(0, 10), scores: Object.fromEntries(Object.keys(AREAS).map((k) => [k, num(r?.scores?.[k], 1, 10)]).filter(([, n]) => n)), message: str(r?.message, 400) });
  const get = async (more = "") => read(await twice(() => ask("content", brief + more, signal, images.length ? { images } : {}))); let r = await get(); if (!r.message || Object.keys(r.scores).length < 4) r = await get("\nYour last answer was incomplete. Give the scores and your message."); if (!r.message) throw { code: "invalid_json" };
  const low = Object.entries(r.scores).filter(([, n]) => n < 6).map(([k]) => k), named = new Set(r.problems.filter((p) => p.serious).map((p) => p.area)); for (const p of r.problems) if (low.includes(p.area) && !named.has(p.area)) p.serious = true; // A weak score needs a reason that is acted on.
  for (const c of checks.filter((x) => !x.ok)) r.problems.push({ scene: c.scenes?.[0] ?? 0, area: "measured", who: c.who, serious: true, problem: `This check failed: ${c.text}.`, fix: c.scenes ? `Shorten or lengthen the narration of scene ${c.scenes.join(" and ")}, and leave the other scenes alone.` : "Bring it inside the limits." });
  const approved = !r.problems.some((p) => p.serious); return { checks, ...r, approved, seen: canSee, compared: Boolean(ref), missing: m.missing, basis: { frames: (images.length - ref) * 10, sentences: m.lines.length, seconds: m.duration ?? null }, round, at: Date.now() };
}
export const AREA_NAMES = AREAS;

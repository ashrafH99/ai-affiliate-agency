// The team's schedule: every task with who, when and how it stands, the daily planning meeting, and the small jobs the staff give themselves.
// There is one kind of task in the studio, the documents in "tasks". What belongs to a video is worked out from the video itself, so a status here is always what really happened.
import { addDays, Problem, TEAM, canSearch, data, list, log, num, person, put, str, today, when } from "./core.js";
import { STAGES, completed, facts, madeToday, queue, reached, toApprove } from "./facts.js";
import { ask, job, other, search, step, twice } from "./work.js";
import { STYLE, chatter, lately, talk } from "./team.js";

export const CATS = { research: "Research", discussion: "Discussion", script: "Scripting", production: "Video production", review: "Review", publishing: "Publishing" };
export const STATES = { proposed: "Proposed", pending: "Pending approval", approved: "Approved", scheduled: "Scheduled", doing: "In progress", review: "Under review", revision: "Revision required", done: "Completed", failed: "Failed", dropped: "Cancelled" };
export const PRIORITY = { high: "High", normal: "Normal", low: "Low" };
export const nameOf = (id) => (id === "ceo" ? "You" : person(id).name);
const DAY = 864e5, MIN = 60_000, TZ = "Asia/Kuala_Lumpur";
export const dayOf = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });
export const plus = addDays;
export const at = (day, clock = "09:00") => Date.parse(`${day}T${clock}:00+08:00`);
const all = () => [...data.tasks.values()];

/* Saving. A task is written only when something about it changed, and its id says what it is for, so nothing is planned twice. */
export async function save(t) { const old = data.tasks.get(t.id); if (old && old !== t && JSON.stringify(old) === JSON.stringify(t)) return old; data.tasks.set(t.id, t); await put("tasks", t); return t; }
const upsert = (id, x) => save({ notes: [], from: "analyst", priority: "normal", at: Date.now(), ...data.tasks.get(id), ...x, id, plan: true });

/* What each step of a video is, for whoever reads the schedule: category, minutes it takes, and the work */
const WORK = {
  facts: ["research", 10, "Research and check the facts", "Aina finds the facts, and Farah checks each one against a second page."], script: ["script", 10, "Write the script and posting texts", "Sofea writes the narration, the words on screen and the posting texts."],
  direction: ["production", 5, "Direct the look", "Danial reviews the script and plans the pictures, the mood and the delivery."], voice: ["production", 5, "Record the narration", "Kavin records one narration for the whole video."], pictures: ["production", 15, "Draw the pictures", "Kavin draws one picture per scene, and Danial looks them over."],
  board: ["review", 5, "Check the storyboard", "Farah looks at every picture, caption and on-screen text. Kavin may only render after Farah confirms it."], video: ["production", 10, "Render the video", "Kavin cuts pictures, voice, text and music into one MP4."], stored: ["production", 5, "Download and store the video", "The finished file is saved in your library."], approval: ["review", 15, "Farah's final check", "Farah watches the finished file and approves it or sends it back."], slot: ["publishing", 5, "Put it on the publishing schedule", "Mei Ling gives the approved video its day."],
};
const live = (id) => (job.busy && job.id === id) || other.id === id;
/** Brings every task of one video in line with the video. */
export async function syncVideo(v) {
  const id = (k) => `${v.id}-${k}`, had = (k) => data.tasks.get(id(k)), s = v.steps ?? {}, put1 = (k, x) => upsert(id(k), { video: v.id, title: v.title, ...x });
  if (v.stage === "idea") { if (v.proposal) await put1("decide", { to: "ceo", cat: "review", name: "Decide on this idea", text: v.proposal.why, priority: "high", start: v.proposal.at, due: Math.max(at(plus(v.proposal.day, -1), "19:00"), v.proposal.at + DAY / 2), status: "pending", mins: 5 }); return; }
  if (had("decide") && had("decide").status === "pending") await put1("decide", { status: v.stage === "passed" ? "dropped" : "done", ended: v.decided ?? Date.now(), last: { text: v.stage === "passed" ? "It was replaced by newer ideas." : v.stage === "rejected" ? "You turned it down." : "Approved.", at: v.decided ?? Date.now() } });
  if (!["approved", "completed"].includes(v.stage)) { for (const t of all()) if (t.video === v.id && !["done", "dropped"].includes(t.status)) await save({ ...t, status: "dropped", ended: Date.now() }); return; }
  const n = reached(v); let begin = Math.max(at(v.make ?? dayOf(v.approved ?? v.created)), v.approved ?? 0), end = begin;
  for (const [i, [key, , who]] of STAGES.entries()) {
    if (!WORK[key]) continue; const [cat, mins, name, text] = WORK[key], x = s[key] ?? {}, old = had(key), status = i < n ? "done" : x.status === "doing" ? (key === "approval" ? "review" : "doing") : x.status === "failed" ? "failed" : x.status === "back" || (x.status === "done" && key !== "slot") ? "revision" : old?.status === "failed" && !x.status ? "failed" : "scheduled";
    await put1(key, { to: who, cat, name, text, stage: key, order: i, priority: "high", mins, start: old?.start ?? end, due: old?.due ?? Math.max(at(v.make ?? dayOf(begin), "22:00"), end + 6 * 60 * MIN), status, began: x.from ?? old?.began ?? null, ended: status === "done" ? x.at ?? old?.ended ?? null : null, tries: key === "approval" ? v.checked ?? 0 : x.runs ?? 0, error: status === "failed" ? x.error || v.failed || "" : "", last: status === "failed" ? { text: x.error || v.failed, at: x.at } : x.status === "back" ? { text: v.qc?.message || "Sent back.", at: x.at } : x.at || x.from ? { text: status === "done" ? "Finished." : status === "revision" ? "Has to be done again after the last check." : "Started.", at: status === "done" ? x.at ?? x.from : x.from ?? x.at } : old?.last ?? null }); end += mins * MIN;
  }
  for (const r of list(v.rounds)) if (!had(`talk-${r.n}`)) await put1(`talk-${r.n}`, { to: r.by === "ceo" ? "analyst" : "content", with: [...new Set(r.tasks.map((t) => t.to))], cat: "discussion", name: `Talk about round ${r.n} of corrections`, text: `Why: ${r.cause} Agreed: ${r.plan}`, start: r.at, due: r.at, began: r.at, ended: r.at, status: "done", mins: 5, last: { text: r.plan || r.cause, at: r.at } });
  if (v.qc?.approved && !v.stale && v.asset && v.stage === "completed") await put1("final", { to: "ceo", cat: "review", name: "Your approval of the finished video", text: "Watch it, then approve it or say what should change.", priority: "high", mins: 5, start: had("final")?.start ?? Date.now(), due: at(v.slot ?? today(), v.slotAt), status: v.ok || v.published ? "done" : "pending", ended: v.ok ?? (v.published ? had("final")?.ended ?? Date.now() : null) }); else if (had("final")) await put1("final", { status: "revision", ended: null, last: { text: "It is being changed first.", at: had("final").last?.at ?? Date.now() } });
  const day = v.published || v.slot || v.target; if (day) await put1("publish", { to: "ceo", cat: "publishing", name: "Publish the video", text: "The studio is not connected to TikTok, Instagram or YouTube. Download the MP4, copy the texts and post it, then mark it as published.", priority: "high", mins: 10, start: at(day, v.slotAt || data.settings.postAt), due: at(day, v.slotAt || data.settings.postAt), status: v.published ? "done" : v.ok ? "approved" : "scheduled", ended: v.published ? had("publish")?.ended ?? Date.now() : null });
}

/* Days */
export const production = () => facts().filter((v) => ["approved", "completed"].includes(v.stage) && !v.published);
/** The next day without a video, for publishing. */
export function freeDay(from, me, also = []) { const taken = new Set([...also, ...facts().filter((x) => x !== me).flatMap((x) => (["approved", "completed"].includes(x.stage) ? [x.published, x.slot ?? x.target] : [])).filter(Boolean)]); let d = from; while (taken.has(d)) d = plus(d, 1); return d; }
/** Gives an approved idea its day of production and its day of publishing. */
export function reserve(v) { const busy = new Set(queue().filter((x) => x !== v && x.make).map((x) => x.make)); let d = today(); if (madeToday()) d = plus(d, 1); while (busy.has(d)) d = plus(d, 1); v.make = d; const want = v.proposal?.day; v.target = freeDay(want && want > d ? want : plus(d, 1), v); }

/* Every day has its planning meeting, and time to look for ideas */
const ROUTINE = { talk: { to: "analyst", with: ["researcher", "copywriter", "creative", "producer", "content"], cat: "discussion", name: "Team planning meeting", text: "Everybody says what they finished and what they do next. The team plans tasks, sorts out clashes and agrees on deadlines.", mins: 20 }, ideas: { to: "researcher", with: ["analyst"], cat: "research", name: "Research new video ideas", text: "Aina looks for five new topics, Mei Ling reviews them, and the team agrees on what to propose to you.", mins: 30 } }, HOURS = { talk: "08:00", ideas: "09:00" };
export const proposals = () => facts().filter((v) => v.stage === "idea" && v.proposal).sort((a, b) => a.proposal.day.localeCompare(b.proposal.day)), MANY = 3;
const open = (t) => !["done", "dropped"].includes(t.status);
/** Puts the schedule in order before the team works: missing tasks, days that have passed, clashes. */
export async function ensure() {
  for (const v of queue()) if (!v.make) { reserve(v); await put("videos", v); }
  for (const v of queue()) if (v.target && v.target < today()) { const was = v.target; v.target = freeDay(plus(today(), 1), v); await put("videos", v); log("analyst", `Moved the publishing day of "${v.title}" from ${was} to ${v.target}, because the video is not finished yet`, true, { kind: "slot", target: `video-${v.id}` }); }
  for (const v of facts()) if (v.stage !== "idea" ? ["approved", "completed"].includes(v.stage) || all().some((t) => t.video === v.id && open(t)) : v.proposal) await syncVideo(v);
  for (const k of Object.keys(ROUTINE)) { for (let i = 0; i < 4; i++) { const day = plus(today(), i), id = `${k}-${day}`; if (!data.tasks.has(id)) await upsert(id, { ...ROUTINE[k], routine: k, start: at(day, HOURS[k]), due: at(day, "22:00"), status: "scheduled", last: null }); }
    for (const t of all()) if (t.routine === k && open(t) && dayOf(t.start) < today()) await save({ ...t, status: "dropped", last: { text: "The team did not get to it that day.", at: Date.now() } }); }
  const t = data.tasks.get(`ideas-${today()}`); if (t?.status === "scheduled" && proposals().length >= MANY) await save({ ...t, status: "dropped", last: { text: `Not needed today. ${proposals().length} proposals wait for your decision.`, at: Date.now() } });
  // One person cannot do two of their own tasks at once, so the less important one moves back.
  const mine = all().filter((x) => x.own && x.status === "scheduled" && x.start > Date.now()).sort((a, b) => a.start - b.start || (b.priority === "high") - (a.priority === "high"));
  for (const [i, x] of mine.entries()) { const hit = mine.slice(0, i).findLast((y) => y.to === x.to && data.tasks.get(y.id).start + y.mins * MIN > x.start && dayOf(y.start) === dayOf(x.start)); if (!hit) continue; const h = data.tasks.get(hit.id), start = h.start + h.mins * MIN; await save({ ...x, start, due: Math.max(x.due, start + x.mins * MIN), last: { text: `Moved to ${when(start)}, because it clashed with "${h.name}".`, at: Date.now() } }); }
}

/** One task as the schedule shows it, whichever part of the studio made it. */
const KIND = { facts: "research", swap: "research", text: "script", hook: "script", posting: "script", idea: "production", picture: "production", voice: "production", editing: "production", measured: "production" }, BY = { researcher: "research", analyst: "discussion", copywriter: "script", creative: "production", producer: "production", content: "review", ceo: "review" };
export function view(t) {
  const v = data.videos.get(t.video), key = t.own ? t.id : t.video || t.id, on = live(key), w = on ? (other.id === key ? other : job) : null; let status = t.status === "open" ? (!v ? "approved" : v.stage === "approved" ? "revision" : "pending") : t.status, blocker = t.error || "";
  if (!on && ["doing", "review"].includes(status) && t.to !== "ceo") { blocker ||= t.kind ? "" : "It was interrupted. The team goes on from the last finished step."; status = t.kind ? "revision" : "scheduled"; }
  if (v?.stage === "approved" && open(t) && t.stage && v.waits) blocker = "Waiting for your choice of voice."; else if (v?.paused && open(t) && t.stage) blocker = "You stopped this video."; else if (t.stage && v?.retry > Date.now() && ["failed", "revision"].includes(status)) blocker = `${blocker || v.failed || ""} Tried again after ${when(v.retry)}.`.trim(); else if (t.id?.endsWith("-publish") && open(t) && !v?.ok) blocker = v?.stage === "completed" && v.qc?.approved ? "It needs your approval first." : "The video is not finished yet.";
  const start = (["doing", "review", "done"].includes(status) && (t.began || (t.kind && t.at))) || t.start || t.at; return { ...t, status, blocker, v, now: on && ["doing", "review"].includes(status) ? { step: w.step, progress: w.progress } : null, name: t.name || (t.text.length > 80 ? `${t.text.slice(0, 77)}…` : t.text), cat: t.cat ?? KIND[t.kind] ?? BY[t.to] ?? "review", start, due: t.due ?? null, priority: t.priority ?? "normal", with: list(t.with), last: t.last ?? (list(t.notes).at(-1) ? { text: t.notes.at(-1).text, at: t.notes.at(-1).at } : null), late: open(t) && t.due && t.due < Date.now() && status !== "pending" ? true : Boolean(open(t) && t.due && t.due < Date.now()) };
}
export const views = () => all().map(view).filter((t) => t.start).sort((a, b) => a.start - b.start || (a.order ?? 0) - (b.order ?? 0));

const nice = (d) => when(at(d), { weekday: "short", day: "numeric", month: "short" });
/** Clashes and delays that are there right now. */
export function conflicts() {
  const out = [], byDay = Object.groupBy(production().filter((v) => v.slot ?? v.target), (v) => v.slot ?? v.target); for (const [d, vs] of Object.entries(byDay)) if (vs.length > 1) out.push(`${vs.map((v) => `"${v.title}"`).join(" and ")} are both planned for ${nice(d)}.`);
  for (const [d, vs] of Object.entries(Object.groupBy(queue().filter((v) => v.make && !v.started), (v) => v.make))) if (vs.length > 1) out.push(`${vs.length} videos are planned to be made on ${nice(d)}.`);
  for (const v of queue()) if ((v.slot ?? v.target) && (v.slot ?? v.target) <= today()) out.push(`"${v.title}" should go out on ${nice(v.slot ?? v.target)}, but it is not finished.`);
  for (const v of completed()) if (v.ok && !v.published && v.slot < today()) out.push(`"${v.title}" was planned for ${nice(v.slot)} and is not marked as published.`);
  return out;
}
export const needsYou = () => ({ ideas: proposals(), videos: toApprove(), tasks: views().filter((t) => t.to !== "ceo" && t.status === "pending") });
export function health() {
  const vs = views(), late = vs.filter((t) => t.late), failed = vs.filter((t) => t.status === "failed"), clash = conflicts(), stuck = vs.filter((t) => t.blocker && t.stage && t.status !== "done" && t.v?.held); const why = [...clash, ...(late.length ? [`${late.length} ${late.length === 1 ? "task is" : "tasks are"} overdue.`] : []), ...(failed.length ? [`${failed.length} ${failed.length === 1 ? "task has" : "tasks have"} failed and will be tried again.`] : []), ...(stuck.length ? [`Farah has not approved "${stuck[0].v.title}" yet.`] : [])]; return { ok: !why.length, why: [...new Set(why)] };
}

/* The planning meeting */
const LIMIT = 4; /** How many jobs of their own the team does in a day, so the plan is not used up on side work. */
const OWN = `Tasks they may plan are things a colleague can really finish alone by searching the web, reading the studio's files, thinking and writing: a research brief on a topic, a comparison of hooks, a look at how a past video was put together, a list of angles for a series, a better ending. Nobody can post, film, buy anything, contact people or see numbers from TikTok, Instagram or YouTube. The production steps of a video, the daily search for ideas and this meeting are planned already, so do not repeat them.`;
export async function planning(signal) {
  step("The team is in its planning meeting"); const since = data.plans?.at ?? Date.now() - 3 * DAY, vs = views(), line = (t) => `${t.id}: ${t.name}${t.v ? ` ("${t.v.title}")` : ""}, ${nameOf(t.to)}, ${STATES[t.status].toLowerCase()}, ${when(t.start)}${t.due ? `, due ${when(t.due)}` : ""}${t.blocker ? `, problem: ${t.blocker}` : ""}`, days = Array.from({ length: 7 }, (_, i) => plus(today(), i));
  const done = Object.entries(TEAM).map(([id, t]) => `${t.name}: ${vs.filter((x) => x.to === id && x.status === "done" && (x.ended ?? x.changed ?? x.at) > since).map((x) => `${x.name}${x.v ? ` for "${x.v.title}"` : ""}`).slice(-6).join("; ") || "nothing finished since the last meeting"}`), next = vs.filter((t) => open(t) && t.id !== `talk-${today()}` && t.start < Date.now() + 7 * DAY);
  const brief = `The six colleagues hold their short daily planning meeting. Today is ${when(Date.now(), { weekday: "long", day: "numeric", month: "long" })}, ${when(Date.now(), { hour: "2-digit", minute: "2-digit" })}. They run the studio themselves and do not wait to be told.
FINISHED SINCE THE LAST MEETING, from the records:\n${done.join("\n")}
ON THE SCHEDULE:\n${next.slice(0, 40).map(line).join("\n") || "nothing"}
WAITING FOR THE CEO: ${[...proposals().map((v) => `the idea "${v.title}"`), ...toApprove().map((v) => `the finished video "${v.title}"`)].join(", ") || "nothing"}.
CLASHES AND DELAYS: ${conflicts().join(" ") || "none found"}
RECENT RESULTS OF THEIR OWN TASKS: ${vs.filter((t) => t.own && t.result).slice(-5).map((t) => `${nameOf(t.to)}, ${t.name}: ${t.result.slice(0, 300)}`).join(" / ") || "none yet"}
${data.settings.topics ? `The CEO likes: ${data.settings.topics}\n` : ""}${data.settings.rules ? `Standing rules: ${data.settings.rules}\n` : ""}${lately()}
${STYLE}
Mei Ling leads. 6 to 12 messages: what is finished, what comes next, who needs whom, what is late and what they do about it. They only call something finished if the records above say so.
Then write down the plan. ${OWN} Plan 2 to 5 new tasks over the next days, useful for the videos and proposals that exist, each with a deadline. If the week is full, plan fewer. Set "ask" to true only when the CEO really has to agree first, for example to change the kind of videos we make.
Return only JSON: {"messages":[{"from":"staff id","text":""}],"staff":{${Object.keys(TEAM).map((k) => `"${k}":{"done":"","next":"","help":""}`).join(",")}},"tasks":[{"to":"staff id","with":["staff ids who help, or none"],"name":"at most 9 words","text":"what exactly, and what comes out of it","cat":"${Object.keys(CATS).join(", ")}","day":"one of ${days.join(", ")}","hour":8-21,"minutes":10-60,"priority":"high, normal or low","ask":false}],"moves":[{"id":"id of a task of their own on the schedule","day":"","hour":0,"why":""}]}
In "staff", "done" is what this person reports as finished, in one honest sentence, "next" is what they work on next and why, and "help" names a colleague they need and for what, or is empty.`;
  const read = (r) => ({ messages: chatter(r, 13), staff: Object.fromEntries(Object.keys(TEAM).map((k) => [k, { done: str(r?.staff?.[k]?.done, 300), next: str(r?.staff?.[k]?.next, 300), help: str(r?.staff?.[k]?.help, 200) }])), tasks: list(r?.tasks).filter((t) => TEAM[t?.to] && str(t.name) && str(t.text) && days.includes(t.day)).slice(0, 5), moves: list(r?.moves) }), good = (x) => x.messages.length >= 4 && Object.values(x.staff).every((s) => s.next);
  let r = read(await twice(() => ask("analyst", brief, signal))); if (!good(r)) r = read(await twice(() => ask("analyst", `${brief}\nYour last answer was incomplete. Give the messages, and "next" for all six.`, signal))); if (!good(r)) throw new Problem("The planning meeting came to nothing this time. They will try again."); await talk(r.messages, signal);
  for (const m of r.moves) { const t = data.tasks.get(str(m?.id)); if (t?.own && t.status === "scheduled" && days.includes(m.day)) { const start = at(m.day, `${String(num(m.hour, 8, 21) ?? 10).padStart(2, "0")}:00`); await save({ ...t, start, due: Math.max(at(m.day, "22:00"), start), last: { text: `Moved to ${when(start)}. ${str(m.why, 200)}`, at: Date.now() } }); } }
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase(), made = []; for (const t of r.tasks) { if (all().some((x) => x.own && open(x) && same(x.name, str(t.name, 90)))) continue; made.push(await propose({ ...t, from: t.to })); }
  data.plans = { id: "plans", at: Date.now(), day: today(), staff: r.staff, tasks: made.map((t) => t.id), before: [{ day: data.plans?.day, staff: data.plans?.staff }, ...list(data.plans?.before)].filter((x) => x.day).slice(0, 13) }; await put("settings", data.plans);
  log("analyst", `The team planned its work: ${made.length} new ${made.length === 1 ? "task" : "tasks"}`, true, { kind: "meeting", target: "schedule" }); return `${made.length} new tasks planned.`;
}
/** A task somebody on the team gives themselves or proposes to the CEO. */
export async function propose({ to, from, with: help, name, text, cat, day, hour, minutes, priority, ask: needs, video }) {
  if (!TEAM[to]) throw new Problem("A task needs one of the six staff."); const d = /^\d{4}-\d\d-\d\d$/.test(day ?? "") && day >= today() ? day : today(), start = Math.max(at(d, `${String(num(hour, 0, 23) ?? 10).padStart(2, "0")}:00`), Date.now()), mins = num(minutes, 5, 120) ?? 20;
  return save({ id: crypto.randomUUID().slice(0, 12), plan: true, own: true, to, from: from ?? to, with: list(help).filter((x) => TEAM[x] && x !== to).slice(0, 5), video: data.videos.has(video) ? video : "", title: data.videos.get(video)?.title ?? "", name: str(name, 90), text: str(text, 600), cat: CATS[cat] ? cat : BY[to], start, due: Math.max(at(d, "22:00"), start + mins * MIN), mins, priority: PRIORITY[priority] ? priority : "normal", status: needs === true ? "pending" : "scheduled", at: Date.now(), notes: [], last: { text: `${nameOf(from ?? to)} planned it.`, at: Date.now() } });
}
/** Keeps a task in step with the work that is really running for it. */
export async function during(id, work) {
  const t = data.tasks.get(id); if (!t) return work(); await save({ ...t, status: "doing", began: Date.now(), ended: null, error: "", tries: (t.tries ?? 0) + 1, last: { text: "Started.", at: Date.now() } }); const now = () => data.tasks.get(id);
  try { const r = await work(now()); await save({ ...now(), status: "done", ended: Date.now(), ...(typeof r === "string" && r && { last: { text: r.slice(0, 300), at: Date.now() } }) }); }
  catch (e) { const cut = e?.code === "cancelled"; await save({ ...now(), status: cut ? "scheduled" : "failed", error: cut ? "" : str(e?.message ?? "Claude did not answer. The team tries again.", 400) || "Claude did not answer. The team tries again.", again: Date.now() + 30 * MIN * now().tries, last: { text: cut ? "Stopped before it was finished." : "It did not work.", at: Date.now() } }).catch(() => {}); throw e; }
}
/** Tasks that may start now. A failed one is tried three times. */
const may = (t) => t.start <= Date.now() && ((t.status === "scheduled" || (t.status === "doing" && !live(t.id))) || (t.status === "failed" && t.tries < 3 && !(t.again > Date.now())));
export const routine = (k) => { const t = data.tasks.get(`${k}-${today()}`); return t && may(t) ? t : null; };
export const nextOwn = () => (all().filter((t) => t.own && t.status === "done" && dayOf(t.ended) === today()).length >= LIMIT ? null : all().filter((t) => t.own && may(t)).sort((a, b) => ["high", "normal", "low"].indexOf(a.priority) - ["high", "normal", "low"].indexOf(b.priority) || a.start - b.start)[0]);
/** A colleague really does one of their own tasks. The result is kept with it and used in later research and meetings. */
export const doTask = (t, signal) => during(t.id, async () => {
  step(`${person(t.to).name} is working on "${t.name}"`); const v = data.videos.get(t.video), web = (t.cat === "research" || t.to === "researcher" || t.to === "analyst") && (await canSearch()), help = t.with.map(nameOf).join(" and ");
  const brief = `Do this task of yours now, completely: "${t.name}". ${t.text}\n${v?.script ? `It is about our video "${v.title}": ${v.script.scenes.map((s) => s.say).join(" ")}\n` : ""}${help ? `${help} ${t.with.length > 1 ? "help" : "helps"} you with it.\n` : ""}Our recent videos: ${completed().slice(0, 6).map((x) => `"${x.title}"`).join(", ") || "none yet"}. Ideas proposed now: ${proposals().map((x) => `"${x.title}"`).join(", ") || "none"}.
${web ? "Search the web for it, and state only what a page you found says." : "Work from what is written here and from your craft. State no outside facts that you cannot support."} If something you would need does not exist here, such as view numbers, say so in "blocked" and do what is possible without it.
${lately()}
"result" is the finished work itself, usable as it is, at most 220 words, in plain sentences. "messages" is what is then said in the team group: you share the most useful point in one or two short casual messages${help ? `, and ${help} ${t.with.length > 1 ? "react" : "reacts"} to it` : ""}. "next" is what should follow from it, or empty.
Return only JSON: {"result":"","messages":[{"from":"staff id: ${[t.to, ...t.with].join(", ")}","text":""}],"next":"","blocked":""}`;
  const r = web ? await twice(() => search(t.to, brief, signal)) : { value: await twice(() => ask(t.to, brief, signal)), found: [] }, result = str(r.value?.result, 2500); if (!result) throw new Problem("No result came back.");
  await save({ ...data.tasks.get(t.id), result, next: str(r.value?.next, 300), blocked: str(r.value?.blocked, 300), sources: r.found.slice(0, 6) }); await talk(chatter(r.value, 4).filter((m) => [t.to, ...t.with].includes(m.from)), signal); log(t.to, `Finished "${t.name}"`, true, { kind: "plan", target: `task-${t.id}` }); return result;
});
/** What the team found out for itself lately, for whoever looks for new ideas. */
export const findings = () => all().filter((t) => t.own && t.result && t.ended > Date.now() - 7 * DAY).slice(-5).map((t) => `${nameOf(t.to)}, ${t.name}: ${t.result.slice(0, 400)}`).join("\n");
/** The CEO changes a task on the schedule. */
export async function edit(id, x) { const t = data.tasks.get(id); if (!t) throw new Problem("That task was not found."); return save({ ...t, ...x, edit: { ...t.edit, ...x, at: Date.now() }, last: { text: x.status === "dropped" ? "You cancelled it." : x.status === "scheduled" ? "You approved it." : "You changed it.", at: Date.now() } }); }
export const scheduleFile = () => { const vs = views().filter((t) => open(t) && t.start < Date.now() + 5 * DAY).slice(0, 25), p = data.plans; return `TEAM SCHEDULE, the next days: ${vs.map((t) => `${t.id}: ${t.name}${t.v ? ` ("${t.v.title}")` : ""}, ${nameOf(t.to)}, ${STATES[t.status].toLowerCase()}, ${when(t.start)}`).join(" / ") || "empty"}.
${p ? `What each colleague said in the planning meeting of ${p.day}: ${Object.entries(p.staff).map(([k, s]) => `${nameOf(k)}: next ${s.next}`).join(" / ")}\n` : ""}Clashes and delays: ${conflicts().join(" ") || "none"}`; };

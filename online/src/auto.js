// The team running itself: planning, proposing, producing and correcting. The page runs this while it is open, and the cloud computer runs the same code day and night.
import { data, put, today } from "./core.js";
import { completed, ideas, planSlot, produce, queue } from "./facts.js";
import { canFilm } from "./doc.js";
import { decide, deliver, findIdeas, present } from "./ideas.js";
import { doTask, during, ensure, fromCeo, full, ownLine, planning, plus, proposals, routine, syncVideo } from "./plan.js";
import { agree } from "./team.js";
import * as work from "./work.js";

export const GROUPS = { 1: "You asked for it", 2: "Urgent or already begun", 3: "You approved it", 4: "Research and proposals", 5: "Preparation" };
/** Everything there is to do, in the order the team takes it. The Live page shows this same list, and `next` takes the first item that is ready. */
export function line() {
  const out = [], add = (p, job, name, x = {}) => out.push({ p, job, name, who: "", href: "", why: "", at: 0, ...x }), soon = plus(today(), 1), stop = full();
  if (data.want?.n > 0) add(1, { kind: "want" }, `Find the ${data.want.n} ideas you asked for`, { who: "researcher", href: "#schedule-ideas", why: (data.want.tries ?? 0) >= 3 ? "It did not work three times. Ask again in the chat, with another theme." : "" });
  for (const v of queue()) add(v.fixing ? 1 : v.started || (v.slot ?? v.target ?? "9") <= soon ? 2 : 3, { kind: "make", v }, v.title, { v, href: `#video-${v.id}`, why: v.waits === "film" && !canFilm() ? "Ready to film. The render computer starts within the hour, also when this page is closed." : v.waits && v.waits !== "film" ? "Waiting for your choice of voice." : v.paused ? "You stopped it. Press Carry on when the team may go on." : v.retry > Date.now() ? v.failed || "It is tried again soon." : stop && !v.started ? "Five finished videos wait for you first." : "", at: v.retry > Date.now() ? v.retry : 0 });
  if (ideas().some((v) => !v.talked && !v.proposal)) add(4, { kind: "agree" }, "Talk over the new ideas and choose what to propose", { who: "analyst", href: "#ideas" });
  const talk = routine("talk"), look = routine("ideas"); if (look) add(4, { kind: "find", id: look.id }, look.name, { who: look.to, href: `#task-${look.id}` });
  if (talk) add(5, { kind: "plan", id: talk.id }, talk.name, { who: talk.to, href: `#task-${talk.id}` });
  for (const t of ownLine()) add(fromCeo(t) ? 1 : 5, { kind: "task", t }, t.name, { who: t.to, href: `#task-${t.id}` });
  return out.map((x, i) => [x, i]).sort((a, b) => a[0].p - b[0].p || a[1] - b[1]).map(([x]) => x);
}
/** The next piece of work, or why there is none. Nothing waits for an hour or a day. */
export function next() {
  const all = line(), go = all.find((x) => !x.why); if (go) return go.job;
  const later = all.filter((x) => x.at).sort((a, b) => a.at - b.at)[0]; if (later) return { kind: "", why: `"${later.name}" is tried again shortly.`, at: later.at };
  const held = all[0]; if (held) return { kind: "", why: `"${held.name}": ${held.why}` };
  const n = proposals().length; if (n) return { kind: "", why: `Every approved video is made. ${n === 1 ? "One idea waits" : `${n} ideas wait`} for your decision, and the team starts the moment you approve one.` };
  return { kind: "", why: "Everything is done for now. The team looks for new work every hour." };
}
const jobs = {
  plan: ({ id }) => work.start("Team planning meeting", (s) => during(id, () => planning(s)), id),
  find: ({ id }) => work.start("Five new ideas", (s) => during(id, async () => { await findIdeas("", s); await talkOver(s); return `${proposals().length} proposals wait for your decision.`; }), id),
  want: () => work.start(`${data.want.n} ideas you asked for`, async (s) => { await deliver(s); await talkOver(s); }),
  agree: () => work.start("Choosing what to propose", talkOver),
  task: ({ t }) => work.start(t.name, (s) => doTask(t, s), t.id),
  make: ({ v }) => work.start(v.title, (s) => produce(v, s), v.id),
};
/** The team agrees on its best ideas and puts them before the CEO, or makes the favourite when the CEO left that to them. */
export async function talkOver(s) {
  const all = ideas().filter((v) => !v.proposal && !v.talked); if (!all.length) return; const picks = await agree(all, s); await present(picks, all);
  if (data.settings.askIdea === false) await decide(picks[0].v, true, { why: picks[0].why, better: picks[0].better });
}
let on = false;
/** Works until there is nothing left to do now. Every step is saved, so it can stop anywhere and go on somewhere else. */
export async function run(may = () => true) {
  if (on) return; on = true;
  try {
    let bad = 0; for (let n = 0; n < 200 && may(); n++) {
      if (work.job.busy || (await work.look())) return; for (const v of completed().filter((x) => x.qc?.approved && !x.published && !x.stale && !x.ok && !(x.slot >= today()))) { await planSlot(v); await put("videos", v); await syncVideo(v); }
      await ensure(); const j = next(); if (!j.kind) return j; const ok = await jobs[j.kind](j); if (work.stopped()) return;
      if (work.job.limited) return { kind: "", why: `${work.job.error} The team tries again by itself.`, at: Date.now() + 10 * 60_000 };
      bad = ok ? 0 : bad + 1; if (bad > 3) return { kind: "", why: `Several things went wrong in a row, so the team takes a short break. Last: ${work.job.error}`, at: Date.now() + 15 * 60_000 };
    }
  } finally { on = false; }
}

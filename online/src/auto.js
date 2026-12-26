// The team running itself: planning, proposing, producing and correcting. The page runs this while it is open, and the cloud computer runs the same code on a schedule.
import { data, put, today } from "./core.js";
import { completed, ideas, madeToday, planSlot, produce, queue, ready, toApprove } from "./facts.js";
import { decide, deliver, findIdeas, present } from "./ideas.js";
import { doTask, during, ensure, nextOwn, planning, proposals, routine, syncVideo } from "./plan.js";
import { agree } from "./team.js";
import * as work from "./work.js";

/** The team stops making new videos while this many finished ones wait for the CEO, so nothing is made for the drawer. */
export const FULL = 5;
/** The next piece of work, or why there is none. Something already started always goes first. */
export function next() {
  const line = queue(), going = line.find((x) => ready(x) && x.started); if (going) return { kind: "make", v: going };
  const talk = routine("talk"); if (talk) return { kind: "plan", id: talk.id };
  if (ideas().some((v) => !v.talked && !v.proposal)) return { kind: "agree" };
  if (data.want?.n > 0 && (data.want.tries ?? 0) < 3) return { kind: "want" };
  const full = toApprove().length >= FULL, fresh = !madeToday() && !full && line.find((x) => ready(x) && !x.started && (x.make ?? "") <= today()); if (fresh) return { kind: "make", v: fresh };
  const look = routine("ideas"); if (look) return { kind: "find", id: look.id };
  const own = nextOwn(); if (own) return { kind: "task", t: own };
  if (line.some((x) => x.waits)) return { kind: "", why: "A video waits for your choice of voice." };
  const later = line.filter((x) => x.retry > Date.now()).sort((a, b) => a.retry - b.retry)[0]; if (later) return { kind: "", why: `"${later.title}" is taken up again later.`, at: later.retry };
  if (full) return { kind: "", why: `${FULL} finished videos wait for you, so the team is not making more.` };
  if (line.some((x) => x.paused)) return { kind: "", why: "You stopped a video. Press Carry on when the team may go on with it." };
  if (!line.length && proposals().length && !madeToday()) return { kind: "", why: `${proposals().length === 1 ? "One idea waits" : `${proposals().length} ideas wait`} for your decision. The team makes a video as soon as you approve one.` };
  return { kind: "", why: madeToday() ? "Today's video is finished. The next one starts tomorrow." : "Everything planned for now is done." };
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
    let failed = 0; for (let n = 0; n < 16 && may(); n++) {
      if (work.job.busy || (await work.look())) return; for (const v of completed().filter((x) => x.qc?.approved && !x.published && !x.stale && !x.ok && !(x.slot >= today()))) { await planSlot(v); await put("videos", v); await syncVideo(v); }
      await ensure(); const j = next(); if (!j.kind) return j; if (!(await jobs[j.kind](j)) && ++failed > 1) return; if (work.stopped()) return;
    }
  } finally { on = false; }
}

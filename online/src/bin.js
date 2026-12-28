// What Farah deleted. Farah is the only one on the staff who can delete, and for 30 days everything can be put back.
import { Problem, assets, comesWithPage, data, hide, isFacts, list, log, put, store, str } from "./core.js";
import * as P from "./facts.js";
import * as plan from "./plan.js";
import * as work from "./work.js";

export const KEEP = 30, WHO = "content"; const DAY = 864e5, key = (id) => `bin-${id}`;
export const items = () => [...data.bin.values()].sort((a, b) => b.at - a.at);
export const goes = (b) => b.at + KEEP * DAY;
const away = async (id) => { data.bin.delete(id); const db = await store; if (db) await db.doc(`settings/${key(id)}`).delete(); };
const over = (t) => ["done", "dropped"].includes(t.status);
const setTask = async (t, status, text) => { const next = { ...t, status, changed: Date.now(), ...(text && { last: { text, at: Date.now() } }) }; await put("tasks", next); data.tasks.set(t.id, next); };

/** Deletes a task, an idea or a video. `asked` says that the CEO asked for exactly this. */
export async function remove(who, x) {
  if (who !== WHO) throw new Problem("Only Farah can delete things."); const why = str(x.why, 300); if (!why) throw new Problem("Say why it is deleted."); const id = str(x.id);
  const t = data.tasks.get(id); if (t) {
    if (t.plan && !t.own) throw new Problem("This task is a step of the team's workflow and follows the real work, so it cannot be deleted by itself."); if (over(t)) throw new Problem("That task is already closed."); if (t.status === "doing") throw new Problem("Somebody is working on that task right now. Try again when it is finished.");
    await setTask(t, "dropped", `Farah deleted it: ${why}`); log(WHO, `Deleted the task "${t.name || t.text.slice(0, 100)}": ${why}`, true, { kind: "delete", target: t.plan ? `task-${id}` : "work" }); return `The task is deleted.`;
  }
  const v = data.videos.get(id); if (!v || v.stage === "deleted") throw new Problem("There is no task, idea or video with that id.");
  if (work.job.id === id || work.other.id === id) throw new Problem("The team is working on that video right now. Stop the work first, or try again later.");
  if (v.kind === "mine" && x.asked !== true) throw new Problem("This is one of the CEO's own videos. Delete it only when the CEO has asked for exactly that."); if ((v.ok || v.published || v.stage === "completed") && x.asked !== true) throw new Problem("This is a finished video. Delete it only when the CEO has asked for exactly that.");
  const open = [...data.tasks.values()].filter((y) => y.video === id && !over(y)), b = { id: key(id), at: Date.now(), by: WHO, why, video: { ...v }, tasks: Object.fromEntries(open.map((y) => [y.id, y.status])) };
  await put("settings", b); data.bin.set(id, structuredClone(b)); // Kept first, so nothing is lost if the connection breaks in between.
  if (isFacts(v)) { const s = { ...P.stub(v), stage: "deleted" }; await put("videos", s); data.videos.set(id, s); } else { if (comesWithPage(id)) await hide(id, true); const db = await store; await db?.doc(`videos/${id}`).delete(); data.videos.delete(id); }
  for (const y of open) await setTask(y, "dropped", "Farah deleted the video.");
  log(WHO, `Deleted "${v.title}": ${why}`, true, { kind: "delete", target: `${["idea", "rejected", "passed"].includes(b.video.stage) ? "ideas" : "videos"}-deleted` }); work.notify(); return `"${v.title}" is deleted. The CEO can put it back for ${KEEP} days, under ${["idea", "rejected", "passed"].includes(b.video.stage) ? "Ideas" : "Video Vault"}, Deleted.`;
}
export async function restore(id) {
  const b = data.bin.get(id); if (!b) throw new Problem("It is no longer kept."); const v = structuredClone(b.video); if (comesWithPage(id)) await hide(id, false); if (v.kind !== "mine") await put("videos", v); data.videos.set(id, v);
  for (const [k, s] of Object.entries(b.tasks ?? {})) { const t = data.tasks.get(k); if (t?.status === "dropped") await setTask(t, s, "The video was put back."); }
  await away(id); await plan.ensure().catch(() => {}); return v;
}
/** Erases a deleted video with its files. */
export async function erase(id) { const b = data.bin.get(id); if (!b) return; await (isFacts(b.video) ? P.eraseFiles(b.video) : P.removeOld(b.video)); await away(id); }
export const files = () => items().flatMap((b) => [b.video.asset, b.video.thumb]);
export async function tidy() { if (await assets) for (const b of items()) if (goes(b) < Date.now()) await erase(b.video.id).catch(() => {}); }

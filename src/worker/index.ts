import "dotenv/config";
import os from "node:os";
import { closeDb } from "../lib/db";
import { errorMessage } from "../lib/errors";
import { claimTask, reapStalled, runTask } from "../lib/queue";
import { HANDLERS } from "../lib/team/handlers";
import { onTaskStopped, schedule } from "../lib/team/operations";

const once = process.argv.includes("--once"), id = `${os.hostname()}:${process.pid}`;
const lanes = Math.max(1, Number(process.env.WORKER_CONCURRENCY ?? 3));
// Rendering uses every core, so videos are made one at a time while other work carries on.
const maxRenders = Math.max(1, Number(process.env.RENDER_CONCURRENCY ?? 1));
// One extra lane only answers the CEO, so a busy team never keeps you waiting.
const notMeetings = Object.keys(HANDLERS).filter((k) => k !== "run_meeting");
let stopping = false, busy = 0, renders = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (m: string) => console.log(`${new Date().toISOString()} ${m}`);

async function tick() { await reapStalled(onTaskStopped); await schedule(); }

/** Runs tasks until told to stop. With --once, until nothing is left that can run now. */
async function lane(n: number | "ceo") {
  while (!stopping) {
    let task;
    const forCeo = n === "ceo", mayRender = !forCeo && renders < maxRenders;
    if (mayRender) renders++; // held while claiming, so two lanes cannot both take the last place
    try { task = await claimTask(`${id}:${n}`, forCeo ? notMeetings : mayRender ? [] : ["produce_video"]); } catch (e) { if (mayRender) renders--; log(`database: ${errorMessage(e)}`); await sleep(5000); continue; }
    const rendering = task?.type === "produce_video";
    if (mayRender && !rendering) renders--;
    if (!task) { if (once && busy === 0) return; await sleep(once ? 500 : 2000); continue; }
    busy++;
    const start = Date.now();
    try {
      const outcome = await runTask(task, `${id}:${n}`, HANDLERS[task.type], onTaskStopped);
      if (task.type !== "monitor" || outcome !== "succeeded") log(`${task.title}: ${outcome} in ${((Date.now() - start) / 1000).toFixed(1)}s`);
    } catch (e) { log(`${task.title}: ${errorMessage(e)}`); } finally { busy--; if (rendering) renders--; }
  }
}

async function main() {
  for (const s of ["SIGINT", "SIGTERM"] as const) process.once(s, () => { log("Finishing current work, then stopping"); stopping = true; });
  log(`Worker ${id} started with ${lanes} lanes`);
  await tick();
  const timer = once ? undefined : setInterval(() => void tick().catch((e) => log(`scheduler: ${errorMessage(e)}`)), 60_000);
  await Promise.all([lane("ceo"), ...Array.from({ length: lanes }, (_, i) => lane(i))]);
  clearInterval(timer);
  await closeDb();
}
main().catch((e) => { console.error(errorMessage(e)); process.exit(1); });

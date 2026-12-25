import { z } from "zod";
import { logActivity, notifyOwner } from "../activity";
import { aiEngine, generate } from "../ai/provider";
import { ROLE } from "../ai/prompts";
import { monthlyApiSpend } from "../costs";
import { db, json } from "../db";
import { env } from "../env";
import { MissingIntegrationError, PermanentError } from "../errors";
import { FORMAT_LABEL, HOOK_LABEL, label } from "../labels";
import { groupStats, MIN_SAMPLE, type VideoResult } from "../performance";
import { canWrite, productionBlockers, readyProviders, RESEARCH_MISSING, TEXT_MISSING } from "../providers";
import { enqueue, WaitError, type OnStopped, type Task } from "../queue";
import { getSettings } from "../settings";
import { removeFiles } from "../storage";
import { addDays, localDate, nextWeekStart, weekSlots, weekStartOf } from "../time";
import type { Slot } from "./creative";
import { analyseShortlist, evaluate } from "./research";

/** Production slots for a week, spread across the week when the target and the daily times do not line up. */
export function plannedSlots(week: string, target: number, times: string[], zone: string): { no: number; at: Date }[] {
  const all = weekSlots(week, times, zone);
  return Array.from({ length: target }, (_, i) => ({ no: i, at: all[Math.min(all.length - 1, Math.floor((i * all.length) / target))]! }));
}

/** Starts a full cycle: research, evaluate, analyse, plan. Each stage waits for the one before it. */
export async function startWeeklyCycle(week: string, run: string) {
  return enqueue({ employee: "operations", type: "weekly_cycle", title: `Run the production cycle for the week of ${week}`, payload: { week, run }, key: `cycle:${week}:${run}`, priority: 2 });
}

export async function weeklyCycle(t: Task) {
  const { week, run } = t.payload as { week: string; run: string };
  const s = await getSettings(), ready = await readyProviders(), weekAgo = new Date(Date.now() - 7 * 86400_000);
  const [n] = await db()<{ n: number }[]>`select count(distinct product_id)::int as n from product_research where captured_at > ${weekAgo}`;
  const missing = Math.max(0, s.weekly_research_target - n!.n), topics = s.research_focus.split(",").map((x) => x.trim()).filter(Boolean);
  if (env("PRODUCT_FEED_URL")) await enqueue({ employee: "researcher", type: "research_feed", title: "Read the product feed", key: `feed:${week}:${run}`, priority: 3 });
  if (ready.has("claude")) {
    for (let i = 0; i < Math.ceil(missing / 10); i++) {
      const focus = topics[i % topics.length]!;
      await enqueue({ employee: "researcher", type: "research_batch", title: `Research products: ${focus}`, payload: { focus, count: 10, cycle: `${week}:${run}` }, key: `research:${week}:${run}:${i}`, priority: 3, maxAttempts: 2 });
    }
  } else if (!env("PRODUCT_FEED_URL") && missing) {
    await notifyOwner({ level: "warning", title: "No automatic research source is connected", body: `Missing: ${RESEARCH_MISSING}. The team will work with products already on file.`, link: "/providers", dedupeKey: `noresearch:${week}` });
  }
  await enqueue({ employee: "analyst", type: "evaluate_cycle", title: "Score and shortlist products", payload: { week, run }, key: `evaluate:${week}:${run}`, priority: 4 });
  await logActivity("operations", "info", `Started the cycle for the week of ${week}. ${n!.n} of ${s.weekly_research_target} products already researched in the last 7 days`, t.id);
  return { alreadyResearched: n!.n };
}

export async function evaluateCycle(t: Task) {
  const { week, run } = t.payload as { week: string; run: string };
  const [open] = await db()<{ n: number }[]>`select count(*)::int as n from ai_tasks where status in ('queued', 'running') and (idempotency_key like ${`research:${week}:${run}:%`} or idempotency_key = ${`feed:${week}:${run}`})`;
  if (open!.n) throw new WaitError(20, `Waiting for ${open!.n} research tasks`);
  const r = await evaluate();
  if (await aiEngine()) await analyseShortlist(t);
  const s = await getSettings();
  const [n] = await db()<{ n: number }[]>`select count(distinct product_id)::int as n from product_research where captured_at > now() - interval '7 days'`;
  if (n!.n < s.weekly_research_target) await notifyOwner({ level: "warning", title: `Researched ${n!.n} of ${s.weekly_research_target} products this week`, body: "The connected sources did not provide more. Import an affiliate marketplace or data-tool export to add products.", link: "/research", dedupeKey: `short:${week}:${run}` });
  await enqueue({ employee: "operations", type: "plan_production", title: `Assign videos for the week of ${week}`, payload: { week }, key: `plan:${week}:${run}`, priority: 4 });
  await logActivity("analyst", "success", `Scored ${r.scored} products, shortlisted ${r.shortlisted} and recommended ${r.recommended}`, t.id);
  return r;
}

/** Slots in the week that are still ahead and have no video. */
export async function openSlots(week: string): Promise<Slot[]> {
  const s = await getSettings();
  const taken = new Set((await db()<{ slot_no: number }[]>`select slot_no from videos where week_start = ${week} and revision_of is null and production_status <> 'cancelled'`).map((r) => r.slot_no));
  return plannedSlots(week, s.weekly_video_target, s.production_slots, s.timezone).filter((x) => !taken.has(x.no) && x.at.getTime() > Date.now()).map((x) => ({ no: x.no, at: x.at.toISOString() }));
}

/** Shares the open slots between products, best first. Slots for one product are spread across the week. */
export async function planProduction(t: Task) {
  const { week, productId } = t.payload as { week: string; productId?: string };
  if (!canWrite(await readyProviders())) throw new MissingIntegrationError(TEXT_MISSING);
  const inFlight = new Set((await db()<{ slots: Slot[] }[]>`select payload->'slots' as slots from ai_tasks where type = 'develop_concepts' and status in ('queued', 'running', 'blocked') and payload->>'week' = ${week}`).flatMap((r) => r.slots.map((x) => x.no)));
  let slots = (await openSlots(week)).filter((x) => !inFlight.has(x.no));
  if (!slots.length) return { assigned: 0, reason: "The week is already full" };
  const products = productId
    ? await db()<{ id: string; name: string }[]>`select id, name from products where id = ${productId} and stage <> 'rejected'`
    : await db()<{ id: string; name: string }[]>`select p.id, p.name from products p left join lateral (select total from product_scores where product_id = p.id order by created_at desc limit 1) s on true
        where p.stage = 'recommended' order by (p.ceo_decision = 'picked') desc nulls last, s.total desc`;
  if (!products.length) {
    await notifyOwner({ level: "warning", title: "No product is ready for production", body: "Products need at least 2 recorded facts and a passing score. Add or import products on the Research page.", link: "/research", dedupeKey: `noproducts:${week}:${localDate(new Date(), "utc")}` });
    return { assigned: 0, reason: "No product is ready" };
  }
  if (productId) slots = slots.slice(0, 3);
  const share = new Map<string, Slot[]>();
  slots.forEach((slot, i) => { const p = products[i % products.length]!; share.set(p.id, [...(share.get(p.id) ?? []), slot]); });
  for (const p of products) {
    const mine = share.get(p.id);
    if (mine) await enqueue({ employee: "creative", type: "develop_concepts", title: `Concept meeting: ${p.name}`.slice(0, 200), payload: { productId: p.id, week, slots: mine }, key: `concepts:${t.id}:${p.id}`, maxAttempts: 2 });
  }
  await logActivity("operations", "info", `Assigned ${slots.length} videos across ${share.size} products`, t.id);
  return { assigned: slots.length, products: share.size };
}

/** Keeps records honest when work stops: a video or meeting is never left looking busy. */
export const onTaskStopped: OnStopped = async (t, status, error) => {
  if (t.type === "write_script" || t.type === "produce_video") {
    await db()`update videos set production_status = ${status}, production_error = ${error} where id = ${String(t.payload.videoId)} and production_status not in ('completed', 'cancelled')`;
  }
  if (t.type === "run_meeting") await db()`update meetings set status = ${status}, error = ${error} where id = ${String(t.payload.meetingId)}`;
};

/** The Operations Manager's rounds: resume unblocked work, replace failed videos, warn when the week is behind. */
export async function monitor(t: Task) {
  const s = await getSettings(), blockers = await productionBlockers(), spend = await monthlyApiSpend();
  let resumed = 0;
  const ready = await readyProviders(), canTalk = Boolean(await aiEngine());
  const blocked = await db()<Task[]>`select * from ai_tasks where status = 'blocked' order by created_at limit 100`;
  for (const b of blocked) {
    const budget = b.error?.includes("monthly limit");
    if (budget ? spend.remaining < spend.limit * 0.05 : b.type.startsWith("research") ? !ready.has("claude") : b.type === "run_meeting" ? !canTalk : b.type === "produce_video" ? blockers.length > 0 : !canWrite(ready)) continue;
    // Budget stops are retried hourly, because a smaller call may still fit.
    const [r] = await db()`update ai_tasks set status = 'queued', attempts = 0, error = null, run_after = now() where id = ${b.id} and (${!budget} or updated_at < now() - interval '1 hour') returning id`;
    if (!r) continue;
    resumed++;
    if (b.type === "run_meeting") await db()`update meetings set status = 'queued', error = null where id = ${String(b.payload.meetingId)} and status = 'blocked'`;
    if (b.payload.videoId) await db()`update videos set production_status = ${b.type === "write_script" ? "scripting" : "scripted"}, production_error = null where id = ${String(b.payload.videoId)} and production_status = 'blocked'`;
  }
  let replaced = 0;
  if (s.autonomy_enabled) {
    const failed = await db()<{ id: string; title: string; week_start: string; slot_no: number }[]>`
      select v.id, v.title, v.week_start, v.slot_no from videos v where v.production_status = 'failed' and v.revision_of is null and v.planned_for > now()
        and (select count(*) from videos o where o.week_start = v.week_start and o.slot_no = v.slot_no and o.production_status = 'cancelled') < 2`;
    for (const v of failed) {
      await db()`update videos set production_status = 'cancelled' where id = ${v.id}`;
      await logActivity("operations", "warning", `Replacing "${v.title}", which failed`, t.id);
      replaced++;
    }
    for (const week of new Set(failed.map((v) => v.week_start))) await enqueue({ employee: "operations", type: "plan_production", title: `Replace failed videos in the week of ${week}`, payload: { week }, key: `replan:${t.id}:${week}` });
  }
  const week = weekStartOf(new Date(), s.timezone);
  const [late] = await db()<{ n: number }[]>`select count(*)::int as n from videos where week_start = ${week} and revision_of is null and production_status in ('planned', 'scripting', 'scripted', 'rendering', 'failed', 'blocked') and planned_for < now()`;
  if (late!.n) await notifyOwner({ level: "warning", title: `${late!.n} videos are past their production slot`, link: "/calendar", dedupeKey: `late:${localDate(new Date(), s.timezone)}` });
  return { resumed, replaced, late: late!.n };
}

/** Latest totals for every posted video that has results. */
export async function loadResults(): Promise<VideoResult[]> {
  return db()<VideoResult[]>`
    select v.id, v.title, p.name as product, p.id as product_id, v.format, v.hook_style, v.posted_at, sc.hooks[sc.selected_hook + 1] as hook, x.views, x.likes, x.comments, x.shares, x.product_clicks, x.orders,
      x.estimated_commission_myr, x.confirmed_commission_myr, coalesce((select sum(coalesce(actual_myr, estimated_myr)) from api_usage where video_id = v.id and status <> 'released'), 0) as cost_myr
    from videos v join products p on p.id = v.product_id
    join lateral (select * from video_performance where video_id = v.id order by recorded_on desc limit 1) x on true
    left join lateral (select hooks, selected_hook from video_scripts where video_id = v.id order by version desc limit 1) sc on true
    order by v.posted_at desc nulls last`;
}

const Learning = z.object({ narrative: z.string().describe("What the results show, in English, at most 120 words"), recommendations: z.array(z.string()).describe("3-5 specific changes for the next videos") });

/** Turns recorded results into guidance that the concept meetings read. */
export async function learn(t: Task) {
  const rows = await loadResults();
  if (rows.length < MIN_SAMPLE) return { skipped: `Needs results for at least ${MIN_SAMPLE} videos; has ${rows.length}` };
  const metrics = {
    videos: rows.length, formats: groupStats(rows, (r) => label(FORMAT_LABEL, r.format)), hooks: groupStats(rows, (r) => label(HOOK_LABEL, r.hook_style)), products: groupStats(rows, (r) => r.product),
  };
  let narrative: string, recommendations: string[], engine = "calculation";
  if (await aiEngine()) {
    const g = await generate({
      employee: "performance", operation: "learn", system: ROLE.performance, schema: Learning, scope: { taskId: t.id },
      prompt: `Rates are fractions. "enough" is false when a group has fewer than ${MIN_SAMPLE} videos.\n\nGROUPS:\n${JSON.stringify(metrics)}\n\nVIDEOS:\n${JSON.stringify(rows.slice(0, 60).map(({ id: _, product_id: __, ...r }) => r))}`,
    });
    ({ narrative, recommendations } = g.data); engine = g.engine;
  } else {
    const line = (what: string, g: { key: string; videos: number; enough: boolean }[]) => { const best = g.find((x) => x.enough); return best ? `Best ${what} so far: ${best.key} (${best.videos} videos).` : `No ${what} has ${MIN_SAMPLE} videos with results yet.`; };
    narrative = `Results are recorded for ${rows.length} videos. ${line("format", metrics.formats)} ${line("hook style", metrics.hooks)} ${line("product", metrics.products)}`;
    recommendations = [];
  }
  const s = await getSettings(), day = localDate(new Date(), s.timezone);
  await db()`insert into performance_reports (kind, period_start, metrics, narrative, recommendations, engine) values ('learning', ${day}, ${json(metrics)}, ${narrative}, ${recommendations}, ${engine})
    on conflict (kind, period_start) do update set metrics = excluded.metrics, narrative = excluded.narrative, recommendations = excluded.recommendations, engine = excluded.engine, created_at = now()`;
  await logActivity("performance", "success", `Updated the lessons from ${rows.length} videos`, t.id);
  return { videos: rows.length };
}

export async function weeklyReport(t: Task) {
  const week = String(t.payload.week), s = await getSettings(), end = addDays(week, 7);
  const [m] = await db()<Record<string, number>[]>`select
    (select count(distinct product_id)::int from product_research where (captured_at at time zone ${s.timezone})::date >= ${week} and (captured_at at time zone ${s.timezone})::date < ${end}) as products_researched,
    (select count(*)::int from videos where week_start = ${week} and production_status = 'completed') as videos_completed,
    (select count(*)::int from videos where week_start = ${week} and production_status in ('failed', 'blocked')) as videos_failed_or_blocked,
    (select count(*)::int from videos where approval_status = 'pending') as awaiting_ceo,
    (select count(*)::int from videos where (posted_at at time zone ${s.timezone})::date >= ${week} and (posted_at at time zone ${s.timezone})::date < ${end}) as videos_posted,
    (select coalesce(sum(coalesce(actual_myr, estimated_myr)), 0) from api_usage where status <> 'released' and (created_at at time zone ${s.timezone})::date >= ${week} and (created_at at time zone ${s.timezone})::date < ${end}) as ai_cost_myr`;
  const metrics = { ...m, research_target: s.weekly_research_target, video_target: s.weekly_video_target, blockers: await productionBlockers() };
  let narrative = `${m!.videos_completed} of ${s.weekly_video_target} videos were completed and ${m!.products_researched} of ${s.weekly_research_target} products researched. ${m!.awaiting_ceo} videos are waiting for your decision.${metrics.blockers.length ? ` Still missing: ${metrics.blockers.join("; ")}.` : ""}`, engine = "calculation";
  if (await aiEngine()) {
    const g = await generate({ employee: "operations", operation: "weekly_report", system: ROLE.operations, effort: "low", scope: { taskId: t.id }, schema: z.object({ report: z.string() }), prompt: `Write this week's report to the CEO in plain English, at most 150 words: whether targets were met, what went wrong, and what needs the CEO. Use only these figures:\n${JSON.stringify(metrics)}` });
    narrative = g.data.report; engine = g.engine;
  }
  await db()`insert into performance_reports (kind, period_start, metrics, narrative, engine) values ('weekly', ${week}, ${json(metrics)}, ${narrative}, ${engine})
    on conflict (kind, period_start) do update set metrics = excluded.metrics, narrative = excluded.narrative, engine = excluded.engine, created_at = now()`;
  await notifyOwner({ level: "info", title: "Your weekly report is ready", link: "/performance", dedupeKey: `report:${week}` });
  return metrics;
}

/** Frees storage. Only rejected or already-posted videos lose their file; scripts and results are kept. */
export async function cleanupFiles(t: Task) {
  const s = await getSettings();
  const old = await db()<{ id: string; storage_path: string }[]>`select id, storage_path from videos where file_deleted_at is null and storage_path is not null and not favourite
    and coalesce(case when approval_status in ('rejected', 'revision_requested') then decided_at end, posted_at) < now() - ${s.file_retention_days} * interval '1 day'`;
  for (const v of old) {
    await removeFiles([v.storage_path]);
    await db()`update videos set file_deleted_at = now() where id = ${v.id}`;
  }
  if (old.length) await logActivity("content", "info", `Removed ${old.length} old video files to free space`, t.id);
  return { removed: old.length };
}

/** Creates a new version of a finished video. The original stays in the Video Bank. */
export async function requestRevision(videoId: string, request: string): Promise<string> {
  const [v] = await db()<{ production_status: string }[]>`select production_status from videos where id = ${videoId}`;
  if (v?.production_status !== "completed") throw new PermanentError("Only a finished video can be revised.");
  const [n] = await db()<{ id: string; title: string }[]>`
    insert into videos (product_id, concept_id, revision_of, revision_no, revision_request, week_start, slot_no, planned_for, title, format, hook_style, production_status)
    select product_id, concept_id, id, revision_no + 1, ${request}, week_start, slot_no, planned_for, title, format, hook_style, 'scripting' from videos where id = ${videoId} returning id, title`;
  await db()`update videos set approval_status = 'revision_requested', decided_at = now() where id = ${videoId}`;
  await enqueue({ employee: "copywriter", type: "write_script", title: `Revise "${n!.title}"`.slice(0, 200), payload: { videoId: n!.id }, key: `script:${n!.id}`, priority: 2 });
  return n!.id;
}

/** Queues whatever is due. Safe to call from any number of processes at any time. */
export async function schedule(now = new Date()) {
  const s = await getSettings(), day = localDate(now, s.timezone), slot10 = Math.floor(now.getTime() / 600_000);
  await enqueue({ employee: "operations", type: "monitor", title: "Check on the team", key: `monitor:${slot10}`, priority: 2, maxAttempts: 1 });
  await enqueue({ employee: "content", type: "cleanup_files", title: "Tidy the Video Bank", key: `cleanup:${day}`, priority: 8 });
  if (!s.autonomy_enabled) return;
  const sunday = addDays(weekStartOf(now, s.timezone), 6) === day;
  if (sunday) await startWeeklyCycle(nextWeekStart(now, s.timezone), "auto");
  // Daily top-up, so slots left open by failures or late setup still get filled.
  const week = weekStartOf(now, s.timezone);
  if ((await openSlots(week)).length) await enqueue({ employee: "operations", type: "plan_production", title: "Fill open production slots", payload: { week }, key: `topup:${day}`, priority: 4 });
  await enqueue({ employee: "performance", type: "learn", title: "Learn from results", key: `learn:${sunday ? day : addDays(week, -1)}` });
  if (sunday) await enqueue({ employee: "operations", type: "weekly_report", title: "Write the weekly report", payload: { week }, key: `report:${week}`, runAfter: new Date(now.getTime() + 6 * 3600_000) });
}

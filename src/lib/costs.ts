import { db, json, tx } from "./db";
import { notifyOwner } from "./activity";
import { getSettings } from "./settings";
import { localDate, localMonthBounds } from "./time";

export class BudgetExceededError extends Error {
  constructor(public provider: string, needed: number, remaining: number, limit: number) {
    super(`Paid call to ${provider} stopped: it could cost RM${needed.toFixed(2)} but only RM${Math.max(0, remaining).toFixed(2)} of the RM${limit.toFixed(2)} monthly limit is left.`);
    this.name = "BudgetExceededError";
  }
}

/** What a call was for, so its cost can be shown against a video or a meeting. */
export interface CostScope { taskId?: string; videoId?: string; meetingId?: string }

export interface PaidCall {
  provider: string;
  operation: string;
  kind: "text" | "image" | "video" | "voice";
  estimateUsd: number;
  scope?: CostScope;
}

/** Metered spend this month: settled calls at actual cost, in-flight calls at their estimate. */
export async function monthlyApiSpend(now = new Date()): Promise<{ spent: number; limit: number; remaining: number }> {
  const s = await getSettings();
  const [from, to] = localMonthBounds(now, s.timezone);
  const [row] = await db()<{ spent: number }[]>`
    select coalesce(sum(coalesce(actual_myr, estimated_myr)), 0) as spent from api_usage
    where status <> 'released' and created_at >= ${from} and created_at < ${to}`;
  return { spent: row!.spent, limit: s.monthly_budget_myr, remaining: s.monthly_budget_myr - row!.spent };
}

/**
 * Gate for every paid API call. Reserves the worst-case cost against the monthly limit under a lock
 * (so parallel workers cannot jointly overspend), runs the call, then records the actual cost.
 */
export async function withBudget<T>(
  call: PaidCall,
  run: () => Promise<{ value: T; actualUsd: number; units?: Record<string, unknown> }>,
): Promise<T> {
  const s = await getSettings();
  const now = new Date();
  const [from, to] = localMonthBounds(now, s.timezone);
  const estimate = call.estimateUsd * s.usd_to_myr;

  const reservation = await tx(async (sql) => {
    await sql`select pg_advisory_xact_lock(hashtext('api_budget'))`;
    const [row] = await sql<{ spent: number }[]>`
      select coalesce(sum(coalesce(actual_myr, estimated_myr)), 0) as spent from api_usage
      where status <> 'released' and created_at >= ${from} and created_at < ${to}`;
    const remaining = s.monthly_budget_myr - row!.spent;
    if (estimate > remaining) return { remaining };
    const [r] = await sql<{ id: string }[]>`
      insert into api_usage (provider, operation, kind, estimated_myr, task_id, video_id, meeting_id)
      values (${call.provider}, ${call.operation}, ${call.kind}, ${estimate}, ${call.scope?.taskId ?? null}, ${call.scope?.videoId ?? null}, ${call.scope?.meetingId ?? null}) returning id`;
    return { id: r!.id, remaining };
  });

  if (!("id" in reservation)) {
    await notifyOwner({
      level: "warning", title: "Monthly API budget reached",
      body: `Paid generation has stopped until next month or until you raise the RM${s.monthly_budget_myr.toFixed(2)} limit. Free tools keep running.`,
      link: "/providers", dedupeKey: `budget:${localDate(now, s.timezone).slice(0, 7)}:${s.monthly_budget_myr}`,
    });
    throw new BudgetExceededError(call.provider, estimate, reservation.remaining, s.monthly_budget_myr);
  }

  let result;
  try {
    result = await run();
  } catch (err) {
    // A failed call may still have been billed. Only release the money when the provider clearly did no work.
    const billed = (err as { possiblyBilled?: boolean })?.possiblyBilled === true;
    await db()`update api_usage set status = ${billed ? "settled" : "released"},
      actual_myr = ${billed ? estimate : 0} where id = ${reservation.id!}`;
    throw err;
  }
  await db()`update api_usage set status = 'settled', actual_myr = ${result.actualUsd * s.usd_to_myr},
    units = ${json(result.units ?? {})} where id = ${reservation.id!}`;
  return result.value;
}

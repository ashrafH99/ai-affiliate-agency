import { db, json, type Sql } from "./db";
import { logActivity, notifyOwner, type EmployeeId } from "./activity";
import { BudgetExceededError } from "./costs";
import { errorMessage, MissingIntegrationError, PermanentError } from "./errors";
import { sha256 } from "./crypto";

export interface Task {
  id: string; employee_id: EmployeeId; type: string; title: string; payload: Record<string, unknown>;
  attempts: number; max_attempts: number; status: string; error: string | null;
}
export interface NewTask {
  employee: EmployeeId; type: string; title: string; payload?: Record<string, unknown>;
  /** Work with the same key is queued only once, ever. */
  key?: string;
  runAfter?: Date; priority?: number; maxAttempts?: number;
}

/** Thrown by a handler that must wait for other work. The task goes back in the queue without using up an attempt. */
export class WaitError extends Error {
  constructor(public seconds: number, why: string) { super(why); this.name = "WaitError"; }
}

export async function enqueue(t: NewTask, sql: Sql = db()): Promise<string | null> {
  const [row] = await sql<{ id: string }[]>`
    insert into ai_tasks (employee_id, type, title, payload, idempotency_key, run_after, priority, max_attempts)
    values (${t.employee}, ${t.type}, ${t.title}, ${json(t.payload ?? {})}, ${t.key ?? null}, ${t.runAfter ?? new Date()}, ${t.priority ?? 5}, ${t.maxAttempts ?? 3})
    on conflict (idempotency_key) do nothing returning id`;
  return row?.id ?? null;
}

export async function claimTask(worker: string, skipTypes: string[] = []): Promise<Task | null> {
  const [t] = await db()<Task[]>`
    update ai_tasks set status = 'running', attempts = attempts + 1, locked_by = ${worker}, heartbeat_at = now(), started_at = now(), error = null
    where id = (select id from ai_tasks where status = 'queued' and run_after <= now() and type <> all(${skipTypes}::text[]) order by priority, run_after for update skip locked limit 1)
    returning *`;
  return t ?? null;
}

export type Handler = (t: Task) => Promise<unknown>;
/** Lets a department react when its task ends without success, for example by marking a video as blocked. */
export type OnStopped = (t: Task, status: "failed" | "blocked", error: string) => Promise<void>;

export async function runTask(t: Task, worker: string, handler: Handler | undefined, onStopped: OnStopped): Promise<string> {
  const mine = db()`id = ${t.id} and locked_by = ${worker} and status = 'running'`;
  const beat = setInterval(() => void db()`update ai_tasks set heartbeat_at = now() where ${mine}`.catch(() => {}), 20_000);
  try {
    if (!handler) throw new PermanentError(`No employee knows how to do "${t.type}".`);
    const result = await handler(t);
    const done = await db()`update ai_tasks set status = 'succeeded', result = ${json(result ?? {})}, finished_at = now(), locked_by = null where ${mine} returning id`;
    if (done.length) await db()`update ai_employees set last_active_at = now() where id = ${t.employee_id}`;
    return "succeeded";
  } catch (e) {
    const message = errorMessage(e).slice(0, 1000);
    if (e instanceof WaitError) {
      await db()`update ai_tasks set status = 'queued', attempts = attempts - 1, run_after = now() + ${e.seconds} * interval '1 second', error = ${message}, locked_by = null where ${mine}`;
      return "waiting";
    }
    const blocked = e instanceof MissingIntegrationError || e instanceof BudgetExceededError;
    if (!blocked && !(e instanceof PermanentError) && t.attempts < t.max_attempts) {
      const delay = Math.min(900, 20 * 3 ** (t.attempts - 1));
      await db()`update ai_tasks set status = 'queued', run_after = now() + ${delay} * interval '1 second', error = ${message}, locked_by = null where ${mine}`;
      await logActivity(t.employee_id, "warning", `${t.title}: attempt ${t.attempts} failed, trying again. ${message}`, t.id);
      return "retrying";
    }
    const status = blocked ? "blocked" : "failed";
    const ended = await db()`update ai_tasks set status = ${status}, error = ${message}, finished_at = now(), locked_by = null where ${mine} returning id`;
    if (!ended.length) return "lost";
    await onStopped(t, status, message);
    await logActivity(t.employee_id, blocked ? "warning" : "error", `${t.title}: ${message}`, t.id);
    if (e instanceof MissingIntegrationError) {
      await notifyOwner({ level: "critical", title: "Work is waiting for an integration", body: message, link: "/providers", dedupeKey: `missing:${sha256(message).slice(0, 16)}:${new Date().toISOString().slice(0, 10)}` });
    }
    return status;
  } finally {
    clearInterval(beat);
  }
}

/** Recovers tasks whose worker died. A task that keeps killing its worker is failed instead of looping forever. */
export async function reapStalled(onStopped: OnStopped): Promise<number> {
  const rows = await db()<Task[]>`
    update ai_tasks set locked_by = null, run_after = now(),
      status = case when attempts >= max_attempts then 'failed' else 'queued' end,
      finished_at = case when attempts >= max_attempts then now() end,
      error = 'The worker stopped while doing this'
    where status = 'running' and heartbeat_at < now() - interval '3 minutes' returning *`;
  for (const t of rows) if (t.status === "failed") await onStopped(t, "failed", t.error!);
  return rows.length;
}

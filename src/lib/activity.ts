import { db, type Sql } from "./db";

export type EmployeeId = "operations" | "researcher" | "analyst" | "creative" | "copywriter" | "producer" | "performance" | "content";

export async function logActivity(employee: EmployeeId, level: "info" | "success" | "warning" | "error", message: string, taskId?: string, sql: Sql = db()) {
  await sql`insert into ai_activity_logs (employee_id, task_id, level, message) values (${employee}, ${taskId ?? null}, ${level}, ${message.slice(0, 1000)})`;
}

/** Alerts the CEO in the dashboard. A dedupe key makes repeated alerts for the same cause a no-op. */
export async function notifyOwner(n: { level: "info" | "warning" | "critical"; title: string; body?: string; link?: string; dedupeKey?: string }, sql: Sql = db()) {
  await sql`insert into notifications (level, title, body, link, dedupe_key)
    values (${n.level}, ${n.title}, ${n.body ?? null}, ${n.link ?? null}, ${n.dedupeKey ?? null}) on conflict (dedupe_key) do nothing`;
}

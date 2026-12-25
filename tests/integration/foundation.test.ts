import { afterAll, beforeAll, expect, it } from "vitest";
import { testDatabase } from "../helpers/db";

let database: Awaited<ReturnType<typeof testDatabase>>, lib: typeof import("@/lib/db"), queue: typeof import("@/lib/queue");
beforeAll(async () => { database = await testDatabase(); lib = await import("@/lib/db"); queue = await import("@/lib/queue"); });
afterAll(async () => { await database?.drop(); });
const task = (key: string, extra = {}) => queue.enqueue({ employee: "operations", type: "x", title: key, key, ...extra });
const quiet = async () => {};

it("creates the company with eight employees and no sample business data", async () => {
  const [r] = await lib.db()`select (select count(*)::int from ai_employees) as staff, (select count(*)::int from products) as products, (select count(*)::int from videos) as videos`;
  expect(r).toEqual({ staff: 8, products: 0, videos: 0 });
});

it("lets only the owner read through the public API, and nobody write", async () => {
  const db = lib.db();
  const [owner] = await db<{ id: string }[]>`insert into auth.users (email) values ('owner@example.com') returning id`, [other] = await db<{ id: string }[]>`insert into auth.users (email) values ('other@example.com') returning id`;
  await db`insert into users (id, email, role) values (${owner!.id}, 'owner@example.com', 'owner'), (${other!.id}, 'other@example.com', 'viewer')`;
  const as = (role: string, id: string, sql: string) => lib.tx(async (t) => { await t`select set_config('request.jwt.claim.sub', ${id}, true)`; await t.unsafe(`set local role ${role}`); return t.unsafe(sql); });
  const tables = (await db<{ t: string }[]>`select tablename as t from pg_tables where schemaname = 'public'`).map((x) => x.t);
  expect(tables.length).toBeGreaterThan(15);
  expect(await as("authenticated", owner!.id, "select * from ai_employees")).toHaveLength(8);
  for (const t of tables) {
    expect(await as("authenticated", other!.id, `select * from ${t}`)).toHaveLength(0);
    await expect(as("anon", "", `select * from ${t}`)).rejects.toThrow("permission denied");
    await expect(as("authenticated", owner!.id, `delete from ${t}`)).rejects.toThrow("permission denied");
  }
});

it("refuses to call a video completed without a file", async () => {
  const db = lib.db();
  const [p] = await db<{ id: string }[]>`insert into products (source, external_id, name) values ('t', '1', 'Test product') returning id`;
  const [v] = await db<{ id: string }[]>`insert into videos (product_id, week_start, slot_no, planned_for, title, format, hook_style) values (${p!.id}, '2026-01-05', 0, now(), 't', 'relatable', 'question') returning id`;
  await expect(db`update videos set production_status = 'completed', approval_status = 'pending' where id = ${v!.id}`).rejects.toThrow("completed_means_file_exists");
  await expect(db`insert into videos (product_id, week_start, slot_no, planned_for, title, format, hook_style) values (${p!.id}, '2026-01-05', 0, now(), 't', 'relatable', 'question')`).rejects.toThrow("videos_one_per_slot");
});

it("queues a key once and gives each task to one worker", async () => {
  expect(await task("a")).not.toBeNull();
  expect(await task("a")).toBeNull();
  await task("b");
  const got = await Promise.all(Array.from({ length: 6 }, (_, i) => queue.claimTask(`w${i}`)));
  expect(got.filter(Boolean).map((t) => t!.title).sort()).toEqual(["a", "b"]);
});

it("retries, then fails, and never reports success for failed work", async () => {
  await task("c", { maxAttempts: 2 });
  const run = async () => { const t = (await queue.claimTask("w"))!; return queue.runTask(t, "w", async () => { throw new Error("boom"); }, quiet); };
  expect(await run()).toBe("retrying");
  expect(await queue.claimTask("w")).toBeNull(); // it waits before the next attempt
  await lib.db()`update ai_tasks set run_after = now() where title = 'c'`;
  expect(await run()).toBe("failed");
});

it("recovers the work of a crashed worker, and drops a late result from it", async () => {
  await task("d");
  const t = (await queue.claimTask("dead"))!;
  await lib.db()`update ai_tasks set heartbeat_at = now() - interval '5 minutes' where id = ${t.id}`;
  expect(await queue.reapStalled(quiet)).toBe(1);
  expect((await queue.claimTask("alive"))!.id).toBe(t.id);
  await queue.runTask(t, "dead", async () => ({}), quiet);
  expect((await lib.db()`select status, locked_by from ai_tasks where id = ${t.id}`)[0]).toEqual({ status: "running", locked_by: "alive" });
});

it("cannot overspend the monthly limit, even with parallel calls", async () => {
  const { withBudget, monthlyApiSpend } = await import("@/lib/costs"), db = lib.db();
  await db`update company_settings set monthly_budget_myr = 10, usd_to_myr = 4`;
  let calls = 0;
  const call = () => withBudget({ provider: "p", operation: "o", kind: "text", estimateUsd: 1 }, async () => { calls++; await new Promise((r) => setTimeout(r, 50)); return { value: 1, actualUsd: 0.5 }; });
  const results = await Promise.allSettled([call(), call(), call(), call()]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2); // RM4 each is reserved, so a third would pass RM10
  expect(calls).toBe(2);
  expect((await monthlyApiSpend()).spent).toBeCloseTo(4); // settled at the actual cost
  await db`update company_settings set monthly_budget_myr = 0`;
  await expect(call()).rejects.toThrow("monthly limit");
  expect(calls).toBe(2);
});

it("schedules nothing that spends money while the weekly schedule is off", async () => {
  const { schedule } = await import("@/lib/team/operations"), db = lib.db();
  await db`delete from ai_tasks`;
  const sunday = new Date("2026-01-04T10:00:00Z"), types = async () => (await db<{ type: string }[]>`select type from ai_tasks order by type`).map((r) => r.type);
  await schedule(sunday);
  expect(await types()).toEqual(["cleanup_files", "monitor"]);
  await db`update company_settings set autonomy_enabled = true`;
  await schedule(sunday); await schedule(new Date(sunday.getTime() + 60_000));
  expect((await types()).filter((t) => t === "weekly_cycle")).toHaveLength(1);
  expect(await types()).toEqual(expect.arrayContaining(["learn", "weekly_report"]));
});

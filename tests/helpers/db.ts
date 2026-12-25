import { randomBytes } from "node:crypto";
import postgres from "postgres";

/**
 * Creates an empty database with the few Supabase pieces the schema relies on, migrates it, and points the app at it.
 * Each test file gets its own, so files can run at the same time.
 */
export async function testDatabase() {
  const base = process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:5432/postgres";
  const name = `agency_test_${randomBytes(5).toString("hex")}`, admin = postgres(base, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  const url = new URL(base);
  url.pathname = `/${name}`;
  process.env.DATABASE_URL = url.toString();
  const { db, closeDb } = await import("@/lib/db");
  await db().unsafe(`
    do $$ begin create role anon nologin; exception when duplicate_object or unique_violation then null; end $$;
    do $$ begin create role authenticated nologin; exception when duplicate_object or unique_violation then null; end $$;
    create schema auth; grant usage on schema auth to anon, authenticated; grant usage on schema public to anon, authenticated;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;`);
  const { migrate } = await import("../../scripts/migrate");
  await migrate(() => {});
  return { drop: async () => { await closeDb(); await admin.unsafe(`drop database ${name} with (force)`); await admin.end(); } };
}

export const CSV = `Product Name,Category,Price,Commission Rate,Sales 30d,Sales 7d,Creators,Rating,Reviews,Facts
Mini Pengisar Mudah Alih USB 380ml,Home & Kitchen,RM29.90,12%,4.2K,1500,320,4.7,1200,Kapasiti 380ml | Dicas semula menggunakan kabel USB-C | Mempunyai 6 bilah keluli tahan karat
Rak Dapur Boleh Lipat 3 Tingkat,Home & Kitchen,RM45.00,10%,900,310,80,4.6,210,Tiga tingkat rak | Boleh dilipat apabila tidak digunakan | Rangka keluli bersalut
Kasut Nike copy ori,Fashion,RM59,20%,9000,3000,10,4.5,99,Saiz 36 hingga 45 | Tapak getah
Lampu Meja LED,Home,,,,,,,,Tiga mod cahaya
X,,,,,,,,,`;

/** Runs queued tasks in order until none can run, exactly as the worker does. */
export async function drain(only?: string[]) {
  const { claimTask, runTask } = await import("@/lib/queue"), { HANDLERS } = await import("@/lib/team/handlers"), { onTaskStopped } = await import("@/lib/team/operations"), { db } = await import("@/lib/db");
  const outcomes: { type: string; outcome: string }[] = [];
  for (let i = 0; i < 200; i++) {
    const skip = only ? Object.keys(HANDLERS).filter((k) => !only.includes(k)) : [];
    const t = await claimTask("test", skip);
    if (!t) break;
    const outcome = await runTask(t, "test", HANDLERS[t.type], onTaskStopped);
    if (outcome === "waiting") await db()`update ai_tasks set run_after = now() where id = ${t.id}`;
    outcomes.push({ type: t.type, outcome });
  }
  return outcomes;
}

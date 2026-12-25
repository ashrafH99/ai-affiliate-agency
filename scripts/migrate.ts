import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { closeDb, db, tx } from "../src/lib/db";

/** Applies pending files from supabase/migrations. Uses the Supabase CLI's own history table, so either tool can be used. */
export async function migrate(log: (m: string) => void = console.log) {
  const dir = path.join(process.cwd(), "supabase", "migrations");
  await db()`create schema if not exists supabase_migrations`;
  await db()`create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text)`;
  const done = new Set((await db()<{ version: string }[]>`select version from supabase_migrations.schema_migrations`).map((r) => r.version));
  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    const version = file.split("_")[0]!;
    if (done.has(version)) continue;
    const text = await readFile(path.join(dir, file), "utf8");
    await tx(async (sql) => {
      await sql.unsafe(text);
      await sql`insert into supabase_migrations.schema_migrations (version, name) values (${version}, ${file.slice(version.length + 1, -4)})`;
    });
    log(`Applied ${file}`);
  }
  log("Database is up to date");
}
if (process.argv[1]?.endsWith("migrate.ts")) migrate().then(closeDb, (e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });

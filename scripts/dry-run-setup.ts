import { execFileSync } from "node:child_process";
import { closeDb, db } from "../src/lib/db";
import { ensureBucket } from "../src/lib/storage";
import { migrate } from "./migrate";

/** Dry run only: prepares the test copy and switches on the free writer and voice. Safe to run again. */
async function main() {
  await migrate();
  await ensureBucket();
  await db()`insert into provider_settings (id, enabled) values ('basic_writer', true), ('espeak', true) on conflict (id) do nothing`;
  await db()`update company_settings set weekly_video_target = 3 where not exists (select 1 from products)`;
}
main().then(closeDb).then(() => { execFileSync(process.execPath, ["--import", "tsx", "scripts/create-owner.ts"], { stdio: "inherit" }); console.log("Ready: http://localhost:3000"); }, (e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });

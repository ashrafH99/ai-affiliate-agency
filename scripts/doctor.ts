import "dotenv/config";
import { closeDb, db } from "../src/lib/db";
import { errorMessage } from "../src/lib/errors";
import { productionBlockers, providerStates, testProvider } from "../src/lib/providers";
import { ensureBucket } from "../src/lib/storage";

/** Checks every connection for real and says what is missing. */
async function main() {
  const step = async (name: string, f: () => Promise<unknown>) => { try { await f(); console.log(`ok       ${name}`); } catch (e) { console.log(`FAILED   ${name}: ${errorMessage(e)}`); process.exitCode = 1; } };
  await step("Database", () => db()`select 1 from company_settings`);
  await step("File storage", ensureBucket);
  await step("Owner account", async () => { const [r] = await db()`select 1 from users where role = 'owner'`; if (!r) throw new Error("Run npm run owner:create"); });
  for (const s of await providerStates()) {
    if (!s.enabled) console.log(`off      ${s.provider.name}`);
    else if (!s.configured) console.log(`not set  ${s.provider.name}: ${s.missing.join(", ")}`);
    else { const r = await testProvider(s.provider.id); console.log(`${r.ok ? "ok      " : "FAILED  "} ${s.provider.name}: ${r.message}`); }
  }
  const b = await productionBlockers();
  console.log(b.length ? `\nVideos cannot be produced yet. Missing:\n${b.map((x) => `  - ${x}`).join("\n")}` : "\nReady to produce videos.");
}
main().then(closeDb, (e) => { console.error(errorMessage(e)); process.exit(1); });

import { afterAll, beforeAll, expect, it } from "vitest";
import { drain, testDatabase } from "../helpers/db";
import { startMockAi } from "../helpers/mock-ai";

/** A full-size week for the staff: 50 products and 21 videos, up to the point where a voice is needed. */
let database: Awaited<ReturnType<typeof testDatabase>>, ai: Awaited<ReturnType<typeof startMockAi>>, db: ReturnType<typeof import("@/lib/db")["db"]>, week: string;
const words = "rumah dapur meja kerusi lampu pagi petang malam hujan panas kereta jalan sekolah pejabat taman kedai pasar kawan jiran keluarga bilik tingkap pintu almari bakul cawan pinggan kuali periuk sudu".split(" ");
let n = 1;
const word = () => words[(n = (n * 48271) % 2147483647) % words.length]!, say = (k: number) => Array.from({ length: k }, word).join(" ");
beforeAll(async () => {
  for (const k of ["ANTHROPIC_API_KEY", "PRODUCT_FEED_URL", "AZURE_SPEECH_KEY", "GOOGLE_TTS_API_KEY"]) delete process.env[k];
  ai = await startMockAi(0, (shape) => {
    if (!shape.includes("scenes")) return undefined;
    const s = (role: string, k: number) => ({ role, voiceover: `${say(k)}.`, on_screen: say(3), visual: "text", footage_query: "" }), five = () => Array.from({ length: 5 }, () => say(6));
    return { hooks: five(), selected_hook: 0, scenes: [s("hook", 6), s("context", 14), s("product", 14), s("point", 14), s("cta", 10)], captions: five().slice(0, 3), ctas: five().slice(0, 3), hashtags: ["satu", "dua", "tiga", "empat", "lima"], audience: "Keluarga" };
  });
  Object.assign(process.env, { AI_COMPAT_BASE_URL: ai.url, AI_COMPAT_MODEL: "mock", AI_COMPAT_INPUT_USD_PER_MTOK: "0", AI_COMPAT_OUTPUT_USD_PER_MTOK: "0" });
  database = await testDatabase();
  db = (await import("@/lib/db")).db();
  week = (await import("@/lib/time")).nextWeekStart(new Date(), "Asia/Kuala_Lumpur");
  const rows = Array.from({ length: 50 }, (_, i) => `Barang Rumah Nombor ${i},Home,RM${20 + i},${8 + (i % 10)}%,${500 + i * 90},Diperbuat daripada kayu | Mempunyai pemegang | Mudah dilipat`);
  await (await import("@/lib/products")).importProductsCsv("csv", `Product Name,Category,Price,Commission Rate,Sales 30d,Facts\n${rows.join("\n")}`);
  await db`update company_settings set autonomy_enabled = true`;
});
afterAll(async () => { await database?.drop(); await ai?.close(); });
const states = async () => Object.fromEntries((await db<{ s: string; n: number }[]>`select production_status as s, count(*)::int as n from videos group by 1`).map((r) => [r.s, r.n]));

it("plans the whole week and writes every script before any voice is connected", async () => {
  const ops = await import("@/lib/team/operations");
  await ops.startWeeklyCycle(week, "full");
  const bad = (await drain()).filter((x) => x.type !== "produce_video" && !["succeeded", "waiting"].includes(x.outcome));
  expect(bad).toEqual([]);
  expect(await states()).toEqual({ blocked: 21 });
  const [r] = await db`select count(distinct planned_for)::int as slots, count(distinct product_id)::int as products, count(distinct (planned_for at time zone 'Asia/Kuala_Lumpur')::date)::int as days, min(production_error) as error from videos`;
  expect(r).toMatchObject({ slots: 21, products: 5, days: 7, error: expect.stringContaining("AZURE_SPEECH_KEY") });
  const [p] = await db`select count(*) filter (where stage in ('shortlisted', 'recommended'))::int as short, count(*) filter (where stage = 'recommended')::int as rec, count(*) filter (where analysis is not null)::int as analysed from products`;
  expect(p).toEqual({ short: 10, rec: 5, analysed: 10 });
  const [d] = await db`select max(n)::int as most, min(n)::int as least from (select count(*) as n from videos group by product_id) x`;
  expect(d).toEqual({ most: 5, least: 4 }); // shared evenly
});

it("does not plan the same week twice", async () => {
  const ops = await import("@/lib/team/operations");
  await ops.startWeeklyCycle(week, "again");
  await drain();
  expect(await states()).toEqual({ blocked: 21 });
});

it("sends all waiting videos to production once a voice is connected", async () => {
  const ops = await import("@/lib/team/operations"), t = { id: crypto.randomUUID() } as never;
  expect(await ops.monitor(t)).toMatchObject({ resumed: 0 });
  await db`insert into provider_settings (id, enabled) values ('espeak', true)`;
  expect(await ops.monitor(t)).toMatchObject({ resumed: 21 });
  expect(await states()).toEqual({ scripted: 21 });
});

it("replaces a failed video in the same slot, and gives up after two replacements", async () => {
  const ops = await import("@/lib/team/operations"), notVideo = ["plan_production", "develop_concepts", "write_script"];
  for (let i = 0; i < 3; i++) {
    const [v] = await db<{ id: string }[]>`update videos set production_status = 'failed', production_error = 'x' where slot_no = 7 and production_status <> 'cancelled' returning id`;
    expect(v).toBeDefined();
    const t = await db<{ id: string }[]>`insert into ai_tasks (employee_id, type, title, status) values ('operations', 'monitor', ${`m${i}`}, 'succeeded') returning id`;
    expect(await ops.monitor(t[0] as never)).toMatchObject({ replaced: i < 2 ? 1 : 0 });
    await drain(notVideo);
  }
  expect(await states()).toEqual({ scripted: 20, cancelled: 2, failed: 1 });
});

it("puts the CEO's pick first", async () => {
  const [p] = await db<{ id: string }[]>`select id from products where stage = 'researched' limit 1`;
  await db`update products set ceo_decision = 'picked' where id = ${p!.id}`;
  await (await import("@/lib/team/research")).evaluate();
  expect((await db`select stage from products where id = ${p!.id}`)[0]).toEqual({ stage: "recommended" });
});

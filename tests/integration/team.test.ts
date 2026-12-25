import { afterAll, beforeAll, expect, it } from "vitest";
import { CSV, drain, testDatabase } from "../helpers/db";
import { startMockAi } from "../helpers/mock-ai";

let database: Awaited<ReturnType<typeof testDatabase>>, ai: Awaited<ReturnType<typeof startMockAi>>;
let lib: typeof import("@/lib/db"), week: string;
beforeAll(async () => {
  for (const k of ["ANTHROPIC_API_KEY", "PRODUCT_FEED_URL", "AZURE_SPEECH_KEY", "GOOGLE_TTS_API_KEY", "PEXELS_API_KEY"]) delete process.env[k];
  ai = await startMockAi();
  Object.assign(process.env, { AI_COMPAT_BASE_URL: ai.url, AI_COMPAT_MODEL: "mock", AI_COMPAT_INPUT_USD_PER_MTOK: "1", AI_COMPAT_OUTPUT_USD_PER_MTOK: "2" });
  database = await testDatabase();
  lib = await import("@/lib/db");
  const { importProductsCsv } = await import("@/lib/products");
  expect(await importProductsCsv("csv", CSV)).toMatchObject({ imported: 4, created: 4, skipped: [{ row: 6 }] });
  await lib.db()`update company_settings set weekly_video_target = 4, recommend_size = 2`;
  week = (await import("@/lib/time")).nextWeekStart(new Date(), "Asia/Kuala_Lumpur");
});
afterAll(async () => { await database?.drop(); await ai?.close(); });

it("blocks planning and names what is missing until something can write, then resumes by itself", async () => {
  const { startWeeklyCycle, monitor } = await import("@/lib/team/operations"), db = lib.db();
  await db`insert into provider_settings (id, enabled) values ('openai_compatible', false)`;
  await startWeeklyCycle(week, "test");
  expect(await startWeeklyCycle(week, "test")).toBeNull(); // the same cycle cannot be queued twice
  expect((await drain()).at(-1)).toEqual({ type: "plan_production", outcome: "blocked" });
  const [t] = await db<{ error: string }[]>`select error from ai_tasks where status = 'blocked'`;
  expect(t!.error).toContain("ANTHROPIC_API_KEY");
  expect((await db`select 1 from videos`).length).toBe(0);
  expect((await db`select 1 from notifications where level = 'critical'`).length).toBe(1);
  await db`delete from provider_settings`;
  expect(await monitor({ id: crypto.randomUUID() } as never)).toMatchObject({ resumed: 1 });
});

it("screens, scores and analyses products", async () => {
  await (await import("@/lib/team/research")).analyseShortlist({ id: null } as never);
  const rows = await lib.db()<{ name: string; stage: string; analysis: unknown }[]>`select name, stage, analysis from products order by name`;
  expect(rows.map((r) => [r.name.split(" ")[0], r.stage])).toEqual([["Kasut", "rejected"], ["Lampu", "researched"], ["Mini", "recommended"], ["Rak", "recommended"]]);
  expect(rows[2]!.analysis).toMatchObject({ confidence: "medium" });
});

it("holds real concept meetings, writes scripts and shares slots between products", async () => {
  const done = await drain(["plan_production", "develop_concepts", "write_script"]), db = lib.db();
  expect(done.filter((d) => d.outcome !== "succeeded")).toEqual([]);
  const videos = await db<{ n: number; slots: number; production_status: string }[]>`select count(*)::int as n, count(distinct slot_no)::int as slots, production_status from videos group by production_status`;
  expect(videos).toEqual([{ n: 4, slots: 4, production_status: "scripted" }]);
  const talk = await db<{ author: string; kind: string }[]>`select author, kind from meeting_messages where meeting_id = (select id from meetings where kind = 'concepts' limit 1) order by id`;
  expect(talk.map((m) => m.author)).toEqual(["analyst", "creative", "copywriter", "producer", "creative", "operations"]);
  // The revision prompt must contain what colleagues really said.
  expect(ai.prompts.some((p) => p.shape === "concepts" && p.prompt.includes("Name a real moment"))).toBe(true);
  const [s] = await db<{ hooks: string[]; captions: string[]; ctas: string[]; hashtags: string[]; review: { creative_score: number } }[]>`select * from video_scripts limit 1`;
  expect([s!.hooks.length, s!.captions.length, s!.ctas.length, s!.hashtags.length, s!.review.creative_score]).toEqual([5, 3, 3, 5, 81]);
  const [c] = await db<{ n: number }[]>`select count(distinct video_id)::int as n from api_usage where actual_myr > 0`;
  expect(c!.n).toBe(4); // text cost is recorded against each video
});

it("answers the CEO in a team meeting and only offers actions that point at something real", async () => {
  const { postToMeeting } = await import("@/lib/team/meetings"), db = lib.db();
  const id = await postToMeeting({ kind: "team", rounds: 2, text: "Find trending kitchen products under RM50 with strong commission potential" });
  await expect(postToMeeting({ meetingId: id, kind: "team", rounds: 2, text: "Hello?" })).rejects.toThrow("still answering");
  expect(await drain(["run_meeting"])).toEqual([{ type: "run_meeting", outcome: "succeeded" }]);
  const said = await db<{ author: string; kind: string; content: string }[]>`select author, kind, content from meeting_messages where meeting_id = ${id} order by id`;
  expect(said.map((m) => m.author)).toEqual(["ceo", "operations", "researcher", "analyst", "creative", "operations"]);
  expect(said[2]!.content).toContain("could not search the web"); // says so instead of inventing products
  const actions = await db<{ action: string }[]>`select action from meeting_actions where meeting_id = ${id} order by created_at`;
  expect(actions.map((a) => a.action)).toEqual(["produce_product", "note"]);
  expect(ai.prompts.at(-1)!.prompt).toContain("photos are missing"); // the summary saw the discussion
});

it("holds a one-to-one chat", async () => {
  const { postToMeeting } = await import("@/lib/team/meetings");
  const id = await postToMeeting({ kind: "chat", employeeId: "analyst", rounds: 1, text: "Which product is strongest?" });
  await drain(["run_meeting"]);
  expect((await lib.db()`select author from meeting_messages where meeting_id = ${id} order by id`).map((m) => m.author)).toEqual(["ceo", "analyst"]);
  expect(ai.prompts.at(-1)!.system).toContain("Analyst");
});

it("keeps a message waiting while no AI is connected, then answers it", async () => {
  const { postToMeeting } = await import("@/lib/team/meetings"), { monitor } = await import("@/lib/team/operations"), db = lib.db();
  await db`insert into provider_settings (id, enabled) values ('openai_compatible', false)`;
  const id = await postToMeeting({ kind: "chat", employeeId: "content", rounds: 1, text: "Hi" }), state = async () => (await db<{ status: string; error: string | null }[]>`select status, error from meetings where id = ${id}`)[0]!;
  expect(await drain(["run_meeting"])).toEqual([{ type: "run_meeting", outcome: "blocked" }]);
  expect((await state()).error).toContain("ANTHROPIC_API_KEY");
  expect(await monitor({ id: crypto.randomUUID() } as never)).toMatchObject({ resumed: 0 });
  await db`delete from provider_settings where id = 'openai_compatible'`;
  expect(await monitor({ id: crypto.randomUUID() } as never)).toMatchObject({ resumed: 1 });
  await drain(["run_meeting"]);
  expect(await state()).toEqual({ status: "idle", error: null });
});

it("learns only from enough entered results", async () => {
  const { learn } = await import("@/lib/team/operations"), db = lib.db(), t = { id: null } as never;
  expect(await learn(t)).toHaveProperty("skipped");
  await db`insert into video_performance (video_id, recorded_on, views, product_clicks, orders, confirmed_commission_myr) select id, '2026-01-01', 1000, 50, 2, 7.2 from videos`;
  expect(await learn(t)).toEqual({ videos: 4 });
  expect(await (await import("@/lib/team/context")).learnings()).toContain("Open with the problem");
});

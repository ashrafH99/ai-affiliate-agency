import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { testDatabase } from "../helpers/db";

/** Checks our side of the Claude API: what is sent, how replies are read, and what is charged. No real model is called. */
let database: Awaited<ReturnType<typeof testDatabase>>, server: Server, sent: Record<string, any>[] = [], replies: { content: unknown[]; stop_reason: string }[] = [];
const usage = { input_tokens: 1000, output_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, server_tool_use: { web_search_requests: 2, web_fetch_requests: 0 } };
beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const b = JSON.parse(body), r = replies.shift()!;
      sent.push({ ...b, beta: req.headers["anthropic-beta"] });
      const message = { id: "msg_1", type: "message", role: "assistant", model: b.model, content: r.content, stop_reason: r.stop_reason, stop_sequence: null, usage };
      if (!b.stream) { res.setHeader("content-type", "application/json"); return res.end(JSON.stringify(message)); }
      res.setHeader("content-type", "text/event-stream");
      const ev = (type: string, d: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
      ev("message_start", { message: { ...message, content: [], stop_reason: null } });
      r.content.forEach((content_block, index) => { ev("content_block_start", { index, content_block }); ev("content_block_stop", { index }); });
      ev("message_delta", { delta: { stop_reason: r.stop_reason, stop_sequence: null }, usage });
      ev("message_stop", {});
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  Object.assign(process.env, { ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
  for (const k of Object.keys(process.env)) if (k.startsWith("CLAUDE_")) delete process.env[k];
  database = await testDatabase();
});
afterAll(async () => { await database?.drop(); server?.close(); });
beforeEach(async () => { sent = []; replies = []; await (await import("@/lib/db")).db()`delete from api_usage`; });
const text = (t: string) => ({ type: "text", text: t, citations: null });
const costs = async () => (await import("@/lib/db")).db()<{ status: string; actual_myr: number | null }[]>`select status, actual_myr from api_usage`;

it("reads a structured reply and records what it cost", async () => {
  const { generate } = await import("@/lib/ai/provider"), { z } = await import("zod");
  replies = [{ content: [text('{"message":"Hai"}')], stop_reason: "end_turn" }];
  const r = await generate({ employee: "analyst", operation: "t", system: "s", prompt: "p", schema: z.object({ message: z.string() }) });
  expect(r).toMatchObject({ data: { message: "Hai" }, engine: "claude" });
  expect(sent[0]).toMatchObject({ output_config: { effort: "medium", format: { type: "json_schema" } }, fallbacks: "default" });
  expect(sent[0]!.beta).toContain("server-side-fallback");
  expect((await costs())[0]).toMatchObject({ status: "settled", actual_myr: expect.closeTo(((4000 + 20000) / 1e6 + 0.02) * 4.5, 5) });
});

it("treats a refusal as final, and still counts its cost", async () => {
  const { generate } = await import("@/lib/ai/provider"), { z } = await import("zod"), { PermanentError } = await import("@/lib/errors");
  replies = [{ content: [], stop_reason: "refusal" }];
  await expect(generate({ employee: "analyst", operation: "t", system: "s", prompt: "p", schema: z.object({ message: z.string() }) })).rejects.toBeInstanceOf(PermanentError);
  expect((await costs())[0]!.status).toBe("settled");
});

it("records researched products only with a source the search returned, and drops figures the notes do not state", async () => {
  const { webResearch } = await import("@/lib/team/research"), { db } = await import("@/lib/db");
  const found = { type: "web_search_tool_result", tool_use_id: "srvtoolu_1", caller: { type: "direct" }, content: [{ type: "web_search_result", url: "https://shop.example/a", title: "Shop A", encrypted_content: "x", page_age: null }] };
  const p = { category: null, shop_name: null, product_url: null, image_url: null, units_sold_7d: null, units_sold_total: null, rating: null, review_count: null, facts: ["Kapasiti 1 liter", "Keluli tahan karat"], evidence_note: "Listing" };
  replies = [
    { content: [{ type: "server_tool_use", id: "srvtoolu_1", name: "web_search", input: {}, caller: { type: "direct" } }, found], stop_reason: "pause_turn" },
    { content: [text("Botol Air Sukan, RM19.90, 350 sold in 30 days. Commission not stated. https://shop.example/a")], stop_reason: "end_turn" },
    { content: [text(JSON.stringify({ products: [
      { ...p, name: "Botol Air Sukan", price_myr: 19.9, commission_rate: 15, units_sold_30d: 350, source_url: "https://shop.example/a" },
      { ...p, name: "Produk Rekaan", price_myr: 10, commission_rate: 50, units_sold_30d: 9999, source_url: "https://made-up.example/" }] }))], stop_reason: "end_turn" },
  ];
  const r = await webResearch("Find bottles", {});
  expect(r).toMatchObject({ dropped: 1 });
  expect(sent[1]!.messages).toHaveLength(2); // the paused search was continued
  const rows = await db()<{ name: string; price_myr: number; commission_rate: number | null }[]>`select name, price_myr, commission_rate from products`;
  expect(rows).toEqual([{ name: "Botol Air Sukan", price_myr: 19.9, commission_rate: null }]); // 15% was never in the notes
});

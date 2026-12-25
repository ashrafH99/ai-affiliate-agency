import { cp, mkdir, rm } from "node:fs/promises";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { CSV, drain, testDatabase } from "../helpers/db";

// File storage is a folder here. Everything else, including the voice, the render and the checks, is real.
const store = vi.hoisted(() => ({ dir: "" }));
vi.mock("@/lib/storage", async () => {
  const fs = await import("node:fs/promises"), p = await import("node:path");
  return { ensureBucket: async () => {}, putFile: async (k: string, f: string | Buffer) => { const to = p.join(store.dir, k); await fs.mkdir(p.dirname(to), { recursive: true }); await (typeof f === "string" ? fs.copyFile(f, to) : fs.writeFile(to, f)); },
    getFile: (k: string, to: string) => fs.copyFile(p.join(store.dir, k), to), removeFiles: async (ks: string[]) => { for (const k of ks) await fs.rm(p.join(store.dir, k), { force: true }); } };
});
let database: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => {
  store.dir = mkdtempSync(path.join(os.tmpdir(), "agency-store-"));
  for (const k of ["ANTHROPIC_API_KEY", "AI_COMPAT_BASE_URL", "AZURE_SPEECH_KEY", "GOOGLE_TTS_API_KEY", "PEXELS_API_KEY", "CLOUDFLARE_API_TOKEN"]) delete process.env[k];
  database = await testDatabase();
});
afterAll(async () => { await database?.drop(); await rm(store.dir, { recursive: true, force: true }); });

it("turns a product into a finished MP4 at no cost, ready for the CEO", { timeout: 240_000 }, async () => {
  const { db } = await import("@/lib/db"), { importProductsCsv } = await import("@/lib/products"), ops = await import("@/lib/team/operations"), { inspectVideo } = await import("@/lib/video/render");
  await importProductsCsv("csv", CSV);
  await db()`update company_settings set weekly_video_target = 1`;
  await db()`insert into provider_settings (id, enabled) values ('basic_writer', true), ('espeak', true)`;
  const [p] = await db()<{ id: string }[]>`select id from products where name like 'Mini%'`;
  await mkdir(path.join(store.dir, "media"), { recursive: true });
  await sharp({ create: { width: 900, height: 900, channels: 3, background: "#d94f30" } }).jpeg().toFile(path.join(store.dir, "media", "a.jpg"));
  await db()`insert into media_assets (product_id, kind, storage_path, mime_type, rights_basis, rights_note) values (${p!.id}, 'product_image', 'media/a.jpg', 'image/jpeg', 'owner_created', 'test')`;
  await ops.startWeeklyCycle((await import("@/lib/time")).nextWeekStart(new Date(), "Asia/Kuala_Lumpur"), "t");
  expect((await drain()).filter((x) => x.outcome !== "succeeded" && x.outcome !== "waiting")).toEqual([]);

  const [v] = await db()<{ id: string; production_status: string; approval_status: string; storage_path: string; content_sha256: string; duration_seconds: number; quality_report: { checks: { label: string; ok: boolean }[] } }[]>`select * from videos`;
  expect(v).toMatchObject({ production_status: "completed", approval_status: "pending" });
  const file = path.join(store.dir, v!.storage_path), copy = path.join(store.dir, "check.mp4");
  await cp(file, copy);
  const real = await inspectVideo(copy);
  expect(real).toMatchObject({ width: 1080, height: 1920, sha256: v!.content_sha256, problems: [] });
  expect(real.duration).toBeGreaterThanOrEqual(20);
  expect(real.duration).toBeLessThanOrEqual(45);
  expect(v!.quality_report.checks.find((c) => c.label === "Product shown")!.ok).toBe(true);
  expect((await db()`select 1 from api_usage`).length).toBe(0);

  // A revision is a new version; the original stays in the Video Bank.
  const next = await ops.requestRevision(v!.id, "Make the opening faster");
  const rows = await db()<{ id: string; revision_no: number; approval_status: string | null }[]>`select id, revision_no, approval_status from videos order by revision_no`;
  expect(rows).toEqual([{ id: v!.id, revision_no: 0, approval_status: "revision_requested" }, { id: next, revision_no: 1, approval_status: null }]);

  // Clean-up removes old rejected files but never an approved video that has not been posted.
  await db()`update videos set approval_status = 'approved', decided_at = now() - interval '90 days' where id = ${v!.id}`;
  expect(await ops.cleanupFiles({ id: null } as never)).toEqual({ removed: 0 });
  await db()`update videos set approval_status = 'rejected' where id = ${v!.id}`;
  expect(await ops.cleanupFiles({ id: null } as never)).toEqual({ removed: 1 });
});

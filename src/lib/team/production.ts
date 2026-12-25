import { mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { logActivity, notifyOwner } from "../activity";
import type { Scene } from "../ai/script";
import { db, json } from "../db";
import { MissingIntegrationError, PermanentError } from "../errors";
import { readyProviders } from "../providers";
import { enqueue, type Task } from "../queue";
import { getSettings } from "../settings";
import { ensureBucket, getFile, putFile, removeFiles } from "../storage";
import { localDate } from "../time";
import { composeMusic } from "../video/music";
import { inspectVideo, planTiming, renderVideo } from "../video/render";
import { gatherVisuals, type ProductMedia } from "../video/visuals";
import { synthesize, voiceProvider } from "../video/voice";
import type { ScriptReview } from "./creative";

export interface QualityReport { creative: number | null; technical: number; checks: { label: string; ok: boolean; note: string }[] }

/** 60% creative review, 40% technical. Without an AI review the creative part counts as 40, and the report says so. */
export function gradeVideo(q: { creative: number | null; robotic: boolean; hasProductMedia: boolean; visualKinds: number; textShare: number; meanVolumeDb: number }): { score: number; report: QualityReport } {
  const checks = [
    { label: "Natural voice", ok: !q.robotic, note: q.robotic ? "Uses the robotic test voice" : "Neural Malay voice", cost: 35 },
    { label: "Product shown", ok: q.hasProductMedia, note: q.hasProductMedia ? "Uses authorised product media" : "No authorised product photo or clip was available", cost: 20 },
    { label: "Visual variety", ok: q.textShare <= 0.5 && q.visualKinds > 1, note: `${Math.round(q.textShare * 100)}% of scenes are text only`, cost: 20 },
    { label: "Sound level", ok: q.meanVolumeDb > -24, note: `${q.meanVolumeDb} dB average`, cost: 10 },
  ];
  const technical = 100 - checks.reduce((a, c) => a + (c.ok ? 0 : c.cost), 0);
  return { score: Math.round((q.creative ?? 40) * 0.6 + technical * 0.4), report: { creative: q.creative, technical, checks: checks.map(({ cost: _, ...c }) => c) } };
}

export async function produceVideo(t: Task) {
  const videoId = String(t.payload.videoId);
  const [v] = await db()<{ id: string; product_id: string; title: string; slot_no: number; week_start: string; revision_of: string | null; production_status: string }[]>`select * from videos where id = ${videoId}`;
  if (!v || v.production_status === "cancelled") throw new PermanentError("This video was cancelled.");
  if (v.production_status === "completed") return { skipped: "already completed" };
  const [script] = await db()<{ version: number; scenes: Scene[]; review: ScriptReview | null; engine: string }[]>`select version, scenes, review, engine from video_scripts where video_id = ${videoId} order by version desc limit 1`;
  if (!script) throw new PermanentError("There is no script to produce.");
  if (!(await readyProviders()).has("ffmpeg")) throw new MissingIntegrationError("video renderer. Enable FFmpeg on the Providers page");
  const voice = await voiceProvider(), scope = { taskId: t.id, videoId };
  await db()`update videos set production_status = 'rendering', production_error = null where id = ${videoId}`;

  const dir = path.join(os.tmpdir(), "agency-render", t.id), seed = v.slot_no + Number.parseInt(videoId.slice(0, 6), 16);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const keys: string[] = [];
  try {
    const voiceFiles = script.scenes.map((_, i) => path.join(dir, `voice-${i}.wav`));
    const voiceName = await synthesize(voice, script.scenes.map((s) => s.voiceover), (i) => voiceFiles[i]!, seed, scope);
    let timing;
    try { timing = await planTiming(voiceFiles); }
    catch (e) {
      // Measured speech can differ from the word estimate. Ask for one rewrite before giving up.
      if (script.version >= 2 || script.engine === "basic_writer") throw new PermanentError((e as Error).message);
      await enqueue({ employee: "copywriter", type: "write_script", title: `Adjust length of "${v.title}"`.slice(0, 200), payload: { videoId, feedback: `${(e as Error).message} Change the length to fit.` }, key: `script:${videoId}:length` });
      return { rewriting: (e as Error).message };
    }

    const assets = await db()<{ kind: ProductMedia["kind"] | "music"; storage_path: string; rights_note: string }[]>`
      select kind, storage_path, rights_note from media_assets where product_id = ${v.product_id} or (product_id is null and kind = 'music') order by created_at desc`;
    const media: ProductMedia[] = [];
    for (const [i, a] of assets.filter((x) => x.kind !== "music").slice(0, 8).entries()) {
      const file = path.join(dir, `media-${i}${path.extname(a.storage_path)}`);
      await getFile(a.storage_path, file);
      media.push({ file, kind: a.kind as ProductMedia["kind"] });
    }
    const tracks = assets.filter((x) => x.kind === "music"), track = tracks[seed % Math.max(1, tracks.length)];
    const music = path.join(dir, track ? `music${path.extname(track.storage_path)}` : "music.wav");
    if (track) await getFile(track.storage_path, music);
    else await writeFile(music, composeMusic(timing.total + 1, seed));

    const { visuals, notes } = await gatherVisuals(script.scenes, timing.scene, media, dir, seed, scope);
    const out = await renderVideo({ scenes: script.scenes, visuals, voiceFiles, music, dir, seed });
    const file = await inspectVideo(out.video);
    if (file.problems.length) throw new Error(`The finished file failed its quality check: ${file.problems.join("; ")}`);

    // The Content Manager refuses a file that is already in the Video Bank.
    const [same] = await db()`select title from videos where content_sha256 = ${file.sha256} and id <> ${videoId}`;
    if (same) throw new PermanentError(`This file is identical to "${same.title}", which is already in the Video Bank.`);

    const base = `videos/${v.week_start}/${videoId}`;
    await ensureBucket();
    keys.push(`${base}.mp4`, `${base}.jpg`);
    await putFile(keys[0]!, out.video, "video/mp4");
    await putFile(keys[1]!, out.thumbnail, "image/jpeg");
    const { score, report } = gradeVideo({
      creative: script.review?.creative_score ?? null, robotic: voice === "espeak", hasProductMedia: media.length > 0 && visuals.some((x) => x.credit === "Authorised product media"),
      visualKinds: new Set(visuals.map((x) => x.type)).size, textShare: visuals.filter((x) => x.type === "text").length / visuals.length, meanVolumeDb: file.meanVolumeDb,
    });
    const info = { voice: voiceName, voice_provider: voice, writer: script.engine, music: track ? `Your track: ${track.rights_note}` : "Original music composed for this video", visuals: visuals.map((x) => x.credit), notes };
    const [saved] = await db()`update videos set production_status = 'completed', approval_status = 'pending', completed_at = now(), storage_path = ${keys[0]!}, thumbnail_path = ${keys[1]!},
      duration_seconds = ${file.duration}, width = ${file.width}, height = ${file.height}, size_bytes = ${file.sizeBytes}, content_sha256 = ${file.sha256},
      quality_score = ${score}, quality_report = ${json(report)}, production_info = ${json(info)} where id = ${videoId} and production_status = 'rendering' returning id`;
    if (!saved) throw new PermanentError("The video was cancelled while it was being made.");
    keys.length = 0;
    await logActivity("producer", "success", `Rendered "${v.title}" (${file.duration.toFixed(0)}s, ${(file.sizeBytes / 1e6).toFixed(1)} MB)`, t.id);
    await logActivity("content", "success", `Checked and filed "${v.title}" in the Video Bank for your approval`, t.id);
    await db()`update ai_employees set last_active_at = now() where id = 'content'`;
    const s = await getSettings();
    await notifyOwner({ level: "info", title: "New videos are ready for your review", link: "/bank?status=pending", dedupeKey: `review:${localDate(new Date(), s.timezone)}` });
    return { score, seconds: file.duration };
  } catch (e) {
    if (keys.length) await removeFiles(keys).catch(() => {});
    throw e;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

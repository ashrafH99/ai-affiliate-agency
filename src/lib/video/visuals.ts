import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { Scene } from "../ai/script";
import { BudgetExceededError, withBudget, type CostScope } from "../costs";
import { env, envNumber } from "../env";
import { errorMessage } from "../errors";
import { cloudflareImageUsd, readyProviders } from "../providers";
import { fetchPublic } from "../urls";

export interface Visual { type: "clip" | "photo" | "product_photo" | "text"; file?: string; credit: string }
export interface ProductMedia { file: string; kind: "product_image" | "product_video" }

async function pexelsClip(query: string, seconds: number, seed: number, out: string): Promise<string | null> {
  const res = await fetch(`https://api.pexels.com/videos/search?${new URLSearchParams({ query, orientation: "portrait", per_page: "15" })}`, {
    headers: { authorization: env("PEXELS_API_KEY")! }, signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Pexels answered ${res.status}`);
  const { videos = [] } = (await res.json()) as { videos?: { id: number; url: string; duration: number; user: { name: string }; video_files: { link: string; width: number; height: number; file_type: string }[] }[] };
  const usable = videos.filter((v) => v.duration >= Math.min(4, seconds));
  if (!usable.length) return null;
  const v = usable[seed % Math.min(8, usable.length)]!;
  const file = v.video_files.filter((f) => f.file_type === "video/mp4" && f.height > f.width && f.height >= 1200)
    .sort((a, b) => Math.abs(a.height - 1920) - Math.abs(b.height - 1920))[0];
  if (!file) return null;
  await writeFile(out, (await fetchPublic(file.link, 120e6)).body);
  return `Pexels clip ${v.id} by ${v.user.name} (${v.url})`;
}

async function cloudflareImage(query: string, out: string, scope: CostScope): Promise<string> {
  const usd = cloudflareImageUsd();
  return withBudget({ provider: "cloudflare_image", operation: "background_scene", kind: "image", estimateUsd: usd, scope }, async () => {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env("CLOUDFLARE_ACCOUNT_ID")}/ai/run/@cf/black-forest-labs/flux-1-schnell`, {
      method: "POST", signal: AbortSignal.timeout(60_000),
      headers: { authorization: `Bearer ${env("CLOUDFLARE_API_TOKEN")}`, "content-type": "application/json" },
      body: JSON.stringify({ prompt: `Lifestyle photograph, ${query}, modern Malaysian home or city setting, natural light, vertical composition, no text, no logos, no branded products`, steps: 6 }),
    });
    const body = (await res.json().catch(() => null)) as { result?: { image?: string }; errors?: { message: string }[] } | null;
    if (!res.ok || !body?.result?.image) throw new Error(`Cloudflare image answered ${res.status}: ${body?.errors?.[0]?.message ?? "no image"}`);
    await writeFile(out, Buffer.from(body.result.image, "base64"));
    return { value: `AI-generated scene: ${query}`, actualUsd: usd };
  });
}

async function falClip(query: string, out: string, scope: CostScope): Promise<string> {
  const usd = envNumber("FAL_VIDEO_USD_PER_CLIP")!, model = env("FAL_VIDEO_MODEL")!;
  return withBudget({ provider: "fal_video", operation: "opening_clip", kind: "video", estimateUsd: usd, scope }, async () => {
    const headers = { authorization: `Key ${env("FAL_KEY")}`, "content-type": "application/json" };
    const start = await fetch(`https://queue.fal.run/${model}`, {
      method: "POST", headers, signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({ prompt: `${query}, Malaysian setting, natural light, handheld smartphone look, no text, no logos`, aspect_ratio: "9:16" }),
    });
    if (!start.ok) throw new Error(`fal.ai answered ${start.status}: ${(await start.text()).slice(0, 200)}`);
    const job = (await start.json()) as { status_url: string; response_url: string };
    try {
      for (const deadline = Date.now() + 6 * 60_000; ; ) {
        if (Date.now() > deadline) throw new Error("fal.ai took longer than 6 minutes");
        await new Promise((r) => setTimeout(r, 5000));
        const s = (await (await fetch(job.status_url, { headers, signal: AbortSignal.timeout(20_000) })).json()) as { status: string };
        if (s.status === "COMPLETED") break;
        if (!["IN_QUEUE", "IN_PROGRESS"].includes(s.status)) throw new Error(`fal.ai job ended as ${s.status}`);
      }
      const done = (await (await fetch(job.response_url, { headers, signal: AbortSignal.timeout(30_000) })).json()) as { video?: { url?: string } };
      if (!done.video?.url) throw new Error("fal.ai returned no video");
      await writeFile(out, (await fetchPublic(done.video.url, 200e6)).body);
    } catch (e) {
      throw Object.assign(e as Error, { possiblyBilled: true }); // the job was accepted, so assume it is charged
    }
    return { value: `AI-generated clip (${model}): ${query}`, actualUsd: usd };
  });
}

/**
 * Finds a picture for every scene, best option first, ending with animated text, which needs nothing.
 * A failing supplier is noted and skipped: a missing stock clip should not cost the company a video.
 */
export async function gatherVisuals(scenes: Scene[], seconds: number[], media: ProductMedia[], dir: string, seed: number, scope: CostScope): Promise<{ visuals: Visual[]; notes: string[] }> {
  const ready = await readyProviders(), notes: string[] = [], visuals: Visual[] = [];
  let used = seed;
  for (const [i, s] of scenes.entries()) {
    let v: Visual | null = null;
    if (s.visual === "product" && media.length) {
      const m = media[used++ % media.length]!;
      v = { type: m.kind === "product_video" ? "clip" : "product_photo", file: m.file, credit: "Authorised product media" };
    } else if (s.visual === "footage" && s.footage_query.trim()) {
      const q = s.footage_query.trim();
      const options: [string, "clip" | "photo", string, (out: string) => Promise<string | null>][] = [];
      if (i === 0 && ready.has("fal_video")) options.push(["fal.ai", "clip", "mp4", (o) => falClip(q, o, scope)]);
      if (ready.has("pexels")) options.push(["Pexels", "clip", "mp4", (o) => pexelsClip(q, seconds[i]!, seed + i, o)]);
      if (ready.has("cloudflare_image")) options.push(["Cloudflare", "photo", "jpg", (o) => cloudflareImage(q, o, scope)]);
      for (const [name, type, ext, get] of options) {
        const file = path.join(dir, `visual-${i}-${name.replace(/\W/g, "")}.${ext}`);
        try {
          const credit = await get(file);
          if (credit) { v = { type, file, credit }; break; }
          notes.push(`Scene ${i + 1}: ${name} had nothing for "${q}"`);
        } catch (e) {
          notes.push(`Scene ${i + 1}: ${e instanceof BudgetExceededError ? "budget limit reached, skipped a paid visual" : `${name}: ${errorMessage(e).slice(0, 160)}`}`);
        }
      }
    }
    visuals.push(v ?? { type: "text", credit: "Animated text" });
  }
  return { visuals, notes };
}

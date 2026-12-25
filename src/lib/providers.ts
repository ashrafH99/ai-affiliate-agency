import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { db } from "./db";
import { env, envNumber } from "./env";
import { errorMessage } from "./errors";

const run = promisify(execFile);
export type ProviderKind = "text" | "voice" | "video" | "image" | "render";
export interface Provider {
  id: string;
  kind: ProviderKind;
  name: string;
  purpose: string;
  /** Environment variables that must be set. Empty for local tools. */
  requires: string[];
  cost: () => string;
  paid: boolean;
  defaultEnabled: boolean;
  /** A real, minimal request that proves the credentials work. Free of charge wherever the provider allows it. */
  test: () => Promise<string>;
}

async function expectOk(res: Response, what: string) {
  if (!res.ok) throw new Error(`${what} answered ${res.status}: ${(await res.text()).replace(/\s+/g, " ").slice(0, 200)}`);
  return res;
}
const quick = () => AbortSignal.timeout(20_000);

export const PROVIDERS: Provider[] = [
  {
    id: "claude", kind: "text", name: "Claude", purpose: "Runs the AI employees: research, meetings, concepts, scripts, reviews.",
    requires: ["ANTHROPIC_API_KEY"], paid: true, defaultEnabled: true,
    cost: () => "Charged per use. Every call is reserved against your monthly limit first.",
    async test() {
      const { claudeClient, claudeModel } = await import("./ai/claude");
      const m = await claudeClient().models.retrieve(claudeModel("operations"));
      return `Connected. Model: ${m.display_name}`;
    },
  },
  {
    id: "openai_compatible", kind: "text", name: "Local or other AI model", purpose: "Alternative to Claude, for example a free local model through Ollama. Cannot research the web.",
    requires: ["AI_COMPAT_BASE_URL", "AI_COMPAT_MODEL"], paid: false, defaultEnabled: true,
    cost: () => (envNumber("AI_COMPAT_OUTPUT_USD_PER_MTOK") ? `US$${envNumber("AI_COMPAT_OUTPUT_USD_PER_MTOK")} per million output tokens` : "Free when it runs on your own computer"),
    async test() {
      const key = env("AI_COMPAT_API_KEY");
      await expectOk(await fetch(`${env("AI_COMPAT_BASE_URL")!.replace(/\/$/, "")}/models`, { signal: quick(), headers: key ? { authorization: `Bearer ${key}` } : {} }), "AI server");
      return `Connected. Model: ${env("AI_COMPAT_MODEL")}`;
    },
  },
  {
    id: "basic_writer", kind: "text", name: "Basic writer (not AI)", purpose: "Fills fixed sentence patterns with verified product facts so you can make a video at no cost. Plain, and repetitive across videos.",
    requires: [], paid: false, defaultEnabled: false, cost: () => "Free", test: async () => "Built in",
  },
  {
    id: "azure_tts", kind: "voice", name: "Azure Speech", purpose: "Natural Malaysian Malay voices (Yasmin and Osman).",
    requires: ["AZURE_SPEECH_KEY", "AZURE_SPEECH_REGION"], paid: true, defaultEnabled: true,
    cost: () => (env("AZURE_SPEECH_FREE_TIER") === "true" ? "Free tier" : "About US$16 per million characters, roughly RM0.05 a video"),
    async test() {
      await expectOk(await fetch(`https://${env("AZURE_SPEECH_REGION")}.tts.speech.microsoft.com/cognitiveservices/voices/list`, { signal: quick(), headers: { "Ocp-Apim-Subscription-Key": env("AZURE_SPEECH_KEY")! } }), "Azure Speech");
      return "Connected";
    },
  },
  {
    id: "google_tts", kind: "voice", name: "Google Cloud Text-to-Speech", purpose: "Malay (Malaysia) voices.",
    requires: ["GOOGLE_TTS_API_KEY"], paid: true, defaultEnabled: true,
    cost: () => (env("GOOGLE_TTS_FREE_TIER") === "true" ? "Within the free monthly allowance" : "About US$16 per million characters, roughly RM0.05 a video"),
    async test() {
      const r = await expectOk(await fetch("https://texttospeech.googleapis.com/v1/voices?languageCode=ms-MY", { signal: quick(), headers: { "x-goog-api-key": env("GOOGLE_TTS_API_KEY")! } }), "Google Text-to-Speech");
      return `Connected. ${((await r.json()) as { voices?: unknown[] }).voices?.length ?? 0} Malay voices available`;
    },
  },
  {
    id: "espeak", kind: "voice", name: "eSpeak NG (robotic)", purpose: "Offline voice for testing. Sounds robotic, so not recommended for posting.",
    requires: [], paid: false, defaultEnabled: false, cost: () => "Free",
    async test() { const { stdout } = await run("espeak-ng", ["--version"]); return stdout.trim().split("  ")[0]!; },
  },
  {
    id: "pexels", kind: "video", name: "Pexels stock footage", purpose: "Real lifestyle clips and photos, licensed free for commercial use.",
    requires: ["PEXELS_API_KEY"], paid: false, defaultEnabled: true, cost: () => "Free, with hourly and monthly request limits",
    async test() {
      await expectOk(await fetch("https://api.pexels.com/videos/search?query=kitchen&per_page=1", { signal: quick(), headers: { authorization: env("PEXELS_API_KEY")! } }), "Pexels");
      return "Connected";
    },
  },
  {
    id: "cloudflare_image", kind: "image", name: "Cloudflare Workers AI images", purpose: "AI-generated background scenes. Never used to depict the product itself.",
    requires: ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"], paid: true, defaultEnabled: true,
    cost: () => `Recorded at US$${cloudflareImageUsd()} an image. Cloudflare includes a daily free allowance`,
    async test() {
      await expectOk(await fetch(`https://api.cloudflare.com/client/v4/accounts/${env("CLOUDFLARE_ACCOUNT_ID")}/ai/models/search?per_page=1`, { signal: quick(), headers: { authorization: `Bearer ${env("CLOUDFLARE_API_TOKEN")}` } }), "Cloudflare");
      return "Connected";
    },
  },
  {
    id: "fal_video", kind: "video", name: "fal.ai AI video", purpose: "One AI-generated opening clip per video. The most expensive option.",
    requires: ["FAL_KEY", "FAL_VIDEO_MODEL", "FAL_VIDEO_USD_PER_CLIP"], paid: true, defaultEnabled: false,
    cost: () => (envNumber("FAL_VIDEO_USD_PER_CLIP") ? `US$${envNumber("FAL_VIDEO_USD_PER_CLIP")} a clip (the price you entered)` : "Set FAL_VIDEO_USD_PER_CLIP from the model's price page"),
    async test() { return "Keys are present. fal.ai has no free way to check them, so the first clip is the real test."; },
  },
  {
    id: "ffmpeg", kind: "render", name: "FFmpeg", purpose: "Edits and renders every MP4: motion, transitions, subtitles, music mix. Required.",
    requires: [], paid: false, defaultEnabled: true, cost: () => "Free, runs on your worker",
    async test() {
      const { stdout } = await run("ffmpeg", ["-hide_banner", "-filters"], { maxBuffer: 1e7 });
      for (const f of ["subtitles", "xfade", "loudnorm", "sidechaincompress"]) if (!new RegExp(` ${f} `).test(stdout)) throw new Error(`This FFmpeg build lacks the ${f} filter.`);
      return (await run("ffmpeg", ["-version"])).stdout.split("\n")[0]!.replace(/ Copyright.*/, "");
    },
  },
];

export const cloudflareImageUsd = () => envNumber("CLOUDFLARE_IMAGE_USD") ?? 0.001;
export const provider = (id: string) => PROVIDERS.find((p) => p.id === id)!;
export const missingEnv = (p: Provider) => p.requires.filter((k) => !env(k));

export interface ProviderState { provider: Provider; configured: boolean; missing: string[]; enabled: boolean; ready: boolean; lastTestedAt: Date | null; lastOk: boolean | null; lastMessage: string | null }

export async function providerStates(): Promise<ProviderState[]> {
  const rows = await db()<{ id: string; enabled: boolean; last_tested_at: Date | null; last_test_ok: boolean | null; last_test_message: string | null }[]>`select * from provider_settings`;
  return PROVIDERS.map((p) => {
    const row = rows.find((r) => r.id === p.id);
    const missing = missingEnv(p), enabled = row?.enabled ?? p.defaultEnabled;
    return { provider: p, missing, configured: !missing.length, enabled, ready: enabled && !missing.length, lastTestedAt: row?.last_tested_at ?? null, lastOk: row?.last_test_ok ?? null, lastMessage: row?.last_test_message ?? null };
  });
}

export async function readyProviders(): Promise<Set<string>> {
  return new Set((await providerStates()).filter((s) => s.ready).map((s) => s.provider.id));
}

export async function testProvider(id: string): Promise<{ ok: boolean; message: string }> {
  const p = provider(id);
  if (missingEnv(p).length) return { ok: false, message: `Set ${missingEnv(p).join(", ")} first.` };
  const r = await p.test().then((message) => ({ ok: true, message }), (e) => ({ ok: false, message: errorMessage(e).slice(0, 300) }));
  await db()`insert into provider_settings (id, enabled, last_tested_at, last_test_ok, last_test_message)
    values (${id}, ${p.defaultEnabled}, now(), ${r.ok}, ${r.message})
    on conflict (id) do update set last_tested_at = now(), last_test_ok = excluded.last_test_ok, last_test_message = excluded.last_test_message`;
  return r;
}

export const TEXT_MISSING = "AI text provider. Add ANTHROPIC_API_KEY for Claude, or AI_COMPAT_BASE_URL and AI_COMPAT_MODEL for another model, and keep it enabled on the Providers page";
export const VOICE_MISSING = "voice provider. Add AZURE_SPEECH_KEY and AZURE_SPEECH_REGION, or GOOGLE_TTS_API_KEY, or enable the robotic eSpeak voice on the Providers page";
export const RESEARCH_MISSING = "web research. Add ANTHROPIC_API_KEY for Claude, set PRODUCT_FEED_URL, or import a CSV on the Research page";

const WRITERS = ["claude", "openai_compatible", "basic_writer"];
/** Planning, concepts and scripts need only a writer, so the team can work before a voice is connected. */
export const canWrite = (ready: Set<string>) => WRITERS.some((x) => ready.has(x));

/** Everything standing between the company and a finished video. Empty means production can run. */
export async function productionBlockers(): Promise<string[]> {
  const r = await readyProviders(), out: string[] = [];
  if (!canWrite(r)) out.push(TEXT_MISSING);
  if (!["azure_tts", "google_tts", "espeak"].some((x) => r.has(x))) out.push(VOICE_MISSING);
  if (!r.has("ffmpeg")) out.push("video renderer. Enable FFmpeg on the Providers page");
  return out;
}

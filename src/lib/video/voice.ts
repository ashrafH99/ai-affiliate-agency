import { writeFile } from "node:fs/promises";
import type { CostScope } from "../costs";
import { withBudget } from "../costs";
import { env } from "../env";
import { MissingIntegrationError, PermanentError } from "../errors";
import { readyProviders, VOICE_MISSING } from "../providers";
import { exec } from "./exec";

const UNITS = ["kosong", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "lapan", "sembilan"];
export function numberInMalay(n: number): string {
  if (n < 10) return UNITS[n]!;
  if (n === 10) return "sepuluh";
  if (n === 11) return "sebelas";
  if (n < 20) return `${UNITS[n - 10]} belas`;
  const join = (size: number, one: string, word: string) => {
    const q = Math.floor(n / size), r = n % size;
    return `${q === 1 && one ? one : `${numberInMalay(q)} ${word}`}${r ? ` ${numberInMalay(r)}` : ""}`;
  };
  if (n < 100) return join(10, "", "puluh");
  if (n < 1000) return join(100, "seratus", "ratus");
  if (n < 1_000_000) return join(1000, "seribu", "ribu");
  return join(1_000_000, "", "juta");
}

/** Spells out prices, percentages and figures so every voice reads them in Malay. */
export function speakable(text: string): string {
  const decimal = (s: string) => {
    const [i, f] = s.replace(/,(?=\d{3})/g, "").split(".") as [string, string?];
    return numberInMalay(Number(i)) + (f ? ` perpuluhan ${[...f].map((d) => UNITS[Number(d)]).join(" ")}` : "");
  };
  return text
    .replace(/RM\s?(\d[\d,]*)(?:\.(\d{2}))?/gi, (_, r: string, s?: string) => `${numberInMalay(Number(r.replace(/,/g, "")))} ringgit${s && s !== "00" ? ` ${numberInMalay(Number(s))} sen` : ""}`)
    .replace(/(\d[\d,]*(?:\.\d+)?)\s?%/g, (_, n: string) => `${decimal(n)} peratus`)
    .replace(/\d[\d,]*(?:\.\d+)?/g, (n) => (n.replace(/\D/g, "").length > 9 ? n : ` ${decimal(n.replace(/,$/, ""))} `))
    .replace(/&/g, " dan ").replace(/\s+/g, " ").replace(/\s([.,!?])/g, "$1").trim();
}

export async function voiceProvider(): Promise<"azure_tts" | "google_tts" | "espeak"> {
  const r = await readyProviders();
  for (const id of ["azure_tts", "google_tts", "espeak"] as const) if (r.has(id)) return id;
  throw new MissingIntegrationError(VOICE_MISSING);
}

const xml = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
async function audio(res: Response, name: string): Promise<Response> {
  if (res.ok) return res;
  const msg = `${name} answered ${res.status}: ${(await res.text()).slice(0, 200)}`;
  throw res.status === 429 || res.status >= 500 ? new Error(msg) : new PermanentError(msg);
}

/** Speaks each line to its own WAV file, so scene timing follows the real recording. */
export async function synthesize(id: "azure_tts" | "google_tts" | "espeak", lines: string[], file: (i: number) => string, variant: number, scope: CostScope): Promise<string> {
  const spoken = lines.map(speakable);
  if (id === "espeak") {
    for (const [i, t] of spoken.entries()) await exec("espeak-ng", ["-v", "ms", "-s", "150", "-w", file(i), "--", t]);
    return "eSpeak NG Malay (robotic)";
  }
  const free = env(id === "azure_tts" ? "AZURE_SPEECH_FREE_TIER" : "GOOGLE_TTS_FREE_TIER") === "true";
  const chars = spoken.join("").length, usd = free ? 0 : (chars * 16) / 1e6;
  const voice = id === "azure_tts"
    ? env("AZURE_SPEECH_VOICE") ?? ["ms-MY-YasminNeural", "ms-MY-OsmanNeural"][variant % 2]!
    : env("GOOGLE_TTS_VOICE") ?? ["ms-MY-Wavenet-A", "ms-MY-Wavenet-B"][variant % 2]!;
  return withBudget({ provider: id, operation: "voice_over", kind: "voice", estimateUsd: usd, scope }, async () => {
    for (const [i, t] of spoken.entries()) {
      let wav: Buffer;
      if (id === "azure_tts") {
        const res = await audio(await fetch(`https://${env("AZURE_SPEECH_REGION")}.tts.speech.microsoft.com/cognitiveservices/v1`, {
          method: "POST", signal: AbortSignal.timeout(60_000),
          headers: { "Ocp-Apim-Subscription-Key": env("AZURE_SPEECH_KEY")!, "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "riff-48khz-16bit-mono-pcm", "User-Agent": "agency-worker" },
          body: `<speak version="1.0" xml:lang="ms-MY"><voice name="${xml(voice)}"><prosody rate="+6%">${xml(t)}</prosody></voice></speak>`,
        }), "Azure Speech");
        wav = Buffer.from(await res.arrayBuffer());
      } else {
        const res = await audio(await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
          method: "POST", signal: AbortSignal.timeout(60_000),
          headers: { "content-type": "application/json", "x-goog-api-key": env("GOOGLE_TTS_API_KEY")! },
          body: JSON.stringify({ input: { text: t }, voice: { languageCode: "ms-MY", name: voice }, audioConfig: { audioEncoding: "LINEAR16", sampleRateHertz: 48000, speakingRate: 1.05 } }),
        }), "Google Text-to-Speech");
        wav = Buffer.from(((await res.json()) as { audioContent: string }).audioContent, "base64");
      }
      await writeFile(file(i), wav);
    }
    return { value: voice, actualUsd: usd, units: { characters: chars } };
  });
}

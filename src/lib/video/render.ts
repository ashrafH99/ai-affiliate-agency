import { createReadStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import type { Scene } from "../ai/script";
import { exec, ffmpeg, mediaDuration } from "./exec";
import type { Visual } from "./visuals";

export const W = 1080, H = 1920, FPS = 30;
const GAP = 0.22, FADE = 0.35;
const FONTS = path.join(process.cwd(), "assets", "fonts");

interface Look { bg: [string, string]; accent: string; ink: string; panel: string }
const LOOKS: Look[] = [
  { bg: ["#0f3d3e", "#062122"], accent: "#ffc145", ink: "#ffffff", panel: "#0a2b2c" },
  { bg: ["#ff6b4a", "#c93a2b"], accent: "#fff1c9", ink: "#ffffff", panel: "#8f241a" },
  { bg: ["#23395b", "#101b30"], accent: "#7ee0b5", ink: "#ffffff", panel: "#0c1526" },
  { bg: ["#f6d8ae", "#e9b872"], accent: "#a4161a", ink: "#2b1a10", panel: "#fff6e6" },
  { bg: ["#5b2a86", "#2a1045"], accent: "#ffb3c6", ink: "#ffffff", panel: "#1f0b35" },
];

let fontsReady: Promise<void> | undefined;
/** Points the text renderer at the bundled fonts, so videos look the same on every machine. */
function ensureFonts(): Promise<void> {
  return (fontsReady ??= (async () => {
    const dir = path.join(os.tmpdir(), "agency-fontconfig");
    await mkdir(dir, { recursive: true });
    const conf = path.join(dir, "fonts.conf");
    await writeFile(conf, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${FONTS}</dir><dir>/usr/share/fonts</dir><cachedir>${dir}/cache</cachedir></fontconfig>`);
    process.env.FONTCONFIG_FILE = conf;
  })());
}

const xml = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plain = (s: string) => s.replace(/\p{Extended_Pictographic}|\uFE0F/gu, "").replace(/\s+/g, " ").trim();

/** Largest size at which the text fits the box, with its line breaks. Montserrat ExtraBold averages about 0.66 em a character. */
export function fitText(text: string, width: number, maxLines: number, sizes: number[]): { size: number; lines: string[] } {
  let last = { size: sizes.at(-1)!, lines: [text] };
  for (const size of sizes) {
    const per = Math.floor(width / (size * 0.66)), lines: string[] = [];
    for (const w of text.split(" ")) {
      const cur = lines.at(-1);
      if (cur !== undefined && cur.length + 1 + w.length <= per) lines[lines.length - 1] = `${cur} ${w}`;
      else lines.push(w);
    }
    last = { size, lines };
    if (lines.length <= maxLines && lines.every((l) => l.length <= per)) return last;
  }
  return last;
}

/** Drawn only as large as the words need, because every extra pixel is blended again on every frame. */
function headline(text: string, look: Look, hero: boolean, overFootage: boolean): { svg: string; y: number } {
  const { size, lines } = fitText(plain(text), 900, hero ? 5 : 3, hero ? [148, 128, 112, 96, 84, 72] : [92, 82, 72, 62, 54]);
  const lh = size * 1.12, block = lines.length * lh, top = hero ? 820 - block / 2 : 260;
  const ink = overFootage ? "#ffffff" : look.ink;
  const rows = lines.map((l, i) => `<text x="90" y="${44 + size * 0.86 + i * lh}" font-family="Montserrat" font-weight="800" font-size="${size}" fill="${ink}" letter-spacing="-1">${xml(l)}</text>`).join("");
  return { y: Math.round(top - 44), svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Math.ceil(block + 60)}"><rect x="90" y="0" width="112" height="14" rx="7" fill="${look.accent}"/>${rows}</svg>` };
}

/** Stills are prepared slightly larger than the frame and drift across it, which is far cheaper than zooming. */
const DRIFT = { w: 1188, h: 2112 };

function backdrop(look: Look, seed: number): string {
  const x = 160 + (seed * 137) % 760, y = 380 + (seed * 211) % 900;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${DRIFT.w}" height="${DRIFT.h}" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="g" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${look.bg[0]}"/><stop offset="1" stop-color="${look.bg[1]}"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/><circle cx="${x}" cy="${y}" r="520" fill="${look.accent}" opacity="0.10"/><circle cx="${W - x}" cy="${H - y / 2}" r="300" fill="none" stroke="${look.accent}" stroke-width="60" opacity="0.10"/></svg>`;
}

/** The product photo, uncropped, on a rounded panel. */
async function productCard(file: string, look: Look): Promise<Buffer> {
  const size = 780;
  const photo = await sharp(file).rotate().resize(size - 60, size - 60, { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).png().toBuffer();
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="56" fill="#fff"/></svg>`);
  const card = await sharp({ create: { width: size, height: size, channels: 4, background: "#ffffff" } })
    .composite([{ input: photo, left: 30, top: 30 }, { input: mask, blend: "dest-in" }]).png().toBuffer();
  const frame = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size + 40}" height="${size + 40}"><rect x="28" y="28" width="${size}" height="${size}" rx="56" fill="${look.accent}"/></svg>`);
  return sharp(frame).composite([{ input: card, left: 0, top: 0 }]).png().toBuffer();
}

const ENCODE = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", String(FPS)];

async function renderScene(i: number, scene: Scene, v: Visual, seconds: number, look: Look, dir: string, seed: number): Promise<string> {
  const f = (n: string) => path.join(dir, `s${i}-${n}`), out = f("scene.mp4"), d = seconds.toFixed(3);
  const footage = v.type === "clip" || v.type === "photo";
  const text = headline(scene.on_screen, look, v.type === "text", footage);
  await sharp(Buffer.from(text.svg)).png().toFile(f("text.png"));
  if (v.type !== "clip") {
    const still = v.type === "photo" ? sharp(v.file!).rotate().resize(DRIFT.w, DRIFT.h, { fit: "cover" }) : sharp(Buffer.from(backdrop(look, seed + i)));
    await still.removeAlpha().png().toFile(f("bg.png"));
  }
  const still = (file: string) => ["-loop", "1", "-framerate", String(FPS), "-t", d, "-i", file];
  const inputs: string[] = v.type === "clip" ? ["-stream_loop", "-1", "-t", d, "-i", v.file!] : still(f("bg.png"));
  const dx = DRIFT.w - W, dy = DRIFT.h - H, back = i % 2 === 1;
  const drift = `crop=${W}:${H}:x='${dx}*${back ? `(1-t/${d})` : `t/${d}`}':y='${dy}*${back ? `t/${d}` : `(1-t/${d})`}'`;
  const cover = `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=bilinear,crop=${W}:${H},fps=${FPS}`;
  // Darken footage so white text stays readable whatever is behind it.
  const chain = [`[0:v]${v.type === "clip" ? cover : drift},setsar=1,format=yuv420p${footage ? ",eq=brightness=-0.12:saturation=1.05" : ""}[base]`];
  let n = 1, top = "base";
  if (v.type === "product_photo") {
    await writeFile(f("card.png"), await productCard(v.file!, look));
    inputs.push(...still(f("card.png")));
    chain.push(`[${top}][${n}:v]overlay=x=(W-w)/2+10:y='585+12*sin(2*PI*t/3.2)+if(lt(t,0.45),(1-t/0.45)*(1-t/0.45)*900,0)':eval=frame[withcard]`);
    top = "withcard"; n++;
  }
  inputs.push(...still(f("text.png")));
  // The opening headline is there from the first frame: it is the hook.
  chain.push(`[${n}:v]format=rgba${i === 0 ? "" : ",fade=t=in:st=0.08:d=0.28:alpha=1"}[txt]`);
  chain.push(`[${top}][txt]overlay=x='${i === 0 ? "0" : "if(lt(t,0.4),-(1-t/0.4)*(1-t/0.4)*70,0)"}':y=${text.y}:eval=frame,format=yuv420p[v]`);
  await ffmpeg([...inputs, "-filter_complex", chain.join(";"), "-map", "[v]", "-t", d, ...ENCODE, "-preset", "ultrafast", "-crf", "14", out]);
  return out;
}

const stamp = (t: number) => {
  const cs = Math.round(t * 100);
  return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, "0")}:${String(Math.floor(cs / 100) % 60).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
};

/** Splits narration into short caption groups, breaking at punctuation. */
export function subtitleGroups(text: string): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  for (const w of plain(text).split(" ")) {
    if (cur.length && [...cur, w].join(" ").length > 21) { out.push(cur.join(" ")); cur = []; }
    cur.push(w);
    if (/[.,!?;:]$/.test(w) || cur.length === 4) { out.push(cur.join(" ")); cur = []; }
  }
  if (cur.length) out.push(cur.join(" "));
  return out;
}

export function buildSubtitles(lines: { text: string; start: number; speech: number }[]): string {
  const events: string[] = [];
  for (const l of lines) {
    const groups = subtitleGroups(l.text), weight = (g: string) => g.length + 3, total = groups.reduce((a, g) => a + weight(g), 0);
    let t = l.start;
    for (const g of groups) {
      const end = t + (l.speech * weight(g)) / total;
      events.push(`Dialogue: 0,${stamp(t)},${stamp(end)},Cap,,0,0,0,,{\\fscx92\\fscy92\\t(0,90,\\fscx100\\fscy100)}${g.replace(/[{}\\]/g, "")}`);
      t = end;
    }
  }
  return `[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\nWrapStyle: 0\nScaledBorderAndShadow: yes\n
[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Montserrat ExtraBold,82,&H00FFFFFF,&H00FFFFFF,&H00141414,&H80000000,0,0,0,0,100,100,0,0,1,7,2,2,90,150,385,1\n
[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${events.join("\n")}\n`;
}

const TRANSITIONS = ["fade", "slideleft", "smoothup", "wipeleft", "slideup", "circleopen"];

export interface RenderInput { scenes: Scene[]; visuals: Visual[]; voiceFiles: string[]; music: string; dir: string; seed: number }

/** Speech length per scene, including the pause after it. Throws if the finished video would miss the 20-45 second window. */
export async function planTiming(voiceFiles: string[]): Promise<{ speech: number[]; scene: number[]; tempo: number; total: number }> {
  const raw = await Promise.all(voiceFiles.map(mediaDuration));
  const gaps = GAP * raw.length, spoken = raw.reduce((a, b) => a + b, 0);
  // Nudge the pace a little rather than discarding a good script.
  const tempo = Math.min(1.15, Math.max(0.92, spoken + gaps > 44 ? spoken / (44 - gaps) : spoken + gaps < 21 ? spoken / (21 - gaps) : 1));
  const speech = raw.map((s) => s / tempo), scene = speech.map((s) => s + GAP), total = scene.reduce((a, b) => a + b, 0);
  if (total < 20 || total > 45) throw new Error(`The narration runs ${total.toFixed(1)} seconds; it must be 20 to 45.`);
  return { speech, scene, tempo, total };
}

export async function renderVideo(r: RenderInput): Promise<{ video: string; thumbnail: string }> {
  await ensureFonts();
  const { speech, scene, tempo, total } = await planTiming(r.voiceFiles);
  const look = LOOKS[r.seed % LOOKS.length]!, last = r.scenes.length - 1;

  // Each scene is rendered slightly long; the overlap is what the transition consumes, so picture and voice stay in step.
  const clips: string[] = new Array(r.scenes.length);
  const queue = r.scenes.map((_, i) => i);
  await Promise.all(Array.from({ length: Math.min(3, os.cpus().length) }, async () => {
    for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
      clips[i] = await renderScene(i, r.scenes[i]!, r.visuals[i]!, scene[i]! + (i < last ? FADE : 0.1), look, r.dir, r.seed);
    }
  }));

  const starts: number[] = [];
  scene.reduce((t, s, i) => { starts[i] = t; return t + s; }, 0);
  const ass = path.join(r.dir, "subs.ass");
  await writeFile(ass, buildSubtitles(r.scenes.map((s, i) => ({ text: s.voiceover, start: starts[i]!, speech: speech[i]! }))));

  const n = clips.length, inputs = [...clips, ...r.voiceFiles].flatMap((f) => ["-i", f]);
  inputs.push("-stream_loop", "-1", "-i", r.music);
  const g: string[] = [];
  let prev = "0:v";
  for (let i = 1; i < n; i++) {
    g.push(`[${prev}][${i}:v]xfade=transition=${TRANSITIONS[(r.seed + i) % TRANSITIONS.length]}:duration=${FADE}:offset=${starts[i]!.toFixed(3)}[x${i}]`);
    prev = `x${i}`;
  }
  const esc = (p: string) => p.replace(/\\/g, "/").replace(/([:'\\[\],;])/g, "\\$1");
  g.push(`[${prev}]subtitles=filename='${esc(ass)}':fontsdir='${esc(FONTS)}',format=yuv420p[v]`);
  r.voiceFiles.forEach((_, i) => g.push(`[${n + i}:a]aresample=48000,aformat=channel_layouts=mono,atempo=${tempo.toFixed(4)},apad,atrim=0:${scene[i]!.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`));
  g.push(`${r.voiceFiles.map((_, i) => `[a${i}]`).join("")}concat=n=${n}:v=0:a=1,aformat=channel_layouts=stereo,asplit[voice][key]`);
  // The music dips under the narrator, then the mix is levelled to the loudness social platforms expect.
  g.push(`[${2 * n}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${total.toFixed(3)},volume=0.32,afade=t=out:st=${(total - 1).toFixed(3)}:d=1[bed]`);
  g.push(`[bed][key]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=350[duck]`);
  g.push(`[voice][duck]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]`);

  const video = path.join(r.dir, "final.mp4"), thumbnail = path.join(r.dir, "thumb.jpg");
  await ffmpeg([...inputs, "-filter_complex", g.join(";"), "-map", "[v]", "-map", "[a]", "-t", total.toFixed(3), ...ENCODE, "-preset", "veryfast", "-crf", "21", "-maxrate", "8M", "-bufsize", "16M",
    "-profile:v", "high", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", video]);
  await ffmpeg(["-ss", Math.min(1, total / 4).toFixed(2), "-i", video, "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", thumbnail]);
  return { video, thumbnail };
}

export interface FileCheck { width: number; height: number; duration: number; sizeBytes: number; sha256: string; meanVolumeDb: number; problems: string[] }

/** Measures the finished file itself: decodes every frame, so a truncated or silent video cannot pass. */
export async function inspectVideo(file: string): Promise<FileCheck> {
  const { stdout } = await exec("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height:format=duration", "-of", "json", file]);
  const info = JSON.parse(stdout) as { streams: { codec_type: string; codec_name: string; width?: number; height?: number }[]; format: { duration: string } };
  const v = info.streams.find((s) => s.codec_type === "video"), a = info.streams.find((s) => s.codec_type === "audio");
  const decode = await exec("ffmpeg", ["-hide_banner", "-nostats", "-xerror", "-i", file, "-af", "volumedetect", "-f", "null", "-"]);
  const meanVolumeDb = Number(decode.stderr.match(/mean_volume: (-?[\d.]+) dB/)?.[1] ?? -99), duration = Number(info.format.duration);
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  const problems: string[] = [];
  if (v?.codec_name !== "h264") problems.push("The picture is not H.264");
  if (v?.width !== W || v?.height !== H) problems.push(`The picture is ${v?.width}x${v?.height}, not ${W}x${H}`);
  if (!a) problems.push("There is no sound");
  else if (meanVolumeDb < -35) problems.push(`The sound is nearly silent (${meanVolumeDb} dB)`);
  if (duration < 19.5 || duration > 45.5) problems.push(`It runs ${duration.toFixed(1)} seconds, outside 20-45`);
  return { width: v?.width ?? 0, height: v?.height ?? 0, duration, sizeBytes: (await stat(file)).size, sha256: hash.digest("hex"), meanVolumeDb, problems };
}

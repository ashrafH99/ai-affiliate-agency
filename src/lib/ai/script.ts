import { z } from "zod";
import { FORMAT_IDS, HOOK_STYLE_IDS } from "../labels";

export const Concept = z.object({
  title: z.string().describe("Short working title in Bahasa Melayu"),
  format: z.enum(FORMAT_IDS),
  hook_style: z.enum(HOOK_STYLE_IDS),
  angle: z.string().describe("The one idea that makes this worth watching"),
  audience: z.string().describe("Who this is for, specifically"),
  storyline: z.string().describe("What happens from opening to call to action, in 2-4 sentences"),
});
export type Concept = z.infer<typeof Concept>;

export const Scene = z.object({
  role: z.enum(["hook", "context", "product", "point", "price", "cta"]),
  voiceover: z.string().describe("Spoken Bahasa Melayu Malaysia, 1-2 short sentences"),
  on_screen: z.string().describe("On-screen headline, at most 7 words"),
  visual: z.enum(["product", "footage", "text"]).describe("product: the product's own photos or clips. footage: a lifestyle scene without the product. text: animated text only"),
  footage_query: z.string().describe("English stock-footage search of 2-4 words for a lifestyle scene, with no brand and no product name. Empty unless visual is footage"),
});
export type Scene = z.infer<typeof Scene>;

export const ScriptPackage = z.object({
  hooks: z.array(z.string()).describe("Exactly 5 different hooks, each at most 12 words"),
  selected_hook: z.number().int().describe("Zero-based index of the strongest hook"),
  scenes: z.array(Scene).describe("The storyboard: 5 to 8 scenes. The first is the hook and its voiceover is the selected hook. The last is the call to action"),
  captions: z.array(z.string()).describe("Exactly 3 different TikTok captions, without hashtags"),
  ctas: z.array(z.string()).describe("Exactly 3 different calls to action"),
  hashtags: z.array(z.string()).describe("5 to 10 hashtags without the # sign"),
  audience: z.string(),
});
export type ScriptPackage = z.infer<typeof ScriptPackage>;

export interface ProductBrief {
  id: string; name: string; category: string | null; price_myr: number | null; facts: string[];
  rating: number | null; review_count: number | null; units_sold_total: number | null;
}
export const ringgit = (n: number) => `RM${n.toFixed(2)}`;

/** Everything a script may claim. The compliance check compares the script against this same list. */
export function factSheet(p: ProductBrief): string[] {
  const f = [`Nama produk: ${p.name}`, ...p.facts];
  if (p.category) f.push(`Kategori: ${p.category}`);
  if (p.price_myr !== null) f.push(`Harga semasa disemak: ${ringgit(p.price_myr)}`);
  if (p.rating !== null && p.review_count) f.push(`Penilaian pembeli: ${p.rating} daripada 5 (${p.review_count} ulasan)`);
  if (p.units_sold_total) f.push(`Unit terjual menurut sumber: ${p.units_sold_total}`);
  return f;
}

export const spokenText = (s: Pick<ScriptPackage, "scenes">) => s.scenes.map((x) => x.voiceover.trim()).join(" ");
export const allText = (s: ScriptPackage) => [...s.hooks, spokenText(s), ...s.scenes.map((x) => x.on_screen), ...s.captions, ...s.ctas].join("\n");
export const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length;
const distinct = (list: string[]) => new Set(list.map((x) => x.toLowerCase().replace(/\W+/g, " ").trim())).size;

/** Tidies details that are not worth a paid retry. */
export function normalizeScript(s: ScriptPackage): ScriptPackage {
  const hashtags = [...new Set(s.hashtags.map((h) => h.toLowerCase().replace(/[^\p{L}\p{N}_]/gu, "")).filter(Boolean))].slice(0, 10);
  const hook = s.hooks[s.selected_hook];
  const scenes = s.scenes.map((x, i) => (i === 0 && hook ? { ...x, voiceover: hook } : x));
  return { ...s, hashtags, scenes };
}

/** Requirements a JSON schema cannot express. */
export function structureProblems(s: ScriptPackage): string[] {
  const out: string[] = [];
  if (s.hooks.length !== 5 || distinct(s.hooks) !== 5) out.push("needs 5 different hooks");
  if (!s.hooks[s.selected_hook]) out.push("selected_hook does not point at a hook");
  if (s.hooks.some((h) => wordCount(h) > 12)) out.push("a hook is longer than 12 words, so it takes more than 3 seconds");
  if (s.captions.length !== 3 || distinct(s.captions) !== 3) out.push("needs 3 different captions");
  if (s.ctas.length !== 3 || distinct(s.ctas) !== 3) out.push("needs 3 different calls to action");
  if (s.hashtags.length < 5) out.push("needs 5 to 10 hashtags");
  if (s.scenes.length < 5 || s.scenes.length > 8) out.push(`has ${s.scenes.length} scenes; needs 5 to 8`);
  if (s.scenes[0]?.role !== "hook") out.push("must open with the hook");
  if (s.scenes.at(-1)?.role !== "cta") out.push("must end with the call to action");
  if (s.scenes.some((x) => !x.voiceover.trim() || !x.on_screen.trim())) out.push("has an empty scene");
  if (s.scenes.some((x) => wordCount(x.on_screen) > 10)) out.push("on-screen text is longer than 7 words");
  const words = wordCount(spokenText(s));
  if (words < 48 || words > 100) out.push(`voice-over is ${words} words; needs 55 to 90 to run 20-45 seconds`);
  if (s.captions.some((c) => c.length > 1500)) out.push("a caption is too long");
  return out;
}

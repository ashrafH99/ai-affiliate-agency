import { label, FORMAT_LABEL, type HookStyle } from "../labels";
import { ringgit, type Concept, type ProductBrief, type Scene, type ScriptPackage } from "./script";

/**
 * The "Basic writer" provider: fixed Bahasa Melayu sentence patterns filled with verified facts. It is not AI, is off by
 * default and is always labelled as basic. It exists so a complete video can be produced without spending anything.
 */
export function shortName(name: string): string {
  const head = name.replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】/g, " ").split(/[|,–/]| - /)[0]!.replace(/\s+/g, " ").trim() || name;
  return head.split(" ").slice(0, 4).join(" ");
}
const trim = (f: string) => f.replace(/[.!\s]+$/, "");
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s);
const clip = (s: string, n: number) => s.split(/\s+/).slice(0, n).join(" ");
const at = <T,>(list: T[], i: number) => list[i % list.length]!;

const HOOKS: Record<HookStyle, string[]> = {
  question: ["Berbaloi ke {n}? Jom tengok butirannya.", "Tengah cari {n}?"],
  situation: ["Banyak pilihan, tapi susah nak buat keputusan?", "Selalu tangguh beli sebab tak sempat baca butiran?"],
  curiosity_gap: ["Ada satu benda tentang {n} yang patut korang semak.", "Sebelum beli {n}, tengok ini dulu."],
  bold_statement: ["Jangan beli {n} sebelum baca butirannya.", "Beli barang ikut butiran, bukan ikut tular."],
  product_fact: ["Ini butiran {n} yang penting.", "Kenali {n} dalam masa bawah seminit."],
};
const ORDER: HookStyle[] = ["question", "situation", "curiosity_gap", "bold_statement", "product_fact"];

export function basicConcepts(p: ProductBrief, count: number, seed: number): Concept[] {
  const formats = ["educational", "problem_solution", "curiosity", "relatable", "storytelling"] as const;
  return Array.from({ length: count }, (_, i) => {
    const format = at([...formats], seed + i), hook_style = at(ORDER, seed + i);
    return {
      title: `${shortName(p.name)}: ${label(FORMAT_LABEL, format).toLowerCase()}`, format, hook_style,
      angle: at(["Ringkasan butiran sebelum membeli", "Pilihan mudah untuk orang sibuk", "Apa yang perlu disemak dahulu"], seed + i),
      audience: "Pembeli TikTok Shop yang sedang membandingkan pilihan",
      storyline: "Hook, situasi biasa, fakta produk yang disahkan, harga semasa disemak, kemudian ajakan semak pautan produk.",
    };
  });
}

export function basicScript(p: ProductBrief, c: Pick<Concept, "hook_style" | "audience">, seed: number, hasMedia: boolean): ScriptPackage {
  const n = shortName(p.name);
  const hooks = ORDER.map((s, i) => at(HOOKS[s], seed + i).replace("{n}", n));
  const selected = Math.max(0, ORDER.indexOf(c.hook_style));
  const facts = p.facts.map(trim), start = seed % Math.max(1, facts.length);
  const chosen = [...facts.slice(start), ...facts.slice(0, start)].slice(0, 3);
  const leads = at([["Pertama, ", "Kedua, ", "Seterusnya, "], ["Menurut penjual, ", "Selain itu, ", "Satu lagi, "]], seed);
  const product = hasMedia ? "product" as const : "text" as const;
  const scene = (role: Scene["role"], voiceover: string, on_screen: string, visual: Scene["visual"], footage_query = ""): Scene => ({ role, voiceover, on_screen, visual, footage_query });
  const ctas = [
    "Kalau rasa sesuai, buka pautan produk untuk semak butiran penuh dan harga terkini.",
    "Berminat? Baca ulasan pembeli di pautan produk sebelum buat keputusan.",
    "Simpan video ini, kemudian buka pautan produk bila dah bersedia.",
  ];
  const scenes: Scene[] = [
    scene("hook", hooks[selected]!, clip(hooks[selected]!.match(/^[^.?!]+[?!]?/)![0], 9), "footage", "person using phone"),
    scene("context", at(["Banyak sangat pilihan, tapi maklumat penting selalu tersorok. Jadi kita ringkaskan untuk korang.", "Semua butiran ini diambil daripada maklumat produk, jadi korang boleh semak sendiri."], seed), "Semak sebelum beli", "footage", "online shopping home"),
    ...chosen.map((f, i) => scene("point", `${leads[i]}${lower(f)}.`, clip(f, 7), i === 1 ? "text" : product)),
  ];
  if (p.price_myr !== null) scenes.push(scene("price", `Masa disemak, harganya ${ringgit(p.price_myr)}. Harga boleh berubah, jadi semak dulu.`, ringgit(p.price_myr), product));
  scenes.push(scene("cta", at(ctas, seed), "Buka pautan produk", product));
  const tag = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return {
    hooks, selected_hook: selected, scenes, ctas, audience: c.audience,
    captions: [
      `${n}: ${lower(chosen[0] ?? "")}. Semak harga terkini di pautan produk.`,
      `Tengah pertimbangkan ${n}? Ini butiran yang patut korang tahu.`,
      `Simpan dulu, senang nak rujuk nanti. ${n} ada di pautan produk.`,
    ],
    hashtags: [...new Set(["tiktokshopmalaysia", "tiktokmalaysia", "racuntiktok", "belionline", "barangrumah", tag(p.category?.split(/[>/&]/)[0] ?? "")].filter(Boolean))],
  };
}

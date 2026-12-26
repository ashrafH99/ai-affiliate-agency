/** Deterministic safety rules. They run on every product and script whichever AI (or none) wrote it. */

const PROHIBITED: [string, RegExp][] = [
  ["tobacco or vape", /\b(rokok|vape|vaping|pod\s?vape|e-?cig(arette)?s?|tobacco|tembakau|shisha|nicotine|nikotin)\b/i],
  ["alcohol", /\b(alcohol(ic)? (drink|beverage)s?|arak|beer|bir|wine|whisk(e)?y|vodka|soju)\b/i],
  ["medicine or controlled health product", /\b(ubat (kuat|kurus|tidur)|prescription|antibiotics?|antibiotik|steroids?|viagra|tongkat ali|slimming pills?|pil kurus|sibutramine)\b/i],
  ["weapon", /\b(senjata|pistol|airsoft|firearms?|ammunition|peluru|pisau lipat|taser|pepper spray|knuckle)\b/i],
  ["gambling", /\b(judi|casino|kasino|betting|slot online|4d|toto)\b/i],
  ["adult product", /\b(sex toys?|alat seks|vibrator|dildo|porn\w*|lucah)\b/i],
  ["financial scheme", /\b(forex|crypto(currency)?|bitcoin|skim cepat kaya|pinjaman|loan)\b/i],
  ["skin whitening injection", /\b(suntikan (putih|vitamin)|glutathione injection|botox|filler)\b/i],
];
const COUNTERFEIT = /\b(replica|replika|copy ori|aaa grade|grade aaa|1:1|mirror (quality|copy)|super copy|tiruan|oem (nike|adidas|gucci|lv|dior|chanel|rolex)|dupe)\b/i;

export function findProhibited(text: string): string | null {
  return PROHIBITED.find(([, re]) => re.test(text))?.[0] ?? null;
}
export function findCounterfeit(text: string): string | null {
  return text.match(COUNTERFEIT)?.[0] ?? null;
}

const CLAIM_RULES: [string, RegExp][] = [
  ["fabricated personal experience", /\b((saya|aku|i|kami) (dah|sudah|telah|pernah|baru) (guna|pakai|cuba|beli|test|try|makan|minum)|lepas (saya|aku) (guna|pakai|cuba)|(saya|aku) (guna|pakai) (setiap hari|hari-hari)|pengalaman (saya|aku)|(kulit|rambut|badan) (saya|aku)|(my|our) experience|(i|we|i've|we've) (have |already )?(tried|used|bought|tested) (it|this|these|them)|after (using|trying) (it|this))\b/i],
  ["fabricated testimonial", /\b(testimoni|pelanggan (saya|kami) (kata|cakap)|ramai (dah|yang) (puas hati|berjaya)|kawan (saya|aku) (guna|pakai|cakap|kata)|(my|our) (customers?|friends?|buyers?) (say|said|love|swear)|testimonials?)\b/i],
  ["guaranteed result", /\b(dijamin|jaminan (berkesan|hasil)|confirm (berkesan|putih|kurus|hilang)|100 ?% (berkesan|selamat|berhasil|original)|pasti (berkesan|berhasil)|guaranteed?|100 ?% (effective|safe|works?))\b/i],
  ["medical claim", /\b(menyembuhkan|sembuh(kan)?|merawat|rawat (penyakit|jerawat|ekzema)|hilangkan (penyakit|kanser)|terbukti (secara )?(klinikal|saintifik)|disahkan doktor|anti-?kanser|turunkan berat badan|kurus dalam|cures?|heals?|treats? (acne|eczema|disease|illness)|clinically proven|scientifically proven|doctor[- ](approved|recommended)|lose weight)\b/i],
  ["unsupported superlative", /\b(paling murah|termurah|terbaik di (dunia|malaysia)|no\.? ?1 di|nombor (1|satu) di|paling (bagus|power|berkesan)|cheapest|best in (the world|malaysia)|number one in|no\.? ?1 in)\b/i],
  ["false urgency", /\b(stok (tinggal|hampir habis|nak habis)|tinggal \d+ (unit|je|sahaja)|hari ini sahaja|last day|promosi tamat (hari ini|malam ini)|today only|only \d+ (left|units?)|selling out|almost (gone|sold out)|(offer|sale) ends (today|tonight|soon))\b/i],
];

export interface ComplianceReport { passed: boolean; violations: string[] }

const numbersIn = (text: string) =>
  [...text.matchAll(/\d+(?:[.,]\d+)*/g)].map((m) => Number(m[0].replace(/,(?=\d{3}\b)/g, "").replace(",", "."))).filter(Number.isFinite);

/**
 * Checks a script against the claim rules, and checks every figure it mentions against the facts it was
 * given. `structuralNumbers` are figures that count items in the video itself ("Top 3") and are not claims.
 */
export function checkScript(text: string, facts: string[], structuralNumbers: number[] = []): ComplianceReport {
  const violations: string[] = [];
  for (const [label, re] of CLAIM_RULES) {
    const hit = text.match(re);
    if (hit) violations.push(`${label}: "${hit[0]}"`);
  }
  const known = new Set([...facts.flatMap(numbersIn), ...structuralNumbers]);
  for (const n of new Set(numbersIn(text))) {
    if (!known.has(n)) violations.push(`figure not found in verified facts: ${n}`);
  }
  const prohibited = findProhibited(text);
  if (prohibited) violations.push(`prohibited content: ${prohibited}`);
  return { passed: violations.length === 0, violations };
}

/** Jaccard similarity over word trigrams, 0..1. */
export function similarity(a: string, b: string): number {
  const grams = (s: string) => {
    const w = s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
    return new Set(w.slice(0, -2).map((_, i) => w.slice(i, i + 3).join(" ")));
  };
  const A = grams(a), B = grams(b);
  if (!A.size || !B.size) return 0;
  let shared = 0;
  for (const g of A) if (B.has(g)) shared++;
  return shared / (A.size + B.size - shared);
}

import Papa from "papaparse";

const norm = (h: string) => h.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Reads a CSV whose column names vary by exporter. `aliases` maps our field to the headers we accept. */
export function readCsv<K extends string>(text: string, aliases: Record<K, string[]>): { rows: Record<K, string | null>[]; unknown: string[]; matched: K[] } {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ""), { header: true, skipEmptyLines: "greedy", transformHeader: norm });
  const headers = parsed.meta.fields ?? [];
  const map = {} as Record<K, string | undefined>;
  const keys = Object.keys(aliases) as K[];
  for (const k of keys) map[k] = [k.replace(/_/g, " "), ...aliases[k]].map(norm).find((h) => headers.includes(h));
  const used = new Set(Object.values(map));
  return {
    rows: parsed.data.map((r) => {
      const out = {} as Record<K, string | null>;
      for (const k of keys) out[k] = (map[k] && r[map[k]!]?.trim()) || null;
      return out;
    }),
    unknown: headers.filter((h) => h && !used.has(h)),
    matched: keys.filter((k) => map[k]),
  };
}

/** Parses "RM1,234.50", "12.5%", "3.4K", "1.2M". Returns null (never 0) for anything unreadable or ambiguous. */
export function parseNumber(raw: string | null): number | null {
  if (!raw) return null;
  // Ranges such as "RM10 - RM20" have no single true value.
  if (/\d\s*[-–~]\s*(rm)?\s*\d/i.test(raw)) return null;
  const m = raw.replace(/,/g, "").trim().match(/^(?:rm|myr)?\s*(-?\d+(?:\.\d+)?)\s*(k|m|rb|ribu|juta)?\s*(?:%|\+|myr)?$/i);
  if (!m) return null;
  const mult = { k: 1e3, rb: 1e3, ribu: 1e3, m: 1e6, juta: 1e6 }[m[2]?.toLowerCase() ?? ""] ?? 1;
  return Number(m[1]) * mult;
}
export function parseCount(raw: string | null): number | null {
  const n = parseNumber(raw);
  return n === null || n < 0 ? null : Math.round(n);
}

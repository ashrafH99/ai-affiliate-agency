import { z } from "zod";
import { db, json, tx } from "./db";
import { sha256 } from "./crypto";
import { parseCount, parseNumber, readCsv } from "./csv";

const count = z.number().int().min(0).nullable().default(null);
export const ProductObservation = z.object({
  external_id: z.string().min(1).max(200),
  name: z.string().trim().min(3).max(300),
  category: z.string().max(120).nullable().default(null),
  shop_name: z.string().max(200).nullable().default(null),
  product_url: z.url({ protocol: /^https?$/ }).nullable().default(null),
  image_url: z.url({ protocol: /^https$/ }).nullable().default(null),
  price_myr: z.number().positive().max(100_000).nullable().default(null),
  commission_rate: z.number().min(0).max(100).nullable().default(null),
  units_sold_7d: count, units_sold_30d: count, units_sold_total: count,
  growth_pct_7d: z.number().nullable().default(null),
  creator_count: count, video_count: count,
  rating: z.number().min(0).max(5).nullable().default(null),
  review_count: count,
  facts: z.array(z.string().trim().min(3).max(300)).max(20).default([]),
  evidence: z.array(z.object({ url: z.string(), note: z.string() })).default([]),
  source_url: z.string().nullable().default(null),
});
export type ProductObservation = z.infer<typeof ProductObservation>;

/**
 * Records one observation. New values replace old ones; a source that is silent on a field never
 * erases what another source established. Facts accumulate with their origin.
 */
export async function recordProduct(source: string, o: ProductObservation): Promise<{ id: string; created: boolean }> {
  return tx(async (sql) => {
    const [row] = await sql<{ id: string; created: boolean; verified_facts: { text: string }[] }[]>`
      insert into products (source, external_id, name, category, shop_name, product_url, image_url, price_myr, commission_rate)
      values (${source}, ${o.external_id}, ${o.name}, ${o.category}, ${o.shop_name}, ${o.product_url}, ${o.image_url}, ${o.price_myr}, ${o.commission_rate})
      on conflict (source, external_id) do update set
        name = excluded.name,
        category = coalesce(excluded.category, products.category),
        shop_name = coalesce(excluded.shop_name, products.shop_name),
        product_url = coalesce(excluded.product_url, products.product_url),
        image_url = coalesce(excluded.image_url, products.image_url),
        price_myr = coalesce(excluded.price_myr, products.price_myr),
        commission_rate = coalesce(excluded.commission_rate, products.commission_rate),
        last_researched_at = now()
      returning id, (xmax = 0) as created, verified_facts`;
    const id = row!.id;
    const known = new Set(row!.verified_facts.map((f) => f.text.toLowerCase()));
    const added = o.facts.filter((f) => !known.has(f.toLowerCase()))
      .map((text) => ({ text, source: o.source_url ?? source, recorded_at: new Date().toISOString() }));
    if (added.length) await sql`update products set verified_facts = verified_facts || ${json(added)} where id = ${id}`;

    await sql`insert into product_research (product_id, source, source_url, units_sold_7d, units_sold_30d, units_sold_total,
        growth_pct_7d, creator_count, video_count, rating, review_count, price_myr, commission_rate, evidence)
      values (${id}, ${source}, ${o.source_url ?? o.product_url}, ${o.units_sold_7d}, ${o.units_sold_30d}, ${o.units_sold_total},
        ${o.growth_pct_7d}, ${o.creator_count}, ${o.video_count}, ${o.rating}, ${o.review_count}, ${o.price_myr}, ${o.commission_rate}, ${json(o.evidence)})`;

    return { id, created: row!.created };
  });
}

const PRODUCT_ALIASES: Record<
  "external_id" | "name" | "category" | "shop_name" | "product_url" | "image_url" | "price_myr" | "commission_rate" | "units_sold_7d" |
  "units_sold_30d" | "units_sold_total" | "growth_pct_7d" | "creator_count" | "video_count" | "rating" | "review_count" | "facts", string[]> = {
  external_id: ["product id", "id", "item id", "sku id"],
  name: ["product name", "product", "title", "product title", "nama produk"],
  category: ["product category", "category name", "kategori"],
  shop_name: ["shop", "store", "seller", "nama kedai"],
  product_url: ["url", "link", "tiktok url", "product link", "tiktokurl"],
  image_url: ["image", "product image", "cover", "gambar"],
  price_myr: ["price", "price rm", "sale price", "avg unit price rm", "harga"],
  commission_rate: ["commission", "commission rate %", "commission %", "komisen"],
  units_sold_7d: ["sales 7d", "sold 7d", "7 day sales", "items sold 7d", "item sold last 7 days"],
  units_sold_30d: ["sales 30d", "sold 30d", "30 day sales", "monthly sales", "items sold 30d", "item sold last 30 days"],
  units_sold_total: ["total sales", "total sold", "sold", "items sold", "item sold", "units sold"],
  growth_pct_7d: ["growth", "growth %", "sales growth", "growth rate", "revenue growth rate"],
  creator_count: ["creators", "creator number", "affiliates", "number of creators", "influencers"],
  video_count: ["videos", "video number", "number of videos"],
  rating: ["product rating", "stars"],
  review_count: ["reviews", "review number", "number of reviews"],
  facts: ["selling points", "description facts", "verified facts", "features"],
};

export interface ImportResult { imported: number; created: number; skipped: { row: number; reason: string }[]; unknownColumns: string[] }

/** Imports a product export from the affiliate marketplace or a licensed data tool. */
export async function importProductsCsv(source: string, text: string, sourceUrl: string | null = null): Promise<ImportResult> {
  const { rows, unknown, matched } = readCsv(text, PRODUCT_ALIASES);
  if (!matched.includes("name")) throw new Error("This file has no product name column. Expected a header such as \"name\" or \"Product Name\".");
  const result: ImportResult = { imported: 0, created: 0, skipped: [], unknownColumns: unknown };
  // Some exports write 12% as 0.12. That is decided for the whole column: a lone "0.8" beside "12" is really 0.8%.
  const rates = rows.map((r) => r.commission_rate).filter((v) => v !== null);
  const fractions = rates.length > 0 && rates.every((v) => !v.includes("%") && (parseNumber(v) ?? 1) < 1);
  for (const [i, r] of rows.entries()) {
    const url = r.product_url && /^https?:\/\//.test(r.product_url) ? r.product_url : null;
    const rate = parseNumber(r.commission_rate);
    const parsed = ProductObservation.safeParse({
      external_id: r.external_id ?? url?.match(/\/(\d{12,})/)?.[1] ?? sha256(`${r.name}|${r.shop_name ?? ""}`.toLowerCase()).slice(0, 24),
      name: r.name ?? "", category: r.category, shop_name: r.shop_name, product_url: url, 
      image_url: r.image_url?.startsWith("https://") ? r.image_url : null,
      price_myr: parseNumber(r.price_myr),
      commission_rate: rate !== null && fractions ? Math.round(rate * 100_000) / 1000 : rate,
      units_sold_7d: parseCount(r.units_sold_7d), units_sold_30d: parseCount(r.units_sold_30d), units_sold_total: parseCount(r.units_sold_total),
      growth_pct_7d: parseNumber(r.growth_pct_7d), creator_count: parseCount(r.creator_count), video_count: parseCount(r.video_count),
      rating: parseNumber(r.rating), review_count: parseCount(r.review_count),
      facts: r.facts?.split(/[|;\n]/).map((f) => f.trim()).filter((f) => f.length >= 3) ?? [],
      source_url: sourceUrl,
    });
    if (!parsed.success) {
      result.skipped.push({ row: i + 2, reason: parsed.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") });
      continue;
    }
    const { created } = await recordProduct(source, parsed.data);
    result.imported++;
    if (created) result.created++;
  }
  return result;
}

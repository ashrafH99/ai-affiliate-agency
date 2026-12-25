import { z } from "zod";
import { logActivity, notifyOwner } from "../activity";
import { claudeWebResearch } from "../ai/claude";
import { generate } from "../ai/provider";
import { ROLE } from "../ai/prompts";
import type { CostScope } from "../costs";
import { findCounterfeit, findProhibited } from "../compliance";
import { sha256 } from "../crypto";
import { db, json, tx } from "../db";
import { env } from "../env";
import { MissingIntegrationError, PermanentError } from "../errors";
import { importProductsCsv, ProductObservation, recordProduct } from "../products";
import { readyProviders, RESEARCH_MISSING } from "../providers";
import { scoreProduct, screenProduct } from "../scoring";
import { getSettings } from "../settings";
import { fetchPublic } from "../urls";
import type { Task } from "../queue";
import { describeProduct, loadProducts, type ProductAnalysis } from "./context";

const num = (d: string) => z.number().nullable().describe(`${d}. null when the notes do not state it`);
const Extracted = z.object({
  products: z.array(z.object({
    name: z.string(), category: z.string().nullable(), shop_name: z.string().nullable(),
    product_url: z.string().nullable().describe("TikTok Shop listing if known, otherwise the marketplace listing"),
    image_url: z.string().nullable(),
    price_myr: num("Selling price in ringgit"), commission_rate: num("Affiliate commission in percent"),
    units_sold_7d: num("Units sold in the last 7 days"), units_sold_30d: num("Units sold in the last 30 days"), units_sold_total: num("Lifetime units sold"),
    rating: num("Buyer rating out of 5"), review_count: num("Number of reviews"),
    facts: z.array(z.string()).describe("2-6 short, checkable product facts in Bahasa Melayu, taken from the notes: size, material, function, what is included. No opinions"),
    source_url: z.string().describe("The page that supports this product, copied exactly from the source list"),
    evidence_note: z.string().describe("What that page says, in one sentence"),
  })),
});

/** True when the figure is written somewhere in the notes. A figure that is not there was not found, whatever the model says. */
export function statedInNotes(value: number | null, notes: string): number | null {
  if (value === null) return null;
  const flat = notes.replace(/(\d),(?=\d{3})/g, "$1");
  const found = [...flat.matchAll(/(\d+(?:\.\d+)?)\s*(k|m|ribu|juta)?\b/gi)].some((m) => {
    const mult = { k: 1e3, ribu: 1e3, m: 1e6, juta: 1e6 }[m[2]?.toLowerCase() ?? ""] ?? 1;
    return Math.abs(Number(m[1]) * mult - value) < 0.005 * Math.max(1, value) || Number(m[1]) === value;
  });
  return found ? value : null;
}

export async function webResearch(brief: string, scope: CostScope, updateProductId?: string): Promise<{ ids: string[]; notes: string; dropped: number }> {
  if (!(await readyProviders()).has("claude")) throw new MissingIntegrationError(RESEARCH_MISSING);
  const found = await claudeWebResearch({
    system: ROLE.researcher, maxSearches: 8, scope,
    prompt: `${brief}\n\nFor each product note: exact name, category, shop, listing address, image address, price in RM, affiliate commission, units sold, rating and number of reviews, and 2-6 concrete product facts. Write "not stated" for anything a page does not say. After each product give the address of the page that supports it.`,
  });
  if (!found.sources.length) return { ids: [], notes: found.text, dropped: 0 };
  const { data } = await generate({
    employee: "researcher", operation: "extract_products", system: ROLE.researcher, schema: Extracted, effort: "low", scope,
    prompt: `Turn these research notes into records. Use only what the notes state.\n\nSOURCES RETURNED BY THE SEARCH:\n${found.sources.map((s) => `${s.url} (${s.title})`).join("\n")}\n\nNOTES:\n${found.text}`,
  });
  const real = new Set(found.sources.map((s) => s.url)), ids: string[] = [];
  let dropped = 0;
  for (const p of data.products) {
    // A source the search never returned is not evidence.
    if (!real.has(p.source_url)) { dropped++; continue; }
    const int = (v: number | null) => { const s = statedInNotes(v, found.text); return s === null ? null : Math.round(s); };
    const o = ProductObservation.safeParse({
      ...p, external_id: sha256(p.name.toLowerCase().replace(/\W+/g, " ").trim()).slice(0, 24),
      product_url: p.product_url && real.has(p.product_url) ? p.product_url : p.source_url,
      image_url: p.image_url?.startsWith("https://") ? p.image_url : null,
      price_myr: statedInNotes(p.price_myr, found.text), commission_rate: statedInNotes(p.commission_rate, found.text),
      units_sold_7d: int(p.units_sold_7d), units_sold_30d: int(p.units_sold_30d), units_sold_total: int(p.units_sold_total),
      rating: statedInNotes(p.rating, found.text), review_count: int(p.review_count),
      evidence: [{ url: p.source_url, note: p.evidence_note }],
    });
    if (!o.success) { dropped++; continue; }
    if (updateProductId) {
      const [t] = await db()<{ source: string; external_id: string; product_url: string | null }[]>`select source, external_id, product_url from products where id = ${updateProductId}`;
      if (!t) throw new PermanentError("That product no longer exists.");
      ids.push((await recordProduct(t.source, { ...o.data, external_id: t.external_id, product_url: t.product_url })).id);
      break;
    }
    ids.push((await recordProduct("web_research", o.data)).id);
  }
  return { ids, notes: found.text, dropped };
}

export async function researchBatch(t: Task) {
  const { focus, count } = t.payload as { focus: string; count: number };
  const known = await db()<{ name: string }[]>`select name from products order by last_researched_at desc limit 60`;
  const r = await webResearch(`Find ${count} physical products that are selling well or trending with TikTok Shop buyers in Malaysia right now, in: ${focus}. Prefer items priced RM10 to RM150 that are easy to show in a short video.${known.length ? `\nAlready on file, so find others: ${known.map((k) => k.name).join("; ")}` : ""}`, { taskId: t.id });
  await evaluate();
  await logActivity("researcher", r.ids.length ? "success" : "warning", `Recorded ${r.ids.length} products for "${focus}"${r.dropped ? `; left out ${r.dropped} without a real source` : ""}`, t.id);
  return { products: r.ids.length, dropped: r.dropped };
}

export async function researchLink(t: Task) {
  const id = String(t.payload.productId);
  const [p] = await db()<{ product_url: string; name: string }[]>`select product_url, name from products where id = ${id}`;
  if (!p) throw new PermanentError("That product no longer exists.");
  const r = await webResearch(`Research this one product supplied by the CEO: ${p.name}, ${p.product_url}. Open the page if you can, then look for other pages about the same product.`, { taskId: t.id }, id);
  await evaluate();
  if (!r.ids.length) await notifyOwner({ level: "warning", title: `Nothing found for ${p.name}`, body: "The page may block automated reading. Add the price and facts yourself on the product page.", link: `/research/${id}`, dedupeKey: `link:${id}` });
  return { updated: r.ids.length };
}

export async function researchFeed(t: Task) {
  const url = env("PRODUCT_FEED_URL");
  if (!url) throw new MissingIntegrationError("product feed. Set PRODUCT_FEED_URL");
  const { body } = await fetchPublic(url, 10e6);
  const r = await importProductsCsv("feed", body.toString("utf8"), null);
  await evaluate();
  await logActivity("researcher", "success", `Read ${r.imported} products from the feed (${r.created} new, ${r.skipped.length} skipped)`, t.id);
  return { imported: r.imported, created: r.created, skipped: r.skipped.length };
}

/** Scores every active product, then rebuilds the shortlist and the recommendations. The CEO's own picks always stay. */
export async function evaluate(): Promise<{ scored: number; shortlisted: number; recommended: number }> {
  const s = await getSettings();
  const products = await db()<{ id: string; name: string; category: string | null; ceo_decision: string | null; stage: string }[]>`select id, name, category, ceo_decision, stage from products where stage <> 'archived'`;
  const rows = new Map((await loadProducts({ limit: 5000 })).map((r) => [r.id, r]));
  const previous = new Map((await db()<{ product_id: string; units: number }[]>`
    select distinct on (product_id) product_id, units_sold_30d as units from product_research
    where units_sold_30d is not null and captured_at < now() - interval '6 days' order by product_id, captured_at desc`).map((r) => [r.product_id, r.units]));
  const ranked: { id: string; total: number }[] = [], verdicts: { id: string; rejected: boolean; reasons: string[] }[] = [];
  for (const p of products) {
    const r = rows.get(p.id);
    if (!r) continue;
    const score = scoreProduct({ ...r, previous_units_sold_30d: previous.get(p.id) ?? null, verified_fact_count: r.facts.length, has_authorized_media: r.has_media }, s.score_weights);
    const text = [r.name, r.category, r.shop_name, ...r.facts].join(" ");
    const v = screenProduct({ prohibited: findProhibited(text), counterfeit: findCounterfeit(text), facts: r.facts.length, rating: r.rating, reviews: r.review_count, total: score.total, minScore: s.min_product_score });
    await db()`insert into product_scores (product_id, total, evidence_coverage, breakdown)
      select ${p.id}, ${score.total}, ${score.evidenceCoverage}, ${json(score.breakdown)}
      where not exists (select 1 from (select total, breakdown from product_scores where product_id = ${p.id} order by created_at desc limit 1) x where x.total = ${score.total} and x.breakdown = ${json(score.breakdown)})`;
    // A CEO pick can overrule the ranking, but not the ban on prohibited goods or the need for facts to talk about.
    const picked = p.ceo_decision === "picked" && !v.rejected && r.facts.length >= 2;
    const usable = p.ceo_decision !== "dropped" && (picked || v.reasons.length === 0);
    if (usable) ranked.push({ id: p.id, total: score.total + (picked ? 1000 : 0) });
    const reasons = p.ceo_decision === "dropped" ? ["You dropped this product"] : v.reasons;
    verdicts.push({ id: p.id, rejected: v.rejected || p.ceo_decision === "dropped", reasons });
  }
  ranked.sort((a, b) => b.total - a.total);
  const short = ranked.slice(0, s.shortlist_size).map((r) => r.id), rec = ranked.slice(0, Math.min(s.recommend_size, s.shortlist_size)).map((r) => r.id);
  await tx(async (sql) => {
    await sql`select pg_advisory_xact_lock(hashtext('evaluate_products'))`;
    for (const v of verdicts) {
      const stage = rec.includes(v.id) ? "recommended" : short.includes(v.id) ? "shortlisted" : v.rejected ? "rejected" : "researched";
      await sql`update products set stage = ${stage}, stage_reasons = ${v.reasons} where id = ${v.id} and (stage, stage_reasons) is distinct from (${stage}::text, ${v.reasons}::text[])`;
    }
  });
  return { scored: products.length, shortlisted: short.length, recommended: rec.length };
}

const Analysis = z.object({
  target_audience: z.string(), advantages: z.array(z.string()).describe("From the recorded facts only"), objections: z.array(z.string()).describe("Doubts a buyer may raise"),
  competitor_view: z.string().describe("What the recorded competition data shows; say NOT AVAILABLE if there is none"),
  content_opportunities: z.array(z.string()), why_promote: z.string().describe("Two sentences on whether and why this is worth promoting, citing recorded figures"),
  confidence: z.enum(["low", "medium", "high"]).describe("Based on how much recorded data exists"),
});

export async function analyseShortlist(t: Task) {
  const due = await db()<{ id: string }[]>`select id from products where stage in ('shortlisted', 'recommended') and (analysed_at is null or analysed_at < now() - interval '14 days')`;
  for (const p of await loadProducts({ ids: due.map((d) => d.id) })) {
    const { data } = await generate({ employee: "analyst", operation: "analyse_product", system: ROLE.analyst, schema: Analysis, scope: { taskId: t.id }, prompt: `Assess this product for a short-video affiliate campaign in Malaysia. Write in English.\n\n${describeProduct({ ...p, analysis: null })}` });
    await db()`update products set analysis = ${json(data satisfies ProductAnalysis)}, analysed_at = now() where id = ${p.id}`;
  }
  await logActivity("analyst", "success", `Analysed ${due.length} shortlisted products`, t.id);
  return { analysed: due.length };
}

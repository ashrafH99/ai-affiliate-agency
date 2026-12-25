import { DIMENSIONS, type Dimension, type ScoreWeights } from "./settings";

export interface ScoreInput {
  price_myr: number | null;
  commission_rate: number | null;
  units_sold_7d: number | null;
  units_sold_30d: number | null;
  units_sold_total: number | null;
  growth_pct_7d: number | null;
  /** Units sold in the 30 days before the previous observation, used when the source has no growth figure. */
  previous_units_sold_30d: number | null;
  creator_count: number | null;
  video_count: number | null;
  rating: number | null;
  review_count: number | null;
  verified_fact_count: number;
  has_authorized_media: boolean;
}

export interface DimensionScore { score: number | null; weight: number; points: number; why: string }
export interface ScoreResult { total: number; evidenceCoverage: number; breakdown: Record<Dimension, DimensionScore> }

const clamp = (n: number) => Math.min(100, Math.max(0, n));
const round = (n: number) => Math.round(n * 100) / 100;

/** 0 at zero units, 100 at `full` units, logarithmic between. */
const logScale = (n: number, full: number) => clamp((Math.log10(n + 1) / Math.log10(full + 1)) * 100);

function demand(p: ScoreInput): number | null {
  const monthly = p.units_sold_30d ?? (p.units_sold_7d !== null ? p.units_sold_7d * 4.3 : null);
  if (monthly !== null) return logScale(monthly, 10_000);
  // Lifetime sales prove some demand but not current demand, so they are capped.
  return p.units_sold_total !== null ? Math.min(60, logScale(p.units_sold_total, 100_000)) : null;
}

function momentum(p: ScoreInput): number | null {
  let growth = p.growth_pct_7d;
  if (growth === null && p.units_sold_7d !== null && p.units_sold_30d !== null && p.units_sold_30d > p.units_sold_7d) {
    // Compare this week's daily pace with the pace over the rest of the month.
    const before = (p.units_sold_30d - p.units_sold_7d) / 23;
    growth = ((p.units_sold_7d / 7 - before) / before) * 100;
  }
  if (growth === null && p.units_sold_30d !== null && p.previous_units_sold_30d) {
    growth = ((p.units_sold_30d - p.previous_units_sold_30d) / p.previous_units_sold_30d) * 100;
  }
  if (growth === null) return null;
  // Flat = 40, +100% = 100, -50% = 0.
  return clamp(growth >= 0 ? 40 + growth * 0.6 : 40 + growth * 0.8);
}

function commission(p: ScoreInput): number | null {
  if (p.commission_rate === null) return null;
  const rate = clamp((p.commission_rate / 20) * 100);
  if (p.price_myr === null) return rate;
  const ringgitPerSale = clamp(((p.price_myr * p.commission_rate) / 100 / 10) * 100);
  return rate * 0.5 + ringgitPerSale * 0.5;
}

/** Higher is better, i.e. fewer rivals. */
function competition(p: ScoreInput): number | null {
  const rivals = p.creator_count ?? p.video_count;
  return rivals === null ? null : clamp(100 - logScale(rivals, 5_000));
}

function content(p: ScoreInput): number {
  const facts = Math.min(p.verified_fact_count, 4) * 12.5;
  const media = p.has_authorized_media ? 30 : 0;
  const trust = p.rating !== null && (p.review_count ?? 0) >= 10 ? clamp((p.rating - 3) * 50) * 0.2 : 0;
  return facts + media + trust;
}

/** RM15-RM80 is the impulse-buy band; the score falls away on either side. */
function pricing(p: ScoreInput): number | null {
  const x = p.price_myr;
  if (x === null) return null;
  if (x < 15) return clamp(40 + x * 4);
  if (x <= 80) return 100;
  return clamp(100 - (x - 80) * 0.35);
}

const n = (v: number) => v.toLocaleString("en-MY", { maximumFractionDigits: 1 });
const NA = "NOT AVAILABLE from any source, so it earns no points";

function explain(p: ScoreInput, k: Dimension): string {
  switch (k) {
    case "demand":
      if (p.units_sold_30d !== null) return `${n(p.units_sold_30d)} units sold in 30 days (10,000 or more scores 100)`;
      if (p.units_sold_7d !== null) return `${n(p.units_sold_7d)} units sold in 7 days, scaled to a month`;
      return p.units_sold_total !== null ? `Only lifetime sales are known (${n(p.units_sold_total)}), so this is capped at 60` : NA;
    case "momentum":
      if (p.growth_pct_7d !== null) return `Source reports ${n(p.growth_pct_7d)}% growth over 7 days (flat scores 40, doubling scores 100)`;
      return momentum(p) === null ? NA : "Calculated from recorded sales at two points in time";
    case "commission":
      if (p.commission_rate === null) return NA;
      return p.price_myr === null ? `${n(p.commission_rate)}% rate; the price is unknown` : `${n(p.commission_rate)}% rate, about RM${((p.price_myr * p.commission_rate) / 100).toFixed(2)} a sale (20% and RM10 score 100)`;
    case "competition":
      if (p.creator_count !== null) return `${n(p.creator_count)} creators already promote it (fewer is better)`;
      return p.video_count !== null ? `${n(p.video_count)} videos already feature it (fewer is better)` : NA;
    case "content":
      return `${p.verified_fact_count} recorded facts, ${p.has_authorized_media ? "authorised product media" : "no authorised product media yet"}`;
    case "pricing":
      return p.price_myr === null ? NA : `RM${p.price_myr.toFixed(2)} (RM15 to RM80 is the impulse-buy range and scores 100)`;
  }
}

/** Missing evidence earns nothing, so an unknown can never outrank a known. */
export function scoreProduct(p: ScoreInput, w: ScoreWeights): ScoreResult {
  const values: Record<Dimension, number | null> = { demand: demand(p), momentum: momentum(p), commission: commission(p), competition: competition(p), content: content(p), pricing: pricing(p) };
  const weightSum = DIMENSIONS.reduce((a, k) => a + w[k], 0);
  let total = 0, covered = 0;
  const breakdown = {} as ScoreResult["breakdown"];
  for (const k of DIMENSIONS) {
    const v = values[k], weight = round((w[k] / weightSum) * 100), points = v === null ? 0 : (v * weight) / 100;
    total += points;
    if (v !== null) covered += weight;
    breakdown[k] = { score: v === null ? null : round(v), weight, points: round(points), why: explain(p, k) };
  }
  return { total: round(Math.min(100, total)), evidenceCoverage: Math.round(covered * 10) / 1000, breakdown };
}

/** Reasons a product may not be shortlisted, however high it scores. */
export function screenProduct(p: { prohibited: string | null; counterfeit: string | null; facts: number; rating: number | null; reviews: number | null; total: number; minScore: number }) {
  const hard: string[] = [], soft: string[] = [];
  if (p.prohibited) hard.push(`Prohibited category: ${p.prohibited}`);
  if (p.counterfeit) hard.push(`Possible counterfeit: the listing says "${p.counterfeit}"`);
  if (p.facts < 2) soft.push("Needs at least 2 recorded product facts");
  if (p.rating !== null && (p.reviews ?? 0) >= 10 && p.rating < 3.8) soft.push(`Low buyer rating (${p.rating})`);
  if (p.total < p.minScore) soft.push(`Score is below your minimum of ${p.minScore}`);
  return { rejected: hard.length > 0, reasons: [...hard, ...soft] };
}

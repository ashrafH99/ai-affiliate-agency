import { db } from "../db";
import { FORMAT_LABEL, HOOK_LABEL, label } from "../labels";
import type { ProductBrief } from "../ai/script";
import { monthlyApiSpend } from "../costs";
import { productionBlockers } from "../providers";
import { getSettings } from "../settings";

const na = (v: unknown, unit = "") => (v === null || v === undefined || v === "" ? "NOT AVAILABLE" : `${v}${unit}`);

export interface ProductRow extends ProductBrief {
  source: string; shop_name: string | null; product_url: string | null; image_url: string | null; commission_rate: number | null; stage: string;
  units_sold_7d: number | null; units_sold_30d: number | null; growth_pct_7d: number | null; creator_count: number | null; video_count: number | null;
  total: number | null; analysis: ProductAnalysis | null; ceo_decision: string | null; has_media: boolean;
}
export interface ProductAnalysis { target_audience: string; advantages: string[]; objections: string[]; competitor_view: string; content_opportunities: string[]; why_promote: string; confidence: string }

/** Products joined with the newest known value for each research field and their latest score. */
export async function loadProducts(where: { ids?: string[]; stages?: string[]; limit?: number }): Promise<ProductRow[]> {
  return db()<ProductRow[]>`
    select p.id, p.name, p.category, p.source, p.shop_name, p.product_url, p.image_url, p.price_myr, p.commission_rate, p.stage, p.analysis, p.ceo_decision,
      array(select f->>'text' from jsonb_array_elements(p.verified_facts) f) as facts,
      r.*, s.total, exists (select 1 from media_assets m where m.product_id = p.id and m.kind in ('product_image','product_video')) as has_media
    from products p
    left join lateral (select
        (array_agg(units_sold_7d order by captured_at desc) filter (where units_sold_7d is not null))[1] as units_sold_7d,
        (array_agg(units_sold_30d order by captured_at desc) filter (where units_sold_30d is not null))[1] as units_sold_30d,
        (array_agg(units_sold_total order by captured_at desc) filter (where units_sold_total is not null))[1] as units_sold_total,
        (array_agg(growth_pct_7d order by captured_at desc) filter (where growth_pct_7d is not null))[1] as growth_pct_7d,
        (array_agg(creator_count order by captured_at desc) filter (where creator_count is not null))[1] as creator_count,
        (array_agg(video_count order by captured_at desc) filter (where video_count is not null))[1] as video_count,
        (array_agg(rating order by captured_at desc) filter (where rating is not null))[1] as rating,
        (array_agg(review_count order by captured_at desc) filter (where review_count is not null))[1] as review_count
      from product_research where product_id = p.id and captured_at > now() - interval '45 days') r on true
    left join lateral (select total from product_scores where product_id = p.id order by created_at desc limit 1) s on true
    where ${where.ids ? db()`p.id = any(${where.ids}::uuid[])` : db()`true`} and ${where.stages ? db()`p.stage = any(${where.stages}::text[])` : db()`true`}
    order by (p.stage = 'rejected'), (p.ceo_decision = 'picked') desc nulls last, s.total desc nulls last, p.name limit ${where.limit ?? 500}`;
}

export function describeProduct(p: ProductRow): string {
  return [
    `Product ${p.id}: ${p.name}`,
    `  category ${na(p.category)}; price ${p.price_myr === null ? "NOT AVAILABLE" : `RM${p.price_myr.toFixed(2)}`}; commission ${na(p.commission_rate, "%")}; stage ${p.stage}; score ${na(p.total)}`,
    `  sold 7d ${na(p.units_sold_7d)}, 30d ${na(p.units_sold_30d)}, lifetime ${na(p.units_sold_total)}; 7-day growth ${na(p.growth_pct_7d, "%")}; creators promoting ${na(p.creator_count)}; rating ${na(p.rating)} from ${na(p.review_count)} reviews`,
    `  recorded facts: ${p.facts.join("; ") || "none"}`,
    `  authorised product photos or clips: ${p.has_media ? "yes" : "none"}`,
    ...(p.analysis ? [`  analyst estimate: ${p.analysis.why_promote} Audience: ${p.analysis.target_audience}`] : []),
  ].join("\n");
}

/** The latest lessons, in words the creative team can use. */
export async function learnings(): Promise<string> {
  const [r] = await db()<{ narrative: string; recommendations: string[] }[]>`select narrative, recommendations from performance_reports where kind = 'learning' order by period_start desc limit 1`;
  return r ? `${r.narrative}\n${r.recommendations.map((x) => `- ${x}`).join("\n")}` : "No results have been recorded yet.";
}

/** Shared facts every employee sees in a meeting. */
export async function companyContext(focus: { productId?: string | null; videoId?: string | null } = {}): Promise<string> {
  const s = await getSettings(), spend = await monthlyApiSpend();
  const top = await loadProducts({ stages: ["recommended", "shortlisted", "researched"], limit: 15 });
  if (focus.productId && !top.some((p) => p.id === focus.productId)) top.unshift(...(await loadProducts({ ids: [focus.productId] })));
  const videos = await db()<{ id: string; title: string; format: string; hook_style: string; production_status: string; approval_status: string | null; name: string; views: number | null; orders: number | null }[]>`
    select v.id, v.title, v.format, v.hook_style, v.production_status, v.approval_status, p.name, x.views, x.orders from videos v join products p on p.id = v.product_id
    left join lateral (select views, orders from video_performance where video_id = v.id order by recorded_on desc limit 1) x on true
    where v.production_status <> 'cancelled' order by v.created_at desc limit 12`;
  const parts = [
    `COMPANY: ${s.weekly_video_target} videos a week. Research focus: ${s.research_focus}. AI budget left this month: RM${spend.remaining.toFixed(2)} of RM${spend.limit.toFixed(2)}.`,
    `BLOCKERS: ${(await productionBlockers()).join(" | ") || "none"}`,
    `PRODUCTS ON FILE (highest score first):\n${top.map(describeProduct).join("\n") || "none yet"}`,
    `RECENT VIDEOS:\n${videos.map((v) => `Video ${v.id}: "${v.title}" for ${v.name}; ${label(FORMAT_LABEL, v.format)}, ${label(HOOK_LABEL, v.hook_style)} hook; ${v.production_status}${v.approval_status ? `, ${v.approval_status}` : ""}; views ${na(v.views)}, orders ${na(v.orders)}`).join("\n") || "none yet"}`,
    `LESSONS FROM RESULTS:\n${await learnings()}`,
  ];
  if (focus.videoId) {
    const [x] = await db()<{ hooks: string[]; full_text: string; captions: string[]; audience: string; angle: string | null; storyline: string | null }[]>`
      select sc.hooks, sc.full_text, sc.captions, sc.audience, c.angle, c.storyline from video_scripts sc join videos v on v.id = sc.video_id left join content_concepts c on c.id = v.concept_id
      where sc.video_id = ${focus.videoId} order by sc.version desc limit 1`;
    if (x) parts.push(`VIDEO UNDER DISCUSSION (${focus.videoId}):\nAngle: ${na(x.angle)}\nStoryline: ${na(x.storyline)}\nAudience: ${x.audience}\nHooks: ${x.hooks.join(" / ")}\nNarration: ${x.full_text}`);
  }
  return parts.join("\n\n");
}

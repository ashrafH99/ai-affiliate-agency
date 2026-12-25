/** Pure calculations over the results the CEO enters. */
export interface VideoResult {
  id: string; title: string; product: string; product_id: string; format: string; hook_style: string; hook: string | null; posted_at: Date | null;
  views: number | null; likes: number | null; comments: number | null; shares: number | null; product_clicks: number | null; orders: number | null;
  estimated_commission_myr: number | null; confirmed_commission_myr: number | null; cost_myr: number;
}
const ratio = (a: number | null, b: number | null) => (a === null || !b ? null : a / b);
export const engagementRate = (v: Pick<VideoResult, "views" | "likes" | "comments" | "shares">) =>
  v.likes === null && v.comments === null && v.shares === null ? null : ratio((v.likes ?? 0) + (v.comments ?? 0) + (v.shares ?? 0), v.views);
export const clickRate = (v: Pick<VideoResult, "views" | "product_clicks">) => ratio(v.product_clicks, v.views);
export const conversionRate = (v: Pick<VideoResult, "product_clicks" | "orders">) => ratio(v.orders, v.product_clicks);
/** Confirmed money when it is known, otherwise the estimate. */
export const commission = (v: Pick<VideoResult, "estimated_commission_myr" | "confirmed_commission_myr">) => v.confirmed_commission_myr ?? v.estimated_commission_myr;

export const MIN_SAMPLE = 3;
export interface GroupStats { key: string; videos: number; avgViews: number | null; engagement: number | null; clickRate: number | null; conversion: number | null; commissionPerVideo: number | null; enough: boolean }

/** Rates are pooled (total clicks over total views), so one tiny video cannot swing a group. */
export function groupStats(rows: VideoResult[], key: (r: VideoResult) => string): GroupStats[] {
  const groups = Map.groupBy(rows, key);
  const pooled = (g: VideoResult[], top: (v: VideoResult) => number | null, bottom: (v: VideoResult) => number | null) => {
    const both = g.filter((v) => top(v) !== null && bottom(v));
    return both.length ? both.reduce((a, v) => a + top(v)!, 0) / both.reduce((a, v) => a + bottom(v)!, 0) : null;
  };
  const mean = (g: VideoResult[], f: (v: VideoResult) => number | null) => { const k = g.map(f).filter((x) => x !== null); return k.length ? k.reduce((a, b) => a + b, 0) / k.length : null; };
  return [...groups].map(([k, g]) => ({
    key: k, videos: g.length, avgViews: mean(g, (v) => v.views),
    engagement: pooled(g, (v) => (engagementRate(v) === null ? null : (v.likes ?? 0) + (v.comments ?? 0) + (v.shares ?? 0)), (v) => v.views),
    clickRate: pooled(g, (v) => v.product_clicks, (v) => v.views), conversion: pooled(g, (v) => v.orders, (v) => v.product_clicks),
    commissionPerVideo: mean(g, commission), enough: g.length >= MIN_SAMPLE,
  })).sort((a, b) => (b.commissionPerVideo ?? -1) - (a.commissionPerVideo ?? -1) || (b.avgViews ?? -1) - (a.avgViews ?? -1));
}

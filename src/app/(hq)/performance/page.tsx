import Link from "next/link";
import { BarList } from "@/components/client";
import { Card, Empty, int, orNA, PageHead, pct, rm } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { FORMAT_LABEL, HOOK_LABEL, label } from "@/lib/labels";
import { clickRate, commission, conversionRate, engagementRate, groupStats, MIN_SAMPLE, type GroupStats } from "@/lib/performance";
import { getSettings } from "@/lib/settings";
import { loadResults } from "@/lib/team/operations";
import { fmt } from "@/lib/time";

export const metadata = { title: "Performance" };
const measures = (g: GroupStats[]) => {
  const m = (name: string, format: "number" | "percent" | "money", get: (x: GroupStats) => number | null) => ({ name, format, bars: g.map((x) => ({ label: x.key, value: get(x), note: `${x.videos} ${x.videos === 1 ? "video" : "videos"}${x.enough ? "" : `, too few to judge (needs ${MIN_SAMPLE})`}` })) });
  return [m("Average views", "number", (x) => x.avgViews), m("Engagement rate", "percent", (x) => x.engagement), m("Click rate", "percent", (x) => x.clickRate), m("Conversion rate", "percent", (x) => x.conversion), m("Commission per video", "money", (x) => x.commissionPerVideo)];
};
export default async function Performance() {
  await requireOwner();
  const [s, rows, reports] = await Promise.all([getSettings(), loadResults(), db()<{ id: string; kind: string; period_start: string; narrative: string; recommendations: string[]; engine: string }[]>`select distinct on (kind) * from performance_reports order by kind, period_start desc`]);
  const lesson = reports.find((r) => r.kind === "learning"), weekly = reports.find((r) => r.kind === "weekly");
  return (
    <>
      <PageHead title="Performance" sub="Based only on the results you enter on each posted video." />
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card title="What we have learned" aside={lesson && <span className="text-sm text-soft">{fmt(lesson.period_start, s.timezone, "d LLL yyyy")}</span>}>
          {lesson ? <div className="space-y-3 text-sm"><p className="whitespace-pre-line">{lesson.narrative}</p>{lesson.recommendations.length > 0 && <ul className="list-disc space-y-1 pl-5">{lesson.recommendations.map((r) => <li key={r}>{r}</li>)}</ul>}<p className="text-soft">New concept meetings read these lessons.</p></div> : <Empty>Arjun needs results for at least {MIN_SAMPLE} posted videos.</Empty>}
        </Card>
        <Card title="Weekly report" aside={weekly && <span className="text-sm text-soft">Week of {fmt(weekly.period_start, s.timezone, "d LLL yyyy")}</span>}>{weekly ? <p className="text-sm whitespace-pre-line">{weekly.narrative}</p> : <Empty>Hakim writes this every Sunday when the schedule is on.</Empty>}</Card>
      </div>
      {rows.length ? <>
        <div className="mb-6 grid gap-6 lg:grid-cols-3">
          <Card title="By format"><BarList measures={measures(groupStats(rows, (r) => label(FORMAT_LABEL, r.format)))} /></Card><Card title="By hook style"><BarList measures={measures(groupStats(rows, (r) => label(HOOK_LABEL, r.hook_style)))} /></Card><Card title="By product"><BarList measures={measures(groupStats(rows, (r) => r.product).slice(0, 8))} /></Card>
        </div>
        <Card title="Every posted video"><div className="overflow-x-auto"><table className="table-x num"><thead><tr><th>Video</th><th>Posted</th><th className="text-right">Views</th><th className="text-right">Engagement</th><th className="text-right">Click rate</th><th className="text-right">Orders</th><th className="text-right">Conversion</th><th className="text-right">Commission</th><th className="text-right">Cost</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td className="min-w-48"><Link href={`/bank/${r.id}`} className="font-semibold hover:underline">{r.title}</Link><p className="text-xs text-soft">{r.product}</p></td><td className="whitespace-nowrap">{r.posted_at && fmt(r.posted_at, s.timezone, "d LLL")}</td><td className="text-right">{orNA(int(r.views))}</td><td className="text-right">{orNA(pct(engagementRate(r)))}</td><td className="text-right">{orNA(pct(clickRate(r)))}</td><td className="text-right">{orNA(int(r.orders))}</td><td className="text-right">{orNA(pct(conversionRate(r)))}</td><td className="text-right">{orNA(rm(commission(r)))}{r.confirmed_commission_myr === null && r.estimated_commission_myr !== null && <p className="text-xs text-soft">estimate</p>}</td><td className="text-right">{rm(r.cost_myr)}</td></tr>)}</tbody></table></div></Card>
      </> : <Card><Empty>No results yet. Post an approved video, mark it as posted, then enter its figures on the video’s page.</Empty></Card>}
    </>
  );
}

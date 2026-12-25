import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { readNotifications, runCycle, setAutonomy } from "@/app/actions";
import { ActionForm, AutoRefresh } from "@/components/client";
import { Card, Empty, int, Meter, More, NA, PageHead, rm, VideoCard } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { monthlyApiSpend } from "@/lib/costs";
import { db } from "@/lib/db";
import { productionBlockers, providerStates } from "@/lib/providers";
import { getSettings } from "@/lib/settings";
import { signedUrls } from "@/lib/storage";
import { loadProducts } from "@/lib/team/context";
import { fmt, weekStartOf } from "@/lib/time";

export const metadata = { title: "Dashboard" };
export default async function Dashboard() {
  await requireOwner();
  const s = await getSettings(), week = weekStartOf(new Date(), s.timezone);
  const [[c], spend, blockers, providers, products, videos, activity, notes, errors] = await Promise.all([
    db()<Record<string, number | null>[]>`select
      (select count(*)::int from products) as researched, (select count(*)::int from products where stage in ('shortlisted', 'recommended')) as shortlisted,
      count(*) filter (where production_status = 'completed')::int as generated, count(*) filter (where approval_status = 'pending')::int as pending, count(*) filter (where approval_status = 'approved')::int as approved,
      count(*) filter (where downloaded_at is not null)::int as downloaded, count(*) filter (where posted_at is not null)::int as posted,
      count(*) filter (where week_start = ${week} and production_status = 'completed' and revision_of is null)::int as week_done,
      (select count(distinct product_id)::int from product_research where captured_at > now() - interval '7 days') as week_researched,
      (select coalesce(sum(coalesce(actual_myr, estimated_myr)), 0) from api_usage where status <> 'released') as cost,
      (select sum(estimated_commission_myr) from (select distinct on (video_id) * from video_performance order by video_id, recorded_on desc) x) as estimated,
      (select sum(confirmed_commission_myr) from (select distinct on (video_id) * from video_performance order by video_id, recorded_on desc) x) as confirmed
      from videos`,
    monthlyApiSpend(), productionBlockers(), providerStates(), loadProducts({ stages: ["recommended", "shortlisted"], limit: 5 }),
    db()<{ id: string; title: string; product: string; duration_seconds: number; quality_score: number; approval_status: string; production_status: string; thumbnail_path: string }[]>`
      select v.*, p.name as product from videos v join products p on p.id = v.product_id where v.production_status = 'completed' order by (v.approval_status = 'pending') desc, v.completed_at desc limit 4`,
    db()<{ id: number; name: string; message: string; created_at: Date }[]>`select l.id, e.name, l.message, l.created_at from ai_activity_logs l left join ai_employees e on e.id = l.employee_id order by l.id desc limit 8`,
    db()<{ id: string; title: string; body: string | null; link: string | null }[]>`select * from notifications where read_at is null order by created_at desc limit 5`,
    db()<{ id: string; title: string; error: string; status: string }[]>`select id, title, error, status from ai_tasks where status in ('failed', 'blocked') and updated_at > now() - interval '7 days' order by updated_at desc limit 4`,
  ]);
  const thumbs = await signedUrls(videos.map((v) => v.thumbnail_path));
  const funnel: [string, number | null, string][] = [
    ["Products researched", c!.researched!, "/research"], ["Shortlisted", c!.shortlisted!, "/research?stage=shortlisted"], ["Videos generated", c!.generated!, "/bank"], ["Awaiting approval", c!.pending!, "/bank?status=pending"],
    ["Approved", c!.approved!, "/bank?status=approved"], ["Downloaded", c!.downloaded!, "/bank?status=downloaded"], ["Posted", c!.posted!, "/bank?status=posted"],
  ];
  return (
    <>
      <AutoRefresh seconds={15} />
      <PageHead title="Dashboard" sub={`Week of ${fmt(week, s.timezone, "d LLLL yyyy")}. The weekly schedule is ${s.autonomy_enabled ? "on" : "off"}.`}>
        <ActionForm action={setAutonomy} className="flex flex-wrap items-center gap-2"><button name="on" value={String(!s.autonomy_enabled)} className="btn-line">{s.autonomy_enabled ? "Turn schedule off" : "Turn schedule on"}</button></ActionForm>
        <ActionForm action={runCycle} className="flex flex-wrap items-center gap-2"><button name="week" value="next" className="btn-main">Run next week’s cycle now</button></ActionForm>
      </PageHead>

      {blockers.length > 0 && (
        <div role="alert" className="mb-6 flex gap-3 rounded-xl border border-line bg-panel p-4">
          <AlertTriangle className="mt-0.5 shrink-0 text-warn" size={20} aria-hidden />
          <div className="text-sm"><p className="font-semibold">The team cannot produce videos yet</p><ul className="mt-1 list-disc space-y-1 pl-5 text-soft">{blockers.map((b) => <li key={b}>Missing {b}.</li>)}</ul><p className="mt-2"><More href="/providers">Open Providers</More></p></div>
        </div>
      )}

      <ol className="mb-6 grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-panel sm:grid-cols-4 xl:grid-cols-7">
        {funnel.map(([name, n, href]) => <li key={name} className="-mb-px border-r border-b border-line"><Link href={href} className="block p-4 hover:bg-sunken"><span className="num block font-display text-3xl font-bold">{int(n)}</span><span className="text-sm text-soft">{name}</span></Link></li>)}
      </ol>

      <div className="grid items-start gap-6 xl:grid-cols-3">
        <Card title="Latest videos" aside={<More href="/bank?status=pending">{c!.pending ? `${c!.pending} waiting for your decision` : "Open the Video Bank"}</More>} className="xl:col-span-2">
          {videos.length ? <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">{videos.map((v) => <VideoCard key={v.id} v={v} src={thumbs.get(v.thumbnail_path)} />)}</div>
            : <Empty>No finished videos yet. Add products on the Research page, then run a cycle.</Empty>}
        </Card>
        <div className="space-y-6">
          <Card title="This week">
            <div className="space-y-4 text-sm">
              <div><p className="mb-1.5 flex justify-between"><span>Videos finished</span><span className="num font-semibold">{c!.week_done} of {s.weekly_video_target}</span></p><Meter value={c!.week_done!} max={s.weekly_video_target} label="Videos finished this week" /></div>
              <div><p className="mb-1.5 flex justify-between"><span>Products researched, last 7 days</span><span className="num font-semibold">{c!.week_researched} of {s.weekly_research_target}</span></p><Meter value={c!.week_researched!} max={s.weekly_research_target} label="Products researched in the last 7 days" /></div>
            </div>
          </Card>
          <Card title="Money">
            <dl className="space-y-2 text-sm">
              {([["Production cost, all time", rm(c!.cost)], ["AI spend this month", `${rm(spend.spent)} of ${rm(spend.limit)}`], ["Commission, your estimates", rm(c!.estimated)], ["Commission, confirmed", rm(c!.confirmed)]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-soft">{k}</dt><dd className="num font-semibold">{v ?? <NA />}</dd></div>)}
            </dl>
          </Card>
        </div>

        <Card title="Best opportunities" aside={<More href="/research">All products</More>}>
          {products.length ? <ul className="divide-y divide-line">{products.map((p) => <li key={p.id}><Link href={`/research/${p.id}`} className="flex items-baseline justify-between gap-3 py-2.5 text-sm hover:underline"><span className="line-clamp-2">{p.name}</span><span className="num font-semibold">{p.total === null ? <NA /> : Math.round(p.total)}</span></Link></li>)}</ul>
            : <Empty>No product has passed screening yet.</Empty>}
        </Card>
        <Card title="Recent activity" aside={<More href="/team">Team</More>}>
          {activity.length ? <ul className="space-y-3 text-sm">{activity.map((a) => <li key={a.id}><p className="line-clamp-2"><span className="font-semibold">{a.name}:</span> {a.message}</p><p className="text-xs text-faint">{fmt(a.created_at, s.timezone, "ccc d LLL, h:mm a")}</p></li>)}</ul> : <Empty>Nothing yet. Is the worker running?</Empty>}
        </Card>
        <div className="space-y-6">
          <Card title="Alerts" aside={notes.length > 0 && <ActionForm action={readNotifications}><button className="text-sm font-medium text-brand hover:underline">Mark all read</button></ActionForm>}>
            {notes.length ? <ul className="space-y-3 text-sm">{notes.map((n) => <li key={n.id}>{n.link ? <Link href={n.link} className="font-semibold hover:underline">{n.title}</Link> : <p className="font-semibold">{n.title}</p>}{n.body && <p className="text-soft">{n.body}</p>}</li>)}</ul> : <Empty>No new alerts.</Empty>}
          </Card>
          <Card title="Production problems" aside={errors.length > 0 && <More href="/team">Fix or retry</More>}>
            {errors.length ? <ul className="space-y-3 text-sm">{errors.map((e) => <li key={e.id}><p className="font-semibold">{e.title}</p><p className="line-clamp-3 text-soft">{e.error}</p></li>)}</ul> : <Empty>No failed or blocked work.</Empty>}
          </Card>
          <Card title="Providers" aside={<More href="/providers">Manage</More>}>
            <ul className="space-y-1.5 text-sm">{providers.map((p) => <li key={p.provider.id} className="flex justify-between gap-3"><span>{p.provider.name}</span><span className={p.ready ? "font-medium text-good" : "text-soft"}>{p.ready ? "Ready" : p.enabled ? "Not set up" : "Off"}</span></li>)}</ul>
          </Card>
        </div>
      </div>
    </>
  );
}

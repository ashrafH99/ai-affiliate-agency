import Link from "next/link";
import { runCycle } from "@/app/actions";
import { ActionForm, AutoRefresh } from "@/components/client";
import { Card, PageHead, Status, videoState } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { plannedSlots } from "@/lib/team/operations";
import { addDays, fmt, localDate, weekStartOf } from "@/lib/time";

export const metadata = { title: "Calendar" };
export default async function Calendar({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  await requireOwner();
  const s = await getSettings(), now = new Date(), current = weekStartOf(now, s.timezone), q = (await searchParams).week;
  const week = q && /^\d{4}-\d\d-\d\d$/.test(q) && !Number.isNaN(Date.parse(q)) ? weekStartOf(new Date(`${q}T12:00:00Z`), s.timezone) : current;
  const videos = await db()<{ id: string; title: string; product: string; slot_no: number; planned_for: Date; production_status: string; approval_status: string | null }[]>`
    select v.id, v.title, p.name as product, v.slot_no, v.planned_for, v.production_status, v.approval_status from videos v join products p on p.id = v.product_id
    where v.week_start = ${week} and v.revision_of is null and v.production_status <> 'cancelled' order by v.planned_for`;
  const taken = new Set(videos.map((v) => v.slot_no));
  const items = [...videos.map((v) => ({ at: v.planned_for, no: v.slot_no, video: v as (typeof videos)[number] | null })), ...plannedSlots(week, s.weekly_video_target, s.production_slots, s.timezone).filter((x) => !taken.has(x.no)).map((x) => ({ at: x.at, no: x.no, video: null }))].sort((a, b) => a.at.getTime() - b.at.getTime() || a.no - b.no);
  const today = localDate(now, s.timezone), next = addDays(current, 7);
  return (
    <>
      <AutoRefresh seconds={15} />
      <PageHead title="Production calendar" sub={`${fmt(week, s.timezone, "d LLL")} to ${fmt(addDays(week, 6), s.timezone, "d LLL yyyy")}. Times show when a video should be ready, not when it is posted.`}>
        <Link className="btn-line" href={`/calendar?week=${addDays(week, -7)}`}>Earlier</Link>{week !== current && <Link className="btn-line" href="/calendar">This week</Link>}<Link className="btn-line" href={`/calendar?week=${addDays(week, 7)}`}>Later</Link>
        {(week === current || week === next) && <ActionForm action={runCycle} className="flex flex-wrap gap-2"><button name="week" value={week === current ? "this" : "next"} className="btn-main">Fill this week</button></ActionForm>}
      </PageHead>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-7">
        {Array.from({ length: 7 }, (_, d) => { const day = addDays(week, d), list = items.filter((x) => localDate(x.at, s.timezone) === day); return (
          <Card key={day} className="p-3!"><h2 className={`mb-3 text-sm font-semibold ${day === today ? "text-brand" : ""}`}>{fmt(day, s.timezone, "ccc d LLL")}{day === today && ", today"}</h2>
            <ul className="space-y-2">{list.map((x) => <li key={x.no} className="rounded-lg border border-line p-2.5 text-xs"><p className="num mb-1 text-soft">{fmt(x.at, s.timezone, "h:mm a")}</p>
              {x.video ? <><Link href={`/bank/${x.video.id}`} className="line-clamp-3 text-sm font-semibold hover:underline">{x.video.title}</Link><p className="my-1 truncate text-soft">{x.video.product}</p><Status id={videoState(x.video)} /></> : <p className="text-soft">{x.at < now ? "Slot passed, no video" : "Open"}</p>}</li>)}
              {!list.length && <li className="text-xs text-soft">Nothing planned</li>}</ul></Card>); })}
      </div>
    </>
  );
}

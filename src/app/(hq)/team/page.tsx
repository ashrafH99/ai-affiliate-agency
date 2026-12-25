import Link from "next/link";
import { retryTask } from "@/app/actions";
import { ActionForm, AutoRefresh } from "@/components/client";
import { Card, Empty, PageHead, Status } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { fmt } from "@/lib/time";

export const metadata = { title: "Team and tasks" };
export default async function Team() {
  await requireOwner();
  const [s, team, tasks] = await Promise.all([getSettings(),
    db()<{ id: string; name: string; job_title: string; responsibilities: string; last_active_at: Date | null; now: string | null; queued: number; done: number; stuck: number }[]>`
      select e.*, (select title from ai_tasks where employee_id = e.id and status = 'running' order by started_at limit 1) as now, count(t.id) filter (where t.status = 'queued')::int as queued,
        count(t.id) filter (where t.status = 'succeeded' and t.finished_at > now() - interval '7 days')::int as done, count(t.id) filter (where t.status in ('failed', 'blocked') and t.updated_at > now() - interval '7 days')::int as stuck
      from ai_employees e left join ai_tasks t on t.employee_id = e.id and t.type not in ('monitor', 'cleanup_files') group by e.id order by e.sort_order`,
    db()<{ id: string; title: string; name: string; status: string; error: string | null; attempts: number; updated_at: Date }[]>`
      select t.id, t.title, e.name, t.status, t.error, t.attempts, t.updated_at from ai_tasks t join ai_employees e on e.id = t.employee_id where t.type not in ('monitor', 'cleanup_files') or t.status = 'failed'
      order by case t.status when 'running' then 0 when 'blocked' then 1 when 'failed' then 1 when 'queued' then 2 else 3 end, t.updated_at desc limit 60`]);
  return (
    <>
      <AutoRefresh seconds={8} />
      <PageHead title="Team and tasks" sub="A task is only marked done when its deliverable exists." />
      <ul className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{team.map((e) => (
        <li key={e.id} className="flex flex-col rounded-xl border border-line bg-panel p-4"><h2 className="font-semibold">{e.name}</h2><p className="text-sm text-soft">{e.job_title}</p><p className="mt-2 grow text-sm">{e.now ? <span className="font-medium text-info">Now: {e.now}</span> : e.responsibilities}</p>
          <p className="num mt-3 text-xs text-soft">{e.done} done in 7 days, {e.queued} queued{e.stuck > 0 && <span className="font-semibold text-bad">, {e.stuck} stopped</span>}</p><p className="text-xs text-faint">{e.last_active_at ? `Last active ${fmt(e.last_active_at, s.timezone, "d LLL, h:mm a")}` : "Not active yet"}</p>
          <Link href={`/room?to=${e.id}`} className="mt-3 text-sm font-medium text-brand hover:underline">Talk to {e.name}</Link></li>))}</ul>
      <Card title="Tasks">
        {tasks.length ? <div className="overflow-x-auto"><table className="table-x"><thead><tr><th>Task</th><th>Employee</th><th>Status</th><th>Updated</th><th><span className="sr-only">Action</span></th></tr></thead><tbody>{tasks.map((t) => <tr key={t.id}><td className="min-w-64"><p className="font-medium">{t.title}</p>{t.error && <p className="mt-0.5 text-xs text-soft">{t.error}</p>}</td><td>{t.name}</td><td><Status id={t.status} /></td><td className="whitespace-nowrap text-soft">{fmt(t.updated_at, s.timezone, "d LLL, h:mm a")}</td><td>{(t.status === "failed" || t.status === "blocked") && <ActionForm action={retryTask}><input type="hidden" name="id" value={t.id} /><button className="btn-line min-h-8! px-3! text-xs!">Retry</button></ActionForm>}</td></tr>)}</tbody></table></div> : <Empty>No tasks yet. Start a cycle from the dashboard.</Empty>}
      </Card>
    </>
  );
}

import Link from "next/link";
import { sendMessage } from "@/app/actions";
import { ActionForm, AutoRefresh } from "@/components/client";
import { Card, Empty, PageHead, Status } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { readyProviders, TEXT_MISSING } from "@/lib/providers";
import { getSettings } from "@/lib/settings";
import { fmt } from "@/lib/time";

export const metadata = { title: "Collaboration room" };
export default async function Room({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  await requireOwner();
  const [s, ready, team, meetings, q] = await Promise.all([getSettings(), readyProviders(), db()<{ id: string; name: string; job_title: string }[]>`select id, name, job_title from ai_employees order by sort_order`,
    db()<{ id: string; title: string; kind: string; name: string | null; status: string; updated_at: Date }[]>`select m.*, e.name from meetings m left join ai_employees e on e.id = m.employee_id order by m.updated_at desc limit 50`, searchParams]);
  return (
    <>
      <AutoRefresh seconds={10} />
      <PageHead title="Collaboration room" sub="Talk to one employee, or put a question to the whole team and let them debate it." />
      {!ready.has("claude") && !ready.has("openai_compatible") && <p role="alert" className="mb-6 rounded-xl border border-line bg-panel p-4 text-sm"><span className="font-semibold">The team cannot answer yet.</span> Missing {TEXT_MISSING}. Messages you send will wait.</p>}
      <div className="grid gap-6 lg:grid-cols-[24rem_minmax(0,1fr)]">
        <Card title="New conversation">
          <ActionForm action={sendMessage} className="space-y-4">
            <div><label className="label" htmlFor="to">With</label><select id="to" name="to" defaultValue={team.some((e) => e.id === q.to) ? q.to : "team"} className="field"><option value="team">The whole team</option>{team.map((e) => <option key={e.id} value={e.id}>{e.name}, {e.job_title}</option>)}</select></div>
            <div><label className="label" htmlFor="message">Message</label><textarea id="message" name="message" rows={5} required maxLength={4000} className="field" placeholder="Find trending kitchen products under RM50 with strong commission potential" /></div>
            <div><label className="label" htmlFor="rounds">Discussion rounds</label><select id="rounds" name="rounds" defaultValue={s.max_meeting_rounds} className="field">{Array.from({ length: s.max_meeting_rounds }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select><p className="hint">Team meetings only. More rounds cost more. The limit is in Settings.</p></div>
            <button className="btn-main w-full">Send</button>
          </ActionForm>
        </Card>
        <Card title="Conversations">
          {meetings.length ? <ul className="divide-y divide-line">{meetings.map((m) => <li key={m.id}><Link href={`/room/${m.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 hover:bg-sunken"><span className="min-w-0 grow basis-64"><span className="block truncate font-semibold">{m.title}</span><span className="text-xs text-soft">{m.kind === "chat" ? m.name : m.kind === "team" ? "Whole team" : "Concept meeting"}, {fmt(m.updated_at, s.timezone, "d LLL, h:mm a")}</span></span><Status id={m.status} /></Link></li>)}</ul> : <Empty>No conversations yet.</Empty>}
        </Card>
      </div>
    </>
  );
}

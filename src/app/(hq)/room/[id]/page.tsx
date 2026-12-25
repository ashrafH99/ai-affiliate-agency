import { notFound } from "next/navigation";
import { z } from "zod";
import { retryMeeting, runMeetingAction, sendMessage } from "@/app/actions";
import { ActionForm, AutoRefresh } from "@/components/client";
import { Card, More, PageHead, Status } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { fmt } from "@/lib/time";

export const metadata = { title: "Conversation" };
export default async function Meeting({ params }: { params: Promise<{ id: string }> }) {
  await requireOwner();
  const id = (await params).id;
  if (!z.uuid().safeParse(id).success) notFound();
  const [m] = await db()<{ title: string; kind: string; status: string; error: string | null; product_id: string | null; video_id: string | null }[]>`select * from meetings where id = ${id}`;
  if (!m) notFound();
  const [s, team, messages, actions] = await Promise.all([getSettings(), db()<{ id: string; name: string; job_title: string }[]>`select id, name, job_title from ai_employees`,
    db()<{ id: number; author: string; kind: string; content: string; engine: string | null; model: string | null; created_at: Date }[]>`select * from meeting_messages where meeting_id = ${id} order by id`,
    db()<{ id: string; employee_id: string; description: string; action: string; status: string }[]>`select * from meeting_actions where meeting_id = ${id} order by created_at`]);
  const who = new Map(team.map((e) => [e.id, e])), busy = m.status === "queued" || m.status === "running";
  return (
    <>
      <AutoRefresh seconds={busy ? 4 : 30} />
      <PageHead title={m.title} sub={<span className="flex flex-wrap items-center gap-4"><Status id={m.status} />{m.product_id && <More href={`/research/${m.product_id}`}>Product</More>}{m.video_id && <More href={`/bank/${m.video_id}`}>Video</More>}</span>} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-4">
          <ol className="space-y-4">{messages.map((x) => { const e = who.get(x.author); return (
            <li key={x.id} className={`rounded-xl border border-line p-4 ${x.author === "ceo" ? "ml-6 bg-tint sm:ml-16" : "bg-panel"} ${x.kind === "summary" ? "border-l-4 border-l-brand" : ""}`}>
              <p className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-sm"><span><span className="font-semibold">{x.author === "ceo" ? "You" : e?.name ?? x.author}</span>{e && <span className="text-soft"> {e.job_title}{x.kind === "summary" ? ", summary" : ""}</span>}</span><span className="text-xs text-faint">{fmt(x.created_at, s.timezone, "d LLL, h:mm a")}{x.model ? `, ${x.model}` : ""}</span></p>
              <p className="whitespace-pre-line break-words">{x.content}</p>
            </li>); })}</ol>
          <div aria-live="polite">{busy && <p className="text-sm text-soft">{m.status === "queued" ? "Waiting for the worker to pick this up." : "The team is working on it."}</p>}</div>
          {m.error && <div role="alert" className="rounded-xl border border-line bg-panel p-4 text-sm"><p className="font-semibold">{m.status === "blocked" ? "The team is waiting" : "The conversation stopped"}</p><p className="mt-1 text-soft">{m.error}</p>{m.kind !== "concepts" && <ActionForm action={retryMeeting} className="mt-3 flex flex-wrap gap-2"><input type="hidden" name="id" value={id} /><button className="btn-line">Try again</button></ActionForm>}</div>}
          {!busy && <Card><ActionForm action={sendMessage} reset className="space-y-3"><input type="hidden" name="meeting_id" value={id} /><label className="label" htmlFor="message">Reply</label><textarea id="message" name="message" rows={3} required maxLength={4000} className="field" /><button className="btn-main">Send</button></ActionForm></Card>}
        </div>
        <Card title="Action items" className="h-fit">
          {actions.length ? <ul className="space-y-4 text-sm">{actions.map((a) => <li key={a.id}><p>{a.description}</p><p className="text-xs text-soft">{who.get(a.employee_id)?.name}</p>
            {a.status !== "proposed" ? <p className="mt-1 text-xs font-medium text-soft">{a.status === "started" ? "Started" : "Dismissed"}</p> : <ActionForm action={runMeetingAction} className="mt-2 flex flex-wrap gap-2"><input type="hidden" name="id" value={a.id} />{a.action !== "note" && <button name="do" value="start" className="btn-main min-h-9!">{{ research: "Start research", produce_product: "Make videos", revise_video: "Make new version" }[a.action]}</button>}<button name="do" value="dismiss" className="btn-line min-h-9!">Dismiss</button></ActionForm>}</li>)}</ul>
            : <p className="text-sm text-soft">Next steps the team proposes appear here. Nothing starts until you say so.</p>}
        </Card>
      </div>
    </>
  );
}

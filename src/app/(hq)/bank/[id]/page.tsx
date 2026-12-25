import { Download, Star } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { decideVideo, markPosted, recordResults, retryTask, reviseVideo, sendMessage, toggleFavourite } from "@/app/actions";
import { ActionForm, AutoRefresh, CopyButton } from "@/components/client";
import { Card, Empty, int, More, orNA, PageHead, rm, Status, videoState } from "@/components/ui";
import type { Scene } from "@/lib/ai/script";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { FORMAT_LABEL, HOOK_LABEL, label } from "@/lib/labels";
import { getSettings } from "@/lib/settings";
import { signedUrl } from "@/lib/storage";
import type { ScriptReview } from "@/lib/team/creative";
import type { QualityReport } from "@/lib/team/production";
import { fmt, localDate } from "@/lib/time";

export const metadata = { title: "Video" };
interface Info { voice: string; writer: string; music: string; visuals: string[]; notes: string[] }
interface Video {
  id: string; title: string; product_id: string; product: string; product_url: string | null; category: string | null; price_myr: number | null; commission_rate: number | null; format: string; hook_style: string;
  production_status: string; production_error: string | null; approval_status: string | null; favourite: boolean; downloaded_at: Date | null; posted_at: Date | null; tiktok_url: string | null; storage_path: string | null; thumbnail_path: string | null;
  duration_seconds: number | null; width: number | null; height: number | null; size_bytes: number | null; quality_score: number | null; quality_report: QualityReport | null; production_info: Info | null; file_deleted_at: Date | null;
  revision_of: string | null; revision_no: number; revision_request: string | null; angle: string | null; critique: string | null; meeting_id: string | null; planned_for: Date; cost: number;
}
export default async function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOwner();
  const id = (await params).id;
  if (!z.uuid().safeParse(id).success) notFound();
  const [v] = await db()<Video[]>`select v.*, p.name as product, p.product_url, p.category, p.price_myr, p.commission_rate, c.angle, c.critique, c.meeting_id,
    coalesce((select sum(coalesce(actual_myr, estimated_myr)) from api_usage where video_id = v.id and status <> 'released'), 0) as cost
    from videos v join products p on p.id = v.product_id left join content_concepts c on c.id = v.concept_id where v.id = ${id}`;
  if (!v) notFound();
  const s = await getSettings();
  const [[x], results, versions, [task], sources, costs] = await Promise.all([
    db()<{ hooks: string[]; selected_hook: number; scenes: Scene[]; captions: string[]; ctas: string[]; hashtags: string[]; audience: string; review: ScriptReview | null; engine: string; model: string | null }[]>`select * from video_scripts where video_id = ${id} order by version desc limit 1`,
    db()<{ recorded_on: string; views: number | null; likes: number | null; comments: number | null; shares: number | null; product_clicks: number | null; orders: number | null; estimated_commission_myr: number | null; confirmed_commission_myr: number | null }[]>`select * from video_performance where video_id = ${id} order by recorded_on desc`,
    db()<{ id: string; revision_no: number; production_status: string; approval_status: string | null }[]>`select id, revision_no, production_status, approval_status from videos where id <> ${id} and (revision_of = ${id} or id = ${v.revision_of}) order by revision_no`,
    db()<{ id: string }[]>`select id from ai_tasks where payload->>'videoId' = ${id} and status in ('failed', 'blocked') order by updated_at desc limit 1`,
    db()<{ source: string; source_url: string | null; captured_at: Date }[]>`select source, source_url, captured_at from product_research where product_id = ${v.product_id} order by captured_at desc limit 5`,
    db()<{ provider: string; operation: string; myr: number }[]>`select provider, operation, sum(coalesce(actual_myr, estimated_myr)) as myr from api_usage where video_id = ${id} and status <> 'released' group by 1, 2 order by 3 desc`,
  ]);
  const done = v.production_status === "completed", hasFile = done && v.storage_path && !v.file_deleted_at;
  const [src, poster] = await Promise.all([hasFile ? signedUrl(v.storage_path!, { seconds: 7200 }) : null, v.thumbnail_path ? signedUrl(v.thumbnail_path) : undefined]);
  const today = localDate(new Date(), s.timezone), tags = x?.hashtags.map((h) => `#${h}`).join(" ") ?? "", latest = results[0];
  const input = (name: string, text: string, value?: number | null) => <div key={name}><label className="label" htmlFor={name}>{text}</label><input id={name} name={name} inputMode="decimal" defaultValue={value ?? ""} className="field" /></div>;
  const lines = (items: string[]) => <ul className="space-y-3">{items.map((t, i) => <li key={i} className="flex items-start justify-between gap-3 text-sm"><p className="whitespace-pre-line">{t}</p><CopyButton small text={t} label="Copy" /></li>)}</ul>;
  return (
    <>
      <AutoRefresh seconds={done ? 60 : 8} />
      <PageHead title={v.title} sub={<span className="flex flex-wrap items-center gap-x-4 gap-y-1"><Status id={videoState(v)} /><span>{label(FORMAT_LABEL, v.format)}</span>{v.revision_no > 0 && <span>Version {v.revision_no + 1}</span>}{v.posted_at && <span>Posted {fmt(v.posted_at, s.timezone, "d LLL yyyy")}</span>}{v.downloaded_at && <span>Downloaded</span>}</span>}>
        {done && <ActionForm action={toggleFavourite}><input type="hidden" name="id" value={id} /><button className="btn-line" aria-pressed={v.favourite}><Star size={16} fill={v.favourite ? "currentColor" : "none"} aria-hidden />{v.favourite ? "Favourite" : "Add to favourites"}</button></ActionForm>}
        {hasFile && <a href={`/api/videos/${id}/download`} className="btn-main"><Download size={16} aria-hidden />Download MP4</a>}
      </PageHead>
      <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="space-y-6">
          <div className="mx-auto max-w-80 overflow-hidden rounded-xl border border-line bg-black">
            {src ? <video key={id} src={src} poster={poster} controls playsInline preload="metadata" className="aspect-[9/16] w-full" />
              : <div className="grid aspect-[9/16] place-items-center p-6 text-center text-sm text-white">{v.file_deleted_at ? "The video file was removed to free space. The script and results are kept." : v.production_status === "cancelled" ? "This video was cancelled." : v.production_error ? "Production has stopped." : "The team is still making this video."}</div>}
          </div>
          {v.production_error && !done && <Card title="What went wrong"><p className="text-sm">{v.production_error}</p>{task && <ActionForm action={retryTask} className="mt-3 flex flex-wrap gap-2"><input type="hidden" name="id" value={task.id} /><button className="btn-line">Try again</button></ActionForm>}</Card>}
          {done && !v.posted_at && <Card title="Your decision">
            <ActionForm action={decideVideo} className="flex flex-wrap gap-2"><input type="hidden" name="id" value={id} />{v.approval_status !== "approved" && <button name="decision" value="approved" className="btn-main grow">Approve</button>}{v.approval_status !== "rejected" && <button name="decision" value="rejected" className="btn-bad grow">Reject</button>}{v.approval_status !== "pending" && <button name="decision" value="pending" className="btn-line grow">Undo</button>}</ActionForm>
            <ActionForm action={reviseVideo} className="mt-5 space-y-2"><input type="hidden" name="id" value={id} /><label className="label" htmlFor="request">Request a revision</label><textarea id="request" name="request" rows={3} required minLength={5} maxLength={1000} className="field" placeholder="Make the opening faster and mention the price earlier" /><button className="btn-line">Send to the team</button></ActionForm>
          </Card>}
          {v.approval_status === "approved" && <Card title={v.posted_at ? "Posted" : "After you post it"}>
            <ActionForm action={markPosted} className="space-y-3"><input type="hidden" name="id" value={id} /><div><label className="label" htmlFor="posted_on">Date posted</label><input id="posted_on" name="posted_on" type="date" max={today} defaultValue={v.posted_at ? localDate(v.posted_at, s.timezone) : today} required className="field" /></div><div><label className="label" htmlFor="tiktok_url">TikTok link</label><input id="tiktok_url" name="tiktok_url" type="url" defaultValue={v.tiktok_url ?? ""} className="field" /></div><button className={v.posted_at ? "btn-line" : "btn-main"}>{v.posted_at ? "Update" : "Mark as posted"}</button></ActionForm>
          </Card>}
          {versions.length > 0 && <Card title="Other versions"><ul className="space-y-2 text-sm">{versions.map((r) => <li key={r.id} className="flex justify-between gap-2"><Link href={`/bank/${r.id}`} className="font-medium text-brand hover:underline">Version {r.revision_no + 1}</Link><Status id={videoState(r)} /></li>)}</ul></Card>}
        </div>

        <div className="min-w-0 space-y-6">
          {v.revision_request && <Card title="You asked for"><p className="text-sm">{v.revision_request}</p></Card>}
          {x ? <>
            <div className="grid gap-6 xl:grid-cols-2">
              <Card title="Captions">{lines(x.captions)}</Card>
              <div className="space-y-6"><Card title="Hashtags" aside={<CopyButton small text={tags} label="Copy hashtags" />}><p className="text-sm break-words">{tags}</p></Card><Card title="Calls to action">{lines(x.ctas)}</Card></div>
            </div>
            <Card title="Hooks"><p className="text-lg font-semibold">{x.hooks[x.selected_hook]}</p><p className="mb-4 text-xs text-soft">Used in this video. Style: {label(HOOK_LABEL, v.hook_style)}</p><h3 className="mb-2 text-sm font-semibold">Alternatives</h3>{lines(x.hooks.filter((_, i) => i !== x.selected_hook))}</Card>
            <Card title="Script" aside={<CopyButton small text={x.scenes.map((c) => c.voiceover).join("\n")} label="Copy script" />}><ol className="space-y-3 text-sm">{x.scenes.map((c, i) => <li key={i} className="grid gap-1 sm:grid-cols-[1fr_12rem] sm:gap-4"><p>{c.voiceover}</p><p className="text-soft">On screen: {c.on_screen}</p></li>)}</ol></Card>
          </> : <Card title="Script"><Empty>The script is not written yet.</Empty></Card>}

          <div className="grid gap-6 xl:grid-cols-2">
            <Card title="Audience and angle"><dl className="space-y-3 text-sm"><div><dt className="text-xs text-soft">Target audience</dt><dd>{orNA(x?.audience)}</dd></div><div><dt className="text-xs text-soft">Marketing angle</dt><dd>{orNA(v.angle)}</dd></div>{v.critique && <div><dt className="text-xs text-soft">Why it was chosen</dt><dd>{v.critique}</dd></div>}</dl>{v.meeting_id && <p className="mt-3"><More href={`/room/${v.meeting_id}`}>Read the concept meeting</More></p>}</Card>
            <Card title="Product" aside={<More href={`/research/${v.product_id}`}>Research report</More>}>
              <p className="text-sm font-semibold">{v.product}</p><dl className="num mt-3 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-xs text-soft">Price</dt><dd>{orNA(rm(v.price_myr))}</dd></div><div><dt className="text-xs text-soft">Commission</dt><dd>{orNA(v.commission_rate === null ? null : `${v.commission_rate}%`)}</dd></div></dl>
              {v.product_url && /^https?:/i.test(v.product_url) && <p className="mt-3 text-sm"><a href={v.product_url} target="_blank" rel="noreferrer" className="font-medium text-brand hover:underline">Open product page</a></p>}
              <h3 className="mt-4 text-sm font-semibold">Sources</h3><ul className="mt-1 space-y-1 text-sm text-soft">{sources.map((r, i) => <li key={i} className="truncate">{r.source_url && /^https?:/i.test(r.source_url) ? <a href={r.source_url} target="_blank" rel="noreferrer" className="hover:underline">{r.source_url}</a> : r.source === "csv" ? "CSV you imported" : "Entered by you"}, {fmt(r.captured_at, s.timezone, "d LLL yyyy")}</li>)}</ul>
            </Card>
            <Card title={v.quality_score === null ? "Quality" : `Quality: ${v.quality_score} out of 100`}>
              {v.quality_report ? <ul className="space-y-2 text-sm"><li><span className="font-semibold">Creative review:</span> {v.quality_report.creative === null ? "not reviewed by AI, counted as 40" : `${v.quality_report.creative} out of 100`}</li><li><span className="font-semibold">Technical checks:</span> {v.quality_report.technical} out of 100</li>{v.quality_report.checks.map((c) => <li key={c.label} className="flex gap-2"><span className={c.ok ? "text-good" : "text-warn"}>{c.ok ? "Pass" : "Weak"}</span><span>{c.label}: {c.note}</span></li>)}{x?.review?.improvements.map((t) => <li key={t} className="text-soft">Suggestion: {t}</li>)}</ul> : <Empty>Scored when the video is finished.</Empty>}
            </Card>
            <Card title={`Cost: ${rm(v.cost)}`}>
              {costs.length ? <ul className="num space-y-1 text-sm">{costs.map((c) => <li key={c.provider + c.operation} className="flex justify-between gap-3"><span className="text-soft">{c.provider}, {c.operation.replaceAll("_", " ")}</span><span>RM{c.myr.toFixed(3)}</span></li>)}</ul> : <p className="text-sm text-soft">No paid calls were made for this video.</p>}
              {v.production_info && <dl className="mt-4 space-y-2 text-sm">{([["Voice", v.production_info.voice], ["Music", v.production_info.music], ["Visuals", [...new Set(v.production_info.visuals)].join("; ")], ["File", `${v.width}×${v.height}, ${v.duration_seconds}s, ${((v.size_bytes ?? 0) / 1e6).toFixed(1)} MB`]] as const).map(([k, t]) => <div key={k}><dt className="text-xs text-soft">{k}</dt><dd className="break-words">{t}</dd></div>)}{v.production_info.notes.map((n) => <p key={n} className="text-soft">{n}</p>)}</dl>}
            </Card>
          </div>

          {v.posted_at && <Card title="Results" aside={<span className="text-sm text-soft">Enter totals so far, not changes</span>}>
            <ActionForm action={recordResults} className="space-y-4"><input type="hidden" name="id" value={id} />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><div><label className="label" htmlFor="recorded_on">As of</label><input id="recorded_on" name="recorded_on" type="date" max={today} defaultValue={today} required className="field" /></div>
                {input("views", "Views", latest?.views)}{input("likes", "Likes", latest?.likes)}{input("comments", "Comments", latest?.comments)}{input("shares", "Shares", latest?.shares)}{input("product_clicks", "Product clicks", latest?.product_clicks)}{input("orders", "Orders", latest?.orders)}{input("estimated_commission", "Estimated commission, RM", latest?.estimated_commission_myr)}{input("confirmed_commission", "Confirmed commission, RM", latest?.confirmed_commission_myr)}</div>
              <button className="btn-main">Save results</button></ActionForm>
            {results.length > 0 && <div className="mt-5 overflow-x-auto"><table className="table-x num"><thead><tr><th>Date</th><th>Views</th><th>Clicks</th><th>Orders</th><th>Confirmed</th></tr></thead><tbody>{results.map((r) => <tr key={r.recorded_on}><td>{fmt(r.recorded_on, s.timezone, "d LLL yyyy")}</td><td>{orNA(int(r.views))}</td><td>{orNA(int(r.product_clicks))}</td><td>{orNA(int(r.orders))}</td><td>{orNA(rm(r.confirmed_commission_myr))}</td></tr>)}</tbody></table></div>}
          </Card>}
          {done && <Card title="Improve it with the team"><ActionForm action={sendMessage} className="space-y-3"><input type="hidden" name="video_id" value={id} /><input type="hidden" name="product_id" value={v.product_id} /><label className="sr-only" htmlFor="message">Message</label><textarea id="message" name="message" rows={2} required className="field" placeholder="How could the hook be stronger?" /><button className="btn-line">Start a meeting</button></ActionForm></Card>}
        </div>
      </div>
    </>
  );
}

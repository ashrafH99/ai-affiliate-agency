import { Star } from "lucide-react";
import Link from "next/link";
import { AutoRefresh } from "@/components/client";
import { Card, Empty, PageHead, rm, VideoCard } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { FORMAT_LABEL, label } from "@/lib/labels";
import { getSettings } from "@/lib/settings";
import { signedUrls } from "@/lib/storage";
import { fmt } from "@/lib/time";

export const metadata = { title: "Video Bank" };
const FILTERS = [["", "All"], ["pending", "Pending approval"], ["approved", "Approved"], ["rejected", "Rejected"], ["revision_requested", "Revision requested"], ["downloaded", "Downloaded"], ["posted", "Posted"], ["favourite", "Favourites"]] as const;
const SIZE = 30;
export default async function Bank({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  await requireOwner();
  const q = await searchParams, s = await getSettings(), sql = db();
  const f = FILTERS.some(([k]) => k === q.status) ? q.status! : "", page = Math.max(1, Math.trunc(Number(q.page)) || 1);
  const where = f === "downloaded" ? sql`v.downloaded_at is not null` : f === "posted" ? sql`v.posted_at is not null` : f === "favourite" ? sql`v.favourite` : f ? sql`v.approval_status = ${f}` : sql`true`;
  const rows = await sql<{ id: string; title: string; product: string; format: string; duration_seconds: number; quality_score: number; approval_status: string; production_status: string; thumbnail_path: string; completed_at: Date; cost: number; favourite: boolean; downloaded_at: Date | null; posted_at: Date | null; revision_no: number }[]>`
    select v.*, p.name as product, coalesce((select sum(coalesce(actual_myr, estimated_myr)) from api_usage where video_id = v.id and status <> 'released'), 0) as cost
    from videos v join products p on p.id = v.product_id where v.production_status = 'completed' and ${where} order by v.completed_at desc limit ${SIZE + 1} offset ${(page - 1) * SIZE}`;
  const list = rows.slice(0, SIZE), thumbs = await signedUrls(list.map((v) => v.thumbnail_path));
  const to = (p: number) => `/bank?${new URLSearchParams({ ...(f && { status: f }), page: String(p) })}`;
  return (
    <>
      <AutoRefresh seconds={20} />
      <PageHead title="Video Bank" sub="Every video here is a finished MP4 file. Approve it, download it and post it yourself." />
      <nav aria-label="Filter videos" className="mb-5 flex flex-wrap gap-2">{FILTERS.map(([k, name]) => <Link key={k} href={k ? `/bank?status=${k}` : "/bank"} aria-current={k === f ? "true" : undefined} className="btn-line min-h-9! aria-[current=true]:bg-brand aria-[current=true]:text-on-brand">{name}</Link>)}</nav>
      {list.length ? <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">{list.map((v) => <VideoCard key={v.id} src={thumbs.get(v.thumbnail_path)} v={{ ...v, meta: (
        <div className="num mt-1 text-xs text-soft"><p>{label(FORMAT_LABEL, v.format)}{v.revision_no ? `, version ${v.revision_no + 1}` : ""}</p><p>Quality {v.quality_score}, cost {rm(v.cost)}</p><p>{fmt(v.completed_at, s.timezone, "d LLL, h:mm a")}{v.posted_at ? ", posted" : v.downloaded_at ? ", downloaded" : ""}</p>{v.favourite && <p className="flex items-center gap-1"><Star size={12} fill="currentColor" aria-hidden />Favourite</p>}</div>) }} />)}</div>
        : <Card><Empty>{f ? "No videos match this filter." : "No finished videos yet. The calendar shows what is in production."}</Empty></Card>}
      {(page > 1 || rows.length > SIZE) && <div className="mt-8 flex justify-between">{page > 1 ? <Link className="btn-line" href={to(page - 1)}>Newer</Link> : <span />}{rows.length > SIZE && <Link className="btn-line" href={to(page + 1)}>Older</Link>}</div>}
    </>
  );
}

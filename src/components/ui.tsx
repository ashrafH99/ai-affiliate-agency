import { AlertTriangle, Ban, Check, CircleDashed, Clock, Loader, Pencil, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl"><h1 className="text-3xl font-bold">{title}</h1>{sub && <p className="mt-1 text-soft">{sub}</p>}</div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}
export function Card({ title, aside, children, className = "", id }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`min-w-0 rounded-xl border border-line bg-panel p-5 ${className}`}>
      {title && <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{title}</h2>{aside}</div>}
      {children}
    </section>
  );
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="py-4 text-sm text-soft">{children}</p>;
export const More = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="text-sm font-medium text-brand hover:underline">{children}</Link>;
export const NA = () => <span className="text-xs font-medium text-faint">NOT AVAILABLE</span>;
export const orNA = (v: ReactNode) => (v === null || v === undefined || v === "" ? <NA /> : v);

export const rm = (n: number | null | undefined) => (n === null || n === undefined ? null : `RM${n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export const int = (n: number | null | undefined) => (n === null || n === undefined ? null : n.toLocaleString("en-MY"));
export const pct = (n: number | null) => (n === null ? null : `${(n * 100).toFixed(1)}%`);

const STATUS: Record<string, [string, string, LucideIcon]> = {
  pending: ["Pending approval", "text-warn", Clock], approved: ["Approved", "text-good", Check], rejected: ["Rejected", "text-bad", Ban], revision_requested: ["Revision requested", "text-info", Pencil],
  planned: ["Planned", "text-soft", CircleDashed], scripting: ["Writing", "text-info", Loader], scripted: ["Waiting to render", "text-info", Loader], rendering: ["Rendering", "text-info", Loader],
  completed: ["Completed", "text-good", Check], failed: ["Failed", "text-bad", AlertTriangle], blocked: ["Blocked", "text-warn", AlertTriangle], cancelled: ["Cancelled", "text-soft", Ban],
  queued: ["Queued", "text-soft", Clock], running: ["Working", "text-info", Loader], succeeded: ["Done", "text-good", Check], idle: ["Answered", "text-good", Check],
  researched: ["Researched", "text-soft", CircleDashed], shortlisted: ["Shortlisted", "text-info", Check], recommended: ["Recommended", "text-good", Check],
};
/** Always an icon and a word, so status never depends on colour alone. */
export function Status({ id }: { id: string }) {
  const [text, tone, Icon] = STATUS[id] ?? [id, "text-soft", CircleDashed];
  return <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${tone}`}><Icon size={14} className="shrink-0" aria-hidden />{text}</span>;
}
export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  return <div role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} className="h-2 overflow-hidden rounded-full bg-tint"><div className="h-full rounded-full bg-brand" style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} /></div>;
}
export const videoState = (v: { production_status: string; approval_status: string | null }) => (v.production_status === "completed" ? v.approval_status! : v.production_status);

export function VideoCard({ v, src }: { v: { id: string; title: string; product: string; duration_seconds: number | null; quality_score: number | null; approval_status: string | null; production_status: string; thumbnail_path: string | null; meta?: ReactNode }; src?: string }) {
  return (
    <Link href={`/bank/${v.id}`} className="group block min-w-0">
      <div className="relative aspect-[9/16] overflow-hidden rounded-xl border border-line bg-sunken">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src && <img src={src} alt="" loading="lazy" className="size-full object-cover transition-transform group-hover:scale-[1.02]" />}
        {v.duration_seconds !== null && <span className="num absolute bottom-2 right-2 rounded bg-black/75 px-1.5 py-0.5 text-xs font-medium text-white">{Math.round(v.duration_seconds)}s</span>}
      </div>
      <p className="mt-2 line-clamp-2 text-sm font-semibold group-hover:underline">{v.title}</p>
      <p className="truncate text-xs text-soft">{v.product}</p>
      <div className="mt-1"><Status id={videoState(v)} /></div>
      {v.meta}
    </Link>
  );
}

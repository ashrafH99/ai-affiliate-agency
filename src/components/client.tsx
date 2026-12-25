"use client";
import { Check, Copy, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { ActionState } from "@/app/actions";

type Action = (state: ActionState, form: FormData) => Promise<ActionState>;

/** A form wired to a server action. Typed text survives an error; `reset` clears it after success. */
export function ActionForm({ action, children, className, reset, ask }: { action: Action; children: ReactNode; className?: string; reset?: boolean; ask?: string }) {
  const [state, run, pending] = useActionState(action, null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (reset && state?.ok) form.current?.reset(); }, [state, reset]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (ask && !window.confirm(ask)) return;
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => run(data));
  };
  return (
    <form ref={form} onSubmit={submit}>
      <fieldset disabled={pending} className={`min-w-0 ${className ?? ""}`}>
        {children}
        {state?.message && <p role={state.ok ? "status" : "alert"} className={`basis-full text-sm ${state.ok ? "text-good" : "text-bad"}`}>{state.message}</p>}
      </fieldset>
    </form>
  );
}

export function CopyButton({ text, label, small }: { text: string; label: string; small?: boolean }) {
  const [state, set] = useState<"idle" | "done" | "failed">("idle");
  useEffect(() => { if (state === "idle") return; const t = setTimeout(() => set("idle"), 2000); return () => clearTimeout(t); }, [state]);
  const Icon = state === "done" ? Check : Copy;
  return (
    <button type="button" className={`btn-line ${small ? "min-h-8! px-2.5! text-xs!" : ""}`} onClick={() => navigator.clipboard.writeText(text).then(() => set("done"), () => set("failed"))}>
      <Icon size={15} aria-hidden /><span aria-live="polite">{state === "done" ? "Copied" : state === "failed" ? "Copy failed" : label}</span>
    </button>
  );
}

/** Keeps the page current while the team works, but never while someone is typing or watching a video. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      const typing = document.activeElement?.matches("input, textarea, select");
      const playing = [...document.querySelectorAll("video")].some((v) => !v.paused || v.currentTime > 0);
      if (!document.hidden && !typing && !playing) router.refresh();
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}

export function NavLinks({ items }: { items: { href: string; label: string; icon: ReactNode; count?: number }[] }) {
  const path = usePathname();
  const active = (h: string) => (h === "/" ? path === "/" : path === h || path.startsWith(`${h}/`));
  return (
    <ul className="space-y-0.5">
      {items.map((i) => (
        <li key={i.href}>
          <Link href={i.href} aria-current={active(i.href) ? "page" : undefined}
            className="flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-[#b9cdc4] hover:bg-white/8 hover:text-white aria-[current=page]:bg-white/12 aria-[current=page]:text-white">
            {i.icon}<span className="grow">{i.label}</span>
            {i.count ? <span className="num rounded-full bg-[#4cc79a] px-2 py-0.5 text-xs font-bold text-[#06231a]">{i.count}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
/** The same navigation on small screens, closed again after each choice. */
export function MobileMenu({ children }: { children: ReactNode }) {
  const path = usePathname(), ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => { ref.current?.removeAttribute("open"); }, [path]);
  return (
    <details ref={ref} className="lg:hidden">
      <summary className="flex size-10 list-none items-center justify-center rounded-lg text-white hover:bg-white/10 [&::-webkit-details-marker]:hidden" aria-label="Menu"><Menu size={20} aria-hidden /></summary>
      <div className="absolute inset-x-0 top-full z-20 bg-rail p-3 shadow-xl">{children}</div>
    </details>
  );
}

export interface Bar { label: string; value: number | null; note: string }
/** One measure across groups. The value is printed on every bar, and hover or focus shows the sample behind it. */
export function BarList({ measures }: { measures: { name: string; format: "number" | "percent" | "money"; bars: Bar[] }[] }) {
  const [at, setAt] = useState(0);
  const m = measures[at]!, max = Math.max(...m.bars.map((b) => b.value ?? 0), 0);
  const show = (v: number) => (m.format === "percent" ? `${(v * 100).toFixed(1)}%` : m.format === "money" ? `RM${v.toFixed(2)}` : Math.round(v).toLocaleString("en-MY"));
  return (
    <div>
      <label className="mb-4 flex w-fit items-center gap-2 text-sm text-soft">Compare by
        <select className="field w-auto!" value={at} onChange={(e) => setAt(Number(e.target.value))}>{measures.map((x, i) => <option key={x.name} value={i}>{x.name}</option>)}</select>
      </label>
      <ul className="space-y-3">
        {[...m.bars].sort((a, b) => (b.value ?? -1) - (a.value ?? -1)).map((b) => (
          <li key={b.label} tabIndex={0} className="group relative">
            <div className="flex justify-between gap-3 text-sm"><span>{b.label}</span><span className="num font-semibold">{b.value === null ? "NOT AVAILABLE" : show(b.value)}</span></div>
            <div className="mt-1 h-3 border-l border-line"><div className="h-full rounded-r bg-series" style={{ width: max && b.value ? `${Math.max(0.5, (b.value / max) * 100)}%` : 0 }} /></div>
            <div role="tooltip" className="pointer-events-none absolute right-0 bottom-full z-10 mb-1 hidden rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs shadow-lg group-hover:block group-focus:block">{b.note}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

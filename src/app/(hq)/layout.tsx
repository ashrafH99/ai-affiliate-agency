import { CalendarDays, ChartNoAxesColumn, Clapperboard, LayoutDashboard, LogOut, MessagesSquare, PlugZap, Search, Settings, Users } from "lucide-react";
import type { ReactNode } from "react";
import { signOut } from "@/app/actions";
import { MobileMenu, NavLinks } from "@/components/client";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export default async function HqLayout({ children }: { children: ReactNode }) {
  await requireOwner();
  const [s, [n]] = await Promise.all([getSettings(), db()<{ pending: number; problems: number }[]>`select (select count(*)::int from videos where approval_status = 'pending') as pending, (select count(*)::int from ai_tasks where status in ('failed', 'blocked') and updated_at > now() - interval '7 days') as problems`]);
  const i = (I: typeof Users) => <I size={18} aria-hidden />;
  const items = [
    { href: "/", label: "Dashboard", icon: i(LayoutDashboard) }, { href: "/research", label: "Research", icon: i(Search) }, { href: "/room", label: "Collaboration room", icon: i(MessagesSquare) },
    { href: "/bank", label: "Video Bank", icon: i(Clapperboard), count: n!.pending }, { href: "/calendar", label: "Calendar", icon: i(CalendarDays) }, { href: "/performance", label: "Performance", icon: i(ChartNoAxesColumn) },
    { href: "/team", label: "Team and tasks", icon: i(Users), count: n!.problems }, { href: "/providers", label: "Providers", icon: i(PlugZap) }, { href: "/settings", label: "Settings", icon: i(Settings) },
  ];
  const nav = <><NavLinks items={items} /><form action={signOut} className="mt-4"><button className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-[#b9cdc4] hover:bg-white/8 hover:text-white">{i(LogOut)}Sign out</button></form></>;
  return (
    <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:bg-panel focus:p-3">Skip to content</a>
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between bg-rail px-4 lg:hidden"><p className="font-display font-bold text-white">{s.company_name}</p><MobileMenu>{nav}</MobileMenu></header>
      <nav aria-label="Main" className="sticky top-0 hidden h-dvh flex-col overflow-y-auto bg-rail p-3 lg:flex"><p className="px-3 pt-3 pb-6 font-display text-lg leading-tight font-bold text-white">{s.company_name}</p>{nav}</nav>
      <main id="main" className="mx-auto w-full max-w-7xl p-4 sm:p-8">{children}</main>
    </div>
  );
}

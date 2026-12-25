import { checkProvider, toggleProvider } from "@/app/actions";
import { ActionForm } from "@/components/client";
import { Card, PageHead, rm } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { monthlyApiSpend } from "@/lib/costs";
import { db } from "@/lib/db";
import { productionBlockers, providerStates, type ProviderKind } from "@/lib/providers";
import { getSettings } from "@/lib/settings";
import { fmt } from "@/lib/time";

export const metadata = { title: "Providers" };
const KINDS: [ProviderKind[], string, string][] = [[["text"], "AI text", "One is required."], [["voice"], "Voice", "One is required."], [["video", "image"], "Footage and images", "Optional. Without them, videos use your product media and designed text scenes."], [["render"], "Editing and rendering", "Required."]];
export default async function Providers() {
  await requireOwner();
  const [s, states, blockers, spend, used] = await Promise.all([getSettings(), providerStates(), productionBlockers(), monthlyApiSpend(),
    db()<{ provider: string; myr: number }[]>`select provider, sum(coalesce(actual_myr, estimated_myr)) as myr from api_usage where status <> 'released' and created_at > now() - interval '30 days' group by 1`]);
  return (
    <>
      <PageHead title="Providers" sub={`Paid calls stop at your limit of ${rm(spend.limit)} a month. ${rm(spend.spent)} is used so far.`} />
      <p className="mb-6 rounded-xl border border-line bg-panel p-4 text-sm">{blockers.length ? <><span className="font-semibold text-warn">Videos cannot be finished yet.</span> Missing {blockers.join("; and ")}.</> : <span className="font-semibold text-good">Everything needed to produce videos is connected.</span>} Keys are never shown or stored here. Add them as environment variables on the server, then restart the app and the worker.</p>
      <div className="space-y-6">{KINDS.map(([kinds, title, note]) => <Card key={title} title={title} aside={<span className="text-sm text-soft">{note}</span>}>
        <ul className="divide-y divide-line">{states.filter((x) => kinds.includes(x.provider.kind)).map((x) => { const p = x.provider, cost = used.find((u) => u.provider === p.id)?.myr; return (
          <li key={p.id} className="flex flex-wrap items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"><div className="min-w-0 grow basis-80 text-sm">
            <h3 className="text-base font-semibold">{p.name} <span className={`ml-1 font-sans text-sm font-medium ${x.ready ? "text-good" : x.enabled ? "text-warn" : "text-soft"}`}>{x.ready ? "Ready" : x.enabled ? "Not set up" : "Off"}</span></h3>
            <p className="text-soft">{p.purpose}</p><p className="mt-1">{p.cost().replace(/\.$/, "")}.{cost ? ` ${rm(cost)} in the last 30 days.` : ""}</p>
            <p className="mt-1">{x.missing.length ? <>Set <code className="rounded bg-sunken px-1 text-xs">{x.missing.join(", ")}</code></> : p.requires.length ? "Configured." : "No API key needed."}</p>
            {x.lastTestedAt && <p className={`mt-1 ${x.lastOk ? "text-good" : "text-bad"}`}>Last check {fmt(x.lastTestedAt, s.timezone, "d LLL, h:mm a")}: {x.lastMessage}</p>}</div>
            <div className="flex flex-wrap gap-2">{x.configured && <ActionForm action={checkProvider} className="flex max-w-60 flex-wrap gap-2"><input type="hidden" name="id" value={p.id} /><button className="btn-line">Test connection</button></ActionForm>}<ActionForm action={toggleProvider}><input type="hidden" name="id" value={p.id} /><button name="on" value={String(!x.enabled)} className="btn-line">{x.enabled ? "Disable" : "Enable"}</button></ActionForm></div></li>); })}</ul></Card>)}</div>
    </>
  );
}

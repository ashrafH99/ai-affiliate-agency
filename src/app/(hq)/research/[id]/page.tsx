import { notFound } from "next/navigation";
import { z } from "zod";
import { decideProduct, deleteMedia, produceProduct, sendMessage, updateProduct, uploadMedia } from "@/app/actions";
import { ActionForm, AutoRefresh } from "@/components/client";
import { Card, Empty, int, orNA, PageHead, rm, Status } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { label, RIGHTS_LABEL } from "@/lib/labels";
import type { ScoreResult } from "@/lib/scoring";
import { DIMENSIONS, getSettings } from "@/lib/settings";
import { signedUrls } from "@/lib/storage";
import { loadProducts } from "@/lib/team/context";
import { fmt } from "@/lib/time";

export const metadata = { title: "Product" };
const NAME = { demand: "Demand", momentum: "Sales momentum", commission: "Commission potential", competition: "Competition", content: "Content potential", pricing: "Pricing" };
const web = (u: string | null) => (u && /^https?:\/\//i.test(u) ? u : null);

export default async function Product({ params }: { params: Promise<{ id: string }> }) {
  await requireOwner();
  const id = (await params).id;
  if (!z.uuid().safeParse(id).success) notFound();
  const [p] = await loadProducts({ ids: [id] });
  if (!p) notFound();
  const s = await getSettings();
  const [[row], [score], research, media] = await Promise.all([
    db()<{ verified_facts: { text: string; source: string }[]; stage_reasons: string[]; last_researched_at: Date }[]>`select verified_facts, stage_reasons, last_researched_at from products where id = ${id}`,
    db()<{ total: number; evidence_coverage: number; breakdown: ScoreResult["breakdown"] }[]>`select * from product_scores where product_id = ${id} order by created_at desc limit 1`,
    db()<{ id: string; source: string; source_url: string | null; captured_at: Date; units_sold_30d: number | null; price_myr: number | null; evidence: unknown }[]>`select * from product_research where product_id = ${id} order by captured_at desc limit 20`,
    db()<{ id: string; kind: string; storage_path: string; rights_basis: string; rights_note: string }[]>`select * from media_assets where product_id = ${id} order by created_at desc`,
  ]);
  const urls = await signedUrls(media.map((m) => m.storage_path));
  const figures: [string, React.ReactNode][] = [
    ["Price", rm(p.price_myr)], ["Commission rate", p.commission_rate === null ? null : `${p.commission_rate}%`], ["Estimated commission per sale", p.price_myr !== null && p.commission_rate !== null ? rm((p.price_myr * p.commission_rate) / 100) : null],
    ["Sold in 7 days", int(p.units_sold_7d)], ["Sold in 30 days", int(p.units_sold_30d)], ["Sold in total", int(p.units_sold_total)], ["7-day growth", p.growth_pct_7d === null ? null : `${p.growth_pct_7d}%`],
    ["Creators promoting it", int(p.creator_count)], ["Videos featuring it", int(p.video_count)], ["Rating", p.rating], ["Reviews", int(p.review_count)], ["Shop", p.shop_name],
  ];
  return (
    <>
      <AutoRefresh seconds={30} />
      <PageHead title={p.name} sub={<span className="flex flex-wrap items-center gap-x-4 gap-y-1"><Status id={p.stage} /><span>{p.category ?? "No category"}</span><span>Last researched {fmt(row!.last_researched_at, s.timezone, "d LLL yyyy")}</span>{web(p.product_url) && <a href={web(p.product_url)!} target="_blank" rel="noreferrer" className="font-medium text-brand hover:underline">Open product page</a>}</span>}>
        <ActionForm action={decideProduct} className="flex flex-wrap gap-2"><input type="hidden" name="id" value={id} />
          {p.ceo_decision !== "picked" && <button name="decision" value="picked" className="btn-line">Pick</button>}{p.ceo_decision !== "dropped" && <button name="decision" value="dropped" className="btn-bad">Drop</button>}{p.ceo_decision && <button name="decision" value="clear" className="btn-line">Undo my choice</button>}
        </ActionForm>
        {p.stage !== "rejected" && <ActionForm action={produceProduct} className="flex flex-wrap gap-2"><input type="hidden" name="id" value={id} /><button className="btn-main">Make videos</button></ActionForm>}
      </PageHead>
      {row!.stage_reasons.length > 0 && <p className="mb-6 rounded-xl border border-line bg-panel p-4 text-sm"><span className="font-semibold">Why it was not chosen:</span> {row!.stage_reasons.join(". ")}.</p>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card title={score ? `Score: ${Math.round(score.total)} out of 100` : "Score"} aside={score && <span className="text-sm text-soft">Evidence for {Math.round(score.evidence_coverage * 100)}% of the score</span>}>
            {score ? <ul className="space-y-4">{DIMENSIONS.map((d) => { const b = score.breakdown[d]; return (
              <li key={d}><div className="flex justify-between gap-3 text-sm"><span className="font-semibold">{NAME[d]}</span><span className="num">{b.points.toFixed(1)} of {b.weight}</span></div>
                <div className="my-1.5 h-2 rounded-full bg-tint"><div className="h-full rounded-full bg-brand" style={{ width: `${b.weight ? (b.points / b.weight) * 100 : 0}%` }} /></div><p className="text-xs text-soft">{b.why}.</p></li>); })}</ul> : <Empty>Not scored yet.</Empty>}
          </Card>
          <Card title="Recorded figures"><dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">{figures.map(([k, v]) => <div key={k}><dt className="text-xs text-soft">{k}</dt><dd className="num font-semibold">{orNA(v)}</dd></div>)}</dl></Card>
          <Card title="Analyst’s view" aside={p.analysis && <span className="text-sm text-soft">AI estimate, confidence: {p.analysis.confidence}</span>}>
            {p.analysis ? <div className="space-y-4 text-sm"><p>{p.analysis.why_promote}</p>
              {([["Target audience", [p.analysis.target_audience]], ["Advantages", p.analysis.advantages], ["Customer objections", p.analysis.objections], ["Competitors", [p.analysis.competitor_view]], ["Content opportunities", p.analysis.content_opportunities]] as const).map(([h, l]) => <div key={h}><h3 className="font-semibold">{h}</h3><ul className="mt-1 list-disc space-y-1 pl-5 text-soft">{l.map((x) => <li key={x}>{x}</li>)}</ul></div>)}</div>
              : <Empty>NOT AVAILABLE. Mei Ling analyses shortlisted products when an AI text provider is connected.</Empty>}
          </Card>
          <Card title="Evidence">
            <ul className="divide-y divide-line text-sm">{research.map((r) => <li key={r.id} className="py-3 first:pt-0"><p className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{web(r.source_url) ? <a href={web(r.source_url)!} target="_blank" rel="noreferrer" className="break-all text-brand hover:underline">{r.source_url}</a> : r.source === "csv" ? "CSV you imported" : r.source === "owner" ? "Entered by you" : r.source}</span><span className="text-soft">{fmt(r.captured_at, s.timezone, "d LLL yyyy, h:mm a")}</span></p>
              {Array.isArray(r.evidence) && r.evidence.length > 0 && <ul className="mt-1 list-disc space-y-1 pl-5 text-soft">{r.evidence.map((e, i) => <li key={i} className="break-words">{typeof e === "string" ? e : Object.values(e as Record<string, unknown>).filter((x) => typeof x === "string").join(" · ")}</li>)}</ul>}</li>)}</ul>
          </Card>
        </div>
        <div className="min-w-0 space-y-6">
          <Card title="Facts the scripts may use">
            <ActionForm action={updateProduct} className="space-y-3"><input type="hidden" name="id" value={id} />
              <div className="grid grid-cols-2 gap-3"><div><label className="label" htmlFor="price">Price, RM</label><input id="price" name="price" inputMode="decimal" defaultValue={p.price_myr ?? ""} className="field" /></div><div><label className="label" htmlFor="commission">Commission, %</label><input id="commission" name="commission" inputMode="decimal" defaultValue={p.commission_rate ?? ""} className="field" /></div></div>
              <div><label className="label" htmlFor="facts">One checked fact per line</label><textarea id="facts" name="facts" rows={6} defaultValue={p.facts.join("\n")} className="field" /><p className="hint">At least 2 are needed. Nothing else about the product may be claimed.</p></div>
              <button className="btn-line">Save and score again</button>
            </ActionForm>
          </Card>
          <Card title="Product photos and clips">
            {media.length > 0 && <ul className="mb-4 grid grid-cols-3 gap-3">{media.map((m) => <li key={m.id} className="text-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {m.kind === "product_image" ? <img src={urls.get(m.storage_path)} alt={m.rights_note} className="aspect-square w-full rounded-lg border border-line object-cover" /> : <video src={urls.get(m.storage_path)} muted className="aspect-square w-full rounded-lg border border-line object-cover" />}
              <p className="mt-1 text-soft">{label(RIGHTS_LABEL, m.rights_basis)}</p><ActionForm action={deleteMedia} ask="Remove this file?"><input type="hidden" name="id" value={m.id} /><button className="font-medium text-bad hover:underline">Remove</button></ActionForm></li>)}</ul>}
            <ActionForm action={uploadMedia} reset className="space-y-3"><input type="hidden" name="product_id" value={id} />
              <div><label className="label" htmlFor="media">Image or MP4</label><input id="media" name="file" type="file" accept="image/*,video/mp4" className="field" /></div>
              <div><label className="label" htmlFor="rights">Why you may use it</label><select id="rights" name="rights_basis" required defaultValue="" className="field"><option value="" disabled>Choose one</option>{Object.entries(RIGHTS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div><label className="label" htmlFor="note">Note, optional</label><input id="note" name="rights_note" className="field" /></div>
              <div className="flex flex-wrap gap-2"><button className="btn-line">Upload</button>{web(p.image_url) && <button name="use_listing_image" value="1" className="btn-line">Use the listing image</button>}</div>
            </ActionForm>
          </Card>
          <Card title="Ask the team">
            <ActionForm action={sendMessage} className="space-y-3"><input type="hidden" name="product_id" value={id} /><label className="sr-only" htmlFor="message">Message</label><textarea id="message" name="message" rows={3} required className="field" placeholder="Is this product worth promoting?" /><button className="btn-line">Start a meeting</button></ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}

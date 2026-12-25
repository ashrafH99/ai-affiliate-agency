import Link from "next/link";
import { addProduct, importCsv, researchNow } from "@/app/actions";
import { ActionForm, AutoRefresh } from "@/components/client";
import { Card, Empty, int, orNA, PageHead, rm, Status } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { readyProviders, RESEARCH_MISSING } from "@/lib/providers";
import { getSettings } from "@/lib/settings";
import { loadProducts } from "@/lib/team/context";

export const metadata = { title: "Research" };
const STAGES = [["", "All"], ["recommended", "Recommended"], ["shortlisted", "Shortlisted"], ["researched", "Researched"], ["rejected", "Rejected"]] as const;
export default async function Research({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  await requireOwner();
  const q = await searchParams, stage = STAGES.some(([k]) => k === q.stage) ? q.stage! : "";
  const [s, ready, products] = await Promise.all([getSettings(), readyProviders(), loadProducts({ stages: stage ? [stage] : undefined, limit: 200 })]);
  return (
    <>
      <AutoRefresh seconds={20} />
      <PageHead title="Research" sub="Every figure comes from a recorded source. A missing figure is shown as NOT AVAILABLE and earns no points." />
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card title="Ask Aina to research">
          {ready.has("claude") ? (
            <ActionForm action={researchNow} className="space-y-3"><div><label className="label" htmlFor="focus">What to look for</label><input id="focus" name="focus" className="field" placeholder={s.research_focus} /></div><button className="btn-main">Find 10 products</button></ActionForm>
          ) : <p className="text-sm text-soft">Automatic research is not connected. Missing {RESEARCH_MISSING}.</p>}
        </Card>
        <Card title="Import a CSV">
          <ActionForm action={importCsv} reset className="space-y-3">
            <div><label className="label" htmlFor="file">Export from an affiliate marketplace or data tool</label><input id="file" name="file" type="file" accept=".csv,text/csv" required className="field" /></div>
            <p className="hint">Needs a product name column. Price, commission, sales, creators, rating, reviews, link and facts are read when present.</p>
            <button className="btn-line">Import</button>
          </ActionForm>
        </Card>
        <Card title="Add one product">
          <ActionForm action={addProduct} reset className="space-y-3">
            <div><label className="label" htmlFor="name">Name</label><input id="name" name="name" required minLength={3} className="field" /></div>
            <details className="group space-y-3"><summary className="text-sm font-medium text-brand">Link, price, commission and facts</summary>
              <div className="mt-3"><label className="label" htmlFor="product_url">Product link</label><input id="product_url" name="product_url" type="url" className="field" /></div>
              <div className="grid grid-cols-2 gap-3"><div><label className="label" htmlFor="price">Price, RM</label><input id="price" name="price" inputMode="decimal" className="field" /></div><div><label className="label" htmlFor="commission">Commission, %</label><input id="commission" name="commission" inputMode="decimal" className="field" /></div></div>
              <div><label className="label" htmlFor="category">Category</label><input id="category" name="category" className="field" /></div>
              <div><label className="label" htmlFor="facts">Facts you have checked, one per line</label><textarea id="facts" name="facts" rows={3} className="field" /><p className="hint">Scripts may only claim what is written here. Use Bahasa Melayu.</p></div>
            </details>
            <button className="btn-line">Add product</button>
          </ActionForm>
        </Card>
      </div>
      <nav aria-label="Filter by stage" className="mb-4 flex flex-wrap gap-2">{STAGES.map(([k, name]) => <Link key={k} href={k ? `/research?stage=${k}` : "/research"} aria-current={k === stage ? "true" : undefined} className="btn-line min-h-9! aria-[current=true]:bg-brand aria-[current=true]:text-on-brand">{name}</Link>)}</nav>
      <Card className="p-0!">
        {products.length ? (
          <div className="overflow-x-auto"><table className="table-x">
            <thead><tr><th>Product</th><th className="text-right">Score</th><th>Stage</th><th className="text-right">Price</th><th className="text-right">Commission</th><th className="text-right">Per sale</th><th className="text-right">Sold, 30 days</th><th className="text-right">Rating</th></tr></thead>
            <tbody>{products.map((p) => (
              <tr key={p.id} className="hover:bg-sunken">
                <td className="min-w-56"><Link href={`/research/${p.id}`} className="font-semibold hover:underline">{p.name}</Link><p className="text-xs text-soft">{p.category ?? "No category"}{p.ceo_decision ? `, ${p.ceo_decision} by you` : ""}</p></td>
                <td className="num text-right text-base font-bold">{p.total === null ? orNA(null) : Math.round(p.total)}</td><td><Status id={p.stage} /></td>
                <td className="num text-right">{orNA(rm(p.price_myr))}</td><td className="num text-right">{orNA(p.commission_rate === null ? null : `${p.commission_rate}%`)}</td>
                <td className="num text-right">{orNA(p.price_myr !== null && p.commission_rate !== null ? rm((p.price_myr * p.commission_rate) / 100) : null)}</td>
                <td className="num text-right">{orNA(int(p.units_sold_30d))}</td><td className="num text-right">{orNA(p.rating)}</td>
              </tr>))}</tbody>
          </table></div>
        ) : <div className="p-5"><Empty>No products here yet. Import a CSV or add one above.</Empty></div>}
      </Card>
    </>
  );
}

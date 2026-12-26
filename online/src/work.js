// What the staff do: find products, plan the week, write, draw and produce.
import { checkScript, findCounterfeit, findProhibited, similarity } from "../../src/lib/compliance";
import { FORMAT_IDS, FORMAT_LABEL, HOOK_STYLE_IDS } from "../../src/lib/labels";
import { scoreProduct, screenProduct } from "../../src/lib/scoring";
import { Problem, TEAM, addDays, assets, canSearch, claude, data, explain, list, log, monday, num, put, rm, role, store, str, tiktokId, tiktokPage, today } from "./core.js";
import { addVoice } from "./voice.js";
import { explainer, storyboard } from "./explain.js";
import { canMakeVideo, loadPicture, makeVideo, readDrawing } from "./studio.js";

export const job = { busy: false, title: "", step: "", progress: null, error: "", stop: null };
let changed = () => {};
export const notify = () => changed();
export const onChange = (f) => (changed = f);
export const step = (text, progress = null) => { job.step = text; job.progress = progress; changed(progress !== null); };

/** One piece of work at a time. A failure is shown, never hidden, and finished steps stay saved. */
export async function start(title, work) {
  if (job.busy) throw new Problem("The team is already working. Wait for it to finish, or press Stop.");
  const ctl = new AbortController(); Object.assign(job, { busy: true, title, step: "Starting", progress: null, error: "", stop: () => ctl.abort() }); changed();
  try { await work(ctl.signal); return true; } catch (e) { job.error = explain(e); if (e?.code !== "cancelled") log("operations", `${title}: ${job.error}`, false); return false; }
  finally { Object.assign(job, { busy: false, step: "", progress: null, stop: null }); changed(); }
}
/** Claude replies used so far, so each video can show what it took from the plan. */
let replies = 0;
export const counted = () => replies;
export const ask = async (who, prompt, signal, more = {}) => {
  if (signal?.aborted) throw { code: "cancelled" };
  const own = list(data.chats.get(who)?.messages).filter((m) => m.a === "ceo").slice(-8).map((m) => `- ${m.t}`).join("\n");
  const text = `${role(who)}${own ? `\n\nThe CEO told you this privately. Follow any standing instructions in it, and do not mention it to anyone:\n${own}` : ""}\n\n${prompt}`;
  replies++; return (await claude()).json(text, { cache: false, signal, ...more });
};

/** Like ask, but also returns the pages the search really found, so links can be checked against them. */
export const searchWeb = async (who, prompt, signal) => {
  if (signal?.aborted) throw { code: "cancelled" };
  replies++; const r = await (await claude())(`${role(who)}\n\n${prompt}`, { cache: false, signal, webSearch: true }), t = r.text;
  try { return { value: JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)), found: list(r.sources).map((s) => String(s.url)) }; } catch { throw { code: "invalid_json" }; }
};
const tiktokLink = (url, found) => { const page = tiktokPage(url), id = tiktokId(url); return page && { url: page, confirmed: found.some((f) => tiktokId(f) === id), at: Date.now() }; };

/* Products */
export const facts = (p) => list(p.facts).map((f) => f.text);
export function assess(p) {
  const s = scoreProduct({ price_myr: p.price_myr ?? null, commission_rate: p.commission_rate ?? null, units_sold_7d: p.units_sold_7d ?? null, units_sold_30d: p.units_sold_30d ?? null, units_sold_total: p.units_sold_total ?? null, growth_pct_7d: p.growth_pct_7d ?? null, previous_units_sold_30d: null, creator_count: p.creator_count ?? null, video_count: p.video_count ?? null, rating: p.rating ?? null, review_count: p.review_count ?? null, verified_fact_count: facts(p).length, has_authorized_media: list(p.media).length > 0 }, data.settings.weights);
  const text = [p.name, p.category, ...facts(p)].join(" ");
  return { ...s, ...screenProduct({ prohibited: findProhibited(text), counterfeit: findCounterfeit(text), facts: facts(p).length, rating: p.rating ?? null, reviews: p.review_count ?? null, total: s.total, minScore: 0 }) };
}
export const usable = (p) => { const a = assess(p); return p.stage !== "dropped" && !a.rejected && facts(p).length >= 2; };
export const ranked = () => [...data.products.values()].map((p) => ({ p, a: assess(p) })).sort((x, y) => (y.p.stage === "picked") - (x.p.stage === "picked") || (x.p.stage === "dropped") - (y.p.stage === "dropped") || y.a.total - x.a.total);
const key = (n) => n.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export async function addProduct(p) {
  const old = [...data.products.values()].find((x) => key(x.name) === key(p.name)), next = old ?? { id: crypto.randomUUID(), stage: "new", facts: [], sources: [], media: [], at: Date.now() };
  for (const [k, v] of Object.entries(p)) if (v != null && v !== "" && !["facts", "sources", "tiktok"].includes(k)) next[k] = v;
  if (p.tiktok && (p.tiktok.confirmed || !next.tiktok?.confirmed)) next.tiktok = p.tiktok;
  const seen = new Set(facts(next).map(key)); next.facts = [...next.facts, ...list(p.facts).filter((f) => !seen.has(key(f.text)))].slice(0, 20);
  const urls = new Set(next.sources.map((s) => s.url)); next.sources = [...next.sources, ...list(p.sources).filter((s) => !urls.has(s.url))].slice(0, 10);
  data.products.set(next.id, next); await put("products", next); return { product: next, isNew: !old };
}
export async function research(brief, signal, count = data.settings.products) {
  if (!(await canSearch())) throw new Problem("Aina cannot search the web here, because web search is off for your Claude account. Add products by hand or import a CSV on the Research page.");
  step("Aina is searching the web for products");
  const known = [...data.products.values()].map((p) => p.name).slice(-60).join("; ") || "none";
  const { value: r, found } = await searchWeb("researcher", `Search the web and find up to ${count} specific physical products that suit short TikTok Shop videos for Malaysian buyers.
Focus: ${brief || data.settings.focus}.
Already on file, so do not repeat: ${known}.
Prefer products under RM80 that are easy to show in a simple animation and whose features are published. Search TikTok Shop Malaysia first: its product pages are at https://shop-my.tiktok.com/pdp/ followed by a number, so include "TikTok Shop Malaysia" and Malay product words in your searches. Then use trend rankings, reviews and other Malaysian listings.
"tiktok_url" is the exact address of that same product's page on shop-my.tiktok.com, copied from a search result. Use null when no result shows it. Never build, guess or complete an address, and never use an Indonesian or American page.
Record only what a page you found actually says. Leave a figure null when no page gives it. Never estimate.
Return only JSON: {"products":[{"name":"specific product name, max 80 characters","category":"","tiktok_url":"https://shop-my.tiktok.com/pdp/..." or null,"price_myr":number or null,"commission_rate":percent or null,"units_sold_30d":number or null,"units_sold_total":number or null,"rating":0-5 or null,"review_count":number or null,"facts":["2 to 6 concrete features in Bahasa Melayu, as stated by the source"],"why":"one sentence on why it could work as a video, clearly your opinion","sources":[{"url":"https://...","title":""}]}],"note":"one honest sentence on what you could not find"}`, signal);
  let added = 0, skipped = 0; const missing = [], fresh = [];
  for (const x of list(r?.products).slice(0, count)) {
    const name = str(x?.name, 80), sources = list(x?.sources).map((s) => ({ url: str(s?.url, 500), title: str(s?.title, 120) })).filter((s) => /^https:\/\//.test(s.url)), tiktok = tiktokLink(x?.tiktok_url, found), fs = list(x?.facts).map((f) => str(f, 200)).filter((f) => f.length > 2).slice(0, 8);
    if (tiktok && !sources.some((s) => tiktokId(s.url) === tiktokId(tiktok.url))) sources.unshift({ url: tiktok.url, title: "TikTok Shop Malaysia" });
    if (name.length < 3 || !sources.length || findProhibited(name) || findCounterfeit(name)) { skipped++; continue; }
    const { product, isNew } = await addProduct({ name, tiktok, category: str(x.category, 60), price_myr: num(x.price_myr, 0.1, 1e5), commission_rate: num(x.commission_rate, 0, 100), units_sold_30d: num(x.units_sold_30d), units_sold_total: num(x.units_sold_total), rating: num(x.rating, 0, 5), review_count: num(x.review_count), why: str(x.why, 300), origin: "web", researched: Date.now(), facts: fs.map((text) => ({ text, source: sources[0].url })), sources });
    if (isNew) { added++; fresh.push(product); } if (!product.tiktok) missing.push(product);
  }
  if (missing.length) await optional(() => findLinks(missing, signal));
  if (fresh.length) await optional(() => analyse(fresh, signal));
  log("researcher", `Found ${added} new product${added === 1 ? "" : "s"}${skipped ? `, and left out ${skipped} without a usable source` : ""}. ${str(r?.note, 200)}`);
  if (!added && !data.products.size) throw new Problem("Aina found no products with a usable source. Try a more specific focus.");
  return added;
}

/** Extra steps may come back unusable without spoiling the main one. Limits, Stop and permission still end the work. */
export const optional = async (f) => { try { return await f(); } catch (e) { if (e?.code !== "invalid_json" && e?.code !== "upstream_error") throw e; } };
/** Mei Ling's reading of a product. It is stored apart from the facts, because scripts may only claim facts. */
export async function analyse(products, signal, web = false) {
  step(products.length === 1 ? `Mei Ling is studying "${products[0].name}"` : `Mei Ling is studying ${products.length} products`);
  const search = web && (await canSearch()), prompt = `Give your view of each product below as a short-video affiliate product in Malaysia.\n${products.map((p, i) => `${i + 1}. ${p.name}; price ${rm(p.price_myr) ?? "unknown"}; facts: ${facts(p).join(" | ") || "none recorded"}`).join("\n")}\n\n${search ? "Search the web for similar products sold in Malaysia, and name real alternatives with their prices only where a page shows them." : "You cannot look anything up now, so describe the kinds of alternatives buyers compare it with. Do not name shops, prices or sales."}\nThese are judgements, so never write a figure that you were not given${search ? " or did not find" : ""}. Advantages must follow from the recorded facts.\nReturn only JSON: {"views":[{"number":1,"audience":"who buys it, specifically","advantages":["2 to 4"],"objections":["2 or 3 doubts a buyer would have"],"competitors":"one or two sentences","gap":"what most videos about it miss, one sentence","ideas":["2 or 3 video situations"]}]}`;
  const { value, found } = search ? await searchWeb("analyst", prompt, signal) : { value: await ask("analyst", prompt, signal), found: [] };
  let n = 0; for (const x of list(value?.views)) {
    const p = products[num(x?.number, 1, products.length) - 1], audience = str(x?.audience), few = (v) => list(v).map((t) => str(t, 200)).filter(Boolean).slice(0, 4); if (!p || !audience) continue;
    p.view = { audience, advantages: few(x.advantages), objections: few(x.objections), competitors: str(x.competitors, 600), gap: str(x.gap), ideas: few(x.ideas), at: Date.now(), searched: search, sources: found.filter((u) => /^https:\/\//.test(u)).slice(0, 5) }; await put("products", p); n++;
  }
  if (!n) throw { code: "invalid_json" }; log("analyst", `Studied ${n} product${n === 1 ? "" : "s"}`);
}
/** The best ten that can be made now, and the best five of those. */
export const shortlist = () => ranked().filter(({ p }) => usable(p)).slice(0, 10).map(({ p }) => p.id);

/** Looks for the exact TikTok Shop Malaysia page of products already on file. */
export async function findLinks(products, signal) {
  if (!(await canSearch())) throw new Problem("Aina cannot search the web here, because web search is off for your Claude account.");
  step(products.length === 1 ? `Aina is looking for "${products[0].name}" on TikTok Shop` : `Aina is looking for ${products.length} products on TikTok Shop`);
  const { value, found } = await searchWeb("researcher", `Find the TikTok Shop Malaysia page of each product below. Those pages are at https://shop-my.tiktok.com/pdp/ followed by a number. Search for each one separately, with "TikTok Shop Malaysia" and its Malay name.\n${products.map((p, i) => `${i + 1}. ${p.name}`).join("\n")}\n\nReturn a page only if a search result shows it and it sells that same product, or for an unbranded product the same kind of item. Copy the address exactly. Never build, guess or complete one. Leave out products you could not find.\nReturn only JSON: {"links":[{"number":1,"url":"https://shop-my.tiktok.com/pdp/...","title":"title of the page"}]}`, signal);
  let n = 0; for (const x of list(value?.links)) {
    const p = products[num(x?.number, 1, products.length) - 1], tiktok = p && tiktokLink(x?.url, found); if (!tiktok) continue;
    tiktok.title = str(x.title, 120); await addProduct({ name: p.name, tiktok, sources: [{ url: tiktok.url, title: tiktok.title || "TikTok Shop Malaysia" }] }); n++;
  }
  log("researcher", `Found TikTok Shop pages for ${n} of ${products.length} product${products.length === 1 ? "" : "s"}`); return n;
}

/* Planning */
export const label = (v) => FORMAT_LABEL[v] ?? v;
const recent = () => [...data.videos.values()].sort((a, b) => b.created - a.created).slice(0, 15).map((v) => `- ${v.title}: ${str(v.concept?.angle, 120)}`).join("\n") || "none";
export function openSlots(n) {
  const taken = new Set([...data.videos.values()].filter((v) => v.stage !== "failed" && !v.of).map((v) => v.planned_for)), times = [...data.settings.slots].sort(), out = [];
  for (let week = addDays(monday(), 7), w = 0; out.length < n && w < 8; w++, week = addDays(week, 7)) {
    const free = []; for (let d = 0; d < 7; d++) for (const t of times) { const s = `${addDays(week, d)}T${t}:00+08:00`; if (!taken.has(s)) free.push(s); }
    const take = Math.min(n - out.length, free.length); for (let i = 0; i < take; i++) out.push(free[Math.floor((i * free.length) / take)]);
  }
  return out;
}
export async function plan(n, products, signal) {
  step("Danial is pitching ideas");
  const sheet = products.map((p, i) => `Product ${i + 1}: ${p.name}${p.price_myr ? `, ${rm(p.price_myr)}` : ""}\nFacts: ${facts(p).join(" | ")}${p.view ? `\nMei Ling\u2019s opinion, not facts: buyers are ${p.view.audience}; doubts: ${p.view.objections.join("; ")}; gap: ${p.view.gap}` : ""}`).join("\n\n"), wanted = Math.min(n * 2, 12);
  const first = await ask("creative", `Pitch ${wanted} different short-video concepts for these products. Spread them evenly, and never pitch the same situation twice.\n\n${sheet}\n\nRecent videos, so avoid repeating them:\n${recent()}\n${data.settings.lessons ? `\nWhat past results taught us: ${data.settings.lessons}\n` : ""}\nThe videos are 22 to 30 second flat-style animations with on-screen Bahasa Melayu text and music. There is no narrator, no camera and no real person.\nReturn only JSON: {"concepts":[{"product":product number,"title":"short title in Bahasa Melayu","format":"one of ${FORMAT_IDS.filter((f) => f !== "ai_scenes" && f !== "hybrid").join(", ")}","hook_style":"one of ${HOOK_STYLE_IDS.join(", ")}","angle":"the one idea that makes it worth watching","audience":"who, specifically","storyline":"2 or 3 sentences"}]}`, signal);
  const pitched = list(first?.concepts).map((c) => ({ product: products[num(c?.product, 1, products.length) - 1], title: str(c?.title, 90), format: FORMAT_IDS.includes(c?.format) ? c.format : "relatable", hook_style: HOOK_STYLE_IDS.includes(c?.hook_style) ? c.hook_style : "situation", angle: str(c?.angle), audience: str(c?.audience, 200), storyline: str(c?.storyline, 600) })).filter((c) => c.product && c.title && c.storyline);
  if (!pitched.length) throw new Problem("Danial's ideas came back incomplete. Try again.");
  step("Mei Ling is challenging the ideas");
  const verdict = await ask("analyst", `Danial pitched these video concepts:\n${pitched.map((c, i) => `${i + 1}. [${c.product.name}] ${c.title}: ${c.angle} ${c.storyline}`).join("\n")}\n\nChoose the ${Math.min(n, pitched.length)} strongest. Prefer a specific, relatable situation that the product's facts really support, and variety across the set. Reject generic ideas.\nReturn only JSON: {"chosen":[{"number":concept number,"why":"one frank sentence"}]}`, signal);
  const picks = []; for (const c of list(verdict?.chosen)) { const i = num(c?.number, 1, pitched.length); if (i && !picks.some((x) => x.i === i)) picks.push({ i, why: str(c.why) }); }
  for (let i = 1; picks.length < Math.min(n, pitched.length) && i <= pitched.length; i++) if (!picks.some((x) => x.i === i)) picks.push({ i, why: "" });
  const slots = openSlots(n), made = [];
  for (const [k, x] of picks.slice(0, n).entries()) {
    const { product, title, format, hook_style, ...concept } = pitched[x.i - 1];
    const v = { id: crypto.randomUUID(), product: product.id, productName: product.name, title, format, hook_style, concept: { ...concept, why: x.why }, stage: "planned", status: "pending", favourite: false, version: 1, planned_for: slots[k], created: Date.now() + k };
    data.videos.set(v.id, v); await put("videos", v); made.push(v);
  }
  log("operations", `Planned ${made.length} video${made.length === 1 ? "" : "s"} from ${pitched.length} ideas`); return made;
}

/* Writing */
const ROLES = ["hook", "problem", "product", "use", "point", "check", "cta"];
export const words = (t) => t.split(/\s+/).filter(Boolean).length;
function readScript(r, v) {
  const lines = (x, n, max) => list(x).map((t) => str(t, max)).filter(Boolean).slice(0, n), hooks = lines(r?.hooks, 5, 120);
  const s = { hooks, hook: num(r?.hook, 0, hooks.length - 1) ?? 0, scenes: list(r?.scenes).slice(0, 8).map((x) => ({ role: ROLES.includes(x?.role) ? x.role : "point", text: str(x?.text, 90), highlight: str(x?.highlight, 40) })).filter((x) => x.text), captions: lines(r?.captions, 3, 600), ctas: lines(r?.ctas, 3, 120), hashtags: [...new Set(lines(r?.hashtags, 10, 40).map((t) => t.toLowerCase().replace(/[^\p{L}\p{N}_]/gu, "")).filter(Boolean))], art: { product: str(r?.art?.product, 500), problem: str(r?.art?.problem, 500), use: str(r?.art?.use, 500) }, redraw: r?.redraw === true };
  const wrong = [], p = data.products.get(v.product);
  if (s.hooks.length < 3) wrong.push("needs 5 hooks"); if (s.scenes.length < 6) wrong.push("needs 6 to 8 scenes");
  if (s.scenes[0]?.role !== "hook") wrong.push("must open with the hook scene"); if (s.scenes.at(-1)?.role !== "cta") wrong.push("must end with the cta scene");
  if (!s.scenes.some((x) => x.role === "product")) wrong.push("needs a product scene"); if (s.scenes.some((x) => words(x.text) > 9)) wrong.push("every scene text must be 9 words or fewer");
  if (!s.captions.length || s.hashtags.length < 3) wrong.push("needs captions and hashtags"); if (!s.art.product) wrong.push("needs an art description for the product");
  const known = [v.productName, ...(p ? facts(p) : []), p?.price_myr ? rm(p.price_myr) + " " + p.price_myr : ""], full = [...s.hooks, ...s.scenes.map((x) => x.text), ...s.captions, ...s.ctas].join("\n");
  wrong.push(...checkScript(full, known).violations);
  const twin = [...data.videos.values()].find((o) => (o.of ?? o.id) !== (v.of ?? v.id) && o.script && similarity(o.script.scenes.map((x) => x.text).join(" "), s.scenes.map((x) => x.text).join(" ")) > 0.6);
  if (twin) wrong.push(`is too similar to "${twin.title}"`);
  return { s, wrong };
}
/** A second opinion on the script. It is a judgement, so a review that fails to arrive never blocks a video. */
const review = (s, v, signal) => optional(async () => {
  const x = await ask("creative", `Review this 22 to 30 second on-screen script for a TikTok Shop video in Bahasa Melayu Malaysia. Be strict: 5 is ordinary, 8 is genuinely good.\nProduct: ${v.productName}\nIdea: ${v.concept?.angle ?? ""}\nHook: ${s.hooks[s.hook]}\nScenes:\n${s.scenes.map((c) => `${c.role}: ${c.text}`).join("\n")}\nCaption: ${s.captions[0]}\n\nReturn only JSON: {"hook":0-10,"story":0-10,"language":0-10,"product":0-10,"cta":0-10,"note":"the most useful improvement, one or two sentences"}`, signal);
  const parts = Object.fromEntries(["hook", "story", "language", "product", "cta"].map((k) => [k, num(x?.[k], 0, 10)])); if (Object.values(parts).includes(null)) return null;
  return { total: Math.round(Object.values(parts).reduce((a, b) => a + b, 0) * 2), parts, note: str(x.note, 400) };
}).then((q) => q ?? null);
async function write(v, signal) {
  step(`Sofea is writing "${v.title}"`);
  const p = data.products.get(v.product), before = v.request && data.videos.get(v.previous);
  const brief = `Write the on-screen script for a 22 to 30 second TikTok video in natural, casual Bahasa Melayu Malaysia, the way a Malaysian creator talks.
Product: ${v.productName}\nFACT SHEET (the only product claims you may make):\n${(p ? facts(p) : list(v.script?.scenes).map((x) => x.text)).map((f) => `- ${f}`).join("\n") || "- No recorded facts. Describe only the everyday situation."}${p?.price_myr ? `\n- Price when checked: ${rm(p.price_myr)}. If you mention it, say it can change.` : ""}
Concept: ${v.title}. ${v.concept?.angle ?? ""} ${v.concept?.storyline ?? ""}\nAudience: ${v.concept?.audience ?? ""}\nHook style: ${v.hook_style.replaceAll("_", " ")}
${before ? `\nThis is a revision. The previous on-screen text was:\n${before.script.scenes.map((x) => `${x.role}: ${x.text}`).join("\n")}\nThe CEO asked for: ${v.request}\nMake that change clearly visible and keep what already worked.\n` : ""}
Rules:
- 6 to 8 scenes. The first has role hook and must stop someone scrolling. The last has role cta and points to the beg kuning. Include one scene with role product, which reveals the product. Other roles: problem, use, point, check.
- Each scene is one short line of at most 8 words. Together they tell a small story, not a feature list. No emoji.
- No invented figures, discounts, testimonials, personal experience, health claims, guarantees or urgency.
- "highlight" is the one to three words in that line to colour.
- "art" describes three simple flat-style drawings in English: the product alone, the problem situation, and the product in use. Objects only, no people's faces, no text, no logos.
Return only JSON: {"hooks":["5 different hooks, at most 8 words each"],"hook":index of the best,"scenes":[{"role":"hook","text":"","highlight":""}],"captions":["3 captions without hashtags"],"ctas":["3 calls to action"],"hashtags":["5 to 8, without #"],"art":{"product":"","problem":"","use":""}${before ? ',"redraw":true only if the CEO asked for different pictures' : ""}}`;
  let r = readScript(await ask("copywriter", brief, signal), v);
  if (r.wrong.length) { step(`Sofea is fixing "${v.title}"`); r = readScript(await ask("copywriter", `${brief}\n\nYour last version had these problems: ${r.wrong.join("; ")}. Your last version: ${JSON.stringify(r.s)}\nFix every one and return the full JSON again.`, signal), v); }
  if (r.wrong.length) throw new Problem(`The script did not pass its checks: ${r.wrong.join("; ")}.`);
  const checked = async (x) => { step(`Danial is reviewing "${v.title}"`); return review(x.s, v, signal); };
  let quality = await checked(r);
  if (quality && quality.total < 70) {
    step(`Sofea is improving "${v.title}"`);
    const better = readScript(await ask("copywriter", `${brief}\n\nDanial reviewed this version: ${JSON.stringify(r.s)}\nHis notes: ${quality.note}\nImprove it and return the full JSON again.`, signal), v), q = better.wrong.length ? null : await checked(better);
    if (q && q.total > quality.total) { r = better; quality = q; }
  }
  v.quality = quality;
  r.s.scenes[0].text = words(r.s.hooks[r.s.hook] ?? "") <= 9 && r.s.hooks[r.s.hook] ? r.s.hooks[r.s.hook] : r.s.scenes[0].text;
  v.script = r.s; v.stage = "written"; v.error = ""; await put("videos", v); log("copywriter", `Wrote "${v.title}"${v.version > 1 ? `, version ${v.version}` : ""}`);
}

/* Pictures */
const FLAT = "Style: bold simple shapes, 4 to 7 flat harmonious colours, a darker shade of each colour on the right side for depth, one or two soft white highlights, rounded corners, slight three-quarter view from above, instantly recognisable at small size. Think carefully about real proportions and how the parts join.";
export async function drawing(name, what, v, signal, style = FLAT) {
  const text = `${role("producer")}\n\nDraw one picture as SVG for an animated product video.\nSubject: ${what}\nProduct: ${v.productName}\n${style}\nRules: viewBox="0 0 800 800", the subject fills most of it and stands on an invisible floor at y=780. Transparent background: no backdrop, floor, wall or frame. No text, letters, logos or people. Use only path, rect, circle, ellipse, polygon, line, g and gradients, with attributes rather than style blocks. Under 9,000 characters.\nReturn only the SVG.`;
  for (let tries = 0; ; tries++) {
    replies++; const r = await (await claude())(tries ? `${text}\nYour last try could not be used because ${name.why}. Correct that.` : text, { cache: false, signal });
    try { return await readDrawing(r.text); } catch (e) { name.why = e.message; if (tries) throw new Problem(`Kavin could not draw a picture for this video: ${e.message}.`); }
  }
}
async function pictures(v, signal) {
  const db = await store, from = v.art ?? v.id, saved = db ? (await db.doc(`art/${from}`).get()) : null, have = saved?.exists && !v.script.redraw ? { ...saved.data() } : {}, art = {}, svgs = { id: v.id };
  const p = data.products.get(v.product), photo = list(p?.media)[0];
  if (photo) { try { const r = await fetch(`/_blob/${photo.id}`); if (!r.ok) throw 0; art.photo = await loadPicture(await r.blob()); } catch { log("producer", `The product photo for "${v.title}" could not be opened, so a drawing was used`, false); } }
  for (const [name, title] of [["product", "the product"], ["problem", "the opening"], ["use", "the product in use"]]) {
    if (name === "product" && art.photo) continue;
    step(`Kavin is drawing ${title} for "${v.title}"`);
    if (have[name]) { try { const d = await readDrawing(have[name]); art[name] = d.picture; svgs[name] = d.svg; continue; } catch { /* draw it again */ } }
    try { const d = await drawing({}, v.script.art[name] || v.script.art.product || v.productName, v, signal); art[name] = d.picture; svgs[name] = d.svg; await put("art", svgs); }
    catch (e) { if (!(e instanceof Problem) || name === "product") throw e; }
  }
  if (Object.keys(svgs).length > 1) await put("art", svgs); v.art = v.id; v.script.redraw = false; return art;
}

/** Takes one video from wherever it stopped to a stored, checked MP4. */
export async function produce(v, signal) {
  if (v.kind === "explainer") return storyboard(v, signal);
  const before = replies, used = () => { v.replies = (v.replies ?? 0) + replies - before; };
  try {
    if (!v.script || v.stage === "planned") await write(v, signal);
    const art = await pictures(v, signal), box = await assets; if (!box) throw new Problem("Finished videos cannot be stored here. Open the dashboard from your own Claude account.");
    step(`Kavin is producing "${v.title}"`, 0);
    const seed = seedOf(v);
    const file = await makeVideo({ scenes: v.script.scenes, art, seed, signal, onProgress: (x) => step(job.step, x) });
    step(`Farah is filing "${v.title}"`);
    const [film, thumb] = [await box.upload(file.blob), await box.upload(file.thumb)];
    used(); Object.assign(v, { stage: "completed", status: "pending", asset: film.id, thumb: thumb.id, duration: file.duration, size: file.size, width: file.width, height: file.height, finished: Date.now(), error: "" });
    await put("videos", v); log("producer", `Finished "${v.title}" (${file.duration}s)`); log("content", `Filed "${v.title}" in the Video Bank for your decision`);
  } catch (e) {
    if (e instanceof Problem || !e?.code) { v.error = explain(e); v.stage = v.script ? "written" : "planned"; v.failed = true; used(); await put("videos", v).catch(() => {}); log("operations", `"${v.title}" stopped: ${v.error}`, false); }
    throw e;
  }
  v.failed = false; changed();
}
export const seedOf = (v) => [...(v.of ?? v.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export const unfinished = () => [...data.videos.values()].filter((v) => v.stage !== "completed" && v.stage !== "voice").sort((a, b) => a.created - b.created);
/** Works through unfinished videos. One bad video does not stop the rest, but a usage limit or Stop does. */
export async function finish(videos, signal) {
  if (!(await canMakeVideo())) throw new Problem("This browser cannot make videos. Open the dashboard in a current Chrome, Edge or Safari on a computer. The plan is saved.");
  let bad = 0, why; for (const v of videos) { try { await produce(v, signal); } catch (e) { if (!(e instanceof Problem) && e?.code) throw e; bad++; why = explain(e); } }
  if (bad && videos.length === 1) throw new Problem(why);
  if (bad) throw new Problem(`${bad} of ${videos.length} videos could not be finished. Open them to see why, or press Finish to try again.`);
}
export async function runWeek(signal) {
  const n = data.settings.videos, need = Math.max(1, Math.ceil(n / 2)); let good = ranked().filter(({ p }) => usable(p));
  const used = (p) => [...data.videos.values()].filter((v) => v.product === p.id).length;
  if (good.filter(({ p }) => p.stage === "picked" || !used(p)).length < need) {
    try { await research("", signal); } catch (e) { if (!(e instanceof Problem) || !good.length) throw e; log("researcher", e.message, false); }
    good = ranked().filter(({ p }) => usable(p));
  }
  if (!good.length) throw new Problem("No product has at least two recorded facts yet. Add facts on the Research page, or ask Aina to search again.");
  good.sort((x, y) => (y.p.stage === "picked") - (x.p.stage === "picked") || used(x.p) - used(y.p) || y.a.total - x.a.total);
  await finish(await plan(n, good.slice(0, Math.min(need, 6)).map(({ p }) => p), signal), signal);
}
/** One video about a product named in chat. If it is not on file yet, Aina looks it up first. */
export async function videoAbout(name, signal, narrated) {
  const words = (t) => new Set(key(t).split(" ").filter((w) => w.length > 2)), want = words(name);
  const match = () => [...data.products.values()].map((p) => ({ p, hit: [...words(p.name)].filter((w) => want.has(w)).length })).filter((x) => usable(x.p) && x.hit >= Math.min(2, want.size)).sort((a, b) => b.hit - a.hit)[0]?.p;
  let p = match(); if (!p) { await research(`only this product: ${name}`, signal, 3); p = match(); }
  if (!p) throw new Problem(`Aina could not find two usable facts about "${name}". Add the product and its facts on the Research page, then make the video from there.`);
  if (narrated) return explainer(p, "", {}, signal);
  await finish(await plan(1, [p], signal), signal);
}
export async function revise(v, request) {
  const root = v.of ?? v.id, version = 1 + Math.max(...[...data.videos.values()].filter((x) => (x.of ?? x.id) === root).map((x) => x.version));
  v.status = "revision_requested"; await put("videos", v);
  const next = { id: crypto.randomUUID(), product: v.product ?? null, productName: v.productName, title: v.title, format: v.format, hook_style: v.hook_style, concept: v.concept, of: root, previous: v.id, request, ...(v.kind && { kind: v.kind, study: v.study, opts: v.opts, topic: v.topic }), art: v.art ?? null, stage: "planned", status: "pending", favourite: false, version, planned_for: v.planned_for, created: Date.now() };
  data.videos.set(next.id, next); await put("videos", next); return next;
}
/** Saves the video again with a narration, as a new version. The one without the voice is kept. */
export async function voiceOver(v, take, signal) {
  const clean = v.voice ? data.videos.get(v.silent) : v; if (!clean) throw new Problem("The version without a voice was deleted, so a new voice cannot be added to this one.");
  const box = await assets; if (!box) throw new Problem("Finished videos cannot be stored here. Open the dashboard from your own Claude account.");
  step(`Kavin is adding the narration to "${v.title}"`);
  const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Problem("The video file could not be read. Try again."); return r.blob(); };
  const file = await addVoice(await get(clean.url ?? `/_blob/${clean.asset}`), clean, take); if (signal?.aborted) throw { code: "cancelled" };
  const film = await box.upload(file.blob), thumb = await box.upload(await get(clean.poster ?? `/_blob/${clean.thumb}`)), root = v.of ?? v.id;
  const { url, poster, posted_at, post_url, results, downloaded, decided, request, replies: _, ...same } = clean, now = Date.now();
  const next = { ...same, id: crypto.randomUUID(), of: root, previous: v.id, silent: clean.id, voice: true, spoken: [take.by ?? "own"], version: 1 + Math.max(...[...data.videos.values()].filter((x) => (x.of ?? x.id) === root).map((x) => x.version)), status: "pending", favourite: false, replies: 0, asset: film.id, thumb: thumb.id, duration: file.duration, size: file.size, created: now, finished: now, error: "" };
  await put("videos", next); data.videos.set(next.id, next);
  if (v.status === "pending") { v.status = "revision_requested"; await put("videos", v); }
  log("producer", `Added the narration to "${v.title}"`); return next;
}
export async function learn(rows, signal) {
  step("Arjun is studying the results");
  const r = await ask("performance", `These are the results the CEO entered:\n${rows}\n\nWhat should the team change in the next videos? Use only these figures, and say so plainly if the sample is small.\nReturn only JSON: {"lessons":"2 to 4 short sentences the creative team can act on"}`, signal);
  const t = str(r?.lessons, 900); if (!t) throw new Problem("Arjun's answer came back incomplete. Try again."); data.settings.lessons = t; await put("settings", { ...data.settings, id: "main" }); log("performance", "Updated the lessons for the next videos");
}
/** What a chat may know. Decisions from a private chat are only shown in that chat. */
export const companyFile = (chat = "group") => {
  const agreed = [...data.decisions.values()].filter((d) => d.chat === "group" || d.chat === chat).sort((a, b) => b.at - a.at).slice(0, 5);
  const vs = [...data.videos.values()].sort((a, b) => b.created - a.created), posted = vs.filter((v) => v.posted_at);
  return `Today: ${today()}. Target: ${data.settings.videos} videos per weekly run. Research focus: ${data.settings.focus}.
Work in progress: ${job.busy ? `${job.title}, ${job.step}` : "nothing is running"}.
Products on file (${data.products.size}): ${ranked().slice(0, 10).map(({ p, a }) => `${p.name} [link ${p.url || p.tiktok?.url || "none"}, price ${rm(p.price_myr) ?? "NOT AVAILABLE"}, commission ${p.commission_rate != null ? p.commission_rate + "%" : "NOT AVAILABLE"}, score ${Math.round(a.total)}${p.stage === "picked" ? ", CEO's pick" : p.stage === "dropped" ? ", dropped by the CEO" : ""}]`).join("; ") || "none yet"}.
Videos (${vs.length}): ${vs.slice(0, 10).map((v) => `"${v.title}" [${v.stage === "completed" ? { pending: "waiting for the CEO's decision", approved: v.posted_at ? "posted" : "approved", rejected: "rejected", revision_requested: "CEO asked for changes" }[v.status] : "not finished"}]`).join("; ")}.
Results: ${posted.filter((v) => v.results).map((v) => `"${v.title}": ${Object.entries(v.results).filter(([, x]) => x != null).map(([k, x]) => `${k} ${x}`).join(", ")}`).join("; ") || "none recorded yet"}.
Saved decisions: ${agreed.map((d) => `${d.title}: ${d.decisions.join("; ")}. To do: ${d.actions.filter((a) => !a.done).map((a) => `${a.who} ${a.text}`).join("; ") || "nothing left"}`).join(" / ") || "none"}.`;
};
export { TEAM };

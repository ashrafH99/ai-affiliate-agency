// The dashboard pages and every button on them.
import { parseCount, parseNumber, readCsv } from "../../src/lib/csv";
import { HOOK_LABEL, RIGHTS_LABEL } from "../../src/lib/labels";
import { clickRate, commission, engagementRate, groupStats } from "../../src/lib/performance";
import * as chatting from "./chat.js";
import { $, $$, TEAM, ai, assets, data, drop, explain, files, h, link, list, load, log, num, put, raw, rm, saveSettings, say, str, today, when } from "./core.js";
import { canMakeVideo } from "./studio.js";
import * as work from "./work.js";

const NA = h`<span class="text-faint">NOT AVAILABLE</span>`, or = (v, f = (x) => x) => (v == null || v === "" ? NA : f(v));
const card = (title, body, aside = "") => h`<section class="min-w-0 rounded-xl border border-line bg-panel p-5"><div class="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 class="text-lg font-semibold">${title}</h2>${aside}</div>${body}</section>`;
const head = (title, sub, actions = "") => h`<header class="mb-6 flex flex-wrap items-end justify-between gap-4"><div class="max-w-2xl"><h1 class="text-3xl font-bold">${title}</h1><p class="mt-1 text-soft">${sub}</p></div><div class="flex flex-wrap items-center gap-2">${actions}</div></header>`;
const field = (id, label, value = "", attrs = "", hint = "") => h`<div><label class="label" for="${id}">${label}</label><input id="${id}" name="${id}" class="field" value="${value ?? ""}" ${raw(attrs)}>${hint && h`<p class="hint">${hint}</p>`}</div>`;
const more = (href, text) => h`<a href="${href}" class="text-sm font-medium text-brand hover:underline">${text}</a>`;
const copy = (text, label = "Copy") => h`<button type="button" class="btn-line cp" data-act="copy" data-text="${text}">${label}</button>`;
const STATUS = { pending: ["Waiting for you", "text-warn"], approved: ["Approved", "text-good"], rejected: ["Rejected", "text-bad"], revision_requested: ["Changes requested", "text-warn"] };
const state = (v) => { const [t, c] = v.stage !== "completed" ? (v.failed ? ["Stopped", "text-bad"] : work.job.busy ? ["In production", "text-soft"] : ["Not finished", "text-soft"]) : v.posted_at ? ["Posted", "text-good"] : STATUS[v.status] ?? STATUS.pending; return h`<span class="text-sm font-medium ${c}">${t}</span>`; };
const videos = () => [...data.videos.values()].sort((a, b) => b.created - a.created), finished = () => videos().filter((v) => v.stage === "completed");
const film = (v) => v.url ?? `/_blob/${v.asset}`, poster = (v) => v.poster ?? (v.thumb ? `/_blob/${v.thumb}` : "");
const tile = (v) => h`<a href="#video-${v.id}" class="block min-w-0"><span class="th">${poster(v) ? h`<img src="${poster(v)}" alt="" loading="lazy">` : h`<span>${v.failed ? "Stopped" : "Not finished"}</span>`}${v.duration ? h`<i class="num">${Math.round(v.duration)}s</i>` : ""}</span><b class="ti">${v.title}</b><span class="block truncate text-xs text-soft">${v.productName}</span>${state(v)}</a>`;
const runButton = () => { const left = work.unfinished().length; return left ? h`<button class="btn-main" data-act="continue" ${work.job.busy ? raw("disabled") : ""}>Finish ${left} video${left === 1 ? "" : "s"}</button>` : h`<button class="btn-main" data-act="week" ${work.job.busy ? raw("disabled") : ""}>Plan and make ${data.settings.videos} video${data.settings.videos === 1 ? "" : "s"}</button>`; };

const progress = () => { const j = work.job; return j.busy ? h`<div class="jb" role="status"><div class="min-w-0"><b>${j.title}</b><p id="job-step">${j.step}${j.progress == null ? "" : ` (${Math.round(j.progress * 100)}%)`}</p><span class="br"><i id="job-bar" style="width:${(j.progress ?? 0) * 100}%"></i></span><small>Keep this page open while the team works. Finished steps are saved.</small></div><button class="btn-line" data-act="stop">Stop</button></div>`
  : j.error ? h`<div class="jb er" role="alert"><div class="min-w-0"><b>${j.title}</b><p>${j.error}</p></div><button class="btn-line" data-act="dismiss">Close</button></div>` : ""; };

const pages = {
  dashboard() {
    const all = videos(), done = finished(), wait = done.filter((v) => v.status === "pending"), posted = done.filter((v) => v.posted_at), ps = work.ranked(), money = posted.map((v) => commission(perf(v))).filter((x) => x != null);
    const stat = (n, t, href) => h`<li><a href="${href}"><b class="num">${n}</b><span>${t}</span></a></li>`;
    return h`${head("Dashboard", `${when(Date.now(), { weekday: "long", day: "numeric", month: "long" })}`, runButton())}
    <ol class="st">${stat(ps.length, "Products on file", "#research")}${stat(ps.filter(({ p }) => p.stage === "picked").length, "Your picks", "#research")}${stat(done.length, "Videos finished", "#bank")}${stat(wait.length, "Waiting for you", "#bank-pending")}${stat(done.filter((v) => v.status === "approved").length, "Approved", "#bank-approved")}${stat(posted.length, "Posted", "#bank-posted")}</ol>
    <div class="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"><div class="space-y-6">
    ${card("Latest videos", done.length ? h`<div class="tg">${done.slice(0, 5).map(tile)}</div>` : h`<p class="text-sm text-soft">No finished videos yet.</p>`, more("#bank", "Video Bank"))}
    ${card("Best products", ps.length ? h`<ul class="divide-y divide-line">${ps.filter(({ p }) => p.stage !== "dropped").slice(0, 5).map(({ p, a }) => h`<li class="flex items-center justify-between gap-3 py-3 text-sm"><a href="#product-${p.id}" class="min-w-0 font-semibold hover:underline">${p.name}</a><span class="num text-soft">${Math.round(a.total)} / 100</span></li>`)}</ul>` : h`<p class="text-sm text-soft">None yet. The first run starts with Aina's web research.</p>`, more("#research", "Research"))}
    </div><div class="space-y-6">
    ${card("Money", h`<p class="num text-3xl font-bold">${money.length ? rm(money.reduce((a, b) => a + b, 0)) : NA}</p><p class="mt-1 text-sm text-soft">Commission from the results you entered</p>`, more("#performance", "Performance"))}
    ${card("Recent activity", data.activity.length ? h`<ul class="ac">${data.activity.slice(0, 7).map(event)}</ul>` : h`<p class="text-sm text-soft">Nothing yet.</p>`, more("#team", "Team"))}</div></div>${all.length ? "" : ""}`;
  },
  research() {
    const ps = work.ranked(), busy = work.job.busy ? raw("disabled") : "";
    return h`${head("Research", "Aina finds products and records where each fact came from. You decide what gets made.")}
    <div class="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]"><div class="space-y-6">
    ${card("Ask Aina to search", h`<form data-act="research" class="space-y-3">${field("focus", "What to look for", "", `placeholder="${data.settings.focus.replace(/["&<>]/g, " ")}" maxlength="300"`, "Leave empty to use the focus in Settings.")}<button class="btn-main" ${busy}>Search the web</button></form>`)}
    ${card("Add one yourself", h`<form data-act="add-product" class="space-y-3">${field("name", "Product name", "", 'required minlength="3" maxlength="80"')}${field("url", "Link", "", 'type="url" placeholder="https://"')}<div class="grid grid-cols-2 gap-3">${field("price", "Price, RM", "", 'inputmode="decimal"')}${field("rate", "Commission, %", "", 'inputmode="decimal"')}</div><div><label class="label" for="facts">Facts, one per line</label><textarea id="facts" name="facts" rows="3" class="field" placeholder="Kapasiti 1 liter"></textarea><p class="hint">Scripts may only claim what is listed here. Two or more are needed.</p></div><button class="btn-line">Add product</button></form>`)}
    ${card("Import a CSV", h`<form data-act="csv" class="space-y-3"><div><label class="label" for="csv">File from the affiliate marketplace</label><input id="csv" name="file" type="file" accept=".csv,text/csv" required class="field"></div><button class="btn-line">Import</button></form>`)}
    </div>${card(`Products (${ps.length})`, ps.length ? h`<ul class="divide-y divide-line">${ps.map(({ p, a }) => h`<li class="py-4 ${p.stage === "dropped" ? "dim" : ""}"><div class="flex items-start justify-between gap-4"><div class="min-w-0"><a class="font-semibold hover:underline" href="#product-${p.id}">${p.name}</a><p class="mt-1 text-sm text-soft">${or(p.price_myr, rm)} · Commission ${or(p.commission_rate, (x) => `${x}%`)} · ${work.facts(p).length} facts${p.stage === "picked" ? h` · <b class="text-good">Your pick</b>` : p.stage === "dropped" ? " · Dropped" : ""}</p>${a.reasons.length ? h`<p class="mt-1 text-sm text-warn">${a.reasons.join(". ")}</p>` : ""}</div><div class="text-right"><b class="num text-xl">${Math.round(a.total)}</b><small class="block text-xs text-soft">score</small></div></div></li>`)}</ul>` : h`<p class="text-sm text-soft">No products yet.</p>`)}</div>`;
  },
  product(id) {
    const p = data.products.get(id); if (!p) return missing("product"); const a = work.assess(p), mine = videos().filter((v) => v.product === id), busy = work.job.busy ? raw("disabled") : "";
    return h`${head(p.name, `${p.category || "Product"}${p.stage === "picked" ? ", your pick" : p.stage === "dropped" ? ", dropped" : ""}`, h`<button class="btn-main" data-act="make" data-id="${id}" ${busy}>Make a video</button><button class="btn-line" data-act="stage" data-id="${id}" data-to="${p.stage === "picked" ? "new" : "picked"}">${p.stage === "picked" ? "Remove from picks" : "Pick"}</button><button class="btn-bad" data-act="stage" data-id="${id}" data-to="${p.stage === "dropped" ? "new" : "dropped"}">${p.stage === "dropped" ? "Bring back" : "Drop"}</button>`)}
    <div class="grid gap-6 lg:grid-cols-2"><div class="space-y-6">
    ${card("Facts the script may use", h`<ul class="space-y-2 text-sm">${list(p.facts).map((f, i) => h`<li class="flex items-start justify-between gap-3"><span>${f.text}</span><button class="btn-line cp" data-act="fact-del" data-id="${id}" data-i="${i}">Remove</button></li>`)}</ul><form data-act="fact" data-id="${id}" class="mt-4 flex gap-2"><label class="sr-only" for="fact">New fact</label><input id="fact" name="fact" class="field" required minlength="3" maxlength="200" placeholder="Add a fact you have checked"><button class="btn-line">Add</button></form>`)}
    ${card("Product photo", h`${list(p.media).length ? h`<img src="/_blob/${p.media[0].id}" alt="Product photo" class="ph"><p class="mt-2 text-sm text-soft">${RIGHTS_LABEL[p.media[0].rights]}</p><button class="btn-line mt-2" data-act="photo-del" data-id="${id}">Remove photo</button>` : h`<form data-act="photo" data-id="${id}" class="space-y-3"><div><label class="label" for="photo">PNG, JPG or WebP</label><input id="photo" name="file" type="file" accept="image/png,image/jpeg,image/webp" required class="field"></div><div><label class="label" for="rights">Why you may use it</label><select id="rights" name="rights" class="field" required><option value="">Choose one</option>${Object.entries(RIGHTS_LABEL).map(([k, t]) => h`<option value="${k}">${t}</option>`)}</select></div><button class="btn-line">Add photo</button><p class="hint">Without a photo, Kavin draws the product. A real photo looks more convincing.</p></form>`}`)}
    ${card("Sources", list(p.sources).length ? h`<ul class="space-y-2 text-sm">${p.sources.map((s) => h`<li>${link(s.url, s.title || s.url)}</li>`)}</ul><p class="hint">Open the source and check the facts before you post.</p>` : h`<p class="text-sm text-soft">${p.origin === "csv" ? "Imported by you from a CSV." : "Entered by you."}</p>`)}</div>
    <div class="space-y-6">${card(`Score: ${Math.round(a.total)} out of 100`, h`<ul class="space-y-3">${Object.entries(a.breakdown).map(([k, d]) => h`<li><div class="flex justify-between text-sm"><span class="cap">${k}</span><span class="num">${d.score == null ? NA : `${d.points.toFixed(1)} of ${d.weight}`}</span></div><span class="br"><i style="width:${d.score ?? 0}%"></i></span><small class="text-xs text-soft">${d.why}</small></li>`)}</ul>`)}
    ${p.why ? card("Aina's opinion", h`<p class="text-sm">${p.why}</p>`) : ""}
    ${card("Correct the details", h`<form data-act="details" data-id="${id}" class="space-y-3"><div class="grid grid-cols-2 gap-3">${field("price", "Price, RM", p.price_myr, 'inputmode="decimal"')}${field("rate", "Commission, %", p.commission_rate, 'inputmode="decimal"')}${field("sold", "Sold in 30 days", p.units_sold_30d, 'inputmode="numeric"')}${field("creators", "Creators promoting it", p.creator_count, 'inputmode="numeric"')}</div>${field("url", "Your affiliate or product link", p.url, 'type="url"')}<button class="btn-line">Save</button></form>`)}
    ${mine.length ? card("Videos", h`<div class="tg">${mine.map(tile)}</div>`) : ""}</div></div>`;
  },
  bank(filter = "all") {
    const F = { all: ["All", () => true], pending: ["Waiting for you", (v) => v.stage === "completed" && v.status === "pending"], approved: ["Approved", (v) => v.stage === "completed" && v.status === "approved"], posted: ["Posted", (v) => v.posted_at], rejected: ["Rejected", (v) => v.status === "rejected"], favourites: ["Favourites", (v) => v.favourite], unfinished: ["Not finished", (v) => v.stage !== "completed"] };
    const [, test] = F[filter] ?? F.all, vs = videos().filter(test);
    return h`${head("Video Bank", "Approve a video, download it, then post it yourself.", runButton())}<nav aria-label="Filter videos" class="fl">${Object.entries(F).map(([k, [t, f]]) => h`<a href="#bank${k === "all" ? "" : `-${k}`}" class="btn-line" ${k === filter ? raw('aria-current="true"') : ""}>${t} <span class="num">${videos().filter(f).length}</span></a>`)}</nav>${vs.length ? h`<div class="tg wide">${vs.map(tile)}</div>` : h`<p class="text-soft">No videos here.</p>`}`;
  },
  video(id) {
    const v = data.videos.get(id); if (!v) return missing("video"); const s = v.script, done = v.stage === "completed", busy = work.job.busy ? raw("disabled") : "", root = v.of ?? v.id, others = videos().filter((x) => x.id !== id && (x.of ?? x.id) === root), tags = list(s?.hashtags).map((t) => `#${t}`).join(" ");
    const lines = (a) => h`<ul class="space-y-3">${list(a).map((t) => h`<li class="flex items-start justify-between gap-3 text-sm"><p>${t}</p>${copy(t)}</li>`)}</ul>`;
    return h`${head(v.title, h`${state(v)} · ${work.label(v.format)}${v.version > 1 ? ` · Version ${v.version}` : ""}`, done ? h`<button class="btn-line" data-act="fav" data-id="${id}" aria-pressed="${v.favourite}">${v.favourite ? "★ Favourite" : "☆ Favourite"}</button><button class="btn-main" data-act="download" data-id="${id}">Download MP4</button>` : h`<button class="btn-main" data-act="finish-one" data-id="${id}" ${busy}>${v.failed ? "Try again" : "Finish this video"}</button>`)}
    <div class="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]"><div class="space-y-6"><div class="vf">${done ? h`<video id="v-${id}" src="${film(v)}" poster="${poster(v)}" controls playsinline preload="metadata"></video>` : h`<p>${v.error || "The team has not finished this video yet."}</p>`}</div>
    ${done && !v.posted_at ? card("Your decision", h`<div class="flex gap-2">${v.status !== "approved" ? h`<button class="btn-main grow" data-act="decide" data-id="${id}" data-to="approved">Approve</button>` : h`<button class="btn-line grow" data-act="decide" data-id="${id}" data-to="pending">Undo approval</button>`}${v.status !== "rejected" ? h`<button class="btn-bad grow" data-act="decide" data-id="${id}" data-to="rejected">Reject</button>` : ""}</div><form data-act="revise" data-id="${id}" class="mt-5 space-y-2"><label class="label" for="request">Ask for a new version</label><textarea id="request" name="request" rows="3" required minlength="5" maxlength="1000" class="field" placeholder="Make the opening funnier"></textarea><button class="btn-line" ${busy}>Make a new version</button></form>`) : ""}
    ${done && (v.status === "approved" || v.posted_at) ? card(v.posted_at ? "Posted" : "After you post it", h`<form data-act="posted" data-id="${id}" class="space-y-3">${field("posted_at", "Date posted", v.posted_at ?? today(), `type="date" max="${today()}" required`)}${field("post_url", "TikTok link", v.post_url, 'type="url" placeholder="https://www.tiktok.com/"')}<button class="btn-line">${v.posted_at ? "Save" : "Mark as posted"}</button></form>`) : ""}
    ${others.length ? card("Other versions", h`<ul class="space-y-2 text-sm">${others.map((x) => h`<li class="flex justify-between"><a href="#video-${x.id}" class="text-brand hover:underline">Version ${x.version}</a>${state(x)}</li>`)}</ul>`) : ""}
    ${id !== "lids" ? h`<button class="btn-bad" data-act="delete" data-id="${id}" ${busy}>Delete video</button>` : ""}</div>
    <div class="space-y-6">${v.request ? card("You asked for", h`<p class="text-sm">${v.request}</p>`) : ""}
    ${v.posted_at ? card("Results", h`<form data-act="results" data-id="${id}" class="space-y-4"><div class="grid grid-cols-2 gap-3 sm:grid-cols-3">${[["views", "Views"], ["likes", "Likes"], ["comments", "Comments"], ["shares", "Shares"], ["clicks", "Product clicks"], ["orders", "Orders"], ["commission", "Commission, RM"]].map(([k, t]) => field(k, t, v.results?.[k], 'inputmode="decimal"'))}</div><button class="btn-main">Save results</button><p class="hint">Enter totals so far. Leave a box empty if you don't know.</p></form>`) : ""}
    ${s ? h`<div class="grid gap-6 xl:grid-cols-2">${card("Captions", lines(s.captions))}${card("Hashtags", h`<p class="text-sm">${tags}</p>`, copy(tags, "Copy all"))}</div>${card("On-screen script", h`<ol class="space-y-2 text-sm">${s.scenes.map((x) => h`<li class="flex gap-4"><span class="cap w-20 shrink-0 text-soft">${x.role}</span><span>${x.text}</span></li>`)}</ol>`, copy(s.scenes.map((x) => x.text).join("\n")))}<div class="grid gap-6 xl:grid-cols-2">${card("Other hooks", lines(s.hooks.filter((_, i) => i !== s.hook)))}${card("Calls to action", lines(s.ctas))}</div>` : ""}
    ${card("The idea", h`<dl class="space-y-3 text-sm"><div><dt class="text-xs text-soft">Angle</dt><dd>${or(v.concept?.angle)}</dd></div><div><dt class="text-xs text-soft">Audience</dt><dd>${or(v.concept?.audience)}</dd></div><div><dt class="text-xs text-soft">Hook style</dt><dd>${HOOK_LABEL[v.hook_style]}</dd></div>${v.concept?.why ? h`<div><dt class="text-xs text-soft">Why Mei Ling chose it</dt><dd>${v.concept.why}</dd></div>` : ""}<div><dt class="text-xs text-soft">Product</dt><dd>${v.product ? h`<a href="#product-${v.product}" class="text-brand hover:underline">${v.productName}</a>` : v.productName}</dd></div>${done ? h`<div><dt class="text-xs text-soft">File</dt><dd class="num">${v.width}×${v.height}, ${v.duration}s, ${(v.size / 1e6).toFixed(1)} MB, music, no voice</dd></div>` : ""}</dl>`)}</div></div>`;
  },
  calendar() {
    const days = Object.groupBy(videos().filter((v) => v.status !== "rejected" && !(v.stage === "completed" && v.status === "revision_requested") && v.planned_for).sort((a, b) => a.planned_for.localeCompare(b.planned_for)), (v) => v.planned_for.slice(0, 10));
    return h`${head("Calendar", "Suggested times to post, in Malaysian time. You post each video yourself.", runButton())}${Object.keys(days).length ? h`<div class="space-y-4">${Object.entries(days).map(([d, vs]) => card(when(`${d}T12:00:00+08:00`, { weekday: "long", day: "numeric", month: "long" }), h`<ul class="divide-y divide-line">${vs.map((v) => h`<li class="flex flex-wrap items-center gap-4 py-3 text-sm"><span class="num w-20 font-semibold">${when(v.planned_for, { hour: "numeric", minute: "2-digit" })}</span><a href="#video-${v.id}" class="min-w-0 grow font-medium hover:underline">${v.title}</a>${state(v)}</li>`)}</ul>`))}</div>` : h`<p class="text-soft">Nothing is planned.</p>`}`;
  },
  performance() {
    const rows = finished().filter((v) => v.posted_at && v.results).map(perf), pct = (x) => (x == null ? NA : `${(x * 100).toFixed(1)}%`), int = (x) => or(x, (n) => Math.round(n).toLocaleString("en-MY"));
    const table = (title, key, name) => card(title, h`<div class="overflow-x-auto"><table class="table-x num"><thead><tr><th>${name}</th><th>Videos</th><th>Views each</th><th>Clicks</th><th>Commission each</th></tr></thead><tbody>${groupStats(rows, key).map((g) => h`<tr><td>${g.key}${g.enough ? "" : h`<small class="block text-xs text-soft">Too few to judge</small>`}</td><td>${g.videos}</td><td>${int(g.avgViews)}</td><td>${pct(g.clickRate)}</td><td>${or(g.commissionPerVideo, rm)}</td></tr>`)}</tbody></table></div>`);
    return h`${head("Performance", "Built only from the results you enter on each posted video.", h`<button class="btn-main" data-act="learn" ${rows.length < 3 || work.job.busy ? raw("disabled") : ""}>Ask Arjun what to change</button>`)}
    ${rows.length ? h`<div class="space-y-6">${data.settings.lessons ? card("What the team is applying", h`<p class="text-sm">${data.settings.lessons}</p>`) : ""}${card("Your videos", h`<div class="overflow-x-auto"><table class="table-x num"><thead><tr><th>Video</th><th>Views</th><th>Engagement</th><th>Clicks</th><th>Orders</th><th>Commission</th></tr></thead><tbody>${rows.map((r) => h`<tr><td><a href="#video-${r.id}" class="hover:underline">${r.title}</a></td><td>${int(r.views)}</td><td>${pct(engagementRate(r))}</td><td>${pct(clickRate(r))}</td><td>${int(r.orders)}</td><td>${or(commission(r), rm)}</td></tr>`)}</tbody></table></div>`)}${table("By format", (r) => work.label(r.format), "Format")}${table("By hook", (r) => HOOK_LABEL[r.hook_style] ?? r.hook_style, "Hook style")}${table("By product", (r) => r.product, "Product")}</div>` : h`<p class="text-soft">No results yet. Approve a video, mark it as posted, then enter its numbers. Arjun can advise after three videos.</p>`}`;
  },
  team() {
    return h`${head("Team", "Eight staff, each with their own job. Message any of them privately.")}<ul class="tm">${Object.entries(TEAM).map(([id, t]) => h`<li class="rounded-xl border border-line bg-panel p-4">${chatting.avatar(id)}<h2 class="mt-3 font-semibold">${t.name}</h2><p class="text-sm text-soft">${t.job}</p><p class="my-3 text-sm">${t.does}</p><a class="btn-line" href="#chat-${id}">Message ${t.name}</a></li>`)}</ul>${card("Activity", data.activity.length ? h`<ul class="ac">${data.activity.map(event)}</ul>` : h`<p class="text-sm text-soft">Nothing yet.</p>`)}`;
  },
  setup() {
    const s = data.settings;
    return h`${head("Settings", "How much the team makes, what it looks for and how it scores.")}<form data-act="settings" class="space-y-6">
    ${card("Weekly run", h`<div class="grid gap-4 sm:grid-cols-2">${field("videos", "Videos per run", s.videos, 'type="number" min="1" max="21" required', "Each video uses several Claude replies from your plan. Start small, up to 21.")}${field("slots", "Posting times", s.slots.join(", "), "required", "24-hour, separated by commas")}</div>`)}
    ${card("Research", h`<div class="grid gap-4 sm:grid-cols-2">${field("focus", "What Aina looks for", s.focus, 'required maxlength="300"')}${field("products", "Products per search", s.products, 'type="number" min="1" max="15" required')}</div>`)}
    ${card("Scoring weights", h`<div class="grid grid-cols-2 gap-4 sm:grid-cols-3">${Object.entries(s.weights).map(([k, x]) => field(`w-${k}`, k[0].toUpperCase() + k.slice(1), x, 'type="number" min="0" max="100" required'))}</div><p class="hint">They must add up to 100.</p>`)}<button class="btn-main">Save settings</button></form>
    <div class="mt-6">${card("What works in this browser", h`<ul id="checks" class="space-y-2 text-sm"><li>Checking…</li></ul>`)}</div>`;
  },
};
const event = (a) => h`<li>${chatting.avatar(TEAM[a.who] ? a.who : "operations", "sm")}<div class="min-w-0"><p class="${a.ok ? "" : "text-bad"}">${a.text}</p><small>${TEAM[a.who]?.name}, ${when(a.at)}</small></div></li>`;
const missing = (what) => h`<h1 class="text-3xl font-bold">This ${what} is no longer here</h1><p class="mt-4"><a class="btn-line" href="#dashboard">Dashboard</a></p>`;
const perf = (v) => { const r = v.results ?? {}; return { id: v.id, title: v.title, product: v.productName, format: v.format, hook_style: v.hook_style, views: r.views ?? null, likes: r.likes ?? null, comments: r.comments ?? null, shares: r.shares ?? null, product_clicks: r.clicks ?? null, orders: r.orders ?? null, confirmed_commission_myr: r.commission ?? null, estimated_commission_myr: null }; };

/* Showing pages. A refresh never interrupts typing or a playing video. */
const drafts = {}; let shown = "", stale = false;
const route = () => { const [name, ...rest] = location.hash.slice(1).split("-"); return [name || "dashboard", rest.join("-")]; };
const chatId = () => { const [n, a] = route(); return n === "room" ? "group" : n === "chat" ? (a === "group" || TEAM[a] || data.chats.has(a) ? a : "group") : null; };
const nav = () => {
  const [n] = route(), top = { product: "research", video: "bank", chat: "room", meeting: "room", group: "room" }[n] ?? n, wait = finished().filter((v) => v.status === "pending").length, un = [...data.chats.values()].reduce((a, c) => a + (c.id === chatId() ? 0 : chatting.unread(c)), 0);
  $$("[data-nav]").forEach((a) => { a.dataset.nav === top ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); const b = $("i", a), c = a.dataset.nav === "bank" ? wait : a.dataset.nav === "room" ? un : 0; b.textContent = c || ""; b.hidden = !c; });
};
const busyWith = () => { const a = document.activeElement; return (a && $("#main").contains(a) && a.matches("input,textarea,select")) || $$("#main video").some((v) => !v.paused && !v.ended); };
function render(force) {
  const [name, arg] = route(), moved = shown !== location.hash; $("#job").innerHTML = String(progress()); nav();
  if (!data.ready) return void ($("#main").innerHTML = '<p class="text-soft">Loading your dashboard…</p>');
  if (!moved && !force && (busyWith() || (chatId() && $("#feed")))) { stale = !chatId(); return; }
  const main = $("#main"), page = name === "room" ? chatting.chatPage("") : name === "chat" ? chatting.chatPage(chatId()) : name === "group" ? (arg === "new" || data.chats.has(arg) ? chatting.groupPage(arg) : missing("group")) : name === "meeting" ? (data.meetings.has(arg) ? chatting.meetingPage(data.meetings.get(arg)) : missing("meeting")) : Object.hasOwn(pages, name) ? pages[name](arg || undefined) : pages.dashboard();
  main.innerHTML = String(page); main.classList.toggle("chatting", Boolean(chatId())); stale = false; shown = location.hash;
  for (const [k, x] of Object.entries(drafts)) { const [where, id] = k.split("|"), e = where === location.hash && document.getElementById(id); if (e) e.value = x; }
  if (moved) { scrollTo(0, 0); $$("header details").forEach((d) => (d.open = false)); }
  if (chatId()) { chatting.markRead(chatId()); nav(); bottom(); } if (name === "setup") checks();
}
const bottom = () => { const f = $("#feed"); if (f) f.scrollTop = f.scrollHeight; };
chatting.onChat((id) => { nav(); const open = chatId(); const l = $("#chat-list"); if (l) l.innerHTML = String(chatting.chatList(open)); if (open !== id) return; const f = $("#feed"), near = f.scrollHeight - f.scrollTop - f.clientHeight < 160; f.innerHTML = String(chatting.feed(id)); chatting.markRead(id); if (near || data.chats.get(id)?.messages.at(-1)?.a === "ceo") bottom(); });
work.onChange((small) => { if (small && $("#job-step")) { $("#job-step").textContent = `${work.job.step} (${Math.round(work.job.progress * 100)}%)`; $("#job-bar").style.width = `${work.job.progress * 100}%`; } else render(); });
async function checks() {
  const box = await assets, s = await ai, web = (await s?.limits().catch(() => null))?.webSearch, rows = [["The team can think and chat, using your Claude plan", s], ["Aina can search the web", web], ["Videos can be made in this browser", await canMakeVideo()], ["Your work is saved", !data.offline], ["Finished videos can be stored", box]];
  let use = ""; try { const u = (await box?.list())?.usage; if (u) use = `${(u.bytes / 1e6).toFixed(0)} MB of ${(u.maxBytes / 1e6).toFixed(0)} MB used for videos and photos`; } catch { /* only a storage note */ }
  const e = $("#checks"); if (e) e.innerHTML = String(h`${rows.map(([t, ok]) => h`<li><b class="${ok ? "text-good" : "text-bad"}">${ok ? "Yes" : "No"}</b> ${t}</li>`)}${use && h`<li class="text-soft">${use}</li>`}`);
}

/* Actions */
const video = (d) => data.videos.get(d.id), save = async (v, m) => { await put("videos", v); render(true); if (m) say(m); };
const go = (hash) => { location.hash === hash ? render(true) : (location.hash = hash); };
const act = {
  week: () => work.start("Weekly run", (s) => work.runWeek(s)), continue: () => work.start("Finishing videos", (s) => work.finish(work.unfinished(), s)),
  stop: () => work.job.stop?.(), dismiss: () => { work.job.error = ""; render(); },
  research: (d, f) => { const q = str(f.get("focus"), 300); return work.start("Product research", (s) => work.research(q, s)); },
  "chat-do": async (d) => {
    if (d.kind === "group") { const people = d.detail.split(/[,\s]+/).filter((x) => TEAM[x]); if (people.length < 2) return go("#group-new"); return go(`#chat-${await chatting.saveGroup("", "", people)}`); }
    if (d.kind === "video") return work.start("Making a video", (s) => work.videoAbout(d.detail, s));
    return d.kind === "week" ? work.start("Weekly run", (s) => work.runWeek(s)) : work.start("Product research", (s) => work.research(d.detail, s));
  },
  async group(d, f) { const people = f.getAll("people"); if (people.length < 2) return say("Choose at least two people."); const id = await chatting.saveGroup(d.id, str(f.get("name"), 60), people); clear(); go(`#chat-${id}`); },
  async "group-del"(d, f, el) { if (el.dataset.sure !== "1") { el.dataset.sure = "1"; el.textContent = "Press again to delete it and its messages"; return; } await drop("chats", d.id); go("#room"); say("Group deleted."); },
  "chat-retry": (d) => chatting.reply(d.id),
  "chat-send": (d, f, el) => { const t = str(f.get("text"), 4000); if (!t) return; el.reset(); delete drafts[`${location.hash}|msg-${d.id}`]; $("textarea", el).focus(); return chatting.send(d.id, t); },
  copy: (d) => navigator.clipboard.writeText(d.text).then(() => say("Copied."), () => say("Copying is blocked here. Select the text instead.")),
  async "add-product"(d, f, el) {
    const url = str(f.get("url"), 500), { product } = await work.addProduct({ name: str(f.get("name"), 80), price_myr: num(str(f.get("price")), 0.1, 1e5), commission_rate: num(str(f.get("rate")), 0, 100), url, origin: "manual", facts: str(f.get("facts"), 3000).split("\n").map((t) => t.trim()).filter((t) => t.length > 2).map((text) => ({ text, source: "Entered by you" })), sources: /^https?:/.test(url) ? [{ url, title: "" }] : [] });
    el.reset(); clear(); go(`#product-${product.id}`);
  },
  async csv(d, f, el) {
    const file = f.get("file"); if (file.size > 5e6) return say("That file is larger than 5 MB.");
    const { rows, matched } = readCsv(await file.text(), { name: ["product name", "product", "title", "nama produk"], category: ["product category", "kategori"], url: ["product url", "link", "product link"], price_myr: ["price", "sale price", "harga", "price rm"], commission_rate: ["commission", "commission rate %", "komisen"], units_sold_30d: ["sales 30d", "sold 30d", "monthly sales", "items sold 30d"], units_sold_total: ["total sales", "sold", "items sold", "units sold"], creator_count: ["creators", "influencers"], rating: ["product rating"], review_count: ["reviews"], facts: ["features", "ciri"] });
    if (!matched.includes("name")) return say("No product name column was found in that file.");
    let n = 0; for (const r of rows.slice(0, 300)) { if (!r.name || r.name.length < 3) continue; const rate = num(parseNumber(r.rating), 0, 5); await work.addProduct({ name: r.name.slice(0, 80), category: str(r.category, 60), url: str(r.url, 500), price_myr: num(parseNumber(r.price_myr), 0.1, 1e5), commission_rate: num(parseNumber(r.commission_rate), 0, 100), units_sold_30d: parseCount(r.units_sold_30d), units_sold_total: parseCount(r.units_sold_total), creator_count: parseCount(r.creator_count), rating: rate, review_count: parseCount(r.review_count), origin: "csv", facts: str(r.facts, 3000).split(/[|;\n]/).map((t) => t.trim()).filter((t) => t.length > 2).map((text) => ({ text, source: "Your CSV" })), sources: [] }); n++; }
    el.reset(); log("researcher", `Imported ${n} products from your CSV`); render(true); say(`Imported ${n} products.`);
  },
  async stage(d) { const p = data.products.get(d.id); p.stage = d.to; await put("products", p); render(true); },
  async fact(d, f, el) { const p = data.products.get(d.id); p.facts = [...list(p.facts), { text: str(f.get("fact"), 200), source: "Entered by you" }]; el.reset(); clear(); await put("products", p); render(true); $("#fact")?.focus(); },
  async "fact-del"(d) { const p = data.products.get(d.id); p.facts.splice(Number(d.i), 1); await put("products", p); render(true); },
  async details(d, f) { const p = data.products.get(d.id); Object.assign(p, { price_myr: num(str(f.get("price")), 0.1, 1e5), commission_rate: num(str(f.get("rate")), 0, 100), units_sold_30d: num(str(f.get("sold"))), creator_count: num(str(f.get("creators"))), url: str(f.get("url"), 500) }); await put("products", p); clear(); render(true); say("Saved."); },
  async photo(d, f) { const box = await assets, file = f.get("file"); if (!box) return say("Photos cannot be stored in this view."); if (file.size > 20e6) return say("That photo is larger than 20 MB."); const { id } = await box.upload(file), p = data.products.get(d.id); p.media = [{ id, rights: str(f.get("rights")) }]; await put("products", p); clear(); render(true); say("Photo added. New videos will use it."); },
  async "photo-del"(d) { const p = data.products.get(d.id), [m] = p.media; p.media = []; await put("products", p); await (await assets)?.delete(m.id).catch(() => {}); render(true); },
  make(d) { const p = data.products.get(d.id); if (!work.usable(p)) return say(work.assess(p).reasons.join(". ") || "This product was dropped. Bring it back first."); return work.start(`Video for ${p.name}`, async (s) => work.finish(await work.plan(1, [p], s), s)); },
  "finish-one": (d) => work.start("Finishing a video", (s) => work.finish([video(d)], s)),
  decide: async (d) => { const v = video(d); v.status = d.to; v.decided = Date.now(); await save(v, { approved: "Approved. Download it when you're ready to post.", rejected: "Rejected.", pending: "Approval undone." }[d.to]); },
  fav: async (d) => { const v = video(d); v.favourite = !v.favourite; await save(v); },
  async revise(d, f, el) { if (work.job.busy) return say("The team is busy. Try again when it has finished."); const v = await work.revise(video(d), str(f.get("request"), 1000)); el.reset(); clear(); go(`#video-${v.id}`); await work.start(`New version of "${v.title}"`, (s) => work.finish([v], s)); },
  async posted(d, f) { const v = video(d), url = str(f.get("post_url"), 500); if (url && !/^https:\/\/([\w-]+\.)*tiktok\.com\//i.test(url)) return say("That is not a TikTok link."); Object.assign(v, { posted_at: str(f.get("posted_at"), 10), post_url: url, status: "approved" }); clear(); await save(v, "Saved. Enter the results when you have them."); },
  async results(d, f) { const v = video(d); v.results = Object.fromEntries([...f].map(([k, x]) => [k, num(str(x))])); clear(); await save(v, "Results saved."); },
  learn: () => work.start("Learning from results", (s) => work.learn(finished().filter((v) => v.posted_at && v.results).map((v) => `- ${v.title}; format ${work.label(v.format)}; hook style ${HOOK_LABEL[v.hook_style]}; hook "${v.script.hooks[v.script.hook]}"; ${Object.entries(v.results).map(([k, x]) => `${k} ${x ?? "unknown"}`).join(", ")}`).join("\n"), s)),
  async download(d) {
    const v = video(d), box = await files; if (!box) return say("Downloads are not available in this view.");
    const r = await fetch(film(v)); if (!r.ok) return say("The video file could not be read. Try again.");
    try { await box.save({ filename: `${v.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "video"}.mp4`, data: await r.blob() }); v.downloaded = Date.now(); await put("videos", v); } catch { say("The download did not finish."); }
  },
  async delete(d, f, el) { if (el.dataset.sure !== "1") { el.dataset.sure = "1"; el.textContent = "Press again to delete for good"; return; } const v = video(d), box = await assets; await drop("videos", v.id); for (const a of [v.asset, v.thumb]) if (a) await box?.delete(a).catch(() => {}); go("#bank"); say("Deleted."); },
  async settings(d, f) {
    const weights = Object.fromEntries(Object.keys(data.settings.weights).map((k) => [k, num(str(f.get(`w-${k}`)), 0, 100) ?? 0])), sum = Object.values(weights).reduce((a, b) => a + b, 0), slots = [...new Set(str(f.get("slots")).split(/[,\s]+/).filter(Boolean))].sort();
    if (sum !== 100) return say(`The weights add up to ${sum}. They must add up to 100.`); if (!slots.length || slots.length > 6 || slots.some((t) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return say("Use 24-hour posting times such as 08:00, up to six.");
    Object.assign(data.settings, { videos: num(str(f.get("videos")), 1, 21) ?? 3, products: num(str(f.get("products")), 1, 15) ?? 8, focus: str(f.get("focus"), 300), slots, weights }); await saveSettings(); clear(); render(true); say("Settings saved.");
  },
};
const clear = () => { for (const k of Object.keys(drafts)) if (k.startsWith(`${location.hash}|`)) delete drafts[k]; };
async function run(name, el, form) { try { const r = act[name]?.(el.dataset, form, el); if (name !== "stop" && r === undefined) return; if ((await r) === false && ["research", "week", "continue", "make", "learn", "finish-one"].includes(name)) scrollTo({ top: 0, behavior: "smooth" }); } catch (e) { say(explain(e)); } }
document.addEventListener("click", (e) => { const b = e.target.closest("button[data-act]"); if (b) run(b.dataset.act, b); });
document.addEventListener("submit", (e) => { e.preventDefault(); const f = e.target; run(f.dataset.act, f, new FormData(f)); });
document.addEventListener("input", (e) => { const t = e.target; if (t.id && t.type !== "file" && t.type !== "checkbox" && $("#main").contains(t)) drafts[`${location.hash}|${t.id}`] = t.value; if (t.name === "text") { t.style.height = "auto"; t.style.height = `${Math.min(t.scrollHeight, 140)}px`; } });
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.target.name === "text" && matchMedia("(pointer:fine)").matches) { e.preventDefault(); e.target.form.requestSubmit(); } });
document.addEventListener("focusout", () => setTimeout(() => stale && render(), 150)); document.addEventListener("pause", () => stale && setTimeout(render, 300), true);
addEventListener("hashchange", () => render(true)); addEventListener("beforeunload", (e) => { if (work.job.busy) e.preventDefault(); });
const hot = window.claude?.hot; hot?.snapshot?.(() => drafts);
render(); if (hot?.ready) hot.ready((d) => { if (d && typeof d === "object") Object.assign(drafts, d); });
load().then(() => { render(true); if (data.offline) say("Saved work could not be loaded, so changes here will not be kept."); });

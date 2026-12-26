// The studio's pages and every button on them.
import * as chatting from "./chat.js";
import { $, $$, TEAM, ai, assets, data, drop, explain, files, h, link, list, load, num, person, put, raw, saveSettings, say, str, today, when } from "./core.js";
import * as P from "./facts.js";
import { preview } from "./film.js";
import { NARRATORS, OWN, choices, fitting, sample } from "./narrators.js";
import { canMakeVideo } from "./studio.js";
import * as voice from "./voice.js";
import * as work from "./work.js";

const card = (title, body, aside = "") => h`<section class="min-w-0 rounded-xl border border-line bg-panel p-5"><div class="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 class="text-lg font-semibold">${title}</h2>${aside}</div>${body}</section>`;
const head = (title, sub, actions = "") => h`<header class="mb-6 flex flex-wrap items-end justify-between gap-4"><div class="max-w-2xl"><h1 class="text-3xl font-bold">${title}</h1><p class="mt-1 text-soft">${sub}</p></div><div class="flex flex-wrap items-center gap-2">${actions}</div></header>`;
const field = (id, label, value = "", attrs = "", hint = "") => h`<div><label class="label" for="${id}">${label}</label><input id="${id}" name="${id}" class="field" value="${value ?? ""}" ${raw(attrs)}>${hint && h`<p class="hint">${hint}</p>`}</div>`;
const area = (id, label, value, attrs = "", hint = "") => h`<div><label class="label" for="${id}">${label}</label><textarea id="${id}" name="${id}" class="field" ${raw(attrs)}>${value ?? ""}</textarea>${hint && h`<p class="hint">${hint}</p>`}</div>`;
const select = (id, label, map, value, more = "") => h`<div><label class="label" for="${id}">${label}</label><select id="${id}" name="${id}" class="field" ${raw(more)}>${Object.entries(map).map(([k, [t]]) => h`<option value="${k}" ${String(value) === k ? raw("selected") : ""}>${t}</option>`)}</select></div>`;
const more = (href, text) => h`<a href="${href}" class="text-sm font-medium text-brand hover:underline">${text}</a>`;
const copy = (text, label = "Copy") => h`<button type="button" class="btn-line cp" data-act="copy" data-text="${text}">${label}</button>`;
const off = (x = work.job.busy) => (x ? raw("disabled") : ""), MUSIC = { auto: ["Let the team choose"], 0: ["Music 1"], 1: ["Music 2"], 2: ["Music 3"], 3: ["Music 4"] }, SCENE = (i) => (!i ? "Opening" : i === 6 ? "Ending" : `Fact ${i}`);
const film = (v) => v.url ?? `/_blob/${v.asset}`, poster = (v) => v.poster ?? (v.thumb ? `/_blob/${v.thumb}` : ""), making = (v) => work.job.busy && work.job.id === v.id;
const state = (v) => { const [t, c] = making(v) ? ["Being made now", "text-info"] : v.stage === "idea" ? ["Waiting for you", "text-warn"] : v.stage === "approved" ? (v.failed ? ["Stopped", "text-bad"] : ["Approved, not started", "text-soft"]) : v.stage !== "completed" ? [v.stage === "deleted" ? "Deleted" : v.stage === "passed" ? "Not chosen" : "Turned down", "text-soft"] : v.failed || v.stale ? ["Has unsaved changes", "text-warn"] : v.published ? ["Published", "text-good"] : ["Ready to download", "text-good"]; return h`<span class="text-sm font-medium ${c}">${t}</span>`; };
const publish = (v) => card(v.published ? "Published" : "After you publish it", h`<form data-act="published" data-id="${v.id}" class="space-y-3">${field("published", "Date", v.published ?? today(), `type="date" max="${today()}" required`)}${field("link", "Link, optional", v.link, 'type="url" placeholder="https://"')}<button class="btn-line">${v.published ? "Save" : "Mark as published"}</button></form>${v.published ? h`<button class="btn-line mt-3" data-act="unpublish" data-id="${v.id}">Not published after all</button>` : ""}`);
const tile = (v) => h`<a href="#${v.kind === "facts" ? "video" : v.kind === "mine" ? "mine" : "old"}-${v.id}" class="block min-w-0"><span class="th">${poster(v) ? h`<img src="${poster(v)}" alt="" loading="lazy">` : h`<span>${v.kind === "facts" ? `${P.reached(v)} of 8 steps` : "Not finished"}</span>`}${v.duration ? h`<i class="num">${Math.round(v.duration)}s</i>` : ""}</span><b class="ti">${v.title}</b>${["facts", "mine"].includes(v.kind) ? state(v) : ""}<span class="block text-xs text-soft">${v.kind === "mine" ? "Made by you" : when(v.finished ?? v.created, { day: "numeric", month: "short", year: "numeric" })}</span></a>`;
const pages2 = (all) => h`<ul class="space-y-1 text-sm">${list(all).map((s) => h`<li>${link(s.url, s.title || s.url)}</li>`)}</ul>`;

/** One recommended idea, with its three choices. */
const idea = (v) => card(v.title, h`<p class="text-lg leading-snug font-medium">“${v.hook}”</p><p class="mt-3 text-sm">${v.about}</p>
  <dl class="ix"><div><dt>Why people would watch</dt><dd>${v.why}</dd></div><div><dt>Who it is for</dt><dd>${v.audience}</dd></div><div><dt>Five facts to explore</dt><dd><ol class="list-decimal space-y-1 pl-5">${v.points.map((p) => h`<li>${p}</li>`)}</ol></dd></div><div><dt>Potential, in Mei Ling's opinion</dt><dd>${v.score} out of 10. ${v.potential}</dd></div>${v.now ? h`<div><dt>Why now</dt><dd>${v.now}</dd></div>` : ""}<div><dt>Pages Aina found</dt><dd>${pages2(v.sources)}</dd></div></dl>
  <div class="mt-5 flex flex-wrap gap-2"><button class="btn-main" data-act="approve" data-id="${v.id}">Approve</button><button class="btn-bad" data-act="reject" data-id="${v.id}">Reject</button></div>`, h`<span class="num text-sm text-soft">About ${v.seconds} seconds</span>`);
/** The eight steps of one video. The one at work is marked. */
const tracker = (v) => { const n = P.reached(v), live = making(v); return h`<ol class="tk">${P.STEPS.map((s, i) => h`<li class="${i < n ? "ok" : i === n ? (live ? "now" : v.failed ? "no" : "") : ""}"><i aria-hidden="true">${i < n ? "✓" : i + 1}</i><span>${s}<small>${i < n ? "Done" : i === n ? (live ? "Working" : v.failed ? "Stopped" : "Next") : ""}</small></span></li>`)}</ol>${v.failed && !live ? h`<p class="mt-4 text-sm text-bad" role="alert">${v.failed}</p>` : ""}`; };
const goButton = (v, label) => h`<button class="btn-main" data-act="produce" data-id="${v.id}" ${off()}>${label ?? (v.failed ? "Try again" : v.started ? "Carry on" : "Make it now")}</button>`;
const newIdeas = (label = "New ideas") => h`<form data-act="ideas" class="flex flex-wrap items-end gap-2"><div class="grow"><label class="label" for="theme">Theme, optional</label><input id="theme" name="theme" class="field" maxlength="200" placeholder="Anything about the deep sea"></div><button class="btn-line" ${off()}>${label}</button></form>`;

const progress = () => { const j = work.job; return j.busy ? h`<div class="jb" role="status"><div class="min-w-0"><b>${j.title}</b><p id="job-step">${j.step}${j.progress == null ? "" : ` (${Math.round(j.progress * 100)}%)`}</p><span class="br"><i id="job-bar" style="width:${(j.progress ?? 0) * 100}%"></i></span><small>Keep this page open while the team works. Finished steps are saved.</small></div><button class="btn-line" data-act="stop">Stop</button></div>`
  : j.error ? h`<div class="jb er" role="alert"><div class="min-w-0"><b>${j.title}</b><p>${j.error}</p></div><button class="btn-line" data-act="dismiss">Close</button></div>` : ""; };
const todo = ({ d, a, i }) => h`<li><label class="td"><input type="checkbox" id="td-${d.id}-${i}" data-act="done" data-id="${d.id}" data-i="${i}" ${a.done ? raw("checked") : ""}><span class="${a.done ? "dim" : ""}"><b>${a.who}</b> ${a.text}</span></label></li>`;
const event = (a) => h`<li>${chatting.avatar(a.who, "sm")}<div class="min-w-0"><p class="${a.ok ? "" : "text-bad"}">${a.text}</p><small>${person(a.who).name}, ${when(a.at)}</small></div></li>`;
const missing = (what) => h`<h1 class="text-3xl font-bold">This ${what} is no longer here</h1><p class="mt-4"><a class="btn-line" href="#dashboard">Today</a></p>`;

/** One narration for the whole video: a voice, or one recording. */
function narration(v) {
  const t = take(v.id), own = v.voice === OWN, cur = current(v), id = v.id; if (!t.loaded) loadTake(v);
  return card("Narration", h`<div class="grid items-end gap-3 sm:grid-cols-2">${select("narrator", "Who speaks", choices(), v.voice, `data-act="narrator" data-id="${id}" ${work.job.busy || t.on ? "disabled" : ""}`)}${own ? h`<div class="fl" style="margin:0"><button class="${t.on ? "btn-bad" : "btn-main"}" data-act="rec" data-id="${id}" ${off()}>${t.on ? "Stop recording" : cur ? "Record again" : "Record"}</button><label class="btn-line">Use an audio file<input class="sr-only" type="file" accept="audio/*,.m4a,.mp3,.wav" id="vf" data-act="voice-file" data-id="${id}"></label></div>` : select("delivery", "Delivery", P.DELIVERIES, v.delivery, `data-act="delivery" data-id="${id}" ${work.job.busy ? "disabled" : ""}`)}</div>
  <p class="my-3 text-sm ${t.bad ? "text-bad" : cur ? "text-good" : "text-soft"}" role="status" id="take">${t.on ? "Recording now. Read the whole text below, then press Stop recording." : t.bad || (cur ? `Ready: one narration, ${Math.round(cur.line.duration)} seconds, ${own ? "your recording" : NARRATORS[v.voice].name}.` : t.loaded !== "yes" ? "Opening the narration…" : own ? "Read the whole text below in one go, or add one audio file of it." : `${NARRATORS[v.voice].name} has not read this version yet.`)}</p>
  <div class="fl" style="margin:0">${cur ? h`<button class="btn-line" data-act="hear" data-id="${id}">Play the narration</button>` : ""}${own ? "" : h`<button class="btn-line" data-act="voice-ai" data-id="${id}" ${off()}>${cur ? "Read it again" : "Read it now"}</button><button class="btn-line" data-act="sample" data-id="${id}">Play a sample</button>`}<button class="btn-line" data-act="quiet">Stop</button></div>
  <p class="mt-4 max-w-prose leading-relaxed">${P.spoken(v).join(" ")}</p>`, copy(P.spoken(v).join("\n\n"), "Copy the text"));
}
const sceneRow = (v) => (s, i) => { const t = take(v.id), open = t.open === i, id = v.id, f = s.role === "fact" && v.facts[s.fact]; return h`<li class="py-4"><div class="flex items-start justify-between gap-4"><div class="min-w-0"><p class="text-xs font-semibold text-soft">${SCENE(i)}</p><p class="mt-1 font-semibold">${f ? [s.before, s.big, s.unit].filter(Boolean).join(" ") : `${s.title} ${s.title2}`}</p><p class="mt-1 text-sm">${s.say}</p><p class="mt-1 text-sm text-soft">${[s.cap, s.sub, s.cap2, s.sub2].filter(Boolean).join(" · ")}</p></div>${s.picture ? h`<canvas class="tp" data-pic="${i}" width="160" height="160"></canvas>` : ""}</div>
  <div class="fl mt-3" style="margin-bottom:0"><button class="btn-line" data-act="preview" data-id="${id}" data-only="${i}">Play scene</button><button class="btn-line" data-act="open" data-id="${id}" data-i="${i}" aria-expanded="${open}">${open ? "Close" : "Change scene"}</button></div>
  ${open ? h`<form data-act="remake" data-id="${id}" data-i="${i}" class="mt-4 space-y-3 border-t border-line pt-4">${field(`wish-${i}`, "What should be different? Optional", "", 'maxlength="300" placeholder="Show it from above, at night"')}<div class="fl" style="margin:0">${s.picture ? h`<button class="btn-line" name="what" value="picture" ${off()}>New picture</button>` : ""}<button class="btn-line" name="what" value="words" ${off()}>New words</button></div></form>
  <form data-act="scene" data-id="${id}" data-i="${i}" class="mt-5 space-y-3 border-t border-line pt-4"><p class="text-sm font-semibold">Or edit it yourself</p>${area(`say-${i}`, "What the narrator says", s.say, 'rows="3" maxlength="420" required')}<div class="grid gap-3 sm:grid-cols-3">${Object.entries(P.FIELDS[s.role]).map(([k, [t, max, free]]) => field(`${k}-${i}`, t, s[k], `maxlength="${max}" ${free ? "" : "required"}`))}</div>${f ? h`<p class="hint">Its checked fact: ${f.text}</p>` : ""}<button class="btn-line" ${off()}>Save scene</button></form>` : ""}</li>`; };

const pages = {
  dashboard() {
    const wait = P.ideas(), q = P.queue(), done = P.completed(), made = P.madeToday(), live = q.find(making) ?? done.find(making), next = live ?? q[0], hot = made && !live, fresh = wait.some((v) => v.day === today());
    const stat = (n, t, href) => h`<li><a href="${href}"><b class="num">${n}</b><span>${t}</span></a></li>`;
    const now = hot ? card("Today's video is ready", h`<div class="tv"><a href="#video-${made.id}" class="th"><img src="${poster(made)}" alt="Cover of ${made.title}"></a><div><p class="text-lg font-semibold">${made.title}</p><p class="mt-1 text-sm text-soft">${Math.round(made.duration)} seconds. ${made.published ? "Published." : "Download it and post it when you like."}</p><div class="mt-4 flex flex-wrap gap-2"><button class="btn-main" data-act="download" data-id="${made.id}">Download MP4</button><a class="btn-line" href="#video-${made.id}">Watch and captions</a></div></div></div>`)
      : next ? card(live ? "Being made now" : next.failed ? "Production stopped" : "Approved and ready to make", h`<p class="mb-4 text-lg font-semibold"><a class="hover:underline" href="#video-${next.id}">${next.title}</a></p>${tracker(next)}${live ? "" : h`<div class="mt-4">${goButton(next)}</div>`}`)
      : card("Today's video", h`<p class="text-sm">${wait.length ? "Pick one idea below. The team starts when you approve it." : "It starts with three researched ideas. Nothing is made until you approve one."}</p>`);
    return h`${head("Today", when(Date.now(), { weekday: "long", day: "numeric", month: "long" }))}
    <ol class="st">${stat(wait.length, "Ideas waiting", "#ideas")}${stat(q.filter((v) => !making(v)).length, "Approved", "#videos-approved")}${stat(live ? 1 : 0, "Being made", live ? `#video-${live.id}` : "#videos")}${stat(done.length, "Completed", "#videos-ready")}${stat(done.filter((v) => v.published).length, "Published", "#videos-published")}</ol>
    <div class="space-y-6">${now}
    ${hot && q.length ? card("Next in line", h`<ul class="divide-y divide-line">${q.map((v) => h`<li class="flex flex-wrap items-center justify-between gap-3 py-3"><a class="font-semibold hover:underline" href="#video-${v.id}">${v.title}</a>${goButton(v)}</li>`)}</ul><p class="hint">The target is one video a day, so these wait for the next day unless you start them.</p>`) : ""}
    <section><div class="mb-4 flex flex-wrap items-end justify-between gap-4"><div><h2 class="text-xl font-bold">${wait.length ? (fresh ? "Today's ideas" : "Ideas still waiting") : "Ideas"}</h2><p class="text-sm text-soft">${wait.length ? "Researched and chosen by Aina and Mei Ling." : "No ideas are waiting."}</p></div>${newIdeas(wait.length ? "New ideas" : "Find three ideas")}</div><div class="ig">${wait.map(idea)}</div></section>
    ${done.length ? card("Latest videos", h`<div class="tg">${done.slice(0, 5).map(tile)}</div>`, more("#videos", "All videos")) : ""}</div>`;
  },
  ideas(filter = "waiting") {
    const F = { waiting: ["Waiting", (v) => v.stage === "idea"], approved: ["Approved", (v) => ["approved", "completed"].includes(v.stage)], rejected: ["Rejected", (v) => v.stage === "rejected"], passed: ["Replaced by newer ideas", (v) => v.stage === "passed"] }, all = P.facts(), key = F[filter] ? filter : "waiting", vs = all.filter(F[key][1]);
    return h`${head("Ideas", "Three at a time, researched before you see them. Topics you have seen are not suggested again.", newIdeas())}${filters("ideas", F, key, all, "waiting")}${!vs.length ? h`<p class="text-soft">Nothing here.</p>` : key === "waiting" ? h`<div class="ig">${vs.sort((a, b) => a.order - b.order).map(idea)}</div>` : h`<ul class="divide-y divide-line rounded-xl border border-line bg-panel px-5">${vs.map((v) => h`<li class="flex flex-wrap items-center justify-between gap-3 py-4"><div class="min-w-0"><p class="font-semibold">${key === "approved" ? h`<a class="hover:underline" href="#video-${v.id}">${v.title}</a>` : v.title}</p><p class="text-sm text-soft">${v.hook}</p></div><div class="flex items-center gap-4"><span class="text-sm text-soft">${when(v.decided ?? v.created, { day: "numeric", month: "short" })}</span>${key === "approved" ? state(v) : h`<button class="btn-line" data-act="reopen" data-id="${v.id}">Bring back</button>`}</div></li>`)}</ul>`}`;
  },
  videos(filter = "all") {
    const old = P.earlierVideos(), all = [...P.facts().filter((v) => ["approved", "completed"].includes(v.stage)), ...P.ownVideos()], F = { all: ["All", () => true], approved: ["Not finished", (v) => v.stage === "approved"], ready: ["Completed", (v) => v.stage === "completed"], published: ["Published", (v) => v.published], mine: ["Made by you", (v) => v.kind === "mine"] }, key = F[filter] ? filter : filter === "earlier" ? "earlier" : "all", vs = key === "earlier" ? old : all.filter(F[key][1]);
    return h`${head("Videos", key === "earlier" ? "Videos from the affiliate project. They are kept here to watch, download or delete." : "Videos the team made, and your own. Download a finished one and publish it yourself.")}${filters("videos", F, key, all, "all", old.length ? h`<a href="#videos-earlier" class="btn-line" ${key === "earlier" ? raw('aria-current="true"') : ""}>Earlier project <span class="num">${old.length}</span></a>` : "")}${vs.length ? h`<div class="tg wide">${vs.map(tile)}</div>` : h`<p class="text-soft">No videos here yet.</p>`}`;
  },
  video(id) {
    const v = data.videos.get(id); if (!v || v.kind !== "facts" || !["approved", "completed"].includes(v.stage)) return missing("video"); const live = making(v), c = v.captions, tags = list(c?.hashtags).map((t) => `#${t}`).join(" "), used = v.script && new Set(v.script.scenes.map((s) => s.fact).filter((n) => n != null)); if (v.script) setTimeout(() => thumbs(v));
    const post = (t, text) => h`<div class="border-t border-line py-4 first:border-0 first:pt-0"><div class="mb-2 flex items-center justify-between gap-3"><h3 class="font-semibold">${t}</h3>${copy(text)}</div><p class="text-sm whitespace-pre-line">${text}</p></div>`;
    return h`${head(v.title, state(v), h`${v.asset && !live ? h`<button class="${v.stale ? "btn-line" : "btn-main"}" data-act="download" data-id="${id}">Download MP4</button>` : ""}${v.stage === "approved" || v.stale || v.failed ? goButton(v, v.stage === "completed" ? "Make the video again" : undefined) : ""}`)}
    ${v.stale && !live ? h`<p class="mb-6 text-sm text-warn">You changed something after this video was made. Press Make the video again to put it in the MP4.</p>` : ""}
    <div class="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]"><div class="space-y-6">
    <div class="vf">${v.asset ? h`<video id="v-${id}" src="${film(v)}" poster="${poster(v)}" controls playsinline preload="metadata"></video>` : h`<p>${live ? "The team is working on it." : "The video appears here when it is finished."}</p>`}</div>
    ${v.script ? card("Preview", h`<canvas id="prev" class="pvw" width="540" height="960"></canvas><div class="fl" style="margin:0"><button class="btn-line" data-act="preview" data-id="${id}">Play with my changes</button><button class="btn-line" data-act="quiet">Stop</button></div><div class="mt-4">${select("music", "Background music", MUSIC, v.music ?? "auto", `data-act="music" data-id="${id}" ${work.job.busy ? "disabled" : ""}`)}</div>`) : ""}
    ${v.stage === "completed" ? publish(v) : ""}
    <button class="btn-bad" data-act="delete" data-id="${id}" ${off()}>${v.stage === "approved" ? "Drop this idea" : "Delete video"}</button></div>
    <div class="space-y-6">${v.stage === "approved" || live || v.failed ? card("Production", tracker(v)) : ""}
    ${c ? card("Captions", h`${post("Suggested title", c.title)}${post("TikTok", `${c.tiktok}\n\n${tags}`)}${post("Instagram Reels", `${c.instagram}\n\n${tags}`)}${post("YouTube Shorts", `${c.youtube}\n\n${tags} #shorts`)}<p class="hint">${v.spokenBy === OWN ? "The pictures were" : "The voice and pictures were"} made with AI, so switch on the AI-generated label when you post.</p>`) : ""}
    ${v.script ? narration(v) : ""}
    ${v.script ? card("Scenes", h`<ol class="divide-y divide-line">${v.script.scenes.map(sceneRow(v))}</ol><form data-act="rewrite" data-id="${id}" class="mt-4 space-y-3 border-t border-line pt-4">${area("request", "Rewrite the whole script", "", 'rows="2" maxlength="600" placeholder="Make it funnier, and end with the hotel"')}<button class="btn-line" ${off()}>Write it again</button><p class="hint">It keeps the checked facts, and needs a new narration and video afterwards.</p></form>`) : ""}
    ${v.facts ? card("Facts and sources", h`<ol class="divide-y divide-line">${v.facts.map((f, i) => h`<li class="py-4 first:pt-0"><p class="font-semibold">${f.label}${used && !used.has(i) ? h` <span class="text-sm font-normal text-soft">not used</span>` : ""}</p><p class="mt-1 text-sm">${f.text}</p>${f.note ? h`<p class="mt-1 text-sm text-soft">Farah: ${f.note}</p>` : ""}<div class="mt-2">${pages2(f.sources)}</div></li>`)}</ol>${list(v.dropped).length ? h`<details class="mt-2 text-sm"><summary class="cursor-pointer font-medium">${v.dropped.length} left out</summary><ul class="mt-2 space-y-2">${v.dropped.map((f) => h`<li>${f.text} <span class="text-soft">${f.note}</span></li>`)}</ul></details>` : ""}`) : ""}
    ${v.qc ? card("Quality check", h`<ul class="space-y-2 text-sm">${v.qc.checks.map(([t, ok]) => h`<li><b class="${ok ? "text-good" : "text-bad"}">${ok ? "Passed" : "Failed"}</b> ${t}</li>`)}<li><b class="${v.qc.seen ? "text-good" : "text-warn"}">${v.qc.seen ? "Done" : "Skipped"}</b> Farah looked at a still from every scene</li></ul>${v.qc.issues.length ? h`<h3 class="mt-4 mb-2 font-semibold">Worth a look</h3><ul class="space-y-2 text-sm">${v.qc.issues.map((p) => h`<li><b>${SCENE(p.scene)}:</b> ${p.problem}</li>`)}</ul>` : ""}`) : ""}
    ${card("The idea you approved", h`<p class="text-sm">${v.about}</p><p class="mt-2 text-sm text-soft">${v.replies ? `It has used ${v.replies} replies from your Claude plan. ` : ""}Production cost: RM0.00.</p>`)}</div></div>`;
  },
  mine(id) {
    const v = data.videos.get(id); if (v?.kind !== "mine") return missing("video");
    return h`${head(v.title, "Made by you", h`<button class="btn-main" data-act="download" data-id="${id}">Download MP4</button>`)}<div class="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]"><div class="vf"><video src="${film(v)}" poster="${poster(v)}" controls playsinline preload="metadata"></video></div><div class="space-y-6">${publish(v)}<p><a class="btn-line" href="#videos">All videos</a></p></div></div>`;
  },
  old(id) {
    const v = data.videos.get(id); if (!v || v.kind === "facts") return missing("video"); const done = v.stage === "completed";
    return h`${head(v.title, "From the earlier affiliate project", done ? h`<button class="btn-main" data-act="download" data-id="${id}">Download MP4</button>` : "")}<div class="max-w-xs space-y-6">${done ? h`<div class="vf"><video src="${film(v)}" poster="${poster(v)}" controls playsinline preload="metadata"></video></div>` : h`<p class="text-sm">This one was never finished.</p>`}${id === "lids" ? "" : h`<button class="btn-bad" data-act="delete" data-id="${id}">Delete video</button>`}</div>`;
  },
  history() {
    const all = P.facts(), days = Object.groupBy(all, (v) => new Date(v.finished ?? v.decided ?? v.created).toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" }));
    return h`${head("History", "What was suggested, decided and made, day by day.")}<div class="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"><div class="space-y-4">${all.length ? Object.entries(days).sort(([a], [b]) => b.localeCompare(a)).map(([d, vs]) => card(when(`${d}T12:00:00+08:00`, { weekday: "long", day: "numeric", month: "long", year: "numeric" }), h`<ul class="divide-y divide-line">${vs.map((v) => h`<li class="flex items-center justify-between gap-4 py-2 text-sm">${["approved", "completed"].includes(v.stage) ? h`<a class="min-w-0 font-medium hover:underline" href="#video-${v.id}">${v.title}</a>` : h`<span class="min-w-0">${v.title}</span>`}<span class="shrink-0">${state(v)}</span></li>`)}</ul>`, vs.some((v) => v.stage === "completed") ? h`<span class="text-sm font-medium text-good">Video made</span>` : "")) : h`<p class="text-soft">Nothing yet. The first day appears after the first ideas.</p>`}</div>${card("Activity", data.activity.length ? h`<ul class="ac">${data.activity.slice(0, 40).map(event)}</ul>` : h`<p class="text-sm text-soft">Nothing yet.</p>`)}</div>`;
  },
  decisions() {
    const all = [...data.decisions.values()].sort((a, b) => b.at - a.at);
    return h`${head("Decisions", "What you agreed with the team, and who does what.")}${all.length ? h`<div class="dc">${all.map((d) => card(d.title, h`<p class="text-xs text-soft mb-3">${when(d.at)}, ${data.chats.has(d.chat) && (TEAM[d.chat] || chatting.isGroup(d.chat)) ? h`<a class="text-brand hover:underline" href="#chat-${d.chat}">${d.from}</a>` : d.from}</p>${d.decisions.length ? h`<ul class="space-y-1 text-sm mb-3 dl">${d.decisions.map((t) => h`<li>${t}</li>`)}</ul>` : ""}${d.actions.length ? h`<ul class="nd">${d.actions.map((a, i) => todo({ d, a, i }))}</ul>` : ""}`, h`<button class="btn-line cp" data-act="decision-del" data-id="${d.id}">Delete</button>`))}</div>` : h`<p class="text-soft">Nothing saved yet. Open a chat and press Decisions after you and the team agree on something.</p>`}`;
  },
  team() {
    return h`${head("Team", "Seven staff who pass each video along in this order. Message any of them privately.", h`<a class="btn-line" href="#decisions">Decisions <span class="num">${data.decisions.size}</span></a><a class="btn-main" href="#chat-group">Team group</a>`)}<ol class="tm">${Object.entries(TEAM).map(([id, t]) => h`<li class="rounded-xl border border-line bg-panel p-4">${chatting.avatar(id)}<h2 class="mt-3 font-semibold">${t.name}</h2><p class="text-sm text-soft">${t.job}</p><p class="my-3 text-sm">${t.does}</p><a class="btn-line" href="#chat-${id}">Message ${t.name}</a></li>`)}</ol>`;
  },
  setup() {
    const s = data.settings, { [OWN]: _, ...voices } = choices();
    return h`${head("Settings", "What the team looks for, and how the videos sound.")}<form data-act="settings" class="space-y-6">
    ${card("Topics", h`<div class="space-y-4">${area("topics", "What you like", s.topics, 'rows="2" maxlength="600" placeholder="Animals, strange places, food history"')}${area("avoid", "What to leave out", s.avoid, 'rows="2" maxlength="600" placeholder="Politics, celebrities"')}${area("rules", "Rules for every video", s.rules, 'rows="3" maxlength="1500" placeholder="Use metric units"')}</div>`)}
    ${card("Voice and music", h`<div class="grid gap-4 sm:grid-cols-3">${select("voice", "Narrator", voices, fitting(s.voice))}${select("delivery", "Delivery", P.DELIVERIES, s.delivery)}${select("music", "Background music", MUSIC, s.music ?? "auto")}</div><p class="mt-3"><button type="button" class="btn-line" data-act="sample">Play a sample</button></p>`)}
    ${card("Daily start", h`<label class="td"><input type="checkbox" name="auto" ${s.auto ? raw("checked") : ""}><span>When I open the studio on a new day, find three ideas, and carry on with a video I already approved</span></label><p class="hint">This uses replies from your Claude plan. A new video never starts without your approval.</p>`)}<button class="btn-main">Save settings</button></form>
    <div class="mt-6">${card("What works in this browser", h`<ul id="checks" class="space-y-2 text-sm"><li>Checking…</li></ul><p class="hint mt-4">AI narrator: Supertonic 3 by Supertone, under the OpenRAIL-M license. It may not be used to deceive or harm people, and videos that use it should say the voice is AI-generated.</p>`)}</div>`;
  },
};
const filters = (page, F, key, all, first, extra = "") => h`<nav aria-label="Filter" class="fl">${Object.entries(F).map(([k, [t, f]]) => h`<a href="#${page}${k === first ? "" : `-${k}`}" class="btn-line" ${k === key ? raw('aria-current="true"') : ""}>${t} <span class="num">${all.filter(f).length}</span></a>`)}${extra}</nav>`;
/** Small round pictures beside the scenes. */
async function thumbs(v) { try { const arts = await P.pictures(v, undefined, false); $$("canvas[data-pic]").forEach((c) => { const a = arts[c.dataset.pic]; if (a) c.getContext("2d").drawImage(a.whole, 0, 0, 160, 160); }); } catch { /* not drawn yet */ } }

/* Showing pages. A refresh never interrupts typing or a playing video. */
const drafts = {}; let shown = "", stale = false;
const route = () => { const [name, ...rest] = location.hash.slice(1).split("-"); return [name || "dashboard", rest.join("-")]; };
const chatId = () => { const [n, a] = route(); return n === "room" ? "group" : n === "chat" ? (a === "group" || TEAM[a] || data.chats.has(a) ? a : "group") : null; };
const nav = () => {
  const [n] = route(), top = { video: "videos", old: "videos", mine: "videos", room: "room", chat: "room", meeting: "room", group: "room", decisions: "team" }[n] ?? n, wait = P.ideas().length, un = [...data.chats.values()].reduce((a, c) => a + (c.id === chatId() ? 0 : chatting.unread(c)), 0);
  $$("[data-nav]").forEach((a) => { a.dataset.nav === top ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); const b = $("i", a), c = a.dataset.nav === "dashboard" ? wait : a.dataset.nav === "room" ? un : 0; b.textContent = c || ""; b.hidden = !c; });
};
const busyWith = () => { const a = document.activeElement; return (a && $("#main").contains(a) && a.matches("input,textarea,select")) || $$("#main video").some((v) => !v.paused && !v.ended); };
function render(force) {
  const [name, arg] = route(), moved = shown !== location.hash; $("#job").innerHTML = String(progress()); nav();
  if (!data.ready) return void ($("#main").innerHTML = '<p class="text-soft">Opening the studio…</p>');
  if (!moved && !force && (busyWith() || (chatId() && $("#feed")))) { stale = !chatId(); return; }
  const main = $("#main"), page = name === "room" ? chatting.chatPage("") : name === "chat" ? chatting.chatPage(chatId()) : name === "group" ? (arg === "new" || data.chats.has(arg) ? chatting.groupPage(arg) : missing("group")) : name === "meeting" ? (data.meetings.has(arg) ? chatting.meetingPage(data.meetings.get(arg)) : missing("meeting")) : Object.hasOwn(pages, name) ? pages[name](arg || undefined) : pages.dashboard();
  main.innerHTML = String(page); main.classList.toggle("chatting", Boolean(chatId())); stale = false; shown = location.hash;
  for (const [k, x] of Object.entries(drafts)) { const [where, id] = k.split("|"), e = where === location.hash && document.getElementById(id); if (e) e.value = x; }
  if (moved) { scrollTo(0, 0); $$("header details").forEach((d) => (d.open = false)); }
  if (chatId()) { chatting.markRead(chatId()); nav(); bottom(); } if ($("#checks")) checks();
}
/* Phone keyboards. A box focused by a script may have no keyboard, and tapping it again does nothing, so the next tap focuses it afresh. */
const touch = () => matchMedia("(pointer:coarse)").matches; let scripted = false;
const typeHere = () => { const t = $(".wt textarea"); if (t && document.activeElement !== t) { t.focus(); scripted = true; } };
/* Buttons beside the message box never take the focus from it, so the keyboard stays open. */
document.addEventListener("mousedown", (e) => { if (e.target.closest?.(".wt button") && document.activeElement?.matches(".wt textarea")) e.preventDefault(); });
document.addEventListener("click", (e) => { const f = e.target.closest?.(".wt form"), t = f && $("textarea", f); if (!t || (e.target !== t && e.target !== f)) return; if (e.target === t && scripted && touch()) t.blur(); scripted = false; if (document.activeElement !== t) t.focus(); });
document.addEventListener("input", () => { scripted = false; });
document.addEventListener("focusin", (e) => { if (touch() && e.target.matches?.(".wt textarea")) setTimeout(() => { if (!e.target.isConnected) return; e.target.form.scrollIntoView({ block: "end" }); if (low) bottom(); }, 350); });
visualViewport?.addEventListener("resize", () => { const v = visualViewport, open = touch() && v.scale < 1.05 && innerHeight - v.height > 100; document.documentElement.style.setProperty("--vh", open ? `${v.height}px` : "100dvh"); if (open && chatId()) scrollTo(0, 0); if (chatId() && low) bottom(); });
let low = true;
const bottom = () => { const f = $("#feed"); if (f) f.scrollTop = f.scrollHeight; low = true; };
/* A picture gets its height only once it loads, so a chat that was at the end stays at the end. */
document.addEventListener("scroll", (e) => { const f = e.target; if (f.id === "feed") low = f.scrollHeight - f.scrollTop - f.clientHeight < 160; }, true);
document.addEventListener("load", (e) => { if (low && e.target.tagName === "IMG" && e.target.closest("#feed")) bottom(); }, true);
chatting.onDraft((id) => { const box = $("#draft"); if (box && chatId() === id) { const f = $("#feed"), low = f.scrollHeight - f.scrollTop - f.clientHeight < 160; box.innerHTML = String(chatting.draftView(id)); if (low) bottom(); } });
chatting.onChat((id) => { nav(); const open = chatId(); const l = $("#chat-list"); if (l) l.innerHTML = String(chatting.chatList(open)); if (open !== id) return; const f = $("#feed"), near = f.scrollHeight - f.scrollTop - f.clientHeight < 160; f.innerHTML = String(chatting.feed(id)); chatting.markRead(id); if (near || data.chats.get(id)?.messages.at(-1)?.a === "ceo") bottom(); });
work.onChange((small) => { if (small && $("#job-step")) { $("#job-step").textContent = `${work.job.step} (${Math.round(work.job.progress * 100)}%)`; $("#job-bar").style.width = `${work.job.progress * 100}%`; } else render(); });
async function checks() {
  const box = await assets, s = await ai, limits = await s?.limits().catch(() => null), rows = [["The team can think and chat, using your Claude plan", s], ["Aina and Farah can search the web", limits?.webSearch], ["Danial and Farah can look at pictures", limits?.images], ["Videos can be made in this browser", await canMakeVideo()], ["The voice can be put into the video", await voice.canAddVoice()], ["Your work is saved", !data.offline], ["Finished videos can be stored", box]];
  let use = ""; try { const u = (await box?.list())?.usage; if (u) use = `${(u.bytes / 1e6).toFixed(0)} MB of ${(u.maxBytes / 1e6).toFixed(0)} MB used for videos and pictures`; } catch { /* only a storage note */ }
  const e = $("#checks"); if (e) e.innerHTML = String(h`${rows.map(([t, ok]) => h`<li><b class="${ok ? "text-good" : "text-bad"}">${ok ? "Yes" : "No"}</b> ${t}</li>`)}${use && h`<li class="text-soft">${use}</li>`}`);
}

/* Actions */
const video = (d) => data.videos.get(d.id), go = (hash) => { location.hash === hash ? render(true) : (location.hash = hash); };
const takes = {}, take = (id) => (takes[id] ??= { cur: null, bad: "", on: false, rec: null });
const current = (v) => { const { cur } = take(v.id); return cur && (v.voice === OWN ? !cur.by : cur.by === v.voice && cur.delivery === v.delivery) && cur.says.join("\n") === P.spoken(v).join("\n") ? cur : null; };
let playing = null; const quiet = () => { playing?.(); playing = null; };
async function loadTake(v) { const t = take(v.id); t.loaded = true; try { t.cur = await P.loadTake(v); } catch { t.bad = "The saved narration could not be opened. Reload the page to try again."; } t.loaded = "yes"; render(true); }
const reload = async (v) => { quiet(); const { open } = take(v.id); takes[v.id] = { cur: null, bad: "", on: false, rec: null, open }; await loadTake(v); };
const keep = async (id, blob) => { const t = take(id), v = data.videos.get(id); try { t.bad = ""; const x = await voice.ownTake(blob, P.spoken(v)); await P.saveTake(v, x); await P.changed(v); t.cur = x; } catch (e) { t.bad = explain(e); } render(true); };
const make = async (v) => { quiet(); const ok = await work.start(v.title, (s) => P.produce(v, s), v.id); delete takes[v.id]; render(true); if (ok) say("The video is ready."); return ok; };
const find = (theme) => work.start("Three new ideas", (s) => P.findIdeas(theme, s));
/** One video a day: an approved idea starts now, or waits if today's is done or another is being made. */
async function approve(v) { await P.decide(v, true); if (work.job.busy) { render(true); return say("Approved. It waits until the team is free."); } if (P.madeToday()) { render(true); return say("Approved. Today's video is already done, so this one waits. You can start it now if you like."); } go("#dashboard"); return make(v); }
/** On a new day the ideas are found when the studio opens. Only work the CEO approved is carried on. */
async function autopilot() {
  if (!data.settings.auto || !(await ai) || !(await canMakeVideo())) return; const next = P.queue().find((v) => !v.failed); if (next && !P.madeToday() && !work.job.busy) await make(next);
  if (!work.job.busy && data.settings.asked !== today() && !P.ideas().some((v) => v.day === today())) { data.settings.asked = today(); await saveSettings().catch(() => {}); await find(""); }
}
const act = {
  ideas: (d, f) => { const theme = str(f.get("theme"), 200); clear(); return find(theme); },
  approve: (d) => approve(video(d)), async reject(d) { await P.decide(video(d), false); render(true); say("Rejected. It will not be suggested again."); },
  async reopen(d) { const v = video(d); v.stage = "idea"; v.order = 9; delete v.decided; await put("videos", v); go("#ideas"); },
  produce: (d) => make(video(d)), stop: () => work.job.stop?.(), dismiss: () => { work.job.error = ""; render(); }, quiet: () => quiet(),
  async rec(d) { const t = take(d.id); if (t.on) return t.rec?.stop(); quiet(); t.on = true; t.bad = ""; try { t.rec = await voice.record(170, (blob) => { t.on = false; t.rec = null; keep(d.id, blob); }); } catch (e) { t.on = false; t.bad = explain(e); } render(true); },
  async hear(d) { quiet(); const x = current(video(d)); if (x) playing = (await voice.listen(x.line)).stop; },
  async "voice-file"(d, f, el) { if (el.files[0]) await keep(d.id, el.files[0]); },
  async narrator(d, f, el) { quiet(); const v = video(d); v.voice = fitting(el.value); await P.changed(v); await reload(v); },
  async delivery(d, f, el) { quiet(); const v = video(d); v.delivery = el.value; await P.changed(v); await reload(v); },
  async music(d, f, el) { const v = video(d); if (el.value === "auto") delete v.music; else v.music = Number(el.value); await P.changed(v); render(true); },
  async "voice-ai"(d) { quiet(); const v = video(d), t = take(v.id); t.bad = ""; const ok = await work.start(`Narration for "${v.title}"`, async (s) => { t.cur = await P.narrate(v, s); await P.changed(v); }, v.id); render(true); return ok; },
  async sample(d) { quiet(); const id = d.id ? video(d).voice : $("#voice").value; playing = (await sample(id, "en")).stop; },
  async preview(d, f, el) { const v = video(d); quiet(); el.disabled = true; try { const arts = await P.pictures(v, undefined, false), c = $("#prev"), cur = current(v) ?? (await P.loadTake(v)); if (!c) return; if (c.getBoundingClientRect().top < 0 || c.getBoundingClientRect().bottom > innerHeight) c.scrollIntoView({ block: "center" }); playing = await preview(c, { ...P.plan(v, cur), arts, only: d.only == null ? undefined : Number(d.only) }); } finally { el.disabled = false; } },
  open: (d) => { const t = take(d.id), i = Number(d.i); t.open = t.open === i ? null : i; clear(); render(true); },
  async scene(d, f) { const v = video(d), i = Number(d.i), x = Object.fromEntries(["say", ...Object.keys(P.FIELDS[v.script.scenes[i].role])].map((k) => [k, f.get(`${k}-${i}`)])); await P.editScene(v, i, x); clear(); await reload(v); say("Scene saved."); },
  async remake(d, f, el, by) { const v = video(d), i = Number(d.i), what = by?.value === "picture" ? "picture" : "words"; quiet(); const ok = await work.start(`${SCENE(i)} of "${v.title}"`, (s) => P.remake(v, i, what, str(f.get(`wish-${i}`), 300), s)); if (ok) { clear(); await reload(v); say(what === "picture" ? "New picture ready. Press Play scene." : "New words ready."); } return ok; },
  async rewrite(d, f) { const v = video(d); quiet(); const ok = await work.start(`New script for "${v.title}"`, (s) => P.rewrite(v, str(f.get("request"), 600), s)); if (ok) { clear(); await reload(v); say("New script ready. Make the video again when you like it."); } return ok; },
  async published(d, f) { const v = video(d), url = str(f.get("link"), 500); if (url && !/^https:\/\//i.test(url)) return say("The link must start with https://"); Object.assign(v, { published: str(f.get("published"), 10), link: url }); clear(); await put("videos", v); render(true); say("Saved."); },
  async unpublish(d) { const v = video(d); delete v.published; delete v.link; await put("videos", v); render(true); },
  async download(d) {
    const v = video(d), box = await files; if (!box) return say("Downloads are not available in this view."); const r = await fetch(film(v)); if (!r.ok) return say("The video file could not be read. Try again.");
    try { await box.save({ filename: `${v.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "video"}.mp4`, data: await r.blob() }); v.downloaded = Date.now(); await put("videos", v); } catch { say("The download did not finish."); }
  },
  async delete(d, f, el) { if (el.dataset.sure !== "1") { el.dataset.sure = "1"; el.textContent = "Press again to delete for good"; return; } const v = video(d); quiet(); if (v.kind === "facts") await P.remove(v); else await P.removeOld(v); delete takes[v.id]; go(v.kind === "facts" ? "#videos" : "#videos-earlier"); say("Deleted."); },
  async "chat-do"(d) {
    if (d.kind === "group") { const people = d.detail.split(/[,\s]+/).filter((x) => TEAM[x]); return go(people.length < 2 ? "#group-new" : `#chat-${await chatting.saveGroup("", "", people)}`); }
    if (d.kind === "ideas") { const ok = await find(d.detail); if (ok) go("#dashboard"); return ok; }
    if (d.kind === "rule") { const rules = [...data.settings.rules.split("\n").filter(Boolean), d.detail]; if (data.settings.rules.includes(d.detail)) return say("That rule is already saved."); data.settings.rules = rules.join("\n").slice(-1500); await saveSettings(); return say("Saved in Settings. Every new video follows it."); }
    const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase(); if (d.kind === "approve") { const v = P.ideas().find((x) => same(x.title, d.detail)); return v ? approve(v) : say("That idea is no longer waiting. Open Ideas to see the current ones."); }
    if (d.kind === "change") { const [title, scene, what, ...wish] = d.detail.split("|").map((x) => x.trim()), i = num(scene, 0, 6), v = P.facts().find((x) => x.script && same(x.title, title ?? "")); if (!v || i == null) return say("That scene was not found. Open the video and change it there."); if (await work.start(`${SCENE(i)} of "${v.title}"`, (s) => P.remake(v, i, /picture/i.test(what) ? "picture" : "words", wish.join(" "), s))) { delete takes[v.id]; go(`#video-${v.id}`); } }
  },
  async group(d, f) { const people = f.getAll("people"); if (people.length < 2) return say("Choose at least two people."); const id = await chatting.saveGroup(d.id, str(f.get("name"), 60), people); clear(); go(`#chat-${id}`); },
  async "group-del"(d, f, el) { if (el.dataset.sure !== "1") { el.dataset.sure = "1"; el.textContent = "Press again to delete it and its messages"; return; } await chatting.forgetPictures(d.id); await drop("chats", d.id); go("#room"); say("Group deleted."); },
  async conclude(d, f, el) { el.disabled = true; el.textContent = "Saving…"; try { await chatting.conclude(d.id); go("#decisions"); } finally { if (el.isConnected) { el.disabled = false; el.textContent = "Decisions"; } } },
  async done(d, f, el) { const x = data.decisions.get(d.id); x.actions[Number(d.i)].done = el.checked; await put("decisions", x); render(true); },
  async "decision-del"(d, f, el) { if (el.dataset.sure !== "1") { el.dataset.sure = "1"; el.textContent = "Press again to delete"; return; } await drop("decisions", d.id); render(true); },
  "chat-retry": (d) => chatting.reply(d.id),
  "chat-send": (d, f, el) => { const t = str(f.get("text"), 4000); if (chatting.preparing(d.id)) return say("One moment, the picture is still opening."); if (!t && !chatting.hasPictures(d.id)) return; el.reset(); $("textarea", el).style.height = ""; delete drafts[`${location.hash}|msg-${d.id}`]; if (!touch()) typeHere(); return chatting.send(d.id, t); },
  attach: (d, f, el) => { const files = [...el.files]; el.value = ""; return chatting.attach(d.id, files); },
  detach: (d) => chatting.detach(d.id, d.key),
  quote: (d) => { chatting.quote(chatId(), d.id); $("#feed").querySelectorAll(".sel").forEach((x) => x.classList.remove("sel")); typeHere(); },
  unquote: (d) => { chatting.quote(d.id, null); typeHere(); },
  jump: (d) => { const m = document.getElementById(`m-${d.id}`); if (!m) return; m.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); m.classList.remove("hit"); void m.offsetWidth; m.classList.add("hit"); setTimeout(() => m.classList.remove("hit"), 2000); },
  resend: (d) => chatting.deliver(chatId(), d.id), unsend: (d) => chatting.discard(chatId(), d.id),
  look: (d) => { const box = $("#look"); $("img", box).src = d.src; $("img", box).alt = d.name; $("p", box).textContent = d.name; box.showModal(); },
  "look-close": () => $("#look").close(),
  copy: (d) => navigator.clipboard.writeText(d.text).then(() => say("Copied."), () => say("Copying is blocked here. Select the text instead.")),
  async settings(d, f) { Object.assign(data.settings, { topics: str(f.get("topics"), 600), avoid: str(f.get("avoid"), 600), rules: str(f.get("rules"), 1500), voice: fitting(f.get("voice")), delivery: str(f.get("delivery")), music: f.get("music") === "auto" ? null : Number(f.get("music")), auto: f.get("auto") != null }); await saveSettings(); clear(); render(true); say("Settings saved."); },
};
const clear = () => { for (const k of Object.keys(drafts)) if (k.startsWith(`${location.hash}|`)) delete drafts[k]; };
async function run(name, el, form, by) { try { const r = act[name]?.(el.dataset, form, el, by); if (name !== "stop" && r === undefined) return; if ((await r) === false && ["ideas", "approve", "produce", "rewrite", "remake", "voice-ai"].includes(name)) scrollTo({ top: 0, behavior: "smooth" }); } catch (e) { say(explain(e)); } }
document.addEventListener("click", (e) => { const b = e.target.closest("button[data-act]"); if (b) run(b.dataset.act, b); });
/* In a chat: tap a message for Reply, paste or drop pictures, Escape cancels a reply. */
document.addEventListener("click", (e) => { const b = e.target.closest("#feed .bb"); if (!b || e.target.closest("a,button") || String(getSelection())) return; const li = b.parentElement, on = li.classList.contains("sel"); $$("#feed .sel").forEach((x) => x.classList.remove("sel")); li.classList.toggle("sel", !on); });
document.addEventListener("paste", (e) => { const id = chatId(), fs = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/")); if (id && fs.length && e.target.closest?.(".wt")) { e.preventDefault(); chatting.attach(id, fs); } });
document.addEventListener("dragover", (e) => { if (e.target.closest?.(".wt")) e.preventDefault(); });
document.addEventListener("drop", (e) => { const id = chatId(); if (id && e.target.closest?.(".wt") && e.dataTransfer.files.length) { e.preventDefault(); chatting.attach(id, [...e.dataTransfer.files]); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && chatId() && !$("#look").open && e.target.closest?.(".wt")) chatting.quote(chatId(), null); });
document.addEventListener("error", (e) => { const i = e.target; if (i.tagName === "IMG" && i.closest("#feed .pic")) i.closest(".pic").outerHTML = '<p class="src">This picture is no longer stored.</p>'; }, true);
$("#look").addEventListener("click", (e) => { if (e.target.tagName !== "IMG") $("#look").close(); });
document.addEventListener("change", (e) => { const t = e.target; if (t.matches("input[data-act], select[data-act]")) run(t.dataset.act, t); });
document.addEventListener("submit", (e) => { e.preventDefault(); const f = e.target; run(f.dataset.act, f, new FormData(f), e.submitter); });
document.addEventListener("input", (e) => { const t = e.target; if (t.id && t.type !== "file" && t.type !== "checkbox" && $("#main").contains(t)) drafts[`${location.hash}|${t.id}`] = t.value; if (t.name === "text") { t.style.height = "auto"; t.style.height = `${Math.min(t.scrollHeight, 140)}px`; } });
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.target.name === "text" && matchMedia("(pointer:fine)").matches) { e.preventDefault(); e.target.form.requestSubmit(); } });
document.addEventListener("focusout", () => setTimeout(() => stale && render(), 150)); document.addEventListener("pause", () => stale && setTimeout(render, 300), true);
addEventListener("hashchange", () => render(true)); addEventListener("beforeunload", (e) => { if (work.job.busy || chatting.waiting()) e.preventDefault(); });
const hot = window.claude?.hot; hot?.snapshot?.(() => drafts);
render(); if (hot?.ready) hot.ready((d) => { if (d && typeof d === "object") Object.assign(drafts, d); });
load().then(() => { render(true); if (data.offline) return say("Saved work could not be loaded, so changes here will not be kept."); autopilot(); });

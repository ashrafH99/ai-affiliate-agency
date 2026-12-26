// Shared pieces: safe HTML, saved data, and calls to Claude.
import { ROLE } from "../../src/lib/ai/prompts";

export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Safe(s);
const esc = (v) => (v == null || v === false ? "" : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(esc).join("") : String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`));
/** Template that escapes every value unless it was itself built with this template. */
export const h = (parts, ...values) => new Safe(parts.reduce((a, p, i) => a + p + (i < values.length ? esc(values[i]) : ""), ""));
export const link = (url, text, cls = "text-brand hover:underline") => (/^https?:\/\//i.test(url ?? "") ? h`<a href="${url}" target="_blank" rel="noreferrer" class="${cls}">${text}</a>` : h`${text}`);

let toastTimer;
export const say = (m) => { const t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 5000); };

export const TEAM = {
  operations: { name: "Hakim", job: "Operations Manager", color: "#0b7a57", does: "Runs the week, assigns work and keeps things moving.", way: "The calm older-brother type who keeps everyone on track. Dry humour, short sentences, gently calls people out when they go off topic." },
  researcher: { name: "Aina", job: "Product Researcher", color: "#b4480f", does: "Searches the web for products and records where each fact came from.", way: "Curious and quick to get excited about a find, then immediately doubts it and checks. Sends messages in little bursts. Asks a lot of questions." },
  analyst: { name: "Mei Ling", job: "Market Analyst", color: "#6b3fb0", does: "Challenges weak ideas and separates facts from guesses.", way: "Blunt, sharp and funny about it. Unimpressed by hype. Asks 'okay, but where's the number?'. Admits it when someone changes her mind." },
  creative: { name: "Danial", job: "Creative Director", color: "#b3266b", does: "Comes up with video ideas and angles.", way: "Pitches ideas mid-sentence, sees every situation as a scene. A bit dramatic, takes teasing well, defends an idea he loves." },
  copywriter: { name: "Sofea", job: "Copywriter", color: "#1c5fb0", does: "Writes hooks, scripts, captions and hashtags in Bahasa Melayu.", way: "Witty, loves wordplay, will drop a hook line into the chat just to test it. Allergic to stiff ad language and teases anyone who uses it." },
  producer: { name: "Kavin", job: "Video Producer", color: "#7a5a00", does: "Draws the pictures and turns scripts into finished MP4 videos.", way: "Laid-back and practical. Brings big ideas back to what can actually be animated. Understated jokes, few words." },
  performance: { name: "Arjun", job: "Performance Analyst", color: "#0f6f86", does: "Learns from the results you enter.", way: "Friendly nerd, loves a good pattern, compares things to football. Quick to say when there isn't enough data yet." },
  content: { name: "Farah", job: "Content Manager", color: "#a02c2c", does: "Runs the Video Bank and calendar.", way: "Organised and warm, notices small details, keeps track of who promised what and teases them about it." },
};
export const role = (who) => ROLE[who];

const use = (n) => (window.claude?.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null));
export const ai = use("sample"), store = use("db"), files = use("downloads"), assets = use("assets");

export class Problem extends Error {}
export const explain = (e) => {
  if (e instanceof Problem) return e.message;
  switch (e?.code) {
    case "cancelled": return "Stopped.";
    case "not_granted": return "The team needs your permission to use Claude. Try again and choose Allow. If you are not asked, reload the page first.";
    case "rate_limited": return e.reason === "usage_limit" ? "Your Claude plan has reached its usage limit. The team can carry on when it resets." : "Too many requests at once. Wait a minute, then try again.";
    case "session_expired": return "Your Claude sign-in has expired. Sign in again, then reload the page.";
    case "invalid_json": return "The reply came back incomplete. Try again.";
    case "refused": return "Claude declined that request. Try wording it differently.";
    case "quota_or_state": return "Your video storage is full. Delete some old videos, then try again.";
    default: return e?.code ? "Claude did not answer. Try again in a moment." : e?.message || "Something went wrong. Try again.";
  }
};
export async function claude() {
  const s = await ai; if (!s) throw new Problem("The team can only work when this page is open in Claude and you are signed in.");
  return s;
}
export const canSearch = async () => Boolean((await (await ai)?.limits().catch(() => null))?.webSearch);

/* TikTok links. Only a Malaysian product page counts as a direct link. */
const PAGE = /^https:\/\/(?:shop-my\.tiktok\.com|shop\.tiktok\.com\/my)\/(?:[\w-]+\/)*pdp\/(?:[^/?#\s]+\/)?(\d{12,22})(?=$|[/?#])/i;
export const tiktokId = (url) => String(url ?? "").match(PAGE)?.[1] ?? null;
export const tiktokPage = (url) => String(url ?? "").match(PAGE)?.[0] ?? null;
export const tiktokSearch = (name) => `https://www.tiktok.com/search?q=${encodeURIComponent(name)}`;

/* Saved data. Every item is its own document, kept in memory while the page is open. */
export const DEFAULTS = { focus: "home and kitchen, beauty tools, phone accessories, baby and kids", videos: 3, slots: ["08:00", "14:00", "20:00"], products: 8, weekVideos: 21, weekProducts: 50, weights: { demand: 25, momentum: 20, commission: 20, competition: 15, content: 10, pricing: 10 }, lessons: "" };
export const data = { ready: false, offline: false, settings: { ...DEFAULTS }, products: new Map(), videos: new Map(), chats: new Map(), meetings: new Map(), decisions: new Map(), activity: [] };
const pending = new Map();
/** Saves one document. Writes to the same document wait for each other. */
export async function put(col, doc) {
  const db = await store; if (!db) return;
  const key = `${col}/${doc.id}`, body = JSON.parse(JSON.stringify(doc)), run = (pending.get(key) ?? Promise.resolve()).catch(() => {}).then(() => db.doc(key).set(body));
  pending.set(key, run);
  try { await run; } catch { throw new Problem("That could not be saved. Check your connection and try again."); }
}
export async function drop(col, id) { data[col]?.delete(id); const db = await store; if (db) await db.doc(`${col}/${id}`).delete(); }
export const saveSettings = () => put("settings", { ...data.settings, id: "main" });
export function log(who, text, ok = true) {
  const a = { id: crypto.randomUUID(), who, text, ok, at: Date.now() }; data.activity.unshift(a); data.activity.length = Math.min(data.activity.length, 80); put("activity", a).catch(() => {});
}
const FIRST_VIDEO = {
  id: "lids", productName: "Penutup silikon regang", title: "Penutup silikon regang: penutup bekas hilang?", format: "problem_solution", hook_style: "question", stage: "completed", status: "pending", favourite: false, version: 1, created: 1798223700000, planned_for: "2026-12-28T12:00:00+08:00",
  url: "video.mp4", poster: "thumb.jpg", duration: 28.2, size: 3674154, width: 1080, height: 1920,
  cuts: [2.9, 2.9, 3.1, 4.4, 4.2, 3.5, 3.6, 3.6],
  concept: { angle: "A small daily annoyance with a one-second fix", audience: "Orang yang selalu simpan lauk lebih di rumah", storyline: "A lost lid, clingy plastic wrap, then a stretchy lid that fits everything." },
  script: { hooks: ["Lauk lebih, penutup bekas hilang?", "Berapa banyak bekas kat dapur dah tak ada penutup?", "Separuh tembikai pun boleh tutup"], hook: 0, scenes: [["hook", "Lauk lebih, penutup bekas hilang?"], ["problem", "Plastik pembalut pula asyik melekat"], ["product", "Cuba penutup silikon ni"], ["use", "Tarik. Sarungkan. Siap!"], ["point", "Mangkuk, periuk, separuh tembikai"], ["point", "Basuh. Kering. Guna lagi."], ["check", "Ukur mulut bekas dulu, baru pilih saiz"], ["cta", "Tengok saiz dan harga di beg kuning"]].map(([r, text]) => ({ role: r, text })), captions: ["Penutup bekas hilang lagi? Tarik, sarungkan, siap.", "Ukur mulut bekas dulu sebelum pilih saiz ya."], ctas: ["Tengok saiz dan harga di beg kuning"], hashtags: ["dapur", "tipsdapur", "barangdapur", "racuntiktok", "tiktokshopmalaysia"] },
};
export async function load() {
  data.videos.set("lids", { ...FIRST_VIDEO });
  const db = await store; if (!db) { data.offline = true; data.ready = true; return; }
  const all = async (c) => (await db.collection(c).get()).docs.map((s) => ({ ...s.data(), id: s.data().id ?? s.id }));
  try {
    const [s, lids, products, videos, chats, meetings, decisions, activity] = await Promise.all([db.doc("settings/main").get(), db.doc("videos/lids").get(), all("products"), all("videos"), all("chats"), all("meetings"), all("decisions"), db.collection("activity").orderBy("at", "desc").limit(80).get()]);
    if (s.exists) data.settings = { ...DEFAULTS, ...s.data(), weights: { ...DEFAULTS.weights, ...s.data().weights } };
    for (const v of videos) if (v.id && v.id !== "lids" && v.title) data.videos.set(v.id, v);
    if (lids.exists) data.videos.set("lids", { ...FIRST_VIDEO, ...lids.data() });
    for (const p of products) if (p.id && p.name) data.products.set(p.id, p);
    for (const c of chats) if (c.id && Array.isArray(c.messages)) data.chats.set(c.id, { ...c, messages: c.messages.map((m, i) => ({ ...m, id: m.id ?? `old-${m.at ?? 0}-${i}` })) });
    for (const m of meetings) if (m.id && Array.isArray(m.messages)) data.meetings.set(m.id, m);
    for (const d of decisions) if (d.id && Array.isArray(d.actions)) data.decisions.set(d.id, { ...d, actions: d.actions.map((a) => ({ ...a })) });
    data.activity = activity.docs.map((x) => x.data()); data.ready = true;
  } catch { data.offline = true; data.ready = true; }
}

/* Dates, in Malaysian time */
const TZ = "Asia/Kuala_Lumpur";
export const when = (t, o = { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) => new Date(t).toLocaleString("en-GB", { timeZone: TZ, hour12: true, ...o });
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
export const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const monday = (d = today()) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
export const weekStart = () => Date.parse(`${monday()}T00:00:00+08:00`);
export const rm = (n) => (n == null ? null : `RM${Number(n).toFixed(2)}`);
export const str = (v, max = 300) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");
export const num = (v, lo = 0, hi = 1e9) => { const n = typeof v === "string" ? Number(v.replace(/[^\d.-]/g, "") || NaN) : v; return typeof n === "number" && Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
export const list = (v) => (Array.isArray(v) ? v : []);

// Running work, one job at a time, and asking Claude.
import { Problem, canSearch, claude, data, explain, list, log, refresh, role, store } from "./core.js";

export const job = { busy: false, id: "", title: "", step: "", progress: null, error: "", stop: null };
let changed = () => {};
export const onChange = (f) => (changed = f);
export const notify = () => changed();
export const step = (text, progress = null) => { job.step = text; job.progress = progress; changed(progress !== null); };
/* Only one open window works at a time, on any device. Two would make the same video twice, for twice the replies. */
const LOCK = "settings/lock", BEAT = 20_000, STALE = 150_000, ME = (() => { try { return (sessionStorage.studio ??= crypto.randomUUID()); } catch { return crypto.randomUUID(); } })();
/** What another window is working on. */
export const other = { title: "", id: "" };
const holder = async () => { const s = await (await store)?.doc(LOCK).get().catch(() => null), d = s?.exists ? s.data() : null; return d && d.by !== ME && Math.abs(Date.now() - d.at) < STALE ? d : null; };
let looking = 0, free = () => {}; export const onFree = (f) => (free = f);
/** Looks whether another window is working, and follows its progress until it is done. */
export async function look() {
  const h = await holder(), was = other.title; Object.assign(other, { title: h?.title ?? "", id: h?.job ?? "" }); clearTimeout(looking);
  if (h) { if (h.job) await refresh(h.job); looking = setTimeout(look, 15_000); changed(); } else if (was) { await refresh(); changed(); free(); } return Boolean(h);
}
const release = async () => { const db = await store, s = await db?.doc(LOCK).get().catch(() => null); if (s?.exists && s.data().by === ME) await db.doc(LOCK).delete().catch(() => {}); };
addEventListener("pagehide", () => { if (job.busy) release(); });
async function claim(title, id, stop) {
  const db = await store; if (!db) return () => {}; const check = async () => { if (await look()) throw Object.assign(new Problem(`The team is already working on "${other.title}" in another window or on another device. You can follow it here. If you closed that window, wait three minutes.`), { elsewhere: true }); };
  const mark = () => db.doc(LOCK).set({ id: "lock", by: ME, at: Date.now(), title, job: id }).catch(() => {}); await check(); await mark(); await new Promise((r) => setTimeout(r, 1200)); await check();
  let last = Promise.resolve(); const beat = setInterval(() => { last = (async () => { if (await holder()) stop(); else await mark(); })(); }, BEAT); return async () => { clearInterval(beat); await last; await release(); };
}
/** A failure is shown, never hidden, and finished steps stay saved. */
export async function start(title, work, id = "") {
  if (job.busy) throw new Problem("The team is already working. Wait for it to finish, or press Stop.");
  const ctl = new AbortController(); Object.assign(job, { busy: true, id, title, step: "Starting", progress: null, error: "", stop: () => ctl.abort() }); changed();
  let done; try { done = await claim(title, id, () => ctl.abort()); if (id) await refresh(id); await work(ctl.signal); return true; } catch (e) { job.error = explain(e); if (e?.code !== "cancelled" && !e?.elsewhere) log("content", `${title}: ${job.error}`, false); return false; }
  finally { await done?.(); Object.assign(job, { busy: false, id: "", step: "", progress: null, stop: null }); changed(); }
}
let replies = 0; export const counted = () => replies;
/** What the CEO wants every time: the rules in Settings, and what they told this person privately. */
const standing = (who) => { const told = list(data.chats.get(who)?.messages).filter((m) => m.a === "ceo" && m.at >= data.settings.since && m.t).slice(-6).map((m) => `- ${m.t.slice(0, 400)}`).join("\n"); return `${data.settings.rules ? `\n\nThe CEO's standing rules for every video:\n${data.settings.rules}` : ""}${told ? `\n\nThe CEO told you this privately. Follow any standing instructions in it:\n${told}` : ""}`; };
export const ask = async (who, prompt, signal, more = {}) => { if (signal?.aborted) throw { code: "cancelled" }; replies++; return (await claude()).json(`${role(who)}${standing(who)}\n\n${prompt}`, { cache: false, signal, ...more }); };
export const write = async (who, prompt, signal, more = {}) => { if (signal?.aborted) throw { code: "cancelled" }; replies++; return (await (await claude())(`${role(who)}\n\n${prompt}`, { cache: false, signal, ...more })).text; };
/** Like ask, with a web search. Also returns the pages the search really found, so sources can be checked against them. */
export async function search(who, prompt, signal, more = {}) {
  if (signal?.aborted) throw { code: "cancelled" }; if (!(await canSearch())) throw new Problem("The team cannot search the web here, because web search is off for your Claude account. Facts need sources, so nothing was made. Turn web search on, then try again.");
  replies++; const r = await (await claude())(`${role(who)}${standing(who)}\n\n${prompt}`, { cache: false, signal, webSearch: true, ...more }), t = r.text;
  try { return { value: JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)), found: list(r.sources).map((s) => ({ url: String(s.url), title: String(s.title || "").slice(0, 120) })).filter((s) => s.url.startsWith("https://")) }; } catch { throw { code: "invalid_json" }; }
}
/** A reply that came back broken is asked for once more. */
export const twice = async (f) => { try { return await f(); } catch (e) { if (e?.code !== "invalid_json") throw e; return f(); } };
export const optional = async (f) => { try { return await f(); } catch (e) { if (e?.code !== "invalid_json" && e?.code !== "upstream_error") throw e; } };

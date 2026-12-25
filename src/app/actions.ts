"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import sharp from "sharp";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { db, json } from "@/lib/db";
import { errorMessage, PermanentError } from "@/lib/errors";
import { importProductsCsv, ProductObservation, recordProduct } from "@/lib/products";
import { PROVIDERS, readyProviders, RESEARCH_MISSING, testProvider } from "@/lib/providers";
import { enqueue } from "@/lib/queue";
import { DIMENSIONS, getSettings, SettingsUpdate } from "@/lib/settings";
import { ensureBucket, putFile, removeFiles } from "@/lib/storage";
import { supabaseServer } from "@/lib/supabase";
import { postToMeeting } from "@/lib/team/meetings";
import { requestRevision, startWeeklyCycle } from "@/lib/team/operations";
import { evaluate } from "@/lib/team/research";
import { nextWeekStart, weekStartOf } from "@/lib/time";
import { fetchPublic, parseTikTokUrl } from "@/lib/urls";

export type ActionState = { ok: boolean; message: string } | null;
const uuid = z.uuid("That item was not found.");
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Checks the owner, runs the work, and turns any problem into a message the page can show. */
async function act(run: () => Promise<string>): Promise<ActionState> {
  await requireOwner();
  try {
    const message = await run();
    revalidatePath("/", "layout");
    return { ok: true, message };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, message: e.issues.map((i) => i.message).join(" ") };
    if (!(e instanceof PermanentError)) console.error(e);
    return { ok: false, message: errorMessage(e) };
  }
}

// Session ---------------------------------------------------------------------------------------

export async function signIn(_: ActionState, f: FormData): Promise<ActionState> {
  const { error, data } = await (await supabaseServer()).auth.signInWithPassword({ email: text(f, "email"), password: String(f.get("password") ?? "") });
  if (error) return { ok: false, message: error.status === 429 ? "Too many attempts. Wait a minute and try again." : "That email and password do not match." };
  const [owner] = await db()`select 1 from users where id = ${data.user.id} and role = 'owner'`;
  if (!owner) { await (await supabaseServer()).auth.signOut(); return { ok: false, message: "This account does not have access." }; }
  redirect("/");
}
export async function signOut() {
  await (await supabaseServer()).auth.signOut();
  redirect("/login");
}

// Research ----------------------------------------------------------------------------------------

export async function importCsv(_: ActionState, f: FormData) {
  return act(async () => {
    const file = f.get("file");
    if (!(file instanceof File) || !file.size) throw new PermanentError("Choose a CSV file first.");
    if (file.size > 10e6) throw new PermanentError("The file is larger than 10 MB.");
    const r = await importProductsCsv("csv", await file.text());
    await evaluate();
    const skipped = r.skipped.length ? ` Skipped ${r.skipped.length}: row ${r.skipped[0]!.row}, ${r.skipped[0]!.reason}.` : "";
    return `Imported ${r.imported} products, ${r.created} of them new.${skipped}${r.unknownColumns.length ? ` Ignored columns: ${r.unknownColumns.join(", ")}.` : ""}`;
  });
}

const optionalNumber = z.string().transform((s) => (s === "" ? null : Number(s))).refine((n) => n === null || Number.isFinite(n), "Enter numbers only.");
export async function addProduct(_: ActionState, f: FormData) {
  return act(async () => {
    const url = text(f, "product_url");
    const o = ProductObservation.parse({
      external_id: url.match(/\/(\d{12,})/)?.[1] ?? randomUUID(), name: text(f, "name"), category: text(f, "category") || null, product_url: url || null,
      price_myr: optionalNumber.parse(text(f, "price")), commission_rate: optionalNumber.parse(text(f, "commission")), facts: text(f, "facts").split("\n").map((x) => x.trim()).filter(Boolean),
    });
    const { id } = await recordProduct("owner", o);
    await evaluate();
    if (url && (await readyProviders()).has("claude")) {
      await enqueue({ employee: "researcher", type: "research_link", title: `Research your link: ${o.name}`.slice(0, 200), payload: { productId: id }, priority: 2, maxAttempts: 2 });
      return "Added. Aina is researching the link now.";
    }
    return url ? `Added with the details you entered. Automatic research of the link needs ${RESEARCH_MISSING.replace("web research. ", "").split(",")[0]}.` : "Added.";
  });
}

export async function updateProduct(_: ActionState, f: FormData) {
  return act(async () => {
    const id = uuid.parse(f.get("id"));
    const price = optionalNumber.parse(text(f, "price")), rate = optionalNumber.parse(text(f, "commission"));
    if (price !== null && price <= 0) throw new PermanentError("The price must be above zero.");
    if (rate !== null && (rate < 0 || rate > 100)) throw new PermanentError("Commission must be between 0 and 100 percent.");
    const lines = text(f, "facts").split("\n").map((x) => x.trim()).filter((x) => x.length >= 3).slice(0, 20);
    const [p] = await db()<{ verified_facts: { text: string }[] }[]>`select verified_facts from products where id = ${id}`;
    if (!p) throw new PermanentError("That product was not found.");
    // Unchanged facts keep their original source; new or edited ones are recorded as yours.
    const facts = lines.map((t) => p.verified_facts.find((x) => x.text === t) ?? { text: t, source: "Entered by you", recorded_at: new Date().toISOString() });
    await db()`update products set price_myr = ${price}, commission_rate = ${rate}, verified_facts = ${json(facts)} where id = ${id}`;
    await evaluate();
    return "Saved and scored again.";
  });
}

export async function decideProduct(_: ActionState, f: FormData) {
  return act(async () => {
    const id = uuid.parse(f.get("id")), d = z.enum(["picked", "dropped", "clear"]).parse(f.get("decision"));
    await db()`update products set ceo_decision = ${d === "clear" ? null : d} where id = ${id}`;
    await evaluate();
    const [p] = await db()<{ stage: string; stage_reasons: string[] }[]>`select stage, stage_reasons from products where id = ${id}`;
    if (d === "picked" && !["recommended", "shortlisted"].includes(p?.stage ?? "")) throw new PermanentError(`This product still cannot be produced: ${p?.stage_reasons.join("; ")}.`);
    return { picked: "Picked. It goes to the front of the queue.", dropped: "Dropped. The team will not use it.", clear: "Back to the normal ranking." }[d];
  });
}

export async function produceProduct(_: ActionState, f: FormData) {
  return act(async () => {
    const id = uuid.parse(f.get("id"));
    const s = await getSettings(), now = new Date();
    const [p] = await db()<{ stage: string; facts: number }[]>`select stage, jsonb_array_length(verified_facts) as facts from products where id = ${id}`;
    if (!p || p.stage === "rejected") throw new PermanentError("This product was rejected, so no videos can be made for it.");
    if (p.facts < 2) throw new PermanentError("Add at least 2 checked facts first. Scripts may only claim what is recorded.");
    await enqueue({ employee: "operations", type: "plan_production", title: "Assign videos for your chosen product", payload: { week: nextWeekStart(now, s.timezone), productId: id }, priority: 2 });
    return "The team will make up to 3 videos for this product in next week's open slots.";
  });
}

export async function researchNow(_: ActionState, f: FormData) {
  return act(async () => {
    if (!(await readyProviders()).has("claude")) throw new PermanentError(`Missing ${RESEARCH_MISSING}.`);
    const focus = text(f, "focus").slice(0, 300) || (await getSettings()).research_focus;
    await enqueue({ employee: "researcher", type: "research_batch", title: `Research products: ${focus}`.slice(0, 200), payload: { focus, count: 10 }, priority: 2, maxAttempts: 2 });
    return "Aina has started. New products appear here in a few minutes.";
  });
}

export async function uploadMedia(_: ActionState, f: FormData) {
  return act(async () => {
    const productId = text(f, "product_id") ? uuid.parse(f.get("product_id")) : null;
    const basis = z.enum(["owner_created", "seller_authorized", "affiliate_program", "licensed"], "Choose why you may use this file.").parse(f.get("rights_basis"));
    let body: Buffer, note = text(f, "rights_note");
    const file = f.get("file");
    if (f.get("use_listing_image")) {
      const [p] = await db()<{ image_url: string | null }[]>`select image_url from products where id = ${productId}`;
      if (!p?.image_url) throw new PermanentError("This product has no listing image on file.");
      body = (await fetchPublic(p.image_url, 15e6)).body;
      note ||= `Listing image: ${p.image_url}`;
    } else {
      if (!(file instanceof File) || !file.size) throw new PermanentError("Choose a file first.");
      if (file.size > 48e6) throw new PermanentError("The file is larger than 48 MB.");
      body = Buffer.from(await file.arrayBuffer());
      note ||= file.name;
    }
    // Decide what the file is from its contents, never from its name.
    const head = body.subarray(0, 12).toString("latin1");
    let kind: "product_image" | "product_video" | "music", ext: string, mime: string;
    if (!productId) {
      const wav = head.startsWith("RIFF") && head.endsWith("WAVE"), mp3 = head.startsWith("ID3") || (body[0] === 0xff && (body[1]! & 0xe0) === 0xe0);
      if (!wav && !mp3) throw new PermanentError("Music must be an MP3 or WAV file.");
      [kind, ext, mime] = ["music", wav ? "wav" : "mp3", wav ? "audio/wav" : "audio/mpeg"];
    } else if (head.slice(4, 8) === "ftyp" && !/avif|heic|mif1/.test(head)) [kind, ext, mime] = ["product_video", "mp4", "video/mp4"];
    else {
      body = await sharp(body).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 90 }).toBuffer().catch(() => { throw new PermanentError("That is not a readable image or MP4 video."); });
      [kind, ext, mime] = ["product_image", "jpg", "image/jpeg"];
    }
    const key = `media/${productId ?? "music"}/${randomUUID()}.${ext}`;
    await ensureBucket();
    await putFile(key, body, mime);
    await db()`insert into media_assets (product_id, kind, storage_path, mime_type, rights_basis, rights_note) values (${productId}, ${kind}, ${key}, ${mime}, ${basis}, ${note.slice(0, 500)})`;
    if (productId) await evaluate();
    return "Added. New videos can use it.";
  });
}
export async function deleteMedia(_: ActionState, f: FormData) {
  return act(async () => {
    const [m] = await db()<{ storage_path: string }[]>`delete from media_assets where id = ${uuid.parse(f.get("id"))} returning storage_path`;
    if (m) await removeFiles([m.storage_path]);
    return "Removed.";
  });
}

// Video Bank -------------------------------------------------------------------------------------------

export async function decideVideo(_: ActionState, f: FormData) {
  return act(async () => {
    const id = uuid.parse(f.get("id")), d = z.enum(["approved", "rejected", "pending"]).parse(f.get("decision"));
    const [v] = await db()`update videos set approval_status = ${d}, decided_at = ${d === "pending" ? null : new Date()} where id = ${id} and production_status = 'completed' and posted_at is null returning id`;
    if (!v) throw new PermanentError("Only a finished video that is not posted yet can be changed.");
    return { approved: "Approved. Download it and post it when you are ready.", rejected: "Rejected.", pending: "Moved back to pending." }[d];
  });
}
export async function reviseVideo(_: ActionState, f: FormData) {
  let to = "";
  const r = await act(async () => {
    const request = z.string().trim().min(5, "Say what should change.").max(1000).parse(f.get("request"));
    to = await requestRevision(uuid.parse(f.get("id")), request);
    return "The team is making a new version.";
  });
  if (r?.ok) redirect(`/bank/${to}`);
  return r;
}
export async function toggleFavourite(_: ActionState, f: FormData) {
  return act(async () => { await db()`update videos set favourite = not favourite where id = ${uuid.parse(f.get("id"))}`; return ""; });
}
export async function markPosted(_: ActionState, f: FormData) {
  return act(async () => {
    const id = uuid.parse(f.get("id")), raw = text(f, "tiktok_url");
    const url = raw ? parseTikTokUrl(raw) : null;
    if (raw && !url) throw new PermanentError("Paste a link that starts with https:// and is on tiktok.com, or leave it empty.");
    const day = z.iso.date("Choose the date you posted it.").parse(f.get("posted_on"));
    const [v] = await db()`update videos set posted_at = (${day}::date + time '12:00') at time zone ${(await getSettings()).timezone}, tiktok_url = ${url?.toString() ?? null} where id = ${id} and approval_status = 'approved' returning id`;
    if (!v) throw new PermanentError("Approve the video before marking it as posted.");
    return "Marked as posted. Add its results below when you have them.";
  });
}
const metric = z.string().transform((s) => (s === "" ? null : Number(s.replace(/,/g, "")))).refine((n) => n === null || (Number.isInteger(n) && n >= 0), "Counts must be whole numbers.");
const money = z.string().transform((s) => (s === "" ? null : Number(s.replace(/,/g, "")))).refine((n) => n === null || (Number.isFinite(n) && n >= 0), "Commission must be an amount in RM.");
export async function recordResults(_: ActionState, f: FormData) {
  return act(async () => {
    const id = uuid.parse(f.get("id")), day = z.iso.date().parse(f.get("recorded_on"));
    const [v] = await db()`select 1 from videos where id = ${id} and posted_at is not null`;
    if (!v) throw new PermanentError("Mark the video as posted first.");
    const c = Object.fromEntries(["views", "likes", "comments", "shares", "product_clicks", "orders"].map((k) => [k, metric.parse(text(f, k))])) as Record<string, number | null>;
    const est = money.parse(text(f, "estimated_commission")), conf = money.parse(text(f, "confirmed_commission"));
    if ([...Object.values(c), est, conf].every((x) => x === null)) throw new PermanentError("Enter at least one figure.");
    await db()`insert into video_performance (video_id, recorded_on, views, likes, comments, shares, product_clicks, orders, estimated_commission_myr, confirmed_commission_myr)
      values (${id}, ${day}, ${c.views!}, ${c.likes!}, ${c.comments!}, ${c.shares!}, ${c.product_clicks!}, ${c.orders!}, ${est}, ${conf})
      on conflict (video_id, recorded_on) do update set views = excluded.views, likes = excluded.likes, comments = excluded.comments, shares = excluded.shares, product_clicks = excluded.product_clicks,
        orders = excluded.orders, estimated_commission_myr = excluded.estimated_commission_myr, confirmed_commission_myr = excluded.confirmed_commission_myr`;
    return "Results saved.";
  });
}

// Collaboration room -------------------------------------------------------------------------------------

const EmployeeId = z.enum(["operations", "researcher", "analyst", "creative", "copywriter", "producer", "performance", "content"]);
export async function sendMessage(_: ActionState, f: FormData) {
  let to = "";
  const meetingId = text(f, "meeting_id") ? uuid.parse(f.get("meeting_id")) : undefined;
  const r = await act(async () => {
    const message = z.string().trim().min(1, "Write a message first.").max(4000).parse(f.get("message"));
    const who = text(f, "to") || "team", s = await getSettings();
    to = await postToMeeting({
      meetingId, text: message, kind: who === "team" ? "team" : "chat", employeeId: who === "team" ? null : EmployeeId.parse(who),
      productId: text(f, "product_id") ? uuid.parse(f.get("product_id")) : null, videoId: text(f, "video_id") ? uuid.parse(f.get("video_id")) : null,
      rounds: Math.min(s.max_meeting_rounds, z.coerce.number().int().min(1).catch(s.max_meeting_rounds).parse(f.get("rounds"))),
    });
    return "";
  });
  if (r?.ok && !meetingId) redirect(`/room/${to}`);
  return r;
}
export async function retryMeeting(_: ActionState, f: FormData) {
  return act(async () => {
    const id = uuid.parse(f.get("id"));
    const [m] = await db()`update meetings set status = 'queued', error = null where id = ${id} and status in ('failed', 'blocked') and kind <> 'concepts' returning id`;
    if (m) {
      await db()`update ai_tasks set status = 'cancelled' where type = 'run_meeting' and payload->>'meetingId' = ${id} and status in ('failed', 'blocked')`;
      await enqueue({ employee: "operations", type: "run_meeting", title: "Answer the CEO again", payload: { meetingId: id }, priority: 1, maxAttempts: 2 });
    }
    return "";
  });
}
export async function runMeetingAction(_: ActionState, f: FormData) {
  return act(async () => {
    const id = uuid.parse(f.get("id")), start = f.get("do") === "start";
    const [a] = await db()<{ action: string; params: Record<string, string> }[]>`update meeting_actions set status = ${start ? "started" : "dismissed"} where id = ${id} and status = 'proposed' returning action, params`;
    if (!a || !start) return "";
    try {
      const s = await getSettings();
      let task: string | null = null;
      if (a.action === "research") {
        if (!(await readyProviders()).has("claude")) throw new PermanentError(`Missing ${RESEARCH_MISSING}.`);
        task = await enqueue({ employee: "researcher", type: "research_batch", title: `Research products: ${a.params.focus}`.slice(0, 200), payload: { focus: a.params.focus, count: 10 }, priority: 2, maxAttempts: 2 });
      } else if (a.action === "produce_product") {
        task = await enqueue({ employee: "operations", type: "plan_production", title: "Assign videos agreed in a meeting", payload: { week: nextWeekStart(new Date(), s.timezone), productId: a.params.productId }, priority: 2 });
      } else if (a.action === "revise_video") await requestRevision(a.params.videoId!, a.params.request!);
      await db()`update meeting_actions set task_id = ${task} where id = ${id}`;
    } catch (e) {
      await db()`update meeting_actions set status = 'proposed' where id = ${id}`;
      throw e;
    }
    return "Started.";
  });
}

// Operations ------------------------------------------------------------------------------------------------

export async function runCycle(_: ActionState, f: FormData) {
  return act(async () => {
    const s = await getSettings(), now = new Date();
    const week = f.get("week") === "this" ? weekStartOf(now, s.timezone) : nextWeekStart(now, s.timezone);
    const [busy] = await db()`select 1 from ai_tasks where type in ('weekly_cycle', 'evaluate_cycle') and status in ('queued', 'running') and payload->>'week' = ${week}`;
    if (busy) throw new PermanentError("The team is already working on that week.");
    await startWeeklyCycle(week, `manual-${now.getTime()}`);
    return "Hakim has started the cycle.";
  });
}
export async function setAutonomy(_: ActionState, f: FormData) {
  return act(async () => {
    const on = f.get("on") === "true";
    await db()`update company_settings set autonomy_enabled = ${on} where id = 1`;
    return on ? "The weekly schedule is on." : "The weekly schedule is off. Work already queued will finish.";
  });
}
export async function retryTask(_: ActionState, f: FormData) {
  return act(async () => {
    const [t] = await db()<{ type: string; payload: { videoId?: string; meetingId?: string } }[]>`update ai_tasks set status = 'queued', attempts = 0, error = null, run_after = now() where id = ${uuid.parse(f.get("id"))} and status in ('failed', 'blocked') returning type, payload`;
    if (t?.payload.meetingId) await db()`update meetings set status = 'queued', error = null where id = ${t.payload.meetingId}`;
    if (t?.payload.videoId) await db()`update videos set production_status = ${t.type === "write_script" ? "scripting" : "scripted"}, production_error = null where id = ${t.payload.videoId} and production_status in ('failed', 'blocked')`;
    return "Queued again.";
  });
}
export async function toggleProvider(_: ActionState, f: FormData) {
  return act(async () => {
    const id = z.enum(PROVIDERS.map((p) => p.id) as [string, ...string[]]).parse(f.get("id")), on = f.get("on") === "true";
    await db()`insert into provider_settings (id, enabled) values (${id}, ${on}) on conflict (id) do update set enabled = excluded.enabled`;
    return "";
  });
}
export async function checkProvider(_: ActionState, f: FormData) {
  return act(async () => {
    const id = z.enum(PROVIDERS.map((p) => p.id) as [string, ...string[]]).parse(f.get("id"));
    const r = await testProvider(id);
    if (!r.ok) throw new PermanentError(r.message);
    return r.message;
  });
}
export async function saveSettings(_: ActionState, f: FormData) {
  return act(async () => {
    const s = SettingsUpdate.parse(Object.fromEntries(f));
    const w = Object.fromEntries(DIMENSIONS.map((d) => [d, z.coerce.number().min(0).max(100).parse(f.get(`w_${d}`))]));
    if (Object.values(w).reduce((a, b) => a + b, 0) !== 100) throw new PermanentError("The scoring weights must add up to 100.");
    await db()`update company_settings set company_name = ${s.company_name}, weekly_video_target = ${s.weekly_video_target}, production_slots = ${s.production_slots}, weekly_research_target = ${s.weekly_research_target},
      shortlist_size = ${s.shortlist_size}, recommend_size = ${s.recommend_size}, research_focus = ${s.research_focus}, min_product_score = ${s.min_product_score}, max_meeting_rounds = ${s.max_meeting_rounds},
      monthly_budget_myr = ${s.monthly_budget_myr}, usd_to_myr = ${s.usd_to_myr}, file_retention_days = ${s.file_retention_days}, score_weights = ${json(w)} where id = 1`;
    await evaluate();
    return "Settings saved.";
  });
}
export async function readNotifications(_: ActionState) {
  return act(async () => { await db()`update notifications set read_at = now() where read_at is null`; return ""; });
}

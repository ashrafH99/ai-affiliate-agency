import { z } from "zod";
import { logActivity } from "../activity";
import { basicConcepts, basicScript } from "../ai/basic-writer";
import { aiEngine, generate } from "../ai/provider";
import { REVIEW_RULES, ROLE, SCRIPT_RULES } from "../ai/prompts";
import { allText, Concept, factSheet, normalizeScript, ScriptPackage, spokenText, structureProblems } from "../ai/script";
import { checkScript, similarity } from "../compliance";
import { db, json, tx } from "../db";
import { MissingIntegrationError, PermanentError } from "../errors";
import { FORMAT_LABEL, label } from "../labels";
import { readyProviders, TEXT_MISSING } from "../providers";
import { enqueue, type Task } from "../queue";
import { describeProduct, learnings, loadProducts } from "./context";

export interface Slot { no: number; at: string }

async function writer(): Promise<"ai" | "basic"> {
  if (await aiEngine()) return "ai";
  if ((await readyProviders()).has("basic_writer")) return "basic";
  throw new MissingIntegrationError(TEXT_MISSING);
}

const Critique = z.object({ comments: z.array(z.object({ concept: z.number().int().describe("Zero-based concept index"), comment: z.string().describe("The main weakness and how to fix it") })), overall: z.string() });
const Choice = z.object({
  ranking: z.array(z.object({ concept: z.number().int(), score: z.number().int().describe("0-100"), reason: z.string() })).describe("Every concept, best first"),
  summary: z.string().describe("The decision, in two or three sentences addressed to the CEO"),
});

/**
 * The concept meeting. Each employee sees what the previous ones really said: the Creative Director proposes, the
 * Copywriter and Producer push back, the Director revises, and the Operations Manager ranks the result.
 */
async function conceptMeeting(t: Task, productId: string, need: number) {
  const [p] = await loadProducts({ ids: [productId] });
  if (!p) throw new PermanentError("That product no longer exists.");
  const count = Math.max(3, need + 1);
  const [m] = await db()<{ id: string }[]>`insert into meetings (kind, title, product_id, status) values ('concepts', ${`Concepts for ${p.name}`.slice(0, 200)}, ${p.id}, 'running') returning id`;
  const scope = { taskId: t.id, meetingId: m!.id };
  const say = (author: string, kind: string, content: string, g: { engine: string; model: string }) =>
    db()`insert into meeting_messages (meeting_id, author, kind, content, engine, model) values (${m!.id}, ${author}, ${kind}, ${content}, ${g.engine}, ${g.model})`;
  try {
    const past = await db()<{ title: string; angle: string }[]>`select title, angle from content_concepts where product_id = ${p.id} and selected order by created_at desc limit 12`;
    const brief = `${describeProduct(p)}\n\nLESSONS FROM PAST RESULTS:\n${await learnings()}\n\nANGLES ALREADY USED FOR THIS PRODUCT:\n${past.map((x) => `- ${x.title}: ${x.angle}`).join("\n") || "none"}`;
    const insight = await generate({
      employee: "analyst", operation: "concept_insight", system: ROLE.analyst, scope, effort: "low", schema: z.object({ message: z.string() }),
      prompt: `Open the concept meeting for this product. In at most 120 words: who would buy it, what would make them hesitate, and which recorded facts matter most to them. Label your estimates.\n\n${brief}`,
    });
    await say("analyst", "message", insight.data.message, insight);
    const Concepts = z.object({ concepts: z.array(Concept).describe(`Exactly ${count} concepts`) });
    const list = (c: Concept[]) => c.map((x, i) => `${i + 1}. ${x.title} (${label(FORMAT_LABEL, x.format)})\nAngle: ${x.angle}\nAudience: ${x.audience}\nStory: ${x.storyline}`).join("\n\n");
    const first = await generate({
      employee: "creative", operation: "concepts", system: ROLE.creative, scope, schema: Concepts,
      prompt: `Propose ${count} clearly different video concepts for this product, each with a different format and hook style.${p.has_media ? "" : " There is no authorised product footage, so do not choose demonstration or hybrid."}\n\n${brief}\n\nMARKET ANALYST SAID:\n${insight.data.message}`,
    });
    await say("creative", "message", list(first.data.concepts), first);
    const numbered = JSON.stringify(first.data.concepts.map((c, i) => ({ concept: i, ...c })));
    const ask = (employee: "copywriter" | "producer", focus: string) => generate({
      employee, operation: "critique", system: ROLE[employee], scope, effort: "low", schema: Critique, prompt: `Critique these concepts. ${focus} Be direct and brief, in English.\n\n${brief}\n\nCONCEPTS:\n${numbered}`,
    });
    const [copy, prod] = await Promise.all([
      ask("copywriter", "Would a Malaysian viewer stop scrolling? Which ideas sound generic or lead to stiff copy?"),
      ask("producer", "Can each be made well with what we have? What would look weak on screen?"),
    ]);
    const words = (c: z.infer<typeof Critique>) => `${c.comments.map((x) => `Concept ${x.concept + 1}: ${x.comment}`).join("\n")}\n${c.overall}`;
    await say("copywriter", "message", words(copy.data), copy);
    await say("producer", "message", words(prod.data), prod);
    const final = await generate({
      employee: "creative", operation: "revise_concepts", system: ROLE.creative, scope, schema: Concepts,
      prompt: `Improve your concepts using your colleagues' criticism. Replace any that cannot be saved. Return exactly ${count}.\n\n${brief}\n\nYOUR CONCEPTS:\n${numbered}\n\nCOPYWRITER:\n${words(copy.data)}\n\nVIDEO PRODUCER:\n${words(prod.data)}`,
    });
    await say("creative", "message", `Revised after feedback:\n\n${list(final.data.concepts)}`, final);
    const choice = await generate({
      employee: "operations", operation: "choose_concepts", system: ROLE.operations, scope, effort: "low", schema: Choice,
      prompt: `Close the meeting. Rank every concept by how likely it is to earn attention and sales; ${need} will be produced. Write in English.\n\n${brief}\n\nFINAL CONCEPTS:\n${JSON.stringify(final.data.concepts.map((c, i) => ({ concept: i, ...c })))}`,
    });
    await say("operations", "summary", choice.data.summary, choice);
    await db()`update meetings set status = 'idle' where id = ${m!.id}`;
    const rank = new Map(choice.data.ranking.map((r) => [r.concept, r]));
    return {
      product: p, meetingId: m!.id,
      concepts: final.data.concepts.map((c, i) => ({ ...c, score: Math.min(100, Math.max(0, rank.get(i)?.score ?? 0)), critique: rank.get(i)?.reason ?? null })).sort((a, b) => b.score - a.score),
    };
  } catch (e) {
    await db()`update meetings set status = 'failed', error = ${(e as Error).message.slice(0, 500)} where id = ${m!.id}`;
    throw e;
  }
}

export async function developConcepts(t: Task) {
  const { productId, week, slots } = t.payload as { productId: string; week: string; slots: Slot[] };
  const mode = await writer();
  let picked;
  if (mode === "ai") picked = await conceptMeeting(t, productId, slots.length);
  else {
    const [p] = await loadProducts({ ids: [productId] });
    if (!p) throw new PermanentError("That product no longer exists.");
    const [n] = await db()<{ n: number }[]>`select count(*)::int as n from content_concepts where product_id = ${productId}`;
    picked = { product: p, meetingId: null, concepts: basicConcepts(p, Math.max(3, slots.length), n!.n).map((c) => ({ ...c, score: null, critique: null })) };
  }
  if (picked.concepts.length < slots.length) throw new Error(`Only ${picked.concepts.length} concepts came back for ${slots.length} videos.`);
  let created = 0;
  await tx(async (sql) => {
    for (const [i, c] of picked.concepts.entries()) {
      const slot = slots[i];
      const [row] = await sql<{ id: string }[]>`insert into content_concepts (product_id, meeting_id, week_start, title, format, hook_style, angle, audience, storyline, critique, score, selected)
        values (${productId}, ${picked.meetingId}, ${week}, ${c.title.slice(0, 200)}, ${c.format}, ${c.hook_style}, ${c.angle}, ${c.audience}, ${c.storyline}, ${c.critique}, ${c.score}, ${Boolean(slot)}) returning id`;
      if (!slot) continue;
      // The slot index refuses a second video for the same slot, so a repeated task cannot double production.
      const [v] = await sql<{ id: string }[]>`insert into videos (product_id, concept_id, week_start, slot_no, planned_for, title, format, hook_style, production_status)
        values (${productId}, ${row!.id}, ${week}, ${slot.no}, ${new Date(slot.at)}, ${c.title.slice(0, 200)}, ${c.format}, ${c.hook_style}, 'scripting')
        on conflict (week_start, slot_no) where revision_of is null and production_status <> 'cancelled' do nothing returning id`;
      if (!v) continue;
      created++;
      await enqueue({ employee: "copywriter", type: "write_script", title: `Write "${c.title}"`.slice(0, 200), payload: { videoId: v.id }, key: `script:${v.id}` }, sql);
    }
  });
  await logActivity("creative", "success", `Chose ${created} of ${picked.concepts.length} concepts for ${picked.product.name}`, t.id);
  return { created, meetingId: picked.meetingId };
}

const Review = z.object({ violations: z.array(z.string()), improvements: z.array(z.string()), creative_score: z.number().int() });
export interface ScriptReview { creative_score: number | null; improvements: string[]; rounds: number }

/** Writes, checks and if necessary rewrites the full marketing package for one video. */
export async function writeScript(t: Task) {
  const { videoId, feedback } = t.payload as { videoId: string; feedback?: string };
  const [v] = await db()<{ id: string; product_id: string; format: string; hook_style: string; title: string; slot_no: number; revision_request: string | null; revision_of: string | null; production_status: string;
    angle: string | null; audience: string | null; storyline: string | null }[]>`
    select v.*, c.angle, c.audience, c.storyline from videos v left join content_concepts c on c.id = v.concept_id where v.id = ${videoId}`;
  if (!v || v.production_status === "cancelled") throw new PermanentError("This video was cancelled.");
  if (v.production_status === "completed") return { skipped: "already completed" };
  const mode = await writer();
  await db()`update videos set production_status = 'scripting', production_error = null where id = ${videoId}`;
  const [p] = await loadProducts({ ids: [v.product_id] });
  if (!p) throw new PermanentError("That product no longer exists.");
  if (p.facts.length < 2) throw new PermanentError(`${p.name} has fewer than 2 recorded facts, so there is nothing truthful to say about it. Add facts on its product page.`);
  const facts = factSheet(p);
  const previous = await db()<{ video_id: string; product_id: string; full_text: string }[]>`
    select distinct on (s.video_id) s.video_id, v.product_id, s.full_text from video_scripts s join videos v on v.id = s.video_id
    where s.video_id <> ${videoId} and v.production_status <> 'cancelled' order by s.video_id, s.version desc`;
  const original = v.revision_of ? previous.find((x) => x.video_id === v.revision_of)?.full_text : undefined;
  const repeats = (text: string, limit: number) => previous.some((x) => x.video_id !== v.revision_of && similarity(x.full_text, text) > limit);

  let script: ScriptPackage | undefined, engine = "basic_writer", model: string | null = null, review: ScriptReview = { creative_score: null, improvements: [], rounds: 1 };
  if (mode === "basic") {
    const [n] = await db()<{ n: number }[]>`select count(*)::int as n from video_scripts s join videos v on v.id = s.video_id where v.product_id = ${v.product_id}`;
    let problems: string[] = [];
    for (let k = 0; k < 12 && !script; k++) {
      const s = normalizeScript(basicScript(p, { hook_style: v.hook_style as Concept["hook_style"], audience: v.audience ?? "" }, n!.n + k, p.has_media));
      problems = [...structureProblems(s), ...checkScript(allText(s), facts).violations];
      if (!problems.length && !repeats(spokenText(s), 0.8)) script = s;
    }
    if (!script) throw new PermanentError(problems[0] ? `The basic writer could not make a valid script: ${problems[0]}` : "The basic writer has run out of fresh variations for this product. Connect an AI text provider.");
  } else {
    const instructions = [v.revision_request && `The CEO asked for this change: ${v.revision_request}`, feedback].filter(Boolean).join("\n");
    let notes: string[] = [];
    for (let round = 1; round <= 3 && !script; round++) {
      const draft = await generate({
        employee: "copywriter", operation: "write_script", system: `${ROLE.copywriter}\n\n${SCRIPT_RULES}`, schema: ScriptPackage, scope: { taskId: t.id, videoId },
        prompt: [`Write the complete package for this video.`, `FACT SHEET:\n${facts.map((f) => `- ${f}`).join("\n")}`, `Product media available: ${p.has_media ? "yes" : "no"}`,
          `CONCEPT: ${v.title}\nFormat: ${label(FORMAT_LABEL, v.format)}\nHook style: ${v.hook_style}\nAngle: ${v.angle ?? ""}\nAudience: ${v.audience ?? ""}\nStory: ${v.storyline ?? ""}`,
          original && `PREVIOUS VERSION:\n${original}`, instructions, notes.length && `Your last draft was rejected. Fix these:\n${notes.map((x) => `- ${x}`).join("\n")}`].filter(Boolean).join("\n\n"),
      });
      const s = normalizeScript(draft.data);
      notes = [...structureProblems(s), ...checkScript(allText(s), facts).violations];
      if (repeats(spokenText(s), 0.5)) notes.push("it is too similar to a video we already made; take a different approach");
      if (notes.length) continue;
      const r = await generate({
        employee: "creative", operation: "review_script", system: `${ROLE.creative}\n\n${REVIEW_RULES}`, schema: Review, scope: { taskId: t.id, videoId }, effort: "low",
        prompt: `FACT SHEET:\n${facts.map((f) => `- ${f}`).join("\n")}\n\nSCRIPT PACKAGE:\n${JSON.stringify(s)}`,
      });
      const score = Math.min(100, Math.max(0, r.data.creative_score));
      notes = r.data.violations;
      if (!notes.length && score < 60 && round < 3) notes = r.data.improvements;
      if (notes.length) continue;
      script = s; engine = draft.engine; model = draft.model; review = { creative_score: score, improvements: r.data.improvements, rounds: round };
    }
    if (!script) throw new PermanentError(`Three drafts failed review. Last problem: ${notes.slice(0, 3).join("; ")}`);
  }
  await tx(async (sql) => {
    const [last] = await sql<{ version: number }[]>`select coalesce(max(version), 0) as version from video_scripts where video_id = ${videoId}`;
    const version = last!.version + 1;
    await sql`insert into video_scripts (video_id, version, hooks, selected_hook, scenes, full_text, captions, ctas, hashtags, audience, review, engine, model)
      values (${videoId}, ${version}, ${script.hooks}, ${script.selected_hook}, ${json(script.scenes)}, ${spokenText(script)}, ${script.captions}, ${script.ctas}, ${script.hashtags}, ${script.audience}, ${json(review)}, ${engine}, ${model})`;
    await sql`update videos set production_status = 'scripted' where id = ${videoId}`;
    await enqueue({ employee: "producer", type: "produce_video", title: `Produce "${v.title}"`.slice(0, 200), payload: { videoId }, key: `produce:${videoId}:${version}`, priority: 6 }, sql);
  });
  await logActivity("copywriter", "success", `Finished the script for "${v.title}"`, t.id);
  return { engine, creativeScore: review.creative_score };
}

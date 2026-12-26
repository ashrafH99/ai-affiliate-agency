// The team talking to each other without the CEO: agreeing on the idea to make, and working out together what to change after Farah sends a video back.
import { Problem, TEAM, data, list, log, num, person, put, str, today } from "./core.js";
import { ask, cloud, step, twice } from "./work.js";

let post = async () => {}, before = () => ""; /** How a message reaches the team group, and what was said there lately. */
export const onTalk = (f, recent) => { post = f; before = recent; };
const wait = (ms, signal) => new Promise((r) => { const t = setTimeout(r, ms); signal?.addEventListener("abort", () => { clearTimeout(t); r(); }, { once: true }); });
const ID = Object.fromEntries(Object.entries(TEAM).flatMap(([id, t]) => [[id, id], [t.name.toLowerCase(), id]]));
/** People type at a human pace when somebody can watch them. */
export async function talk(messages, signal) { for (const m of messages) { if (signal?.aborted) throw { code: "cancelled" }; if (!cloud) await wait(Math.min(1600, 350 + m.text.length * 9), signal); await post(m.from, m.text); } }
export const chatter = (r, most) => list(r?.messages).map((m) => ({ from: ID[str(m?.from).toLowerCase()], text: str(m?.text, 700) })).filter((m) => m.from && m.text).slice(0, most);
export const STYLE = `Write it as a real WhatsApp group of colleagues in the middle of work, in casual Malaysian English:
- Short messages, one or two sentences, some only a few words. People answer the person before them, by name now and then, ask what exactly is meant, disagree, suggest something better, change their mind, joke.
- It has to go somewhere. Someone says why a thing really does not work, someone offers an option, someone else improves it or says why it will not work, and then they settle it.
- Not everybody has to speak, nobody writes a report, and no message is a list. No status lines such as "task completed".
- Never invent facts, figures or finished work. Nobody has started yet, so they say what they are going to do.
- The CEO is not in this talk and is not asked anything.
The people: ${Object.entries(TEAM).map(([id, t]) => `${id}: ${t.name}, ${t.job}. ${t.way}`).join("\n")}`;
export const lately = () => { const t = before(); return t ? `\nTHE GROUP LATELY, so do not repeat it:\n${t}\n` : ""; };

/** The team talks over the researched ideas and settles on what to recommend, the best first. */
export async function agree(ideas, signal) {
  step("The team is discussing which idea to make"); const S = data.settings;
  const brief = `The team decides together which videos to propose to the CEO. The CEO decides on the proposals. Ideas, each with Mei Ling's review:\n${ideas.map((v, i) => `${i + 1}. "${v.title}". ${v.about} Hook: ${v.hook} Facts: ${v.points.join(" | ")}${v.review ? ` Mei Ling: ${v.review.verdict}, interest ${v.review.interest} of 10. ${v.review.reason} Weak point: ${v.review.weakness} To improve: ${v.review.improve}` : ""}${v.pick ? " This is her favourite." : ""}`).join("\n")}
${S.topics ? `The CEO likes: ${S.topics}\n` : ""}${S.avoid ? `The CEO never wants: ${S.avoid}\n` : ""}${S.rules ? `Standing rules: ${S.rules}\n` : ""}${lately()}
${STYLE}
Aina, Mei Ling, Sofea, Danial and Farah take part, and Kavin if it touches what can be drawn or animated. 6 to 11 messages. They compare at least two ideas honestly, and they may turn down Mei Ling's favourite. An idea she calls weak cannot win. They end up agreeing on one favourite and at most two more worth proposing, and on what would make each better.
Return only JSON: {"messages":[{"from":"staff id","text":""}],"picks":[{"number":1,"why":"why the team recommends it, and why now, one or two honest sentences. Say that something is trending only if the review says so","better":"what they agreed to do to make it stronger, one or two concrete sentences","concept":"how the video would look and feel, one or two sentences","engagement":"what viewers would do, such as comment or share, and why. It is an estimate","day":"the best day to publish it as YYYY-MM-DD, from tomorrow on and within two weeks. Today is ${today()}"}]}, the favourite first`;
  const read = (r) => { const picks = list(r?.picks).map((p) => ({ v: ideas[(num(p?.number, 1, ideas.length) ?? 0) - 1], why: str(p?.why, 500), better: str(p?.better, 500), concept: str(p?.concept, 500), engagement: str(p?.engagement, 400), day: str(p?.day, 10) })).filter((p, i, a) => p.v && p.why && p.v.review?.verdict !== "weak" && a.findIndex((q) => q.v === p.v) === i).slice(0, 3), x = { messages: chatter(r, 12), picks }; return picks.length && x.messages.length >= 4 && new Set(x.messages.map((m) => m.from)).size >= 3 ? x : null; };
  const r = read(await twice(() => ask("analyst", brief, signal))) ?? read(await twice(() => ask("analyst", `${brief}\nYour last answer could not be used. Give at least six messages by at least three people, picks that Mei Ling did not call weak, and why.`, signal)));
  if (!r) throw new Problem("The team could not agree on an idea this time. They will try again."); await talk(r.messages, signal); log("analyst", `The team agreed on "${r.picks[0].v.title}": ${r.picks[0].why}`, true, { kind: "meeting", target: "room" }); return r.picks;
}

const WORKER = { facts: "researcher", swap: "researcher", text: "copywriter", hook: "copywriter", posting: "copywriter", idea: "creative", picture: "producer", voice: "producer", editing: "producer" };
const SCENE = (i) => (!i ? "opening" : i === 6 ? "ending" : `fact ${i}`);
/** Farah, or the CEO, sent the video back. The team finds out why and shares out the work. Every serious problem ends up with somebody. */
export async function huddle(v, signal) {
  const ceo = v.qc.ceo, serious = v.qc.problems.filter((p) => p.serious), rounds = list(v.rounds), n = rounds.length + 1, stuck = [0, 1, 2, 3, 4, 5, 6].filter((i) => rounds.slice(-2).length === 2 && rounds.slice(-2).every((r) => r.tasks.some((t) => t.scene === i)) && serious.some((p) => p.scene === i));
  step(ceo ? "The team is discussing what the CEO wants changed" : "The team is discussing Farah's notes");
  const brief = `${ceo ? `The CEO watched the finished video "${v.title}" and wants this changed: "${ceo}". The team works out what that means for each scene and shares out the work.` : `Farah checked the finished video "${v.title}" and did not approve it. The team has to work out why, agree on what to change and share out the work.`} This is round ${n}.
${ceo ? "" : `FARAH'S VERDICT: ${v.qc.message}\nWHAT SHE FOUND:\n${serious.map((p) => `- ${SCENE(p.scene)} (scene ${p.scene}), ${p.area}: ${p.problem} ${p.fix}`).join("\n")}\n`}THE VIDEO NOW:\n${v.script.scenes.map((s, i) => `${i}. ${s.say}${s.picture ? ` [picture: ${s.picture}]` : ""}`).join("\n")}
${rounds.length ? `WHAT WAS TRIED BEFORE, and was not enough:\n${rounds.slice(-4).map((r) => `Round ${r.n}: ${r.tasks.map((t) => `${SCENE(t.scene)}: ${t.kind}, ${t.text}`).join(" / ")}`).join("\n")}\nDoing the same again is pointless, so they choose another way.${stuck.length ? ` Scene ${stuck.join(" and ")} failed several times in a row. Give it a completely different and much simpler picture (idea), or drop that fact for another one (swap).` : ""}\n` : ""}${lately()}
${STYLE}
${ceo ? "Mei Ling or Danial starts by saying what the CEO wants and what it means." : "Farah starts, in her own words, with what bothered her most. The people whose work it is ask or push back, and she answers. She is warm but does not lower the bar."} 6 to 12 messages. Then the work is shared out.
Kinds of work, and who does it: ${Object.entries(WORKER).map(([k, w]) => `${k} (${TEAM[w].name})`).join(", ")}. "text" rewrites the words of one scene. "hook" is the opening line. "posting" is captions and hashtags. "picture" draws the same idea again, better. "idea" means a new concept for the picture, and is right when the old one was too much to draw. "voice" records it again. "facts" checks a fact again. "swap" replaces a whole fact by another. "editing" cuts it again.
A picture is one flat cartoon with one big subject and at most two small things, so solve a weak picture by showing less. Give one task per scene and kind, only for what has to change, at most 8. Farah gets none.
Return only JSON: {"messages":[{"from":"staff id","text":""}],"cause":"why it really was not good enough, one sentence","plan":"what they agreed, one sentence","tasks":[{"kind":"","scene":0-6,"text":"exactly what this person changes, one or two sentences"}]}`;
  const read = (r) => ({ messages: chatter(r, 13), cause: str(r?.cause, 400), plan: str(r?.plan, 400), tasks: list(r?.tasks).map((t) => ({ kind: Object.hasOwn(WORKER, t?.kind) ? t.kind : "", scene: num(t?.scene, 0, 6), text: str(t?.text, 400) })).filter((t) => t.kind && t.scene != null && t.text).slice(0, 8) });
  let r = read(await twice(() => ask("content", brief, signal))); if (r.messages.length < 4 || (ceo && !r.tasks.length)) r = read(await twice(() => ask("content", `${brief}\nYour last answer was incomplete. Give at least six messages and the tasks.`, signal))); if (ceo && !r.tasks.length) throw new Problem("The team could not turn your note into work. Say it a little more exactly.");
  // Nothing Farah called serious may get lost in the talk.
  if (!ceo) for (const p of serious) { const kinds = p.area === "measured" ? [] : p.area === "picture" ? ["picture", "idea", "swap"] : p.area === "facts" ? ["facts", "swap"] : p.area === "posting" ? ["posting"] : p.area === "text" || p.area === "hook" ? ["text", "hook", "swap"] : p.area === "idea" ? ["idea", "swap"] : [p.area]; if (!r.tasks.some((t) => kinds.includes(t.kind) && (t.kind === "posting" || t.kind === "voice" || t.scene === p.scene))) r.tasks.push({ kind: p.area === "measured" ? "measured" : Object.hasOwn(WORKER, p.area) ? p.area : "text", scene: p.scene, text: `${p.problem} ${p.fix}`.trim(), ...(p.area === "measured" && { to: p.who }) }); }
  for (const i of stuck) for (const t of r.tasks) if (t.scene === i && t.kind === "picture") t.kind = "idea"; // the same drawing a third time helps nobody
  await talk(r.messages, signal); const at = Date.now(), tasks = [];
  for (const t of r.tasks) { const task = { id: crypto.randomUUID().slice(0, 8), video: v.id, title: v.title, to: t.to ?? WORKER[t.kind], from: ceo ? "ceo" : "content", kind: t.kind, scene: t.kind === "posting" ? null : t.scene, text: t.text, status: "doing", round: n, auto: true, at, notes: [] }; data.tasks.set(task.id, task); await put("tasks", task); tasks.push(task); }
  v.rounds = [...rounds, { n, at, cause: r.cause || (ceo ? `You asked: ${ceo}` : v.qc.message), plan: r.plan, by: ceo ? "ceo" : "content", tasks: tasks.map((t) => ({ id: t.id, to: t.to, kind: t.kind, scene: t.scene ?? 0, text: t.text })) }].slice(-12); log("content", `The team discussed round ${n} of "${v.title}" and shared out ${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`, true, { kind: "meeting", target: "room" });
  return tasks;
}
/** A task is finished when its work was really done, with the time and what came of it. */
export async function close(task, text = "", ok = true) { task.status = ok ? "done" : "open"; task.changed = Date.now(); if (text) task.notes = [...list(task.notes), { who: task.to, text: str(text, 300), at: Date.now() }].slice(-10); await put("tasks", task); if (ok) log(task.to, `Finished a task on "${task.title}": ${task.text.slice(0, 120)}`, true, { kind: "task", target: task.id }); }
export const nameOf = (id) => person(id).name;

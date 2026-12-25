import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { withBudget } from "../costs";
import { env, envNumber } from "../env";
import { PermanentError } from "../errors";
import type { EmployeeId } from "../activity";
import type { CostScope } from "../costs";
import type { Generated, GenerateRequest } from "./provider";

/** USD per million tokens. Override with CLAUDE_INPUT_USD_PER_MTOK / CLAUDE_OUTPUT_USD_PER_MTOK if prices change. */
const PRICES: Record<string, [input: number, output: number]> = {
  "claude-opus-5-6": [4, 20], "claude-opus-5-5": [4, 20], "claude-opus-5": [5, 25], "claude-opus-4-8": [5, 25],
  "claude-sonnet-5-6": [2, 10], "claude-sonnet-5-5": [2, 10], "claude-haiku-5-5": [0.1, 0.5],
};
const WEB_SEARCH_USD = 0.01;
const MAX_OUTPUT = 16_000;

export const claudeReady = () => Boolean(env("ANTHROPIC_API_KEY"));
let client: Anthropic | undefined;
export const claudeClient = () => (client ??= new Anthropic({ apiKey: env("ANTHROPIC_API_KEY"), timeout: 9 * 60_000 }));

export function claudeModel(employee: EmployeeId): string {
  return env(`CLAUDE_MODEL_${employee.toUpperCase()}`) ?? env("CLAUDE_MODEL") ?? "claude-opus-5-6";
}

function priceOf(model: string): [number, number] {
  const i = envNumber("CLAUDE_INPUT_USD_PER_MTOK"), o = envNumber("CLAUDE_OUTPUT_USD_PER_MTOK");
  if (i !== undefined && o !== undefined) return [i, o];
  const p = PRICES[model];
  if (!p) throw new PermanentError(`No price is known for ${model}, so its cost cannot be checked against the budget. Set CLAUDE_INPUT_USD_PER_MTOK and CLAUDE_OUTPUT_USD_PER_MTOK.`);
  return p;
}

/** If a safety classifier declines, the API retries once on a suitable model. Haiku has no such fallback. */
const fallback = (model: string) => (model.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const });

type Usage = Anthropic.Beta.Messages.BetaUsage;
export function usageCost(model: string, u: Usage): number {
  const long = model === "claude-haiku-5-5" && u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) > 100_000 ? 5 : 1; // its long-prompt price
  const [i, o] = priceOf(model).map((p) => p * long) as [number, number];
  const tokens = u.input_tokens * i + (u.cache_creation_input_tokens ?? 0) * i * 1.25 + (u.cache_read_input_tokens ?? 0) * i * 0.1 + u.output_tokens * o;
  return tokens / 1e6 + (u.server_tool_use?.web_search_requests ?? 0) * WEB_SEARCH_USD;
}

/** Turns SDK failures into retry decisions. The SDK has already retried transient ones itself. */
function classify(err: unknown): never {
  if (err instanceof Anthropic.APIConnectionError) throw Object.assign(new Error(`Claude connection failed: ${err.message}`), { possiblyBilled: true });
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError || err instanceof Anthropic.BadRequestError || err instanceof Anthropic.NotFoundError) {
    throw new PermanentError(`Claude rejected the request (${err.status}): ${err.message}`);
  }
  throw err;
}

export async function claudeGenerate<T extends z.ZodType>(req: GenerateRequest<T>): Promise<Generated<z.infer<T>>> {
  const model = claudeModel(req.employee);
  const [pIn, pOut] = priceOf(model);
  // Reserve the worst case: about 3 characters per token in, and the full output allowance.
  const estimateUsd = (((req.system.length + req.prompt.length) / 3 + 2000) * pIn + MAX_OUTPUT * pOut) / 1e6;
  return withBudget({ provider: "claude", operation: req.operation, kind: "text", estimateUsd, scope: req.scope }, async () => {
    const res = await claudeClient().beta.messages.parse({
      model, max_tokens: MAX_OUTPUT, system: req.system,
      messages: [{ role: "user", content: req.prompt }],
      output_config: { effort: req.effort ?? "medium", format: betaZodOutputFormat(req.schema) },
      ...fallback(model),
    }).catch((err: unknown) => {
      if (err instanceof Anthropic.APIError) classify(err);
      // The reply arrived but did not parse, so it was billed.
      throw Object.assign(err instanceof Error ? err : new Error(String(err)), { possiblyBilled: true });
    });
    if (res.stop_reason !== "end_turn" || !res.parsed_output) {
      const msg = `Claude returned no usable output (${res.stop_reason}).`;
      throw Object.assign(res.stop_reason === "refusal" ? new PermanentError(msg) : new Error(msg), { possiblyBilled: true });
    }
    return {
      value: { data: res.parsed_output as z.infer<T>, engine: "claude", model: res.model },
      actualUsd: usageCost(PRICES[res.model] ? res.model : model, res.usage),
      units: { input_tokens: res.usage.input_tokens, output_tokens: res.usage.output_tokens, model: res.model },
    };
  });
}

export interface WebFindings { text: string; sources: { url: string; title: string }[] }

/** Lets Claude search the web, and returns its notes with the list of pages the search really returned. */
export async function claudeWebResearch(req: { system: string; prompt: string; maxSearches: number; scope?: CostScope }): Promise<WebFindings> {
  const model = claudeModel("researcher");
  const [pIn, pOut] = priceOf(model);
  const estimateUsd = req.maxSearches * WEB_SEARCH_USD + (req.maxSearches * 25_000 * pIn + MAX_OUTPUT * pOut) / 1e6;
  return withBudget({ provider: "claude", operation: "web_research", kind: "text", estimateUsd, scope: req.scope }, async () => {
    const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: "user", content: req.prompt }];
    const sources = new Map<string, string>();
    let text = "", actualUsd = 0, searches = 0, container: string | undefined;
    for (let turn = 0; turn < 5; turn++) {
      const res = await claudeClient().beta.messages.stream({
        model, max_tokens: MAX_OUTPUT, system: req.system, messages, container,
        output_config: { effort: "medium" },
        tools: [{
          type: "web_search_20260318", name: "web_search", max_uses: req.maxSearches,
          user_location: { type: "approximate", country: "MY", timezone: "Asia/Kuala_Lumpur" },
        }, { type: "web_fetch_20260318", name: "web_fetch", max_uses: req.maxSearches, max_content_tokens: 8000 }],
        ...fallback(model),
      }).finalMessage().catch((err: unknown) => {
        const billed = actualUsd > 0;
        try { classify(err); } catch (e) { throw billed ? Object.assign(e as Error, { possiblyBilled: true }) : e; }
      });
      actualUsd += usageCost(PRICES[res.model] ? res.model : model, res.usage);
      searches += res.usage.server_tool_use?.web_search_requests ?? 0;
      for (const b of res.content) {
        if (b.type === "text") text += b.text;
        if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content) sources.set(r.url, r.title);
        if (b.type === "web_fetch_tool_result" && b.content.type === "web_fetch_result") sources.set(b.content.url, b.content.content.title ?? b.content.url);
      }
      if (res.stop_reason !== "pause_turn") {
        if (res.stop_reason === "refusal") throw Object.assign(new PermanentError("Claude declined the research request."), { possiblyBilled: true });
        break;
      }
      container = res.container?.id ?? container;
      messages.push({ role: "assistant", content: res.content });
    }
    return { value: { text, sources: [...sources].map(([url, title]) => ({ url, title })) }, actualUsd, units: { searches, model } };
  });
}

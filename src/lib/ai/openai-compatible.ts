import { z } from "zod";
import { withBudget } from "../costs";
import { env, envNumber } from "../env";
import { PermanentError } from "../errors";
import type { Generated, GenerateRequest } from "./provider";

/**
 * Adapter for any server that speaks the /chat/completions format. Its main purpose is free, local models
 * through Ollama; hosted free tiers work too.
 */
export const compatReady = () => Boolean(env("AI_COMPAT_BASE_URL") && env("AI_COMPAT_MODEL"));

function prices(base: string): [number, number] {
  const i = envNumber("AI_COMPAT_INPUT_USD_PER_MTOK"), o = envNumber("AI_COMPAT_OUTPUT_USD_PER_MTOK");
  if (i !== undefined && o !== undefined) return [i, o];
  if (["localhost", "127.0.0.1", "host.docker.internal", "ollama"].includes(new URL(base).hostname)) return [0, 0];
  throw new PermanentError("Set AI_COMPAT_INPUT_USD_PER_MTOK and AI_COMPAT_OUTPUT_USD_PER_MTOK (0 if your plan is free). A hosted service is never assumed to be free.");
}

export async function compatGenerate<T extends z.ZodType>(req: GenerateRequest<T>): Promise<Generated<z.infer<T>>> {
  const base = env("AI_COMPAT_BASE_URL")!.replace(/\/$/, ""), model = env("AI_COMPAT_MODEL")!;
  const [pIn, pOut] = prices(base);
  const maxTokens = 8000;
  const estimateUsd = (((req.system.length + req.prompt.length) / 3) * pIn + maxTokens * pOut) / 1e6;
  return withBudget({ provider: "openai_compatible", operation: req.operation, kind: "text", estimateUsd, scope: req.scope }, async () => {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST", signal: AbortSignal.timeout(5 * 60_000),
      headers: { "content-type": "application/json", ...(env("AI_COMPAT_API_KEY") && { authorization: `Bearer ${env("AI_COMPAT_API_KEY")}` }) },
      body: JSON.stringify({
        model, max_tokens: maxTokens,
        messages: [{ role: "system", content: req.system }, { role: "user", content: req.prompt }],
        response_format: { type: "json_schema", json_schema: { name: "result", strict: true, schema: z.toJSONSchema(req.schema) } },
      }),
    });
    if (!res.ok) {
      const msg = `AI server answered ${res.status}: ${(await res.text()).slice(0, 300)}`;
      throw res.status >= 500 || res.status === 429 ? new Error(msg) : new PermanentError(msg);
    }
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    const raw = (body.choices?.[0]?.message?.content ?? "").replace(/^```(?:json)?\s*|\s*```$/g, "");
    let data: z.infer<T>;
    try { data = req.schema.parse(JSON.parse(raw)) as z.infer<T>; }
    catch { throw Object.assign(new Error("The AI server's reply did not match the expected format."), { possiblyBilled: true }); }
    const input = body.usage?.prompt_tokens ?? 0, output = body.usage?.completion_tokens ?? 0;
    return { value: { data, engine: "openai_compatible", model }, actualUsd: (input * pIn + output * pOut) / 1e6, units: { input_tokens: input, output_tokens: output, model } };
  });
}

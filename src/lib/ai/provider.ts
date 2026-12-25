import type { z } from "zod";
import type { EmployeeId } from "../activity";
import type { CostScope } from "../costs";
import { MissingIntegrationError } from "../errors";
import { readyProviders, TEXT_MISSING } from "../providers";
import { claudeGenerate } from "./claude";
import { compatGenerate } from "./openai-compatible";

export interface GenerateRequest<T extends z.ZodType> {
  employee: EmployeeId;
  operation: string;
  system: string;
  prompt: string;
  schema: T;
  effort?: "low" | "medium" | "high";
  scope?: CostScope;
}
export interface Generated<T> { data: T; engine: string; model: string }

export async function aiEngine(): Promise<"claude" | "openai_compatible" | null> {
  const r = await readyProviders();
  return r.has("claude") ? "claude" : r.has("openai_compatible") ? "openai_compatible" : null;
}

/** Structured output from the configured AI model. There is no canned fallback: without a model this throws. */
export async function generate<T extends z.ZodType>(req: GenerateRequest<T>): Promise<Generated<z.infer<T>>> {
  const engine = await aiEngine();
  if (!engine) throw new MissingIntegrationError(TEXT_MISSING);
  return engine === "claude" ? claudeGenerate(req) : compatGenerate(req);
}

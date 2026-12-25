import { z } from "zod";
import { db } from "./db";

export const DIMENSIONS = ["demand", "momentum", "commission", "competition", "content", "pricing"] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type ScoreWeights = Record<Dimension, number>;

export const SettingsUpdate = z.object({
  company_name: z.string().trim().min(1).max(80),
  weekly_video_target: z.coerce.number().int().min(1).max(70),
  production_slots: z.string().transform((s) => [...new Set(s.split(/[,\s]+/).filter(Boolean))].sort())
    .pipe(z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour times such as 08:00")).min(1).max(10)),
  weekly_research_target: z.coerce.number().int().min(1).max(500),
  shortlist_size: z.coerce.number().int().min(1).max(50),
  recommend_size: z.coerce.number().int().min(1).max(20),
  research_focus: z.string().trim().min(3).max(500),
  min_product_score: z.coerce.number().min(0).max(100),
  max_meeting_rounds: z.coerce.number().int().min(1).max(4),
  monthly_budget_myr: z.coerce.number().min(0).max(100_000),
  usd_to_myr: z.coerce.number().positive().max(20),
  file_retention_days: z.coerce.number().int().min(1).max(3650),
});

export type CompanySettings = z.output<typeof SettingsUpdate> & { timezone: string; autonomy_enabled: boolean; score_weights: ScoreWeights };

export async function getSettings(): Promise<CompanySettings> {
  const [row] = await db()<CompanySettings[]>`select * from company_settings where id = 1`;
  if (!row) throw new Error("company_settings is empty. Run `npm run db:migrate`.");
  return row;
}

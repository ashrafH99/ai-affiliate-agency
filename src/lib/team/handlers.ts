import type { Handler } from "../queue";
import { developConcepts, writeScript } from "./creative";
import { runMeeting } from "./meetings";
import { cleanupFiles, evaluateCycle, learn, monitor, planProduction, weeklyCycle, weeklyReport } from "./operations";
import { produceVideo } from "./production";
import { analyseShortlist, researchBatch, researchFeed, researchLink } from "./research";

export const HANDLERS: Record<string, Handler> = {
  weekly_cycle: weeklyCycle, evaluate_cycle: evaluateCycle, plan_production: planProduction, monitor, weekly_report: weeklyReport, learn, cleanup_files: cleanupFiles,
  research_batch: researchBatch, research_link: researchLink, research_feed: researchFeed, analyse_shortlist: analyseShortlist,
  develop_concepts: developConcepts, write_script: writeScript, produce_video: produceVideo, run_meeting: runMeeting,
};

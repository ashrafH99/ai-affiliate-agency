/** Names shared by server and browser code. */
export const FORMAT_LABEL = {
  demonstration: "Product demonstration", problem_solution: "Problem and solution", storytelling: "Storytelling",
  comparison: "Product comparison", educational: "Educational", curiosity: "Curiosity-driven",
  relatable: "Relatable situation", ai_scenes: "AI-generated scenes", hybrid: "Hybrid footage and voice-over",
} as const;
export type VideoFormat = keyof typeof FORMAT_LABEL;
export const FORMAT_IDS = Object.keys(FORMAT_LABEL) as [VideoFormat, ...VideoFormat[]];

export const HOOK_LABEL = {
  question: "Question", situation: "Everyday situation", curiosity_gap: "Curiosity gap", bold_statement: "Bold statement", product_fact: "Product fact",
} as const;
export type HookStyle = keyof typeof HOOK_LABEL;
export const HOOK_STYLE_IDS = Object.keys(HOOK_LABEL) as [HookStyle, ...HookStyle[]];

export const RIGHTS_LABEL = {
  owner_created: "I made it myself", seller_authorized: "The seller gave permission",
  affiliate_program: "The affiliate programme allows it", licensed: "I have a licence",
} as const;
export const label = (map: Record<string, string>, id: string) => map[id] ?? id;

export const DIMENSIONS = ["demand", "momentum", "commission", "competition", "content", "pricing"] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type ScoreWeights = Record<Dimension, number>;

import { z } from "zod";
import type { Agent } from "@/db/schema";
import { AGENT_TEMPLATES, type AgentTemplate } from "./templates";

/**
 * The "new agent" wizard (screen 08, issue #12): the tools an agent may get,
 * each template's starting values, and the Zod schema both the form and the
 * API check.
 */

/** The tools on screen 08, in its order. `external` reaches outside HumanAI. */
export const AGENT_TOOLS = [
  { name: "create_subtask", label: "יצירת תתי משימות", external: false },
  { name: "update_task", label: "עדכון סטטוס המשימה", external: false },
  { name: "post_comment", label: "כתיבת תגובות", external: false },
  { name: "save_artifact", label: "שמירת תוצרים", external: false },
  { name: "spawn_agent", label: "יצירת סוכני משנה", external: false },
  { name: "request_approval", label: "בקשת אישור", external: false },
  { name: "ask_human", label: "שאלה לאדם", external: false },
  { name: "search_docs", label: "חיפוש במסמכי הפרויקט", external: true },
  { name: "web_search", label: "חיפוש באינטרנט", external: true },
  { name: "mcp_call", label: "GitHub / Slack / Drive", external: true },
] as const;

export type AgentToolName = (typeof AGENT_TOOLS)[number]["name"];

const TOOL_NAMES = AGENT_TOOLS.map((t) => t.name) as [
  AgentToolName,
  ...AgentToolName[],
];

/**
 * The model labels people can pick, in the order of screen 08. Each is a key
 * of MODEL_CATALOG in ./models.ts (kept apart so the form does not bundle the
 * OpenRouter provider); a test checks they match.
 */
export const AGENT_MODELS = [
  "Claude Sonnet",
  "GPT",
  "Gemini",
  "Claude Haiku",
  "Claude Opus",
] as const;

export const DEFAULT_MODEL = "Claude Sonnet";

export const APPROVAL_POLICIES: {
  id: Agent["approvalPolicy"];
  label: string;
}[] = [
  { id: "autonomous", label: "אוטונומי לגמרי" },
  { id: "before_finish", label: "אישור לפני סיום המשימה" },
  { id: "sensitive_actions", label: "אישור לכל פעולה רגישה" },
];

const TEMPLATE_IDS = AGENT_TEMPLATES.map((t) => t.id) as [
  AgentTemplate,
  ...AgentTemplate[],
];

/** What a template fills in: its instructions, tools and the agent's name. */
export const TEMPLATE_DEFAULTS: Record<
  AgentTemplate,
  { name: string; instructions: string; tools: AgentToolName[] }
> = {
  research: {
    name: "סוכן מחקר",
    instructions:
      "אתה חוקר שוק. מפה 5 מתחרים: מחיר, קהל יעד, פיצ׳רים ונקודות חולשה. החזר טבלת השוואה והמלצה של עד 5 שורות.",
    tools: TOOL_NAMES.filter((t) => t !== "mcp_call"),
  },
  content: {
    name: "סוכן תוכן",
    instructions:
      "אתה כותב תוכן. כתוב טיוטה לפי המשימה, שמור אותה כתוצר ובקש אישור לפני סיום.",
    tools: [
      "update_task",
      "post_comment",
      "save_artifact",
      "request_approval",
      "ask_human",
      "search_docs",
    ],
  },
  code: {
    name: "סוכן קוד",
    instructions:
      "אתה מפתח. בצע את השינוי שהמשימה מבקשת, פתח PR ובקש אישור לפני כל פעולה חיצונית.",
    tools: [
      "update_task",
      "post_comment",
      "save_artifact",
      "request_approval",
      "ask_human",
      "search_docs",
      "mcp_call",
    ],
  },
  decompose: {
    name: "סוכן פירוק",
    instructions:
      "פרק את המשימה לתתי משימות קטנות, ותן לכל אחת סוכן משנה מתאים.",
    tools: [
      "create_subtask",
      "update_task",
      "post_comment",
      "spawn_agent",
      "request_approval",
      "ask_human",
    ],
  },
  blank: {
    name: "סוכן",
    instructions: "",
    tools: ["update_task", "post_comment", "request_approval"],
  },
};

export const INSTRUCTIONS_MAX = 4_000;
/** The deepest sub-agent tree anyone may pick, whatever the workspace allows. */
export const DEPTH_CAP = 10;

export const createAgentSchema = z.object({
  template: z.enum(TEMPLATE_IDS),
  instructions: z.string().trim().max(INSTRUCTIONS_MAX),
  model: z.enum(AGENT_MODELS),
  budgetUsd: z.number().positive().max(1_000),
  approvalPolicy: z.enum(["autonomous", "before_finish", "sensitive_actions"]),
  maxDepth: z.number().int().min(0).max(DEPTH_CAP),
  tools: z
    .array(z.enum(TOOL_NAMES))
    .max(AGENT_TOOLS.length)
    .refine((t) => new Set(t).size === t.length, "duplicate tools"),
});

export type CreateAgentInput = z.infer<typeof createAgentSchema>;

/** "$3.00" → 3; "2.5" → 2.5; anything else → null. Two decimals at most. */
export function parseBudget(text: string): number | null {
  const m = /^\s*\$?\s*(\d+(?:\.\d{1,2})?)\s*$/.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 ? n : null;
}

/** 3 → "$3.00". */
export function formatBudget(n: number): string {
  return `$${n.toFixed(2)}`;
}

/** The depth select's label: "ללא סוכני משנה", "רמה אחת", "עד 3 רמות". */
export function depthLabel(depth: number): string {
  if (depth === 0) return "ללא סוכני משנה";
  if (depth === 1) return "רמה אחת";
  return `עד ${depth} רמות`;
}

export type WorkspaceLimits = {
  /** The workspace's "max per run" (screen 13). */
  maxRunBudgetUsd: number;
  /** The workspace's "max sub-agent depth" (screen 13). */
  maxAgentDepth: number;
};

/** The wizard's starting budget and depth: $3 and 3 levels, within the workspace's limits. */
export function defaultLimits(limits: WorkspaceLimits) {
  return {
    budgetUsd: Math.min(3, limits.maxRunBudgetUsd),
    maxDepth: Math.min(3, limits.maxAgentDepth),
  };
}

/** Why input is outside the workspace's limits, or null when it fits. */
export function limitError(
  input: Pick<CreateAgentInput, "budgetUsd" | "maxDepth">,
  limits: WorkspaceLimits,
): "budget" | "depth" | null {
  if (input.budgetUsd > limits.maxRunBudgetUsd + 1e-9) return "budget";
  if (input.maxDepth > limits.maxAgentDepth) return "depth";
  return null;
}

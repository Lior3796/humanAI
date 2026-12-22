import type { Agent } from "@/db/schema";

export type AgentTemplate = Agent["template"];
export type AgentStatus = Agent["status"];

/**
 * The agent templates from screens 08 and 12, with the tools each starts
 * with. "blank" has no card on screen 12.
 */
export const AGENT_TEMPLATES: {
  id: AgentTemplate;
  label: string;
  tools: string[];
}[] = [
  {
    id: "research",
    label: "מחקר",
    tools: ["web_search", "search_docs", "save_artifact"],
  },
  {
    id: "content",
    label: "כתיבת תוכן",
    tools: ["save_artifact", "post_comment"],
  },
  {
    id: "code",
    label: "קוד",
    tools: ["mcp_call (GitHub)", "request_approval"],
  },
  {
    id: "decompose",
    label: "פירוק משימה",
    tools: ["create_subtask", "spawn_agent"],
  },
  { id: "blank", label: "ריק", tools: [] },
];

export function templateLabel(id: AgentTemplate): string {
  return AGENT_TEMPLATES.find((t) => t.id === id)?.label ?? id;
}

/** The status chip of an agent: lime while it runs, black when it waits for a person. */
export function agentStatusChip(status: AgentStatus): {
  label: string;
  variant: "ai" | "ink" | "default";
} {
  switch (status) {
    case "running":
      return { label: "רץ", variant: "ai" };
    case "awaiting_approval":
      return { label: "ממתין לאישור", variant: "ink" };
    case "idle":
      return { label: "מחכה להתחלה", variant: "default" };
    case "done":
      return { label: "הושלם", variant: "default" };
    case "stopped":
      return { label: "נעצר", variant: "default" };
    case "failed":
      return { label: "נכשל", variant: "default" };
  }
}

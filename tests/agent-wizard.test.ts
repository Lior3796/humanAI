import { describe, expect, it } from "vitest";
import { MODEL_CATALOG } from "@/lib/agents/models";
import { AGENT_TEMPLATES } from "@/lib/agents/templates";
import { ENGINE_TOOLS } from "@/lib/agents/tools";
import {
  AGENT_MODELS,
  AGENT_TOOLS,
  createAgentSchema,
  defaultLimits,
  depthLabel,
  formatBudget,
  limitError,
  parseBudget,
  TEMPLATE_DEFAULTS,
} from "@/lib/agents/wizard";

const valid = {
  template: "research",
  instructions: "  מפה 5 מתחרים  ",
  model: "Claude Sonnet",
  budgetUsd: 3,
  approvalPolicy: "before_finish",
  maxDepth: 3,
  tools: ["web_search", "save_artifact"],
};

describe("the wizard's catalogs", () => {
  it("offers only models the engine knows", () => {
    for (const m of AGENT_MODELS) expect(MODEL_CATALOG[m]).toBeDefined();
    expect(AGENT_MODELS.slice(0, 3)).toEqual([
      "Claude Sonnet",
      "GPT",
      "Gemini",
    ]);
  });

  it("lists the 10 tools of screen 08, the engine's among them", () => {
    const names = AGENT_TOOLS.map((t) => t.name);
    expect(names).toHaveLength(10);
    for (const t of ENGINE_TOOLS) expect(names).toContain(t);
    expect(AGENT_TOOLS.filter((t) => t.external).map((t) => t.name)).toEqual([
      "search_docs",
      "web_search",
      "mcp_call",
    ]);
  });

  it("gives every template defaults made of known tools", () => {
    const names = new Set<string>(AGENT_TOOLS.map((t) => t.name));
    for (const t of AGENT_TEMPLATES) {
      const d = TEMPLATE_DEFAULTS[t.id];
      for (const tool of d.tools) expect(names.has(tool)).toBe(true);
      expect(
        createAgentSchema.safeParse({
          ...valid,
          template: t.id,
          tools: d.tools,
        }).success,
      ).toBe(true);
    }
    // The design's research agent: 9 of the 10 tools, all but mcp_call.
    expect(TEMPLATE_DEFAULTS.research.tools).toHaveLength(9);
    expect(TEMPLATE_DEFAULTS.research.tools).not.toContain("mcp_call");
  });
});

describe("createAgentSchema", () => {
  it("accepts the wizard's input and trims the instructions", () => {
    const r = createAgentSchema.safeParse(valid);
    expect(r.success).toBe(true);
    expect(r.data?.instructions).toBe("מפה 5 מתחרים");
  });

  it.each([
    ["an unknown model", { model: "Llama" }],
    ["an unknown tool", { tools: ["rm_rf"] }],
    ["a tool twice", { tools: ["web_search", "web_search"] }],
    ["a zero budget", { budgetUsd: 0 }],
    ["a fractional depth", { maxDepth: 1.5 }],
    ["an unknown policy", { approvalPolicy: "yolo" }],
    ["an unknown template", { template: "magic" }],
    ["too long instructions", { instructions: "א".repeat(4001) }],
  ])("refuses %s", (_name, patch) => {
    expect(createAgentSchema.safeParse({ ...valid, ...patch }).success).toBe(
      false,
    );
  });
});

describe("budget, depth and limits", () => {
  it("parses and formats dollar amounts", () => {
    expect(parseBudget("$3.00")).toBe(3);
    expect(parseBudget(" 2.5 ")).toBe(2.5);
    expect(parseBudget("$ 1")).toBe(1);
    expect(parseBudget("0")).toBeNull();
    expect(parseBudget("3.001")).toBeNull();
    expect(parseBudget("abc")).toBeNull();
    expect(formatBudget(3)).toBe("$3.00");
  });

  it("labels the depth options like the design", () => {
    expect(depthLabel(3)).toBe("עד 3 רמות");
    expect(depthLabel(1)).toBe("רמה אחת");
    expect(depthLabel(0)).toBe("ללא סוכני משנה");
  });

  it("starts at $3 and 3 levels, within the workspace's limits", () => {
    expect(defaultLimits({ maxRunBudgetUsd: 3, maxAgentDepth: 3 })).toEqual({
      budgetUsd: 3,
      maxDepth: 3,
    });
    expect(defaultLimits({ maxRunBudgetUsd: 2, maxAgentDepth: 2 })).toEqual({
      budgetUsd: 2,
      maxDepth: 2,
    });
  });

  it("says which limit the input breaks", () => {
    const limits = { maxRunBudgetUsd: 3, maxAgentDepth: 3 };
    expect(limitError({ budgetUsd: 3, maxDepth: 3 }, limits)).toBeNull();
    expect(limitError({ budgetUsd: 3.01, maxDepth: 3 }, limits)).toBe("budget");
    expect(limitError({ budgetUsd: 1, maxDepth: 4 }, limits)).toBe("depth");
  });
});

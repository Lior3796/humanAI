/**
 * The real OpenRouter provider (`lib/agents/models.ts`) against a mocked
 * OpenRouter API (MSW): the request we send, tool calls coming back, and the
 * cost OpenRouter reports. No network, no API key.
 */
import { generateText, tool } from "ai";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  callCost,
  createModel,
  MODEL_CATALOG,
  openrouterModelId,
} from "@/lib/agents/models";

const BASE = "https://openrouter.test/api/v1";
const requests: Record<string, unknown>[] = [];

const server = setupServer(
  http.post(`${BASE}/chat/completions`, async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    requests.push(body);
    const messages = body.messages as { role: string }[];
    const afterTool = messages.some((m) => m.role === "tool");
    return HttpResponse.json({
      id: `gen-${requests.length}`,
      object: "chat.completion",
      created: 1_766_000_000,
      model: body.model,
      choices: [
        afterTool
          ? {
              index: 0,
              finish_reason: "stop",
              message: { role: "assistant", content: "נוצרה תת-משימה." },
            }
          : {
              index: 0,
              finish_reason: "tool_calls",
              message: {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: "call_1",
                    type: "function",
                    function: {
                      name: "create_subtask",
                      arguments: JSON.stringify({ title: "איסוף רשימה" }),
                    },
                  },
                ],
              },
            },
      ],
      usage: {
        prompt_tokens: 1200,
        completion_tokens: 80,
        total_tokens: 1280,
        cost: 0.0048,
      },
    });
  }),
);

beforeAll(() => {
  process.env.OPENROUTER_API_KEY = "test-key";
  process.env.OPENROUTER_BASE_URL = BASE;
  server.listen({ onUnhandledFrame: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_BASE_URL;
});

describe("OpenRouter model", () => {
  it("runs a tool call and reports OpenRouter's cost", async () => {
    const created: string[] = [];
    const tools = {
      create_subtask: tool({
        inputSchema: z.object({ title: z.string() }),
        execute: async ({ title }) => {
          created.push(title);
          return { created: "#160" };
        },
      }),
    };
    const model = createModel("Claude Sonnet");

    const first = await generateText({
      model,
      tools,
      prompt: "#142 מחקר מתחרים",
    });
    expect(created).toEqual(["איסוף רשימה"]);
    expect(first.toolCalls.map((c) => c.toolName)).toEqual(["create_subtask"]);
    expect(first.usage.inputTokens).toBe(1200);
    expect(
      callCost("Claude Sonnet", first.usage, first.providerMetadata),
    ).toBeCloseTo(0.0048);

    // The request: the catalog's model id, usage accounting on, our tool.
    expect(requests[0]).toMatchObject({
      model: MODEL_CATALOG["Claude Sonnet"]!.openrouterId,
      usage: { include: true },
    });
    expect(JSON.stringify(requests[0]!.tools)).toContain("create_subtask");

    const second = await generateText({
      model,
      tools,
      messages: [
        { role: "user", content: "#142 מחקר מתחרים" },
        ...first.responseMessages,
      ],
    });
    expect(second.text).toBe("נוצרה תת-משימה.");
  });

  it("estimates cost from tokens when OpenRouter reports none", () => {
    // Claude Sonnet: $3 in, $15 out per million tokens.
    expect(
      callCost(
        "Claude Sonnet",
        { inputTokens: 1_000_000, outputTokens: 100_000 },
        undefined,
      ),
    ).toBeCloseTo(4.5);
  });

  it("maps labels to OpenRouter ids, with env overrides", () => {
    expect(openrouterModelId("GPT")).toBe(MODEL_CATALOG.GPT!.openrouterId);
    expect(openrouterModelId("mistralai/mistral-large")).toBe(
      "mistralai/mistral-large",
    );
    process.env.OPENROUTER_MODEL_GPT = "openai/gpt-x";
    expect(openrouterModelId("GPT")).toBe("openai/gpt-x");
    delete process.env.OPENROUTER_MODEL_GPT;
  });
});

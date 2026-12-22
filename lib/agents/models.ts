import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel, ProviderMetadata } from "ai";

/**
 * The model labels people pick on screen 08 ("Claude Sonnet", "GPT", ...) and
 * the OpenRouter model each one runs on. `OPENROUTER_MODEL_<KEY>` overrides an
 * id without a code change, e.g. OPENROUTER_MODEL_CLAUDE_SONNET.
 *
 * Prices (USD per million tokens) are only a fallback for when OpenRouter does
 * not report the cost of a call; normally the cost comes from OpenRouter's
 * usage accounting (`providerMetadata.openrouter.usage.cost`).
 */
export const MODEL_CATALOG: Record<
  string,
  { key: string; openrouterId: string; inputPerM: number; outputPerM: number }
> = {
  "Claude Sonnet": {
    key: "CLAUDE_SONNET",
    openrouterId: "anthropic/claude-sonnet-5.5",
    inputPerM: 3,
    outputPerM: 15,
  },
  "Claude Haiku": {
    key: "CLAUDE_HAIKU",
    openrouterId: "anthropic/claude-haiku-5.5",
    inputPerM: 1,
    outputPerM: 5,
  },
  "Claude Opus": {
    key: "CLAUDE_OPUS",
    openrouterId: "anthropic/claude-opus-5.5",
    inputPerM: 5,
    outputPerM: 25,
  },
  GPT: {
    key: "GPT",
    openrouterId: "openai/gpt-5.5",
    inputPerM: 2,
    outputPerM: 10,
  },
  Gemini: {
    key: "GEMINI",
    openrouterId: "google/gemini-3-pro",
    inputPerM: 2,
    outputPerM: 12,
  },
};

const DEFAULT_LABEL = "Claude Sonnet";

function entry(label: string) {
  return MODEL_CATALOG[label] ?? MODEL_CATALOG[DEFAULT_LABEL]!;
}

/** The OpenRouter model id for a label (labels not in the catalog are taken as ids). */
export function openrouterModelId(label: string): string {
  const known = MODEL_CATALOG[label];
  if (!known) return label.includes("/") ? label : entry(label).openrouterId;
  return process.env[`OPENROUTER_MODEL_${known.key}`] ?? known.openrouterId;
}

let provider: ReturnType<typeof createOpenRouter> | undefined;

function openrouter() {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not set. See .env.example.");
  }
  provider ??= createOpenRouter({
    apiKey,
    baseURL: process.env.OPENROUTER_BASE_URL || undefined,
  });
  return provider;
}

/** The model an agent runs on, with OpenRouter usage accounting (cost) on. */
export function createModel(label: string): LanguageModel {
  return openrouter()(openrouterModelId(label), { usage: { include: true } });
}

/** A model that searches the web (OpenRouter's "web" plugin), for `web_search`. */
export function createSearchModel(label: string): LanguageModel {
  return openrouter()(openrouterModelId(label), {
    usage: { include: true },
    plugins: [{ id: "web", max_results: 5 }],
  });
}

type Usage = {
  inputTokens?: number | undefined;
  outputTokens?: number | undefined;
};

/**
 * Cost in USD of one model call: OpenRouter's reported cost when there is one,
 * otherwise an estimate from the catalog prices.
 */
export function callCost(
  label: string,
  usage: Usage,
  providerMetadata: ProviderMetadata | undefined,
): number {
  const reported = (
    providerMetadata?.openrouter as { usage?: { cost?: unknown } } | undefined
  )?.usage?.cost;
  if (typeof reported === "number" && Number.isFinite(reported)) {
    return reported;
  }
  const price = entry(label);
  return (
    ((usage.inputTokens ?? 0) * price.inputPerM +
      (usage.outputTokens ?? 0) * price.outputPerM) /
    1_000_000
  );
}

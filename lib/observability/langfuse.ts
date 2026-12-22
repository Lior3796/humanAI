import { LangfuseSpanProcessor } from "@langfuse/otel";
import { LangfuseVercelAiSdkIntegration } from "@langfuse/vercel-ai-sdk";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { registerTelemetry } from "ai";

let started = false;

/** Whether Langfuse keys are configured (see .env.example). */
export function langfuseConfigured(): boolean {
  return Boolean(
    process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY,
  );
}

/**
 * Exports AI SDK telemetry (model calls, tool calls, tokens, cost) to
 * Langfuse. A no-op without keys, and safe to call more than once.
 */
export function startLangfuse(): boolean {
  if (started || !langfuseConfigured()) return false;
  const sdk = new NodeSDK({ spanProcessors: [new LangfuseSpanProcessor()] });
  sdk.start();
  registerTelemetry(new LangfuseVercelAiSdkIntegration());
  started = true;
  return true;
}

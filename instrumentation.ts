import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "./lib/observability/sentry";

/**
 * Next.js instrumentation: reports server errors to Sentry (issue #21) and
 * traces AI SDK calls (the agent engine, issue #13) to Langfuse. Each is off
 * until its keys are set.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // OpenTelemetry belongs to Langfuse, so Sentry must not set it up.
  Sentry.init({ ...sentryOptions, enableOpenTelemetrySetup: false });
  const { startLangfuse } = await import("./lib/observability/langfuse");
  startLangfuse();
}

export const onRequestError = Sentry.captureRequestError;

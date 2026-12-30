import type * as Sentry from "@sentry/nextjs";

/**
 * Shared Sentry settings (issue #21). Errors only: tracing stays with
 * OpenTelemetry and Langfuse. Without a DSN the SDK is off.
 */
export const sentryOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? "development",
  // Version 11 collects these by default. They carry session tokens, magic
  // link codes, task text and model prompts, so none of them are sent.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    genAI: { inputs: false, outputs: false },
  },
} satisfies Parameters<typeof Sentry.init>[0];

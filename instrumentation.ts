/**
 * Next.js instrumentation: traces AI SDK calls (the agent engine, issue #13)
 * to Langfuse when LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are set.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startLangfuse } = await import("./lib/observability/langfuse");
  startLangfuse();
}

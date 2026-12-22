import { serve } from "inngest/next";
import { agentFunctions } from "@/lib/inngest/agent-run";
import { inngest } from "@/lib/inngest/client";

/** Inngest calls this route to run the agent engine's functions (issue #13). */
export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: agentFunctions,
});

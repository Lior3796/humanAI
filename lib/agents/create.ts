import "server-only";
import {
  createAgentForTask,
  loadAgentForm,
  type AgentFormData,
  type CreateAgentResult,
} from "@/db/create-agent";
import { asUser, currentUserId } from "@/lib/db/as-user";
import { AGENT_EVENTS, sendAgentEvents } from "@/lib/inngest/client";
import { createAgentSchema } from "./wizard";

export type AgentFormResult =
  | { status: "ok"; data: AgentFormData }
  | { status: "signed_out" }
  | { status: "not_found" };

/** The wizard's data for the signed-in user, read under RLS. */
export async function loadAgentFormForCurrentUser(
  number: number,
): Promise<AgentFormResult> {
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  const data = await asUser(userId, (tx) => loadAgentForm(tx, userId, number));
  return data ? { status: "ok", data } : { status: "not_found" };
}

export type CreateResult =
  | (Extract<CreateAgentResult, { status: "ok" }> & {
      /** False when the agent and its run were saved but the engine was not reached. */
      enqueued: boolean;
    })
  | Exclude<CreateAgentResult, { status: "ok" }>
  | { status: "invalid" | "signed_out" };

/**
 * Checks the wizard's input with Zod, creates the agent and its first run as
 * the signed-in user (one transaction, under RLS), then asks the engine (#13)
 * to start the run. If Inngest cannot be reached the run stays queued and
 * `enqueued` is false.
 */
export async function createAgentForCurrentUser(
  number: number,
  body: unknown,
): Promise<CreateResult> {
  const parsed = createAgentSchema.safeParse(body);
  if (!parsed.success) return { status: "invalid" };
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };

  const result = await asUser(userId, (tx) =>
    createAgentForTask(tx, userId, number, parsed.data),
  );
  if (result.status !== "ok") return result;

  let enqueued = true;
  try {
    await sendAgentEvents([
      { name: AGENT_EVENTS.runRequested, data: { runId: result.runId } },
    ]);
  } catch (error) {
    enqueued = false;
    console.error("createAgent: could not send the run to Inngest:", error);
  }
  return { ...result, enqueued };
}

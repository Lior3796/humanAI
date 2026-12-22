import { NextResponse } from "next/server";
import { createAgentForCurrentUser } from "@/lib/agents/create";
import { parseTaskNumber } from "@/lib/tasks/format";

const STATUS = {
  invalid: 400,
  over_limit: 400,
  signed_out: 401,
  forbidden: 403,
  not_found: 404,
  has_agent: 409,
} as const;

/**
 * Screen 08 "צור והפעל סוכן": creates the task's agent and starts its first
 * run. Body: the wizard's input (`createAgentSchema` in lib/agents/wizard.ts).
 * 201 `{ agentId, runId, runNumber, enqueued }`.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const number = parseTaskNumber((await params).id);
  if (number === null) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const body = await request.json().catch(() => null);
  const result = await createAgentForCurrentUser(number, body);
  if (result.status === "ok") {
    const { agentId, runId, runNumber, enqueued } = result;
    return NextResponse.json(
      { agentId, runId, runNumber, enqueued },
      { status: 201 },
    );
  }
  return NextResponse.json(
    {
      error: result.status,
      ...(result.status === "over_limit" ? { field: result.field } : {}),
    },
    { status: STATUS[result.status] },
  );
}

import { NextResponse } from "next/server";
import { startAgentRun } from "@/lib/agents/service";
import { currentUserId } from "@/lib/db/as-user";

/** Starts a run of the agent by hand (trigger "manual"). */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await currentUserId();
  if (!userId)
    return NextResponse.json({ error: "signed_out" }, { status: 401 });
  const { id } = await params;
  const run = await startAgentRun(userId, id).catch(() => null);
  if (!run) {
    return NextResponse.json({ error: "not_startable" }, { status: 409 });
  }
  return NextResponse.json(run, { status: 201 });
}

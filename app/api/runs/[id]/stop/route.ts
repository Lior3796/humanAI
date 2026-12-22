import { NextResponse } from "next/server";
import { stopRun } from "@/lib/agents/service";
import { currentUserId } from "@/lib/db/as-user";

/** "עצור ריצה": stops a live run. */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await currentUserId();
  if (!userId)
    return NextResponse.json({ error: "signed_out" }, { status: 401 });
  const { id } = await params;
  const stopped = await stopRun(userId, id).catch(() => false);
  if (!stopped)
    return NextResponse.json({ error: "not_live" }, { status: 409 });
  return NextResponse.json({ stopped: true });
}

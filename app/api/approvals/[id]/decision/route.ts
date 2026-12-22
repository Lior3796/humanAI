import { NextResponse } from "next/server";
import { z } from "zod";
import { decideApproval } from "@/lib/agents/service";
import { currentUserId } from "@/lib/db/as-user";

const body = z.object({
  decision: z.enum(["approved", "rejected"]),
  note: z.string().max(2000).nullish(),
});

/** "אשר" / "דחה" on an agent's request; the paused run continues. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await currentUserId();
  if (!userId)
    return NextResponse.json({ error: "signed_out" }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const { id } = await params;
  const ok = await decideApproval(
    userId,
    id,
    parsed.data.decision,
    parsed.data.note,
  ).catch(() => false);
  if (!ok) return NextResponse.json({ error: "not_pending" }, { status: 409 });
  return NextResponse.json({ decided: parsed.data.decision });
}

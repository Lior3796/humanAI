import { NextResponse } from "next/server";
import { decideForCurrentUser } from "@/lib/approvals/load";

const STATUS = {
  invalid: 400,
  signed_out: 401,
  forbidden: 403,
  not_found: 404,
  no_workspace: 404,
  already_decided: 409,
} as const;

/** Approves or rejects: body `{ "decision": "approved" | "rejected", "note"?: "..." }`. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as {
    decision?: unknown;
    note?: unknown;
  } | null;
  const result = await decideForCurrentUser(id, body);
  if (result.status === "ok") {
    return NextResponse.json({ approval: result.approval });
  }
  return NextResponse.json(
    { error: result.status },
    { status: STATUS[result.status] },
  );
}

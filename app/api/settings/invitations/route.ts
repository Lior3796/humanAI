import { NextResponse } from "next/server";
import { inviteForCurrentUser } from "@/lib/settings/load";

const STATUS = {
  invalid_email: 400,
  signed_out: 401,
  forbidden: 403,
  no_workspace: 404,
  already_member: 409,
} as const;

/** Invites someone to the workspace: body `{ email, role }`. Owners and admins only. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const result = await inviteForCurrentUser(body);
  if (result.status === "ok") {
    return NextResponse.json(
      { invitation: result.invitation, emailed: result.emailed },
      { status: 201 },
    );
  }
  return NextResponse.json(
    { error: result.status },
    { status: STATUS[result.status] },
  );
}

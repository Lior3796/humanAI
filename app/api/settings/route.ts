import { NextResponse } from "next/server";
import {
  loadSettingsForCurrentUser,
  saveSettingsForCurrentUser,
} from "@/lib/settings/load";

const STATUS = {
  invalid: 400,
  signed_out: 401,
  forbidden: 403,
  owner_locked: 403,
  no_workspace: 404,
} as const;

/** Workspace settings (screen 13) for the signed-in user. */
export async function GET() {
  const result = await loadSettingsForCurrentUser();
  if (result.status === "ok") return NextResponse.json(result.data);
  return NextResponse.json(
    { error: result.status },
    { status: STATUS[result.status] },
  );
}

/**
 * Saves budgets and role changes: body `{ monthlyBudgetUsd, maxRunBudgetUsd,
 * maxAgentDepth, roles: [{ userId, role }] }`. Owners and admins only.
 */
export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  const result = await saveSettingsForCurrentUser(body);
  switch (result.status) {
    case "ok":
      return NextResponse.json(result.data);
    case "invalid":
      return NextResponse.json(
        { error: "invalid", errors: result.errors },
        { status: 400 },
      );
    default:
      return NextResponse.json(
        { error: result.status },
        { status: STATUS[result.status] },
      );
  }
}

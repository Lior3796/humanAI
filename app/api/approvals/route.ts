import { NextResponse } from "next/server";
import { loadApprovalsForCurrentUser } from "@/lib/approvals/load";

/** The approvals queue (screen 11) for the signed-in user. */
export async function GET() {
  const result = await loadApprovalsForCurrentUser();
  switch (result.status) {
    case "ok":
      return NextResponse.json(result.data);
    case "signed_out":
      return NextResponse.json({ error: "signed_out" }, { status: 401 });
    case "no_workspace":
      return NextResponse.json({ error: "no_workspace" }, { status: 404 });
  }
}

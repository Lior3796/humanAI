import { NextResponse } from "next/server";
import { loadAgentsForCurrentUser } from "@/lib/agents/load";

/** The agents screen's data (screen 12) for the signed-in user. */
export async function GET() {
  const result = await loadAgentsForCurrentUser();
  switch (result.status) {
    case "ok":
      return NextResponse.json(result.data);
    case "signed_out":
      return NextResponse.json({ error: "signed_out" }, { status: 401 });
    case "no_workspace":
      return NextResponse.json({ error: "no_workspace" }, { status: 404 });
  }
}

import { NextResponse } from "next/server";
import { loadAgentTreeForCurrentUser } from "@/lib/agent-tree/load";

/** The agent tree of task #id (screen 10) for the signed-in user. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const result = await loadAgentTreeForCurrentUser((await params).id);
  switch (result.status) {
    case "ok":
      return NextResponse.json(result.data);
    case "signed_out":
      return NextResponse.json({ error: "signed_out" }, { status: 401 });
    case "not_found":
      return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
}

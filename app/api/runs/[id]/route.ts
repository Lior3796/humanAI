import { NextResponse } from "next/server";
import { loadRunViewForCurrentUser } from "@/lib/runs/load";

/** The run page's data (screen 09): log, cost, sub-agents, artifacts. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const result = await loadRunViewForCurrentUser(id);
  switch (result.status) {
    case "ok":
      return NextResponse.json(result.data);
    case "signed_out":
      return NextResponse.json({ error: "signed_out" }, { status: 401 });
    case "not_found":
      return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
}

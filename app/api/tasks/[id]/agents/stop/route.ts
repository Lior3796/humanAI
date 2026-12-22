import { NextResponse } from "next/server";
import { stopTreeForCurrentUser } from "@/lib/agent-tree/load";

const STATUS = { signed_out: 401, not_found: 404, nothing_live: 409 } as const;

/** "עצירת כל העץ": stops every live run in task #id's agent tree. */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const result = await stopTreeForCurrentUser((await params).id).catch(
    (error: unknown) => {
      // RLS refuses viewers' updates with an error.
      console.error("stopTree:", error);
      return { status: "forbidden" as const };
    },
  );
  if (result.status === "ok") {
    return NextResponse.json({ stopped: result.stopped });
  }
  if (result.status === "forbidden") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return NextResponse.json(
    { error: result.status },
    { status: STATUS[result.status] },
  );
}

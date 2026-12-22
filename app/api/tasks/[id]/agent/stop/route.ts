import { NextResponse } from "next/server";
import { parseTaskNumber } from "@/lib/tasks/format";
import { RESULT_STATUS, stopAgentsForCurrentUser } from "@/lib/tasks/load";

type Context = { params: Promise<{ id: string }> };

/** "עצירה": stops the task's agents and their open runs. */
export async function POST(_request: Request, { params }: Context) {
  const number = parseTaskNumber((await params).id);
  const result =
    number === null
      ? ({ status: "not_found" } as const)
      : await stopAgentsForCurrentUser(number);
  if (result.status === "ok") return NextResponse.json({ ok: true });
  return NextResponse.json(
    { error: result.status },
    { status: RESULT_STATUS[result.status] },
  );
}

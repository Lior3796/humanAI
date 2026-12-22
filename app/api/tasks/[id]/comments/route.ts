import { NextResponse } from "next/server";
import { parseCommentBody, parseTaskNumber } from "@/lib/tasks/format";
import { addCommentForCurrentUser, RESULT_STATUS } from "@/lib/tasks/load";

type Context = { params: Promise<{ id: string }> };

/** Adds a comment to a task: body `{ "body": "..." }`. */
export async function POST(request: Request, { params }: Context) {
  const number = parseTaskNumber((await params).id);
  const body = parseCommentBody(await request.json().catch(() => null));
  const result =
    number === null
      ? ({ status: "not_found" } as const)
      : body === null
        ? ({ status: "invalid" } as const)
        : await addCommentForCurrentUser(number, body);
  if (result.status === "ok") {
    return NextResponse.json({ ok: true }, { status: 201 });
  }
  return NextResponse.json(
    { error: result.status },
    { status: RESULT_STATUS[result.status] },
  );
}

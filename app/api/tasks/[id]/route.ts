import { NextResponse } from "next/server";
import { parseTaskNumber, parseTaskPatch } from "@/lib/tasks/format";
import {
  loadTaskForCurrentUser,
  RESULT_STATUS,
  updateTaskForCurrentUser,
} from "@/lib/tasks/load";

type Context = { params: Promise<{ id: string }> };

const error = (code: keyof typeof RESULT_STATUS) =>
  NextResponse.json({ error: code }, { status: RESULT_STATUS[code] });

/** One task (screen 07) by its number, e.g. /api/tasks/142. */
export async function GET(_request: Request, { params }: Context) {
  const number = parseTaskNumber((await params).id);
  if (number === null) return error("not_found");
  const result = await loadTaskForCurrentUser(number);
  if (result.status === "ok") return NextResponse.json(result.data);
  return error(result.status);
}

/** Inline edits: any of title, description, status, priority, dueDate, assignee. */
export async function PATCH(request: Request, { params }: Context) {
  const number = parseTaskNumber((await params).id);
  if (number === null) return error("not_found");
  const patch = parseTaskPatch(await request.json().catch(() => null));
  if (!patch) return error("invalid");
  const result = await updateTaskForCurrentUser(number, patch);
  if (result.status === "ok") return NextResponse.json({ ok: true });
  return error(result.status);
}

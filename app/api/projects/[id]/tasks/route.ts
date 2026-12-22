import { NextResponse } from "next/server";
import { writeResponse } from "@/lib/board/http";
import { createTaskForCurrentUser } from "@/lib/board/load";
import { loadTaskListForCurrentUser } from "@/lib/task-list/load";

/** A project's top-level tasks for the list view (screen 06). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const result = await loadTaskListForCurrentUser(id);
  switch (result.status) {
    case "ok":
      return NextResponse.json(result.data);
    case "signed_out":
      return NextResponse.json({ error: "signed_out" }, { status: 401 });
    case "not_found":
      return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
}

/** Adds a card (screen 05): body `{ "title": "...", "status": "todo" }`. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const body = await request.json().catch(() => null);
  return writeResponse(
    await createTaskForCurrentUser((await params).id, body),
    201,
  );
}

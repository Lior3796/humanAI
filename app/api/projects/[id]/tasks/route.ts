import { writeResponse } from "@/lib/board/http";
import { createTaskForCurrentUser } from "@/lib/board/load";

/** Adds a card: body `{ "title": "...", "status": "todo" }`. */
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

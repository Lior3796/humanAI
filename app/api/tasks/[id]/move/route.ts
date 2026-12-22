import { writeResponse } from "@/lib/board/http";
import { moveTaskForCurrentUser } from "@/lib/board/load";

/** Moves a card: body `{ "status": "...", "orderedIds": ["..."] }`. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const body = await request.json().catch(() => null);
  return writeResponse(await moveTaskForCurrentUser((await params).id, body));
}

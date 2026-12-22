import { NextResponse } from "next/server";
import { loadBoardForCurrentUser } from "@/lib/board/load";

/** The board (screen 05) of one project for the signed-in user. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const result = await loadBoardForCurrentUser((await params).id);
  if (result.status === "ok") return NextResponse.json(result.data);
  return NextResponse.json(
    { error: result.status },
    { status: result.status === "signed_out" ? 401 : 404 },
  );
}

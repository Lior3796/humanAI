import { NextResponse } from "next/server";
import type { WriteResult } from "./load";

const STATUS = {
  invalid: 400,
  signed_out: 401,
  forbidden: 403,
  not_found: 404,
} as const;

/** JSON response for a write: 200/201 with the body, or `{ error }`. */
export function writeResponse(result: WriteResult, okStatus = 200) {
  if (result.status === "ok") {
    return NextResponse.json(
      { ok: true, id: result.id, number: result.number },
      { status: okStatus },
    );
  }
  return NextResponse.json(
    { error: result.status },
    { status: STATUS[result.status] },
  );
}

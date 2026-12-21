import { NextResponse } from "next/server";
import {
  createProjectForCurrentUser,
  loadProjectsForCurrentUser,
} from "@/lib/projects/load";

/** The projects list (screen 04) for the signed-in user. */
export async function GET() {
  const result = await loadProjectsForCurrentUser();
  switch (result.status) {
    case "ok":
      return NextResponse.json(result.data);
    case "signed_out":
      return NextResponse.json({ error: "signed_out" }, { status: 401 });
    case "no_workspace":
      return NextResponse.json({ error: "no_workspace" }, { status: 404 });
  }
}

const STATUS = {
  invalid_name: 400,
  signed_out: 401,
  forbidden: 403,
  no_workspace: 404,
} as const;

/** Creates a project: body `{ "name": "..." }`. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    name?: unknown;
  } | null;
  const result = await createProjectForCurrentUser(body?.name);
  if (result.status === "ok") {
    return NextResponse.json({ project: result.project }, { status: 201 });
  }
  return NextResponse.json(
    { error: result.status },
    { status: STATUS[result.status] },
  );
}

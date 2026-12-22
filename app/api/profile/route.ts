import { NextResponse } from "next/server";
import { THEME_COOKIE } from "@/lib/profile/prefs";
import {
  loadProfileForCurrentUser,
  saveProfileForCurrentUser,
} from "@/lib/profile/load";

/** The profile screen's data (screen 14) for the signed-in user. */
export async function GET() {
  const result = await loadProfileForCurrentUser();
  switch (result.status) {
    case "ok":
      return NextResponse.json(result.data);
    case "signed_out":
      return NextResponse.json({ error: "signed_out" }, { status: 401 });
    case "no_workspace":
      return NextResponse.json({ error: "no_workspace" }, { status: 404 });
  }
}

const STATUS = { invalid: 400, signed_out: 401, no_workspace: 404 } as const;

/**
 * Saves the profile: `{ displayName, theme, language, notifications }`.
 * Also sets the theme cookie, so the next page load starts in that theme.
 */
export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const result = await saveProfileForCurrentUser(body);
  if (result.status !== "ok") {
    return NextResponse.json(
      { error: result.status },
      { status: STATUS[result.status] },
    );
  }
  const res = NextResponse.json(result.data);
  res.cookies.set(THEME_COOKIE, result.data.preferences.theme, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  return res;
}

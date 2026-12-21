import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { authErrorKey, type AuthErrorKey } from "@/lib/auth/errors";
import { acceptInvitations } from "@/lib/auth/invitations";
import { hasMembership } from "@/lib/auth/membership";
import { postLoginPath } from "@/lib/auth/paths";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

function toLogin(request: NextRequest, error: AuthErrorKey) {
  const url = new URL("/login", request.url);
  url.searchParams.set("error", error);
  return NextResponse.redirect(url);
}

/**
 * Where the magic link lands. Handles both link styles Supabase sends:
 * - `?code=` (PKCE, the default email template with @supabase/ssr), and
 * - `?token_hash=&type=` (a custom template pointing straight here).
 * Then accepts any email invitations and sends users without a workspace to
 * /onboarding, everyone else to the dashboard.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  // Supabase redirects here with ?error_code= when the link already failed.
  const linkError = searchParams.get("error_code");
  if (linkError) return toLogin(request, authErrorKey({ code: linkError }));

  if (!getSupabaseEnv()) return toLogin(request, "unknown");
  if (!code && !(tokenHash && type)) return toLogin(request, "link_invalid");

  try {
    const supabase = await createClient();
    const { error } = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({ type: type!, token_hash: tokenHash! });
    if (error) {
      const key = authErrorKey(error);
      return toLogin(request, key === "unknown" ? "link_invalid" : key);
    }

    const { data } = await supabase.auth.getUser();
    if (!data.user) return toLogin(request, "link_invalid");

    // Someone invited by email joins those workspaces on sign-in.
    await acceptInvitations(supabase);
    const member = await hasMembership(supabase, data.user.id);
    return NextResponse.redirect(new URL(postLoginPath(member), request.url));
  } catch (error) {
    return toLogin(request, authErrorKey(error));
  }
}

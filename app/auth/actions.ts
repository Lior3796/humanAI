"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isValidEmail, normalizeEmail } from "@/lib/auth/email";
import { authErrorKey, type AuthErrorKey } from "@/lib/auth/errors";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type MagicLinkState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "error"; error: AuthErrorKey; email: string };

async function siteOrigin(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/+$/, "");
  const h = await headers();
  const origin = h.get("origin");
  if (origin) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

/** Sends a magic link (email OTP link) to the address in the form. */
export async function sendMagicLink(
  _prev: MagicLinkState,
  formData: FormData,
): Promise<MagicLinkState> {
  const email = normalizeEmail(formData.get("email"));
  if (!isValidEmail(email)) {
    return { status: "error", error: "invalid_email", email };
  }
  if (!getSupabaseEnv()) {
    console.error("sendMagicLink: Supabase is not configured (.env.example)");
    return { status: "error", error: "unknown", email };
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        // New addresses get an account; /auth/confirm then sends them to onboarding.
        shouldCreateUser: true,
        emailRedirectTo: `${await siteOrigin()}/auth/confirm`,
      },
    });
    if (error) return { status: "error", error: authErrorKey(error), email };
  } catch (error) {
    return { status: "error", error: authErrorKey(error), email };
  }

  return { status: "sent", email };
}

/** Ends the session and returns to /login. */
export async function signOut() {
  if (getSupabaseEnv()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}

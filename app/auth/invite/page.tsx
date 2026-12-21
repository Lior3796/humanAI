"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { acceptInvitations } from "@/lib/auth/invitations";
import { createClient } from "@/lib/supabase/client";

/**
 * Where an invitation email lands (see lib/onboarding/send-invites.ts). The
 * link carries the session in the URL fragment, which only the browser can
 * read: sign in with it, accept the invitation, and go to the dashboard.
 */
export default function InvitePage() {
  const router = useRouter();
  // The link is single use: run once, also under Strict Mode.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    const errorCode = params.get("error_code");

    async function signIn() {
      if (errorCode || !accessToken || !refreshToken) {
        router.replace("/login?error=link_invalid");
        return;
      }
      const supabase = createClient();
      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (error) {
        router.replace("/login?error=link_invalid");
        return;
      }
      const joined = await acceptInvitations(supabase);
      router.replace(joined > 0 ? "/" : "/onboarding");
    }
    void signIn();
  }, [router]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface p-8">
      <p role="status" className="m-0 text-body text-muted">
        מצטרפים ל-workspace…
      </p>
    </main>
  );
}

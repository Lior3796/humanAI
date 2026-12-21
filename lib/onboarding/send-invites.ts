import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/supabase/env";

/**
 * Emails each invitee a sign-in link through Supabase Auth (the same mail
 * service as the login magic link; new addresses get an account).
 *
 * The request is made from a throwaway client with the implicit flow, so the
 * link does not depend on a PKCE verifier in the inviter's browser: it lands
 * on /auth/invite with the session in the URL fragment, and that page signs
 * the invitee in, accepts the invitation and opens the dashboard.
 *
 * Best effort: a failed email does not undo the workspace; the invitation
 * stays in the database and is accepted on the invitee's next sign-in.
 * Returns the addresses that could not be sent.
 */
export async function sendInviteEmails(
  emails: string[],
  origin: string,
): Promise<string[]> {
  const env = getSupabaseEnv();
  if (!env || emails.length === 0) return env ? [] : emails;

  const supabase = createClient(env.url, env.key, {
    auth: {
      flowType: "implicit",
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const failed: string[] = [];
  for (const email of emails) {
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${origin}/auth/invite`,
        },
      });
      if (error) {
        console.error(`sendInviteEmails: ${email}: ${error.message}`);
        failed.push(email);
      }
    } catch (error) {
      console.error(`sendInviteEmails: ${email}:`, error);
      failed.push(email);
    }
  }
  return failed;
}

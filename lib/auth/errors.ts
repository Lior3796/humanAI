/**
 * Every auth error the user can see, in Hebrew, in one place.
 * Supabase errors are mapped to one of these keys by `authErrorKey`.
 */
export const AUTH_ERROR_MESSAGES = {
  invalid_email: "כתובת האימייל לא תקינה. בדוק אותה ונסה שוב.",
  rate_limit: "יותר מדי ניסיונות. חכה כמה דקות ונסה שוב.",
  link_invalid: "קישור הכניסה פג תוקף או שכבר השתמשו בו. שלח קישור חדש.",
  network: "אין חיבור לשרת. בדוק את החיבור לאינטרנט ונסה שוב.",
  unknown: "משהו השתבש. נסה שוב.",
} as const;

export type AuthErrorKey = keyof typeof AUTH_ERROR_MESSAGES;

export function isAuthErrorKey(value: unknown): value is AuthErrorKey {
  return typeof value === "string" && Object.hasOwn(AUTH_ERROR_MESSAGES, value);
}

export function authErrorMessage(key: AuthErrorKey): string {
  return AUTH_ERROR_MESSAGES[key];
}

/** Supabase Auth error codes (https://supabase.com/docs/guides/auth/debugging/error-codes). */
const CODE_TO_KEY: Record<string, AuthErrorKey> = {
  email_address_invalid: "invalid_email",
  email_address_not_authorized: "invalid_email",
  validation_failed: "invalid_email",
  over_email_send_rate_limit: "rate_limit",
  over_request_rate_limit: "rate_limit",
  otp_expired: "link_invalid",
  flow_state_expired: "link_invalid",
  flow_state_not_found: "link_invalid",
  bad_code_verifier: "link_invalid",
  bad_jwt: "link_invalid",
  session_not_found: "link_invalid",
  request_timeout: "network",
};

/** The fields we read from an AuthError (or any thrown value). */
type ErrorLike = {
  name?: string;
  code?: string;
  status?: number;
  message?: string;
};

/** Maps a Supabase auth error (or anything thrown) to a Hebrew message key. */
export function authErrorKey(error: unknown): AuthErrorKey {
  if (!error || typeof error !== "object") return "unknown";
  const { name, code, status, message } = error as ErrorLike;

  if (code && CODE_TO_KEY[code]) return CODE_TO_KEY[code];

  // supabase-js wraps failed fetches in AuthRetryableFetchError (status 0).
  if (name === "AuthRetryableFetchError" || status === 0) return "network";
  if (error instanceof TypeError && /fetch/i.test(message ?? ""))
    return "network";
  if (status === 429) return "rate_limit";

  return "unknown";
}

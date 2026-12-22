/**
 * Paths anyone can open without a session. Everything else (the `(app)`
 * routes and /onboarding) needs one; proxy.ts sends visitors to /login.
 */
const PUBLIC_PREFIXES = [
  "/login",
  "/signup",
  "/auth",
  "/dev",
  // Inngest calls it without a session; serve() checks Inngest's signature.
  "/api/inngest",
] as const;

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Where a signed-in user goes after login. */
export function postLoginPath(hasMembership: boolean): "/" | "/onboarding" {
  return hasMembership ? "/" : "/onboarding";
}

import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { isValidEmail, normalizeEmail } from "@/lib/auth/email";
import {
  AUTH_ERROR_MESSAGES,
  authErrorKey,
  authErrorMessage,
  isAuthErrorKey,
} from "@/lib/auth/errors";
import { isPublicPath, postLoginPath } from "@/lib/auth/paths";

const HEBREW = /[\u0590-\u05FF]/;

describe("auth error messages", () => {
  it("are all in Hebrew", () => {
    for (const message of Object.values(AUTH_ERROR_MESSAGES)) {
      expect(message).toMatch(HEBREW);
      expect(message).not.toMatch(/[A-Za-z]/);
    }
  });

  it("map Supabase error codes to the right message", () => {
    const cases = [
      ["email_address_invalid", "invalid_email"],
      ["validation_failed", "invalid_email"],
      ["over_email_send_rate_limit", "rate_limit"],
      ["over_request_rate_limit", "rate_limit"],
      ["otp_expired", "link_invalid"],
      ["flow_state_expired", "link_invalid"],
      ["flow_state_not_found", "link_invalid"],
      ["bad_code_verifier", "link_invalid"],
      ["something_new", "unknown"],
    ] as const;
    for (const [code, key] of cases) {
      expect(authErrorKey(new AuthApiError("x", 400, code))).toBe(key);
    }
  });

  it("treats a 429 without a code as a rate limit", () => {
    expect(authErrorKey(new AuthApiError("x", 429, undefined))).toBe(
      "rate_limit",
    );
  });

  it("treats failed fetches as network errors", () => {
    expect(authErrorKey(new AuthRetryableFetchError("Failed", 0))).toBe(
      "network",
    );
    expect(authErrorKey(new TypeError("fetch failed"))).toBe("network");
  });

  it("falls back to unknown for anything else", () => {
    expect(authErrorKey(null)).toBe("unknown");
    expect(authErrorKey("boom")).toBe("unknown");
    expect(authErrorKey(new Error("boom"))).toBe("unknown");
  });

  it("returns the Hebrew text for a key and validates keys from the URL", () => {
    expect(authErrorMessage("link_invalid")).toBe(
      AUTH_ERROR_MESSAGES.link_invalid,
    );
    expect(isAuthErrorKey("rate_limit")).toBe(true);
    expect(isAuthErrorKey("toString")).toBe(false);
    expect(isAuthErrorKey(null)).toBe(false);
  });
});

describe("email check", () => {
  it("accepts normal addresses and trims them", () => {
    expect(isValidEmail(normalizeEmail("  dana@company.com "))).toBe(true);
  });

  it("rejects bad input", () => {
    for (const value of ["", "dana", "dana@", "dana@company", "a b@c.d"]) {
      expect(isValidEmail(value)).toBe(false);
    }
    expect(normalizeEmail(null)).toBe("");
  });
});

describe("auth routing", () => {
  it("lets anyone open the login, signup and callback pages", () => {
    for (const path of [
      "/login",
      "/signup",
      "/auth/confirm",
      "/dev/x",
      "/api/inngest",
    ]) {
      expect(isPublicPath(path)).toBe(true);
    }
  });

  it("protects the app routes and onboarding", () => {
    for (const path of [
      "/",
      "/projects",
      "/tasks/1",
      "/onboarding",
      "/api/runs/1/stop",
    ]) {
      expect(isPublicPath(path)).toBe(false);
    }
    expect(isPublicPath("/loginx")).toBe(false);
  });

  it("sends new users to onboarding and members to the dashboard", () => {
    expect(postLoginPath(false)).toBe("/onboarding");
    expect(postLoginPath(true)).toBe("/");
  });
});

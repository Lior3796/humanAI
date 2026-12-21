"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { sendMagicLink, type MagicLinkState } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import {
  authErrorMessage,
  isAuthErrorKey,
  type AuthErrorKey,
} from "@/lib/auth/errors";

const initialState: MagicLinkState = { status: "idle" };

/**
 * The sign-in form of design/screens/01-auth.html, with magic link only:
 * the password field and "שכחתי סיסמה" are left out, and the Google / GitHub
 * buttons are shown but not wired yet.
 */
export function LoginForm({ linkError }: { linkError?: AuthErrorKey | null }) {
  const [state, action, pending] = useActionState(sendMagicLink, initialState);

  const fieldError =
    state.status === "error" && state.error === "invalid_email"
      ? authErrorMessage(state.error)
      : undefined;
  const formError =
    state.status === "error" && state.error !== "invalid_email"
      ? authErrorMessage(state.error)
      : state.status === "idle" && linkError
        ? authErrorMessage(linkError)
        : undefined;

  return (
    <form
      action={action}
      noValidate
      className="flex w-full max-w-100 flex-col gap-5"
    >
      <div>
        <h1 className="m-0 mb-1.5 text-h1">כניסה ל-HumanAI</h1>
        <p className="m-0 text-body text-muted">
          אין לך חשבון?{" "}
          <Link href="/signup" className="text-ink underline hover:text-muted">
            הרשמה
          </Link>
        </p>
      </div>

      <div className="flex flex-col gap-2.5">
        {/*
          Not wired yet: Google sign-in waits for the Google Cloud OAuth client,
          GitHub for its OAuth app. Until then the buttons are disabled.
        */}
        <Button size="lg" disabled title="בקרוב">
          המשך עם Google
        </Button>
        <Button size="lg" disabled title="בקרוב">
          המשך עם GitHub
        </Button>
      </div>

      <div className="flex items-center gap-3 text-muted">
        <span className="h-px flex-1 bg-line" />
        <span className="text-label font-normal">או עם אימייל</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <Field
        id="email"
        name="email"
        type="email"
        label="אימייל"
        placeholder="name@company.com"
        dir="ltr"
        autoComplete="email"
        required
        defaultValue={state.status === "idle" ? undefined : state.email}
        key={state.status === "idle" ? "idle" : state.email}
        error={fieldError}
      />

      <Button type="submit" variant="ink" size="lg" disabled={pending}>
        {pending ? "שולח…" : "שלח קישור כניסה"}
      </Button>

      {formError ? (
        <p role="alert" className="m-0 text-small text-danger">
          {formError}
        </p>
      ) : null}
      {state.status === "sent" ? (
        <p role="status" className="m-0 text-small text-muted">
          שלחנו קישור כניסה ל-
          <span dir="ltr" className="text-ink">
            {state.email}
          </span>
          . פתח אותו מהמייל כדי להיכנס.
        </p>
      ) : null}
    </form>
  );
}

/** Reads `?error=` that /auth/confirm adds when a link fails. */
export function LoginFormFromUrl() {
  const error = useSearchParams().get("error");
  return <LoginForm linkError={isAuthErrorKey(error) ? error : null} />;
}

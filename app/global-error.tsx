"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import "./globals.css";

/** Replaces the root layout when it fails to render, and reports the error. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="he" dir="rtl">
      <body className="flex min-h-screen flex-col items-center justify-center gap-4">
        <h1 className="text-h1">משהו השתבש</h1>
        <p className="text-body text-muted">הדף לא נטען. אפשר לנסות שוב.</p>
        <Button variant="ink" onClick={reset}>
          ניסיון נוסף
        </Button>
      </body>
    </html>
  );
}

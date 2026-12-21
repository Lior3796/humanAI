import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPanel } from "@/components/auth/auth-panel";
import { LoginForm, LoginFormFromUrl } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "כניסה · HumanAI" };

/** Screen 01 (design/screens/01-auth.html): black panel + sign-in form. */
export default function LoginPage() {
  return (
    <div className="flex min-h-dvh flex-wrap">
      <AuthPanel />
      <section className="box-border flex grow basis-120 items-center justify-center px-8 py-14">
        {/* The ?error= of a failed link is only known at request time. */}
        <Suspense fallback={<LoginForm />}>
          <LoginFormFromUrl />
        </Suspense>
      </section>
    </div>
  );
}

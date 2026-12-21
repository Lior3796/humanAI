"use client";

import { Bot, Check, Plus } from "lucide-react";
import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import {
  createWorkspace,
  type OnboardingErrorKey,
  type OnboardingState,
} from "@/app/(auth)/onboarding/actions";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  INVITE_ROLES,
  isValidWorkspaceName,
  normalizeWorkspaceName,
  WORKSPACE_NAME_MAX,
  type InviteRole,
} from "@/lib/onboarding/invites";
import { cn } from "@/lib/utils";

const ERROR_MESSAGES: Record<OnboardingErrorKey, string> = {
  name_required: "השם חסר. הוסף שם כדי להמשיך.",
  invalid_email: "כתובת אימייל לא תקינה. תקן אותה או רוקן את השורה.",
  unknown: "לא הצלחנו ליצור את ה-workspace. נסה שוב.",
};

const STEPS = ["Workspace", "הזמנת חברים", "פרויקט ראשון"] as const;
const MAX_ROWS = 20;

type Row = { id: number; email: string; role: InviteRole };

const initialRows: Row[] = [
  { id: 0, email: "", role: "member" },
  { id: 1, email: "", role: "member" },
  { id: 2, email: "", role: "member" },
];

const initialState: OnboardingState = { status: "idle" };

/** The 1-2-3 stepper and its progress bar. `current` is 0-based. */
function Stepper({ current }: { current: number }) {
  return (
    <>
      <ol className="m-0 flex list-none flex-wrap gap-4 p-0">
        {STEPS.map((label, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li
              key={label}
              aria-current={active ? "step" : undefined}
              className="flex flex-1 items-center gap-2"
            >
              <span
                className={cn(
                  "inline-flex size-7 flex-none items-center justify-center rounded-pill text-label font-bold",
                  done && "bg-ink text-ground",
                  active && "bg-signal text-on-signal",
                  !done && !active && "bg-surface text-ink",
                )}
              >
                {done ? (
                  <Check aria-label="הושלם" size={14} strokeWidth={2.5} />
                ) : (
                  index + 1
                )}
              </span>
              <span
                className={cn(
                  "text-body",
                  active ? "font-bold" : "font-medium",
                )}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ol>
      <div
        role="progressbar"
        aria-label="התקדמות"
        aria-valuemin={0}
        aria-valuemax={STEPS.length - 1}
        aria-valuenow={current}
        className="h-1 rounded-pill bg-line"
      >
        <div
          className={cn(
            "h-1 rounded-pill bg-ink",
            current === 0 ? "w-0" : current === 1 ? "w-1/2" : "w-full",
          )}
        />
      </div>
    </>
  );
}

function Heading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h1 className="m-0 mb-1.5 text-h1">{title}</h1>
      <p className="m-0 text-body text-muted">{subtitle}</p>
    </div>
  );
}

/**
 * Screen 02 (design/screens/02-onboarding.html). Step 1 names the workspace,
 * step 2 is the designed "מי עובד איתך?" invite step. Finishing step 2 (or
 * "דלג") creates the workspace and goes to the dashboard; step 3, the first
 * project, is shown in the stepper but not built yet.
 */
export function OnboardingWizard() {
  const [step, setStep] = useState<0 | 1>(0);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState(false);
  const [rows, setRows] = useState<Row[]>(initialRows);
  const [state, action, pending] = useActionState(
    createWorkspace,
    initialState,
  );

  const invalidRows =
    state.status === "error" && state.error === "invalid_email"
      ? (state.invalidRows ?? [])
      : [];
  const serverNameError =
    state.status === "error" && state.error === "name_required";
  const formError =
    state.status === "error" && state.error !== "name_required"
      ? ERROR_MESSAGES[state.error]
      : undefined;

  function toInvites(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isValidWorkspaceName(normalizeWorkspaceName(name))) {
      setNameError(true);
      return;
    }
    setNameError(false);
    setStep(1);
  }

  // "דלג" is not a submit button, so Enter in an email field never skips.
  function skipInvites(event: MouseEvent<HTMLButtonElement>) {
    const form = event.currentTarget.form;
    if (!form) return;
    const data = new FormData(form);
    data.set("skip", "1");
    startTransition(() => action(data));
  }

  function updateRow(id: number, patch: Partial<Omit<Row, "id">>) {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  }

  function addRow() {
    setRows((current) =>
      current.length >= MAX_ROWS
        ? current
        : [
            ...current,
            {
              id: Math.max(...current.map((r) => r.id)) + 1,
              email: "",
              role: "member",
            },
          ],
    );
  }

  return (
    <div className="box-border flex min-h-dvh flex-col items-center gap-8 bg-surface px-6 py-10">
      <div className="w-full max-w-180">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex size-7 items-center justify-center rounded-sm bg-signal text-on-signal">
            <Bot aria-hidden size={18} strokeWidth={1.5} />
          </span>
          <span className="font-sans text-h2 font-extrabold">HumanAI</span>
        </div>
      </div>

      <Card className="box-border flex w-full max-w-180 flex-col gap-7 rounded-lg p-10">
        <Stepper current={step} />

        {step === 0 ? (
          <form onSubmit={toInvites} noValidate className="flex flex-col gap-7">
            <Heading
              title="איך קוראים לצוות שלך?"
              subtitle="זה יהיה שם ה-workspace. אפשר לשנות אותו אחר כך בהגדרות."
            />
            <Field
              id="workspace"
              label="שם ה-workspace"
              placeholder="SOLID"
              autoComplete="organization"
              autoFocus
              maxLength={WORKSPACE_NAME_MAX}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameError(false);
              }}
              error={
                nameError || serverNameError
                  ? ERROR_MESSAGES.name_required
                  : undefined
              }
            />
            <div className="flex justify-end">
              <Button type="submit" variant="ink">
                המשך להזמנת חברים
              </Button>
            </div>
          </form>
        ) : (
          <form action={action} noValidate className="flex flex-col gap-7">
            <input type="hidden" name="workspace" value={name} />
            <Heading
              title="מי עובד איתך?"
              subtitle="הזמן את הצוות. את הסוכנים תיצור אחר כך, מתוך כל משימה."
            />

            <div className="flex flex-col gap-2.5">
              {rows.map((row, index) => (
                <div key={row.id} className="flex flex-wrap gap-2.5">
                  <Input
                    name="email"
                    type="email"
                    aria-label="אימייל"
                    placeholder="name@company.com"
                    dir="ltr"
                    autoComplete="off"
                    className="w-auto grow basis-75"
                    value={row.email}
                    onChange={(e) =>
                      updateRow(row.id, { email: e.target.value })
                    }
                    aria-invalid={invalidRows.includes(index) || undefined}
                  />
                  <select
                    name="role"
                    aria-label="תפקיד"
                    value={row.role}
                    onChange={(e) =>
                      updateRow(row.id, { role: e.target.value as InviteRole })
                    }
                    className="box-border min-h-11 w-40 rounded-sm border border-line bg-surface-raised px-3 font-sans text-body text-ink focus-visible:border-ink focus-visible:outline-none"
                  >
                    {INVITE_ROLES.map((role) => (
                      <option key={role.value} value={role.value}>
                        {role.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
              <Button
                className="self-start border-dashed"
                onClick={addRow}
                disabled={rows.length >= MAX_ROWS}
              >
                <Plus aria-hidden strokeWidth={1.5} />
                עוד חבר
              </Button>
            </div>

            <div className="flex items-center gap-3 rounded-md bg-ink p-4 text-ground">
              <Avatar kind="agent" />
              <div className="text-body">
                סוכנים לא תופסים מקום בצוות. כל משימה יכולה לקבל סוכן משלה, עם
                תקציב ואישור שלך.
              </div>
            </div>

            {formError ? (
              <p role="alert" className="m-0 text-small text-danger">
                {formError}
              </p>
            ) : null}

            <div className="flex flex-wrap justify-between gap-3">
              <Button onClick={() => setStep(0)} disabled={pending}>
                חזרה
              </Button>
              <div className="flex gap-2.5">
                <Button onClick={skipInvites} disabled={pending}>
                  דלג
                </Button>
                <Button type="submit" variant="ink" disabled={pending}>
                  {pending ? "יוצר…" : "המשך לפרויקט ראשון"}
                </Button>
              </div>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { PageBody, PageHeader } from "@/components/app-shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { Role, RoleChange } from "@/db/settings";
import type { SettingsView as SettingsData } from "@/lib/settings/load";
import {
  ASSIGNABLE_ROLES,
  formatMonthly,
  formatRun,
  MODELS,
  ROLE_LABELS,
} from "@/lib/settings/format";
import {
  patchSettings,
  postInvitation,
  SettingsError,
  settingsQuery,
  settingsQueryKey,
  type SettingsForm,
} from "@/lib/settings/query";
import { cn } from "@/lib/utils";

const sectionTitle = "font-display text-body font-black";
const td = "border-b border-line p-3 text-start align-middle text-body";
const checkbox = "size-4 accent-ink disabled:cursor-not-allowed";

/** Screen 13: workspace settings, from design/screens/13-settings.html. */
export function SettingsView() {
  const { data, isPending, isError, refetch } = useQuery(settingsQuery);
  // Lives here so it survives the form's remount after a save.
  const [notice, setNotice] = useState<string | null>(null);

  if (isPending) return <SettingsSkeleton />;
  if (isError) {
    return (
      <>
        <PageHeader breadcrumb="הגדרות" title="הגדרות Workspace" />
        <PageBody>
          <Card role="alert" className="flex items-center gap-3 p-4">
            <span className="flex-1 text-body">
              לא הצלחנו לטעון את ההגדרות.
            </span>
            <Button onClick={() => refetch()}>נסה שוב</Button>
          </Card>
        </PageBody>
      </>
    );
  }
  // Remount the form when the stored settings change (after a save), but not
  // when only the invitations change, so unsaved edits stay.
  return (
    <Settings
      key={JSON.stringify([data.workspace, data.members, data.canEdit])}
      data={data}
      notice={notice}
      onNotice={setNotice}
    />
  );
}

export function SettingsSkeleton() {
  return (
    <>
      <PageHeader breadcrumb="הגדרות" title="הגדרות Workspace" />
      <PageBody>
        <div aria-busy="true" className="grid grid-cols-3 items-start gap-4">
          {Array.from({ length: 3 }, (_, i) => (
            <Card key={i} className="min-h-45" />
          ))}
        </div>
      </PageBody>
    </>
  );
}

const SAVE_ERRORS: Record<string, string> = {
  forbidden: "רק Owner או Admin יכולים לשנות הגדרות.",
  owner_locked: "אי אפשר לשנות את התפקיד של ה-Owner.",
};

export function Settings({
  data,
  notice,
  onNotice: setNotice,
}: {
  data: SettingsData;
  /** "נשמר" or a save error, shown next to the save button. */
  notice: string | null;
  onNotice: (notice: string | null) => void;
}) {
  const queryClient = useQueryClient();
  const editable = data.canEdit;
  const [form, setForm] = useState({
    monthlyBudgetUsd: formatMonthly(data.workspace.monthlyBudgetUsd),
    maxRunBudgetUsd: formatRun(data.workspace.maxRunBudgetUsd),
    maxAgentDepth: String(data.workspace.maxAgentDepth),
  });
  const [roles, setRoles] = useState<Record<string, Role>>(() =>
    Object.fromEntries(data.members.map((m) => [m.userId, m.role])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: patchSettings,
    onSuccess: (saved) => {
      queryClient.setQueryData(settingsQueryKey, saved);
      setNotice("נשמר");
    },
    onError: (err) => {
      if (err instanceof SettingsError && err.code === "invalid") {
        setErrors(err.fields);
        setNotice(null);
      } else {
        setNotice(
          SAVE_ERRORS[(err as SettingsError).code] ?? "לא הצלחנו לשמור.",
        );
      }
    },
  });

  function submit(event?: FormEvent) {
    event?.preventDefault();
    setErrors({});
    setNotice(null);
    const changes: RoleChange[] = data.members
      .filter((m) => m.role !== "owner" && roles[m.userId] !== m.role)
      .map((m) => ({
        userId: m.userId,
        role: roles[m.userId] as RoleChange["role"],
      }));
    const payload: SettingsForm = { ...form, roles: changes };
    save.mutate(payload);
  }

  return (
    <>
      <PageHeader
        breadcrumb={`${data.workspace.name} / הגדרות`}
        title="הגדרות Workspace"
        actions={
          <>
            {notice ? (
              <span role="status" className="text-small text-muted">
                {notice}
              </span>
            ) : null}
            <Button
              variant="ink"
              type="submit"
              form="settings-form"
              disabled={!editable || save.isPending}
            >
              שמירה
            </Button>
          </>
        }
      />
      <PageBody>
        <div
          role="tablist"
          aria-label="הגדרות"
          className="flex gap-1 border-b border-line"
        >
          <span
            role="tab"
            aria-selected="true"
            className="-mb-px border-b-2 border-ink px-3.5 py-2.5 text-body font-bold"
          >
            כללי
          </span>
          {["חיוב", "אינטגרציות"].map((tab) => (
            <span
              key={tab}
              role="tab"
              aria-selected="false"
              aria-disabled="true"
              title="בקרוב"
              className="px-3.5 py-2.5 text-body text-muted"
            >
              {tab}
            </span>
          ))}
        </div>

        <form
          id="settings-form"
          onSubmit={submit}
          noValidate
          className="grid grid-cols-3 items-start gap-4"
        >
          <Members
            data={data}
            roles={roles}
            onRole={(userId, role) =>
              setRoles((r) => ({ ...r, [userId]: role }))
            }
          />

          <Card role="region" aria-labelledby="models-title" className="p-4">
            <h2 id="models-title" className={cn(sectionTitle, "mb-1")}>
              מודלים מותרים
            </h2>
            <p className="mb-2 text-small text-muted">
              דרך OpenRouter. סוכנים יוכלו לבחור רק מאלה.
            </p>
            {MODELS.map((m) => (
              <label
                key={m.name}
                className="flex items-center gap-2.5 border-b border-line py-2.5 text-body"
              >
                {/* Every model is allowed until per-workspace model limits exist. */}
                <input
                  type="checkbox"
                  className={checkbox}
                  checked
                  disabled
                  readOnly
                />
                <span className="flex-1">{m.name}</span>
                <span className="font-mono text-label font-normal text-muted">
                  {m.vendor}
                </span>
              </label>
            ))}
          </Card>

          <Card
            role="region"
            aria-labelledby="budgets-title"
            className="flex flex-col gap-3.5 p-4"
          >
            <h2 id="budgets-title" className={sectionTitle}>
              תקציבים ומגבלות
            </h2>
            <Field
              id="mb"
              label="תקציב AI חודשי"
              dir="ltr"
              inputMode="decimal"
              value={form.monthlyBudgetUsd}
              disabled={!editable}
              error={errors.monthly}
              onChange={(e) =>
                setForm((f) => ({ ...f, monthlyBudgetUsd: e.target.value }))
              }
            />
            <Field
              id="rb"
              label="מקסימום לריצה"
              dir="ltr"
              inputMode="decimal"
              value={form.maxRunBudgetUsd}
              disabled={!editable}
              error={errors.run}
              onChange={(e) =>
                setForm((f) => ({ ...f, maxRunBudgetUsd: e.target.value }))
              }
            />
            <Field
              id="md"
              label="עומק סוכני משנה מקסימלי"
              inputMode="numeric"
              value={form.maxAgentDepth}
              disabled={!editable}
              error={errors.depth}
              onChange={(e) =>
                setForm((f) => ({ ...f, maxAgentDepth: e.target.value }))
              }
            />
            <Field
              id="ok"
              label="מפתח OpenRouter"
              dir="ltr"
              readOnly
              value={data.openRouterKey ?? "לא הוגדר"}
            />
            <label className="flex items-center gap-2 text-body text-muted">
              <input type="checkbox" className={checkbox} disabled />
              התראה ב-80% מהתקציב
            </label>
          </Card>
        </form>
      </PageBody>
    </>
  );
}

const INVITE_ERRORS: Record<string, string> = {
  invalid_email: "כתובת אימייל לא תקינה.",
  already_member: "האדם הזה כבר חבר ב-workspace.",
  forbidden: "רק Owner או Admin יכולים להזמין.",
};

function Members({
  data,
  roles,
  onRole,
}: {
  data: SettingsData;
  roles: Record<string, Role>;
  onRole: (userId: string, role: Role) => void;
}) {
  const [inviting, setInviting] = useState(false);
  const editable = data.canEdit;

  return (
    <Card role="region" aria-labelledby="members-title" className="p-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 id="members-title" className={sectionTitle}>
          חברים ותפקידים
        </h2>
        {editable ? (
          <Button
            className="min-h-8 [&_svg]:size-3.5"
            onClick={() => setInviting(true)}
            aria-expanded={inviting}
          >
            <Plus aria-hidden strokeWidth={1.5} />
            הזמנה
          </Button>
        ) : null}
      </div>
      {inviting ? <InviteRow onDone={() => setInviting(false)} /> : null}
      <table className="w-full border-collapse">
        <tbody>
          {data.members.map((m) => {
            const owner = m.role === "owner";
            return (
              <tr key={m.userId}>
                <td className={td}>
                  <span className="inline-flex items-center gap-2">
                    <Avatar name={m.displayName} />
                    {m.displayName}
                  </span>
                </td>
                <td className={td}>
                  <Select
                    aria-label={`תפקיד: ${m.displayName}`}
                    className="min-h-9 w-35"
                    value={roles[m.userId]}
                    disabled={!editable || owner}
                    onChange={(e) => onRole(m.userId, e.target.value as Role)}
                  >
                    {(owner ? (["owner"] as const) : ASSIGNABLE_ROLES).map(
                      (r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ),
                    )}
                  </Select>
                </td>
              </tr>
            );
          })}
          {data.invitations.map((i) => (
            <tr key={i.email}>
              <td className={td}>
                <span className="inline-flex items-center gap-2 text-muted">
                  <Avatar
                    name={i.email}
                    tone="light"
                    className="border border-line"
                  />
                  <span dir="ltr">{i.email}</span>
                </span>
              </td>
              <td className={td}>
                <span className="inline-flex items-center gap-2 text-small">
                  {ROLE_LABELS[i.role]}
                  <Badge>הוזמן</Badge>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/** Email + role + send, under the members card header. */
function InviteRow({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<RoleChange["role"]>("member");
  const [error, setError] = useState<string | null>(null);

  const invite = useMutation({
    mutationFn: postInvitation,
    onSuccess: ({ invitation }) => {
      queryClient.setQueryData<SettingsData>(settingsQueryKey, (old) =>
        old
          ? {
              ...old,
              invitations: [
                ...old.invitations.filter((i) => i.email !== invitation.email),
                invitation,
              ],
            }
          : old,
      );
      onDone();
    },
    onError: (err) =>
      setError(
        INVITE_ERRORS[(err as SettingsError).code] ?? "לא הצלחנו להזמין.",
      ),
  });

  function send() {
    setError(null);
    invite.mutate({ email, role });
  }

  return (
    <div
      role="group"
      aria-label="הזמנת חבר"
      className="mb-2 flex flex-col gap-2 border-b border-line pb-3"
    >
      <div className="flex gap-2">
        <Input
          type="email"
          aria-label="אימייל להזמנה"
          placeholder="name@company.com"
          dir="ltr"
          autoFocus
          className="min-h-9 flex-1"
          value={email}
          aria-invalid={error ? true : undefined}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              send();
            }
            if (e.key === "Escape") onDone();
          }}
        />
        <Select
          aria-label="תפקיד להזמנה"
          className="min-h-9 w-30"
          value={role}
          onChange={(e) => setRole(e.target.value as RoleChange["role"])}
        >
          {ASSIGNABLE_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </Select>
      </div>
      {error ? (
        <p role="alert" className="text-label text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button
          variant="ink"
          className="min-h-8"
          disabled={invite.isPending}
          onClick={send}
        >
          שלח הזמנה
        </Button>
        <Button className="min-h-8" onClick={onDone}>
          ביטול
        </Button>
      </div>
    </div>
  );
}

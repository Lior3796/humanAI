"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { PageBody, PageHeader } from "@/components/app-shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { ProfileData } from "@/db/profile";
import type { SidebarData } from "@/db/sidebar";
import {
  DISPLAY_NAME_MAX,
  isValidDisplayName,
  NOTIFICATION_EVENTS,
  normalizeDisplayName,
  ROLE_LABELS,
  type Channels,
  type Language,
  type NotificationEvent,
  type Notifications,
  type Theme,
} from "@/lib/profile/prefs";
import { profileQuery, profileQueryKey, putProfile } from "@/lib/profile/query";
import { applyTheme } from "@/lib/profile/theme";
import { sidebarQueryKey } from "@/lib/sidebar/query";

const FORM_ID = "profile-form";
const th =
  "border-b border-line bg-surface px-3 py-2.5 text-start text-label text-muted";
const td = "border-b border-line p-3 text-start align-middle text-body";

/** Screen 14: profile and notifications, from design/screens/14-profile.html. */
export function ProfileView() {
  const { data, isPending, isError, refetch } = useQuery(profileQuery);

  if (isPending) return <ProfileSkeleton />;
  if (isError) {
    return (
      <>
        <PageHeader breadcrumb="פרופיל" title="פרופיל והתראות" />
        <PageBody>
          <Card role="alert" className="flex items-center gap-3 p-4">
            <span className="flex-1 text-body">
              לא הצלחנו לטעון את הפרופיל.
            </span>
            <Button onClick={() => refetch()}>נסה שוב</Button>
          </Card>
        </PageBody>
      </>
    );
  }
  return <Profile data={data} />;
}

/** The top bar and empty cards, while the data loads. */
export function ProfileSkeleton() {
  return (
    <>
      <PageHeader breadcrumb="פרופיל" title="פרופיל והתראות" />
      <PageBody>
        <div aria-busy="true" className="flex flex-wrap items-start gap-4">
          <Card className="min-h-80 grow basis-90" />
          <Card className="min-h-80 grow-2 basis-130" />
        </div>
      </PageBody>
    </>
  );
}

const SAVE_ERRORS: Record<string, string> = {
  invalid: "צריך שם מלא.",
};

export function Profile({ data }: { data: ProfileData }) {
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState(data.user.displayName);
  const [language, setLanguage] = useState<Language>(data.preferences.language);
  const [theme, setTheme] = useState<Theme>(data.preferences.theme);
  const [notifications, setNotifications] = useState<Notifications>(
    data.preferences.notifications,
  );
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // The saved theme wins over whatever this browser last used.
  useEffect(() => {
    applyTheme(data.preferences.theme);
  }, [data.preferences.theme]);

  const mutation = useMutation({
    mutationFn: putProfile,
    onSuccess: (next) => {
      applyTheme(next.preferences.theme);
      queryClient.setQueryData(profileQueryKey, next);
      queryClient.setQueryData<SidebarData>(
        sidebarQueryKey,
        (old) => old && { ...old, userName: next.user.displayName },
      );
    },
    onError: (err) => {
      setError(SAVE_ERRORS[err.message] ?? "לא הצלחנו לשמור. נסה שוב.");
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = normalizeDisplayName(displayName);
    if (!isValidDisplayName(name)) {
      setError(SAVE_ERRORS.invalid!);
      return;
    }
    setError(null);
    setSaved(true);
    mutation.mutate({ displayName: name, theme, language, notifications });
  }

  function toggle(event: NotificationEvent, channel: keyof Channels) {
    setSaved(false);
    setNotifications((prev) => ({
      ...prev,
      [event]: { ...prev[event], [channel]: !prev[event][channel] },
    }));
  }

  const role = ROLE_LABELS[data.user.role] ?? data.user.role;

  return (
    <>
      <PageHeader
        breadcrumb={`${data.user.workspaceName} / ${data.user.displayName}`}
        title="פרופיל והתראות"
        actions={
          <>
            <span role="status" className="text-small text-muted empty:hidden">
              {mutation.isPending
                ? "שומר…"
                : saved && mutation.isSuccess
                  ? "נשמר"
                  : ""}
            </span>
            <Button
              type="submit"
              form={FORM_ID}
              variant="ink"
              disabled={mutation.isPending}
            >
              שמירה
            </Button>
          </>
        }
      />
      <PageBody>
        <form
          id={FORM_ID}
          aria-label="פרופיל והתראות"
          onSubmit={submit}
          onChange={() => setSaved(false)}
          className="flex flex-wrap items-start gap-4"
        >
          <Card
            role="region"
            aria-label="פרטים אישיים"
            className="flex min-w-0 grow basis-90 flex-col gap-4 p-5"
          >
            <div className="flex items-center gap-3.5">
              <Avatar
                name={data.user.displayName}
                className="size-14 text-h2"
              />
              <div>
                <div className="text-h2 font-bold">{data.user.displayName}</div>
                <div className="text-small text-muted">
                  {role} · {data.user.workspaceName}
                </div>
              </div>
            </div>
            <Field
              id="profile-name"
              name="displayName"
              label="שם מלא"
              value={displayName}
              maxLength={DISPLAY_NAME_MAX}
              autoComplete="name"
              error={error}
              onChange={(e) => setDisplayName(e.target.value)}
            />
            <Field
              id="profile-email"
              label="אימייל"
              type="email"
              dir="ltr"
              value={data.user.email}
              placeholder="name@company.com"
              readOnly
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="profile-language">שפה</Label>
                <Select
                  id="profile-language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as Language)}
                >
                  <option value="he">עברית (RTL)</option>
                  <option value="en">English</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="profile-theme">ערכת נושא</Label>
                <Select
                  id="profile-theme"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as Theme)}
                >
                  <option value="light">בהירה</option>
                  <option value="dark">כהה</option>
                </Select>
              </div>
            </div>
          </Card>

          <Card
            role="region"
            aria-labelledby="notifications-title"
            className="min-w-0 grow-2 basis-130 p-5"
          >
            <h2
              id="notifications-title"
              className="mb-1 font-display text-body font-black"
            >
              התראות
            </h2>
            <p className="mb-3 text-small text-muted">מתי להודיע לך, ואיפה.</p>
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>אירוע</th>
                  <th className={`${th} w-30`}>באפליקציה</th>
                  <th className={`${th} w-30`}>במייל</th>
                </tr>
              </thead>
              <tbody>
                {NOTIFICATION_EVENTS.map((ev) => (
                  <tr key={ev.id}>
                    <td className={td}>{ev.label}</td>
                    {(["app", "email"] as const).map((channel) => (
                      <td key={channel} className={td}>
                        <input
                          type="checkbox"
                          aria-label={`${ev.label}: ${channel === "app" ? "באפליקציה" : "במייל"}`}
                          checked={notifications[ev.id][channel]}
                          onChange={() => toggle(ev.id, channel)}
                          className="size-4 cursor-pointer accent-ink"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </form>
      </PageBody>
    </>
  );
}

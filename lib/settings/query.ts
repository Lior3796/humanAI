import { queryOptions } from "@tanstack/react-query";
import type { RoleChange, SettingsInvitation } from "@/db/settings";
import type { SettingsView } from "./load";

export const settingsQueryKey = ["settings"] as const;

async function fetchSettings(): Promise<SettingsView> {
  const res = await fetch("/api/settings", { cache: "no-store" });
  if (!res.ok) throw new Error(`Settings request failed: ${res.status}`);
  return (await res.json()) as SettingsView;
}

/** Shared by the server prefetch and the client view. */
export const settingsQuery = queryOptions({
  queryKey: settingsQueryKey,
  queryFn: fetchSettings,
  staleTime: 30_000,
});

/** A failed save: `code` from the server, and field errors for "invalid". */
export class SettingsError extends Error {
  constructor(
    public code: string,
    public fields: Record<string, string> = {},
  ) {
    super(code);
  }
}

export type SettingsForm = {
  monthlyBudgetUsd: string;
  maxRunBudgetUsd: string;
  maxAgentDepth: string;
  roles: RoleChange[];
};

/** PATCH /api/settings. */
export async function patchSettings(form: SettingsForm): Promise<SettingsView> {
  const res = await fetch("/api/settings", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(form),
  });
  const body = (await res.json().catch(() => ({}))) as SettingsView & {
    error?: string;
    errors?: Record<string, string>;
  };
  if (!res.ok) throw new SettingsError(body.error ?? "unknown", body.errors);
  return body;
}

/** POST /api/settings/invitations. */
export async function postInvitation(input: {
  email: string;
  role: RoleChange["role"];
}): Promise<{ invitation: SettingsInvitation; emailed: boolean }> {
  const res = await fetch("/api/settings/invitations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = (await res.json().catch(() => ({}))) as {
    invitation?: SettingsInvitation;
    emailed?: boolean;
    error?: string;
  };
  if (!res.ok || !body.invitation) {
    throw new SettingsError(body.error ?? "unknown");
  }
  return { invitation: body.invitation, emailed: body.emailed ?? false };
}

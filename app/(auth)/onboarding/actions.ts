"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import {
  isValidWorkspaceName,
  normalizeWorkspaceName,
  ownerDisplayName,
  parseInvites,
  workspaceSlug,
} from "@/lib/onboarding/invites";
import { sendInviteEmails } from "@/lib/onboarding/send-invites";
import { siteOrigin } from "@/lib/site-origin";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type OnboardingErrorKey = "name_required" | "invalid_email" | "unknown";

export type OnboardingState =
  | { status: "idle" }
  | { status: "error"; error: OnboardingErrorKey; invalidRows?: number[] };

const UNIQUE_VIOLATION = "23505";

/**
 * Creates the workspace (the user becomes its owner), saves the invitations,
 * emails the invitees and sends the user to the dashboard.
 * "דלג" submits with `skip=1`: the workspace is created without invitations.
 */
export async function createWorkspace(
  _prev: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const name = normalizeWorkspaceName(formData.get("workspace"));
  if (!isValidWorkspaceName(name)) {
    return { status: "error", error: "name_required" };
  }

  if (!getSupabaseEnv()) {
    console.error("createWorkspace: Supabase is not configured (.env.example)");
    return { status: "error", error: "unknown" };
  }

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) redirect("/login");

  const skip = formData.get("skip") === "1";
  const { invites, invalidRows } = skip
    ? { invites: [], invalidRows: [] }
    : parseInvites(
        formData.getAll("email"),
        formData.getAll("role"),
        user.email,
      );
  if (invalidRows.length > 0) {
    return { status: "error", error: "invalid_email", invalidRows };
  }

  let created = false;
  // A slug clash is unlikely (random suffix); retry once with a new one.
  for (let attempt = 0; attempt < 2 && !created; attempt++) {
    const { error } = await supabase.rpc("create_workspace", {
      ws_name: name,
      ws_slug: workspaceSlug(name, randomBytes(3).toString("hex")),
      owner_name: ownerDisplayName(user.email, user.user_metadata),
      invites,
    });
    if (!error) {
      created = true;
    } else if (error.code !== UNIQUE_VIOLATION) {
      console.error("createWorkspace:", error.message);
      return { status: "error", error: "unknown" };
    }
  }
  if (!created) return { status: "error", error: "unknown" };

  if (invites.length > 0) {
    await sendInviteEmails(
      invites.map((i) => i.email),
      await siteOrigin(),
    );
  }

  redirect("/");
}

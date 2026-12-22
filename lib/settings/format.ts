import type { Role, RoleChange, SettingsInput } from "@/db/settings";

/** Labels of the role select, as on screens 02 and 13. */
export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
  viewer: "Viewer",
};

/** Roles that can be given from the settings screen (not owner). */
export const ASSIGNABLE_ROLES = ["admin", "member", "viewer"] as const;

export function isAssignableRole(value: unknown): value is RoleChange["role"] {
  return (ASSIGNABLE_ROLES as readonly unknown[]).includes(value);
}

/** Models agents can use through OpenRouter (screen 13), with the vendor. */
export const MODELS = [
  { name: "Claude Sonnet", vendor: "anthropic" },
  { name: "Claude Haiku", vendor: "anthropic" },
  { name: "GPT", vendor: "openai" },
  { name: "Gemini", vendor: "google" },
  { name: "Llama", vendor: "meta" },
] as const;

export const LIMITS = {
  monthlyMax: 100_000,
  runMax: 1_000,
  depthMin: 1,
  depthMax: 10,
} as const;

/** "$500" for whole dollars, else "$5.25"; the monthly field style. */
export function formatMonthly(usd: number): string {
  return Number.isInteger(usd) ? `$${usd}` : `$${usd.toFixed(2)}`;
}

/** "$5.00": the per-run field always shows cents. */
export function formatRun(usd: number): string {
  return `$${usd.toFixed(2)}`;
}

/** Reads "$1,200.50", "1200.5" or 1200.5 as dollars; NaN when it is not a number. */
export function parseUsd(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return Number.NaN;
  const cleaned = value.trim().replace(/^\$/, "").replaceAll(",", "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return Number.NaN;
  return Number(cleaned);
}

export type SettingsField = "monthly" | "run" | "depth" | "roles";

export type ParsedSettings =
  | { ok: true; input: SettingsInput }
  | { ok: false; errors: Partial<Record<SettingsField, string>> };

/** Validates the screen's form (or a PATCH body) into a SettingsInput. */
export function parseSettings(body: {
  monthlyBudgetUsd?: unknown;
  maxRunBudgetUsd?: unknown;
  maxAgentDepth?: unknown;
  roles?: unknown;
}): ParsedSettings {
  const errors: Partial<Record<SettingsField, string>> = {};
  const monthly = parseUsd(body.monthlyBudgetUsd);
  const run = parseUsd(body.maxRunBudgetUsd);
  const depthRaw =
    typeof body.maxAgentDepth === "string"
      ? body.maxAgentDepth.trim()
      : body.maxAgentDepth;
  const depth =
    typeof depthRaw === "number"
      ? depthRaw
      : typeof depthRaw === "string" && /^\d+$/.test(depthRaw)
        ? Number(depthRaw)
        : Number.NaN;

  if (!(monthly >= 0 && monthly <= LIMITS.monthlyMax)) {
    errors.monthly = `סכום בין $0 ל-$${LIMITS.monthlyMax.toLocaleString("en-US")}.`;
  }
  if (!(run > 0 && run <= LIMITS.runMax)) {
    errors.run = `סכום גדול מ-$0 ועד $${LIMITS.runMax}.`;
  } else if (!errors.monthly && run > monthly) {
    errors.run = "לא יותר מהתקציב החודשי.";
  }
  if (
    !Number.isInteger(depth) ||
    depth < LIMITS.depthMin ||
    depth > LIMITS.depthMax
  ) {
    errors.depth = `מספר שלם בין ${LIMITS.depthMin} ל-${LIMITS.depthMax}.`;
  }

  const roles: RoleChange[] = [];
  if (body.roles !== undefined) {
    if (!Array.isArray(body.roles)) {
      errors.roles = "invalid";
    } else {
      for (const r of body.roles as { userId?: unknown; role?: unknown }[]) {
        if (typeof r?.userId !== "string" || !isAssignableRole(r.role)) {
          errors.roles = "invalid";
          break;
        }
        roles.push({ userId: r.userId, role: r.role });
      }
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    input: {
      monthlyBudgetUsd: monthly,
      maxRunBudgetUsd: run,
      maxAgentDepth: depth,
      roles,
    },
  };
}

/** "sk-or-••••••••4f2a": never more than the last four characters. */
export function maskKey(key: string | undefined): string | null {
  const k = key?.trim();
  if (!k) return null;
  const prefix = k.startsWith("sk-or-") ? "sk-or-" : "";
  return `${prefix}••••••••${k.slice(-4)}`;
}

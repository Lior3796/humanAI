/**
 * HumanAI database schema (Drizzle, Postgres on Supabase).
 *
 * Every table carries `workspace_id`, and every table has row level security
 * scoped by workspace membership. The policies call SQL helper functions in
 * the `private` schema (see the `*_rls_helpers.sql` migration):
 *
 * - `private.is_workspace_member(ws)`  any role, used for reads
 * - `private.can_write(ws)`            owner, admin or member (not viewer)
 * - `private.is_workspace_admin(ws)`   owner or admin
 *
 * Child rows point at their parent with a composite foreign key
 * `(parent_id, workspace_id)`, so a row can never reference a row in another
 * workspace.
 *
 * Change this file, then run `pnpm db:generate` to write a new migration into
 * `supabase/migrations/`.
 */
import { relations, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUid, authUsers } from "drizzle-orm/supabase";

// ---------------------------------------------------------------------------
// Enums (values taken from the design screens)
// ---------------------------------------------------------------------------

/** Screen 13: Owner, Admin, Member, Viewer. */
export const memberRole = pgEnum("member_role", [
  "owner",
  "admin",
  "member",
  "viewer",
]);

/** Board columns on screen 05: לביצוע, בעבודה, ממתין לאישור, הושלם. */
export const taskStatus = pgEnum("task_status", [
  "todo",
  "in_progress",
  "awaiting_approval",
  "done",
]);

/** Screen 06: נמוכה, בינונית, גבוהה. */
export const taskPriority = pgEnum("task_priority", ["low", "medium", "high"]);

/** Screen 08 templates: מחקר, כתיבת תוכן, קוד, פירוק משימה, ריק. */
export const agentTemplate = pgEnum("agent_template", [
  "research",
  "content",
  "code",
  "decompose",
  "blank",
]);

/** Screen 08 approval policy. */
export const approvalPolicy = pgEnum("approval_policy", [
  "autonomous",
  "before_finish",
  "sensitive_actions",
]);

/** Screens 05, 10, 12: מחכה להתחלה, רץ, ממתין לאישור, הושלם (+ stopped/failed). */
export const agentStatus = pgEnum("agent_status", [
  "idle",
  "running",
  "awaiting_approval",
  "done",
  "stopped",
  "failed",
]);

export const runStatus = pgEnum("run_status", [
  "queued",
  "running",
  "awaiting_approval",
  "succeeded",
  "failed",
  "stopped",
]);

/** What started a run (issue #13): a person, a task change, or a parent agent. */
export const runTrigger = pgEnum("run_trigger", [
  "manual",
  "assigned",
  "status_changed",
  "spawned",
]);

/** Screen 09 log: thought, tool, result. */
export const runStepKind = pgEnum("run_step_kind", [
  "thought",
  "tool",
  "result",
]);

/** Screen 11: close a task, spawn sub-agents, external tool (PR on GitHub). */
export const approvalKind = pgEnum("approval_kind", [
  "complete_task",
  "spawn_subagents",
  "external_action",
  "sensitive_action",
]);

/** Screen 11 tabs: ממתינים, אושרו, נדחו. */
export const approvalStatus = pgEnum("approval_status", [
  "pending",
  "approved",
  "rejected",
]);

// ---------------------------------------------------------------------------
// RLS helpers
// ---------------------------------------------------------------------------

const isMember = (ws: AnyPgColumn) => sql`private.is_workspace_member(${ws})`;
const canWrite = (ws: AnyPgColumn) => sql`private.can_write(${ws})`;
const isAdmin = (ws: AnyPgColumn) => sql`private.is_workspace_admin(${ws})`;

/** Read for any member; insert, update and delete for owner, admin, member. */
function workspacePolicies(name: string, ws: AnyPgColumn) {
  return [
    pgPolicy(`${name}: members read`, {
      for: "select",
      to: authenticatedRole,
      using: isMember(ws),
    }),
    pgPolicy(`${name}: editors insert`, {
      for: "insert",
      to: authenticatedRole,
      withCheck: canWrite(ws),
    }),
    pgPolicy(`${name}: editors update`, {
      for: "update",
      to: authenticatedRole,
      using: canWrite(ws),
      withCheck: canWrite(ws),
    }),
    pgPolicy(`${name}: editors delete`, {
      for: "delete",
      to: authenticatedRole,
      using: canWrite(ws),
    }),
  ];
}

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const usd = (name: string) => numeric(name, { precision: 10, scale: 4 });

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

export const workspaces = pgTable(
  "workspaces",
  {
    id: id(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    /** Screen 13: monthly AI budget, max per run, max sub-agent depth. */
    monthlyBudgetUsd: usd("monthly_budget_usd").notNull().default("500"),
    maxRunBudgetUsd: usd("max_run_budget_usd").notNull().default("3"),
    maxAgentDepth: integer("max_agent_depth").notNull().default(3),
    createdBy: uuid("created_by")
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    pgPolicy("workspaces: members read", {
      for: "select",
      to: authenticatedRole,
      // The creator can read it before the first member row exists.
      using: sql`${isMember(t.id)} or ${t.createdBy} = ${authUid}`,
    }),
    pgPolicy("workspaces: users create their own", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`${t.createdBy} = ${authUid}`,
    }),
    pgPolicy("workspaces: admins update", {
      for: "update",
      to: authenticatedRole,
      using: isAdmin(t.id),
      withCheck: isAdmin(t.id),
    }),
    pgPolicy("workspaces: owners delete", {
      for: "delete",
      to: authenticatedRole,
      using: sql`private.is_workspace_owner(${t.id})`,
    }),
  ],
);

/**
 * Contract used by auth/onboarding: a signed-in user can always select their
 * own rows (`user_id = auth.uid()`). No row means "new user, go to onboarding".
 */
export const members = pgTable(
  "members",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull().default("member"),
    displayName: text("display_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("members_workspace_user_key").on(t.workspaceId, t.userId),
    index("members_user_id_idx").on(t.userId),
    pgPolicy("members: read own rows and co-members", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.userId} = ${authUid} or ${isMember(t.workspaceId)}`,
    }),
    pgPolicy("members: admins add, creator adds first owner", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`${isAdmin(t.workspaceId)} or (${t.userId} = ${authUid} and ${t.role} = 'owner' and private.can_bootstrap_workspace(${t.workspaceId}))`,
    }),
    pgPolicy("members: admins update", {
      for: "update",
      to: authenticatedRole,
      using: isAdmin(t.workspaceId),
      withCheck: isAdmin(t.workspaceId),
    }),
    pgPolicy("members: admins remove, users leave", {
      for: "delete",
      to: authenticatedRole,
      using: sql`${isAdmin(t.workspaceId)} or ${t.userId} = ${authUid}`,
    }),
  ],
);

/**
 * Screen 02: people invited by email who may not have an account yet.
 * `public.accept_invitations()` (migration `*_accept_invitations.sql`) turns
 * the signed-in user's open invitations into `members` rows.
 */
export const invitations = pgTable(
  "invitations",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Stored lower case. */
    email: text("email").notNull(),
    role: memberRole("role").notNull().default("member"),
    invitedBy: uuid("invited_by")
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "set null" }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("invitations_workspace_email_key").on(t.workspaceId, t.email),
    index("invitations_email_idx").on(t.email),
    check("invitations_role_not_owner", sql`${t.role} <> 'owner'`),
    check("invitations_email_lower", sql`${t.email} = lower(${t.email})`),
    pgPolicy("invitations: members read", {
      for: "select",
      to: authenticatedRole,
      using: isMember(t.workspaceId),
    }),
    pgPolicy("invitations: admins insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: isAdmin(t.workspaceId),
    }),
    pgPolicy("invitations: admins update", {
      for: "update",
      to: authenticatedRole,
      using: isAdmin(t.workspaceId),
      withCheck: isAdmin(t.workspaceId),
    }),
    pgPolicy("invitations: admins delete", {
      for: "delete",
      to: authenticatedRole,
      using: isAdmin(t.workspaceId),
    }),
  ],
);

export const projects = pgTable(
  "projects",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("projects_id_workspace_key").on(t.id, t.workspaceId),
    index("projects_workspace_id_idx").on(t.workspaceId),
    ...workspacePolicies("projects", t.workspaceId),
  ],
);

export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    /** Sub-tasks (screen 07 "תתי משימות"). Top-level tasks have none. */
    parentTaskId: uuid("parent_task_id"),
    /** The "#142" shown on cards; unique per workspace. */
    number: integer("number").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    status: taskStatus("status").notNull().default("todo"),
    priority: taskPriority("priority").notNull().default("medium"),
    /** A task is done by a person or by an AI agent, never both. */
    assigneeUserId: uuid("assignee_user_id").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    assigneeAgentId: uuid("assignee_agent_id").references(
      (): AnyPgColumn => agents.id,
      { onDelete: "set null" },
    ),
    dueDate: date("due_date"),
    /** Order inside a board column. */
    position: integer("position").notNull().default(0),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("tasks_id_workspace_key").on(t.id, t.workspaceId),
    unique("tasks_workspace_number_key").on(t.workspaceId, t.number),
    foreignKey({
      name: "tasks_project_fk",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "tasks_parent_task_fk",
      columns: [t.parentTaskId, t.workspaceId],
      foreignColumns: [t.id, t.workspaceId],
    }).onDelete("cascade"),
    check(
      "tasks_single_assignee",
      sql`${t.assigneeUserId} is null or ${t.assigneeAgentId} is null`,
    ),
    index("tasks_project_status_idx").on(t.projectId, t.status, t.position),
    index("tasks_parent_task_id_idx").on(t.parentTaskId),
    ...workspacePolicies("tasks", t.workspaceId),
  ],
);

export const agents = pgTable(
  "agents",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** The task the agent works on. */
    taskId: uuid("task_id").notNull(),
    /** Sub-agents point at the agent that spawned them (screen 10). */
    parentAgentId: uuid("parent_agent_id"),
    name: text("name").notNull(),
    template: agentTemplate("template").notNull().default("blank"),
    /** OpenRouter model label, e.g. "Claude Sonnet". */
    model: text("model").notNull(),
    instructions: text("instructions"),
    tools: text("tools")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    approvalPolicy: approvalPolicy("approval_policy")
      .notNull()
      .default("before_finish"),
    budgetUsd: usd("budget_usd").notNull().default("3"),
    /** 0 for a main agent, parent depth + 1 for a sub-agent. */
    depth: integer("depth").notNull().default(0),
    maxDepth: integer("max_depth").notNull().default(3),
    status: agentStatus("status").notNull().default("idle"),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("agents_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "agents_task_fk",
      columns: [t.taskId, t.workspaceId],
      foreignColumns: [tasks.id, tasks.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "agents_parent_agent_fk",
      columns: [t.parentAgentId, t.workspaceId],
      foreignColumns: [t.id, t.workspaceId],
    }).onDelete("cascade"),
    check(
      "agents_depth_within_max",
      sql`${t.depth} between 0 and ${t.maxDepth}`,
    ),
    index("agents_task_id_idx").on(t.taskId),
    index("agents_parent_agent_id_idx").on(t.parentAgentId),
    ...workspacePolicies("agents", t.workspaceId),
  ],
);

export const agentRuns = pgTable(
  "agent_runs",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Task 1:N AgentRun. Sub-agent runs count toward the root task. */
    taskId: uuid("task_id").notNull(),
    agentId: uuid("agent_id").notNull(),
    /** A sub-agent's run points at the run that spawned it. */
    parentRunId: uuid("parent_run_id"),
    /** "ריצה #3": counts per agent. */
    runNumber: integer("run_number").notNull(),
    status: runStatus("status").notNull().default("queued"),
    costUsd: usd("cost_usd").notNull().default("0"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    budgetUsd: usd("budget_usd").notNull().default("3"),
    trigger: runTrigger("trigger").notNull().default("manual"),
    /** The model conversation so far (AI SDK ModelMessage[]), so a paused run can resume. */
    messages: jsonb("messages"),
    /** Why the run failed or stopped, e.g. "budget_exhausted". */
    error: text("error"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("agent_runs_id_workspace_key").on(t.id, t.workspaceId),
    unique("agent_runs_agent_number_key").on(t.agentId, t.runNumber),
    foreignKey({
      name: "agent_runs_task_fk",
      columns: [t.taskId, t.workspaceId],
      foreignColumns: [tasks.id, tasks.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "agent_runs_agent_fk",
      columns: [t.agentId, t.workspaceId],
      foreignColumns: [agents.id, agents.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "agent_runs_parent_run_fk",
      columns: [t.parentRunId, t.workspaceId],
      foreignColumns: [t.id, t.workspaceId],
    }).onDelete("cascade"),
    index("agent_runs_task_id_idx").on(t.taskId),
    index("agent_runs_agent_id_idx").on(t.agentId),
    ...workspacePolicies("agent_runs", t.workspaceId),
  ],
);

export const runSteps = pgTable(
  "run_steps",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    runId: uuid("run_id").notNull(),
    /** Order inside the run log. */
    seq: integer("seq").notNull(),
    kind: runStepKind("kind").notNull(),
    /** For `tool` steps, e.g. "spawn_agent". */
    toolName: text("tool_name"),
    content: text("content").notNull(),
    data: jsonb("data"),
    costUsd: usd("cost_usd").notNull().default("0"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("run_steps_run_seq_key").on(t.runId, t.seq),
    foreignKey({
      name: "run_steps_run_fk",
      columns: [t.runId, t.workspaceId],
      foreignColumns: [agentRuns.id, agentRuns.workspaceId],
    }).onDelete("cascade"),
    ...workspacePolicies("run_steps", t.workspaceId),
  ],
);

export const approvals = pgTable(
  "approvals",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").notNull(),
    agentId: uuid("agent_id").notNull(),
    runId: uuid("run_id"),
    kind: approvalKind("kind").notNull(),
    status: approvalStatus("status").notNull().default("pending"),
    /** What the agent asks for, e.g. "מבקש לסמן את המשימה כהושלמה". */
    summary: text("summary").notNull(),
    /** Extra line, e.g. "landing-page.md · 1,240 מילים". */
    details: text("details"),
    costUsd: usd("cost_usd").notNull().default("0"),
    /** "הערה לסוכן", sent with the decision. */
    note: text("note"),
    decidedBy: uuid("decided_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "approvals_task_fk",
      columns: [t.taskId, t.workspaceId],
      foreignColumns: [tasks.id, tasks.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "approvals_agent_fk",
      columns: [t.agentId, t.workspaceId],
      foreignColumns: [agents.id, agents.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "approvals_run_fk",
      columns: [t.runId, t.workspaceId],
      foreignColumns: [agentRuns.id, agentRuns.workspaceId],
    }).onDelete("cascade"),
    check(
      "approvals_decision_complete",
      sql`(${t.status} = 'pending') = (${t.decidedAt} is null)`,
    ),
    index("approvals_workspace_status_idx").on(t.workspaceId, t.status),
    index("approvals_task_id_idx").on(t.taskId),
    ...workspacePolicies("approvals", t.workspaceId),
  ],
);

export const artifacts = pgTable(
  "artifacts",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").notNull(),
    runId: uuid("run_id"),
    /** File name, e.g. "competitors.md". */
    name: text("name").notNull(),
    mimeType: text("mime_type").notNull().default("text/markdown"),
    content: text("content"),
    /** Path in Supabase Storage for binary files. */
    storagePath: text("storage_path"),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "artifacts_task_fk",
      columns: [t.taskId, t.workspaceId],
      foreignColumns: [tasks.id, tasks.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "artifacts_run_fk",
      columns: [t.runId, t.workspaceId],
      foreignColumns: [agentRuns.id, agentRuns.workspaceId],
    }).onDelete("cascade"),
    index("artifacts_task_id_idx").on(t.taskId),
    ...workspacePolicies("artifacts", t.workspaceId),
  ],
);

export const comments = pgTable(
  "comments",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").notNull(),
    /** Written by a person or by an agent: exactly one is set. */
    authorUserId: uuid("author_user_id").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    authorAgentId: uuid("author_agent_id"),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "comments_task_fk",
      columns: [t.taskId, t.workspaceId],
      foreignColumns: [tasks.id, tasks.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "comments_author_agent_fk",
      columns: [t.authorAgentId, t.workspaceId],
      foreignColumns: [agents.id, agents.workspaceId],
    }).onDelete("cascade"),
    check(
      "comments_single_author",
      sql`${t.authorUserId} is null or ${t.authorAgentId} is null`,
    ),
    index("comments_task_id_idx").on(t.taskId),
    ...workspacePolicies("comments", t.workspaceId),
  ],
);

/**
 * Screen 14: a user's own settings (theme, language, notifications). Not tied
 * to a workspace; each user reads and writes only their own row. No row means
 * the defaults in `lib/profile/prefs.ts`.
 */
export const userPreferences = pgTable(
  "user_preferences",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    theme: text("theme").notNull().default("light"),
    language: text("language").notNull().default("he"),
    /** `{ "<event>": { "app": bool, "email": bool } }`, see lib/profile/prefs.ts. */
    notifications: jsonb("notifications")
      .notNull()
      .default(sql`'{}'::jsonb`),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("user_preferences_theme", sql`${t.theme} in ('light', 'dark')`),
    check("user_preferences_language", sql`${t.language} in ('he', 'en')`),
    pgPolicy("user_preferences: users read their own", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.userId} = ${authUid}`,
    }),
    pgPolicy("user_preferences: users insert their own", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`${t.userId} = ${authUid}`,
    }),
    pgPolicy("user_preferences: users update their own", {
      for: "update",
      to: authenticatedRole,
      using: sql`${t.userId} = ${authUid}`,
      withCheck: sql`${t.userId} = ${authUid}`,
    }),
  ],
);

// ---------------------------------------------------------------------------
// Relations (for `db.query.*`)
// ---------------------------------------------------------------------------

export const workspacesRelations = relations(workspaces, ({ many }) => ({
  members: many(members),
  invitations: many(invitations),
  projects: many(projects),
}));

export const invitationsRelations = relations(invitations, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [invitations.workspaceId],
    references: [workspaces.id],
  }),
}));

export const membersRelations = relations(members, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [members.workspaceId],
    references: [workspaces.id],
  }),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [projects.workspaceId],
    references: [workspaces.id],
  }),
  tasks: many(tasks),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  project: one(projects, {
    fields: [tasks.projectId],
    references: [projects.id],
  }),
  parentTask: one(tasks, {
    fields: [tasks.parentTaskId],
    references: [tasks.id],
    relationName: "subtasks",
  }),
  subtasks: many(tasks, { relationName: "subtasks" }),
  assigneeAgent: one(agents, {
    fields: [tasks.assigneeAgentId],
    references: [agents.id],
    relationName: "assignee",
  }),
  agents: many(agents, { relationName: "taskAgents" }),
  runs: many(agentRuns),
  approvals: many(approvals),
  artifacts: many(artifacts),
  comments: many(comments),
}));

export const agentsRelations = relations(agents, ({ one, many }) => ({
  task: one(tasks, {
    fields: [agents.taskId],
    references: [tasks.id],
    relationName: "taskAgents",
  }),
  assignedTasks: many(tasks, { relationName: "assignee" }),
  parentAgent: one(agents, {
    fields: [agents.parentAgentId],
    references: [agents.id],
    relationName: "subAgents",
  }),
  subAgents: many(agents, { relationName: "subAgents" }),
  runs: many(agentRuns),
}));

export const agentRunsRelations = relations(agentRuns, ({ one, many }) => ({
  task: one(tasks, { fields: [agentRuns.taskId], references: [tasks.id] }),
  agent: one(agents, { fields: [agentRuns.agentId], references: [agents.id] }),
  parentRun: one(agentRuns, {
    fields: [agentRuns.parentRunId],
    references: [agentRuns.id],
    relationName: "childRuns",
  }),
  childRuns: many(agentRuns, { relationName: "childRuns" }),
  steps: many(runSteps),
}));

export const runStepsRelations = relations(runSteps, ({ one }) => ({
  run: one(agentRuns, { fields: [runSteps.runId], references: [agentRuns.id] }),
}));

export const approvalsRelations = relations(approvals, ({ one }) => ({
  task: one(tasks, { fields: [approvals.taskId], references: [tasks.id] }),
  agent: one(agents, { fields: [approvals.agentId], references: [agents.id] }),
  run: one(agentRuns, {
    fields: [approvals.runId],
    references: [agentRuns.id],
  }),
}));

export const artifactsRelations = relations(artifacts, ({ one }) => ({
  task: one(tasks, { fields: [artifacts.taskId], references: [tasks.id] }),
  run: one(agentRuns, {
    fields: [artifacts.runId],
    references: [agentRuns.id],
  }),
}));

export const commentsRelations = relations(comments, ({ one }) => ({
  task: one(tasks, { fields: [comments.taskId], references: [tasks.id] }),
  authorAgent: one(agents, {
    fields: [comments.authorAgentId],
    references: [agents.id],
  }),
}));

export type Workspace = typeof workspaces.$inferSelect;
export type Member = typeof members.$inferSelect;
export type Invitation = typeof invitations.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type Agent = typeof agents.$inferSelect;
export type AgentRun = typeof agentRuns.$inferSelect;
export type RunStep = typeof runSteps.$inferSelect;
export type Approval = typeof approvals.$inferSelect;
export type Artifact = typeof artifacts.$inferSelect;
export type Comment = typeof comments.$inferSelect;
export type UserPreferences = typeof userPreferences.$inferSelect;

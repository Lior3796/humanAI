CREATE TYPE "public"."agent_status" AS ENUM('idle', 'running', 'awaiting_approval', 'done', 'stopped', 'failed');--> statement-breakpoint
CREATE TYPE "public"."agent_template" AS ENUM('research', 'content', 'code', 'decompose', 'blank');--> statement-breakpoint
CREATE TYPE "public"."approval_kind" AS ENUM('complete_task', 'spawn_subagents', 'external_action', 'sensitive_action');--> statement-breakpoint
CREATE TYPE "public"."approval_policy" AS ENUM('autonomous', 'before_finish', 'sensitive_actions');--> statement-breakpoint
CREATE TYPE "public"."approval_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."member_role" AS ENUM('owner', 'admin', 'member', 'viewer');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('queued', 'running', 'awaiting_approval', 'succeeded', 'failed', 'stopped');--> statement-breakpoint
CREATE TYPE "public"."run_step_kind" AS ENUM('thought', 'tool', 'result');--> statement-breakpoint
CREATE TYPE "public"."task_priority" AS ENUM('low', 'medium', 'high');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('todo', 'in_progress', 'awaiting_approval', 'done');--> statement-breakpoint
CREATE TABLE "agent_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"parent_run_id" uuid,
	"run_number" integer NOT NULL,
	"status" "run_status" DEFAULT 'queued' NOT NULL,
	"cost_usd" numeric(10, 4) DEFAULT '0' NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"budget_usd" numeric(10, 4) DEFAULT '3' NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_runs_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "agent_runs_agent_number_key" UNIQUE("agent_id","run_number")
);
--> statement-breakpoint
ALTER TABLE "agent_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "agents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"parent_agent_id" uuid,
	"name" text NOT NULL,
	"template" "agent_template" DEFAULT 'blank' NOT NULL,
	"model" text NOT NULL,
	"instructions" text,
	"tools" text[] DEFAULT '{}'::text[] NOT NULL,
	"approval_policy" "approval_policy" DEFAULT 'before_finish' NOT NULL,
	"budget_usd" numeric(10, 4) DEFAULT '3' NOT NULL,
	"depth" integer DEFAULT 0 NOT NULL,
	"max_depth" integer DEFAULT 3 NOT NULL,
	"status" "agent_status" DEFAULT 'idle' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agents_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "agents_depth_within_max" CHECK ("agents"."depth" between 0 and "agents"."max_depth")
);
--> statement-breakpoint
ALTER TABLE "agents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"run_id" uuid,
	"kind" "approval_kind" NOT NULL,
	"status" "approval_status" DEFAULT 'pending' NOT NULL,
	"summary" text NOT NULL,
	"details" text,
	"cost_usd" numeric(10, 4) DEFAULT '0' NOT NULL,
	"note" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "approvals_decision_complete" CHECK (("approvals"."status" = 'pending') = ("approvals"."decided_at" is null))
);
--> statement-breakpoint
ALTER TABLE "approvals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "artifacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"run_id" uuid,
	"name" text NOT NULL,
	"mime_type" text DEFAULT 'text/markdown' NOT NULL,
	"content" text,
	"storage_path" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "artifacts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"author_user_id" uuid,
	"author_agent_id" uuid,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "comments_single_author" CHECK ("comments"."author_user_id" is null or "comments"."author_agent_id" is null)
);
--> statement-breakpoint
ALTER TABLE "comments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "member_role" DEFAULT 'member' NOT NULL,
	"display_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_workspace_user_key" UNIQUE("workspace_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_id_workspace_key" UNIQUE("id","workspace_id")
);
--> statement-breakpoint
ALTER TABLE "projects" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "run_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"kind" "run_step_kind" NOT NULL,
	"tool_name" text,
	"content" text NOT NULL,
	"data" jsonb,
	"cost_usd" numeric(10, 4) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "run_steps_run_seq_key" UNIQUE("run_id","seq")
);
--> statement-breakpoint
ALTER TABLE "run_steps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"parent_task_id" uuid,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"status" "task_status" DEFAULT 'todo' NOT NULL,
	"priority" "task_priority" DEFAULT 'medium' NOT NULL,
	"assignee_user_id" uuid,
	"assignee_agent_id" uuid,
	"due_date" date,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "tasks_workspace_number_key" UNIQUE("workspace_id","number"),
	CONSTRAINT "tasks_single_assignee" CHECK ("tasks"."assignee_user_id" is null or "tasks"."assignee_agent_id" is null)
);
--> statement-breakpoint
ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"monthly_budget_usd" numeric(10, 4) DEFAULT '500' NOT NULL,
	"max_run_budget_usd" numeric(10, 4) DEFAULT '3' NOT NULL,
	"max_agent_depth" integer DEFAULT 3 NOT NULL,
	"created_by" uuid DEFAULT auth.uid(),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspaces_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "workspaces" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_task_fk" FOREIGN KEY ("task_id","workspace_id") REFERENCES "public"."tasks"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_agent_fk" FOREIGN KEY ("agent_id","workspace_id") REFERENCES "public"."agents"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_parent_run_fk" FOREIGN KEY ("parent_run_id","workspace_id") REFERENCES "public"."agent_runs"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_task_fk" FOREIGN KEY ("task_id","workspace_id") REFERENCES "public"."tasks"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_parent_agent_fk" FOREIGN KEY ("parent_agent_id","workspace_id") REFERENCES "public"."agents"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_task_fk" FOREIGN KEY ("task_id","workspace_id") REFERENCES "public"."tasks"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_agent_fk" FOREIGN KEY ("agent_id","workspace_id") REFERENCES "public"."agents"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_run_fk" FOREIGN KEY ("run_id","workspace_id") REFERENCES "public"."agent_runs"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_task_fk" FOREIGN KEY ("task_id","workspace_id") REFERENCES "public"."tasks"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_run_fk" FOREIGN KEY ("run_id","workspace_id") REFERENCES "public"."agent_runs"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_task_fk" FOREIGN KEY ("task_id","workspace_id") REFERENCES "public"."tasks"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_author_agent_fk" FOREIGN KEY ("author_agent_id","workspace_id") REFERENCES "public"."agents"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_steps" ADD CONSTRAINT "run_steps_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_steps" ADD CONSTRAINT "run_steps_run_fk" FOREIGN KEY ("run_id","workspace_id") REFERENCES "public"."agent_runs"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assignee_user_id_users_id_fk" FOREIGN KEY ("assignee_user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assignee_agent_id_agents_id_fk" FOREIGN KEY ("assignee_agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "public"."projects"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_parent_task_fk" FOREIGN KEY ("parent_task_id","workspace_id") REFERENCES "public"."tasks"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_runs_task_id_idx" ON "agent_runs" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "agent_runs_agent_id_idx" ON "agent_runs" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "agents_task_id_idx" ON "agents" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "agents_parent_agent_id_idx" ON "agents" USING btree ("parent_agent_id");--> statement-breakpoint
CREATE INDEX "approvals_workspace_status_idx" ON "approvals" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "approvals_task_id_idx" ON "approvals" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "artifacts_task_id_idx" ON "artifacts" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "comments_task_id_idx" ON "comments" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "members_user_id_idx" ON "members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "projects_workspace_id_idx" ON "projects" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "tasks_project_status_idx" ON "tasks" USING btree ("project_id","status","position");--> statement-breakpoint
CREATE INDEX "tasks_parent_task_id_idx" ON "tasks" USING btree ("parent_task_id");--> statement-breakpoint
CREATE POLICY "agent_runs: members read" ON "agent_runs" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_workspace_member("agent_runs"."workspace_id"));--> statement-breakpoint
CREATE POLICY "agent_runs: editors insert" ON "agent_runs" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.can_write("agent_runs"."workspace_id"));--> statement-breakpoint
CREATE POLICY "agent_runs: editors update" ON "agent_runs" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.can_write("agent_runs"."workspace_id")) WITH CHECK (private.can_write("agent_runs"."workspace_id"));--> statement-breakpoint
CREATE POLICY "agent_runs: editors delete" ON "agent_runs" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.can_write("agent_runs"."workspace_id"));--> statement-breakpoint
CREATE POLICY "agents: members read" ON "agents" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_workspace_member("agents"."workspace_id"));--> statement-breakpoint
CREATE POLICY "agents: editors insert" ON "agents" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.can_write("agents"."workspace_id"));--> statement-breakpoint
CREATE POLICY "agents: editors update" ON "agents" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.can_write("agents"."workspace_id")) WITH CHECK (private.can_write("agents"."workspace_id"));--> statement-breakpoint
CREATE POLICY "agents: editors delete" ON "agents" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.can_write("agents"."workspace_id"));--> statement-breakpoint
CREATE POLICY "approvals: members read" ON "approvals" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_workspace_member("approvals"."workspace_id"));--> statement-breakpoint
CREATE POLICY "approvals: editors insert" ON "approvals" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.can_write("approvals"."workspace_id"));--> statement-breakpoint
CREATE POLICY "approvals: editors update" ON "approvals" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.can_write("approvals"."workspace_id")) WITH CHECK (private.can_write("approvals"."workspace_id"));--> statement-breakpoint
CREATE POLICY "approvals: editors delete" ON "approvals" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.can_write("approvals"."workspace_id"));--> statement-breakpoint
CREATE POLICY "artifacts: members read" ON "artifacts" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_workspace_member("artifacts"."workspace_id"));--> statement-breakpoint
CREATE POLICY "artifacts: editors insert" ON "artifacts" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.can_write("artifacts"."workspace_id"));--> statement-breakpoint
CREATE POLICY "artifacts: editors update" ON "artifacts" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.can_write("artifacts"."workspace_id")) WITH CHECK (private.can_write("artifacts"."workspace_id"));--> statement-breakpoint
CREATE POLICY "artifacts: editors delete" ON "artifacts" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.can_write("artifacts"."workspace_id"));--> statement-breakpoint
CREATE POLICY "comments: members read" ON "comments" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_workspace_member("comments"."workspace_id"));--> statement-breakpoint
CREATE POLICY "comments: editors insert" ON "comments" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.can_write("comments"."workspace_id"));--> statement-breakpoint
CREATE POLICY "comments: editors update" ON "comments" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.can_write("comments"."workspace_id")) WITH CHECK (private.can_write("comments"."workspace_id"));--> statement-breakpoint
CREATE POLICY "comments: editors delete" ON "comments" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.can_write("comments"."workspace_id"));--> statement-breakpoint
CREATE POLICY "members: read own rows and co-members" ON "members" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("members"."user_id" = (select auth.uid()) or private.is_workspace_member("members"."workspace_id"));--> statement-breakpoint
CREATE POLICY "members: admins add, creator adds first owner" ON "members" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_workspace_admin("members"."workspace_id") or ("members"."user_id" = (select auth.uid()) and "members"."role" = 'owner' and private.can_bootstrap_workspace("members"."workspace_id")));--> statement-breakpoint
CREATE POLICY "members: admins update" ON "members" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_workspace_admin("members"."workspace_id")) WITH CHECK (private.is_workspace_admin("members"."workspace_id"));--> statement-breakpoint
CREATE POLICY "members: admins remove, users leave" ON "members" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_workspace_admin("members"."workspace_id") or "members"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "projects: members read" ON "projects" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_workspace_member("projects"."workspace_id"));--> statement-breakpoint
CREATE POLICY "projects: editors insert" ON "projects" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.can_write("projects"."workspace_id"));--> statement-breakpoint
CREATE POLICY "projects: editors update" ON "projects" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.can_write("projects"."workspace_id")) WITH CHECK (private.can_write("projects"."workspace_id"));--> statement-breakpoint
CREATE POLICY "projects: editors delete" ON "projects" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.can_write("projects"."workspace_id"));--> statement-breakpoint
CREATE POLICY "run_steps: members read" ON "run_steps" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_workspace_member("run_steps"."workspace_id"));--> statement-breakpoint
CREATE POLICY "run_steps: editors insert" ON "run_steps" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.can_write("run_steps"."workspace_id"));--> statement-breakpoint
CREATE POLICY "run_steps: editors update" ON "run_steps" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.can_write("run_steps"."workspace_id")) WITH CHECK (private.can_write("run_steps"."workspace_id"));--> statement-breakpoint
CREATE POLICY "run_steps: editors delete" ON "run_steps" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.can_write("run_steps"."workspace_id"));--> statement-breakpoint
CREATE POLICY "tasks: members read" ON "tasks" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_workspace_member("tasks"."workspace_id"));--> statement-breakpoint
CREATE POLICY "tasks: editors insert" ON "tasks" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.can_write("tasks"."workspace_id"));--> statement-breakpoint
CREATE POLICY "tasks: editors update" ON "tasks" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.can_write("tasks"."workspace_id")) WITH CHECK (private.can_write("tasks"."workspace_id"));--> statement-breakpoint
CREATE POLICY "tasks: editors delete" ON "tasks" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.can_write("tasks"."workspace_id"));--> statement-breakpoint
CREATE POLICY "workspaces: members read" ON "workspaces" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_workspace_member("workspaces"."id") or "workspaces"."created_by" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "workspaces: users create their own" ON "workspaces" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("workspaces"."created_by" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "workspaces: admins update" ON "workspaces" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_workspace_admin("workspaces"."id")) WITH CHECK (private.is_workspace_admin("workspaces"."id"));--> statement-breakpoint
CREATE POLICY "workspaces: owners delete" ON "workspaces" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_workspace_owner("workspaces"."id"));
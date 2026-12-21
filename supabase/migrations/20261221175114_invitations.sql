CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" "member_role" DEFAULT 'member' NOT NULL,
	"invited_by" uuid DEFAULT auth.uid(),
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_workspace_email_key" UNIQUE("workspace_id","email"),
	CONSTRAINT "invitations_role_not_owner" CHECK ("invitations"."role" <> 'owner'),
	CONSTRAINT "invitations_email_lower" CHECK ("invitations"."email" = lower("invitations"."email"))
);
--> statement-breakpoint
ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invitations_email_idx" ON "invitations" USING btree ("email");--> statement-breakpoint
CREATE POLICY "invitations: members read" ON "invitations" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_workspace_member("invitations"."workspace_id"));--> statement-breakpoint
CREATE POLICY "invitations: admins insert" ON "invitations" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_workspace_admin("invitations"."workspace_id"));--> statement-breakpoint
CREATE POLICY "invitations: admins update" ON "invitations" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_workspace_admin("invitations"."workspace_id")) WITH CHECK (private.is_workspace_admin("invitations"."workspace_id"));--> statement-breakpoint
CREATE POLICY "invitations: admins delete" ON "invitations" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_workspace_admin("invitations"."workspace_id"));
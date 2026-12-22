CREATE TABLE "user_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"theme" text DEFAULT 'light' NOT NULL,
	"language" text DEFAULT 'he' NOT NULL,
	"notifications" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_preferences_theme" CHECK ("user_preferences"."theme" in ('light', 'dark')),
	CONSTRAINT "user_preferences_language" CHECK ("user_preferences"."language" in ('he', 'en'))
);
--> statement-breakpoint
ALTER TABLE "user_preferences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "user_preferences: users read their own" ON "user_preferences" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("user_preferences"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "user_preferences: users insert their own" ON "user_preferences" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("user_preferences"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "user_preferences: users update their own" ON "user_preferences" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("user_preferences"."user_id" = (select auth.uid())) WITH CHECK ("user_preferences"."user_id" = (select auth.uid()));
CREATE TYPE "public"."run_trigger" AS ENUM('manual', 'assigned', 'status_changed', 'spawned');--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "trigger" "run_trigger" DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "messages" jsonb;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "error" text;
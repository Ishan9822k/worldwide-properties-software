ALTER TABLE "notifications" ALTER COLUMN "channel" SET DEFAULT 'email';--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "to_address" text;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "template_key" varchar(40);--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "status" varchar(12) DEFAULT 'queued' NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "error" text;
CREATE TABLE "admin_user_audit" (
	"id" serial PRIMARY KEY NOT NULL,
	"target_user_id" text NOT NULL,
	"actor_user_id" text NOT NULL,
	"action" text NOT NULL,
	"previous_name" text,
	"next_name" text,
	"reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "deactivated_at" timestamp;--> statement-breakpoint
ALTER TABLE "admin_user_audit" ADD CONSTRAINT "admin_user_audit_target_user_id_user_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_user_audit" ADD CONSTRAINT "admin_user_audit_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_user_audit_target_created_idx" ON "admin_user_audit" USING btree ("target_user_id","created_at");--> statement-breakpoint
CREATE INDEX "user_deactivated_at_idx" ON "user" USING btree ("deactivated_at");
CREATE TABLE "analytics_digest_opt_outs" (
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analytics_digest_opt_outs_organization_id_user_id_pk" PRIMARY KEY("organization_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "analytics_digest_opt_outs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "analytics_digests" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"last_week_of" date NOT NULL,
	"verdicts" jsonb NOT NULL,
	"sent_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analytics_digests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "analytics_digest_opt_outs" ADD CONSTRAINT "analytics_digest_opt_outs_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_digest_opt_outs" ADD CONSTRAINT "analytics_digest_opt_outs_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_digests" ADD CONSTRAINT "analytics_digests_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "analytics_digest_opt_outs_tenant_isolation" ON "analytics_digest_opt_outs" AS PERMISSIVE FOR ALL TO public USING ("analytics_digest_opt_outs"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("analytics_digest_opt_outs"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "analytics_digests_tenant_isolation" ON "analytics_digests" AS PERMISSIVE FOR ALL TO public USING ("analytics_digests"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("analytics_digests"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
-- The weekly analytics email's job only learns which companies have Analytics switched on, then
-- opens each one with the usual tenant scope (and checks the plan there).
CREATE OR REPLACE FUNCTION analytics_digest_orgs() RETURNS TABLE (organization_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT organization_id FROM organization_modules WHERE module_key = 'analytics' AND enabled
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION analytics_digest_orgs() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION analytics_digest_orgs() TO app_runtime;

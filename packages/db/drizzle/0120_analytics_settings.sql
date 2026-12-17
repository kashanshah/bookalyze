CREATE TABLE "analytics_settings" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"min_margin_pct" smallint NOT NULL,
	"min_roi_pct" smallint NOT NULL,
	"max_days_of_stock" smallint NOT NULL,
	"max_stock_age_days" smallint NOT NULL,
	"min_units" integer NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analytics_settings_valid" CHECK ("analytics_settings"."min_margin_pct" between -100 and 100 and "analytics_settings"."min_roi_pct" between -100 and 1000
        and "analytics_settings"."max_days_of_stock" between 1 and 730 and "analytics_settings"."max_stock_age_days" between 1 and 730
        and "analytics_settings"."min_units" between 1 and 100000)
);
--> statement-breakpoint
ALTER TABLE "analytics_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "analytics_settings" ADD CONSTRAINT "analytics_settings_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_settings" ADD CONSTRAINT "analytics_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "analytics_settings_tenant_isolation" ON "analytics_settings" AS PERMISSIVE FOR ALL TO public USING ("analytics_settings"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("analytics_settings"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);
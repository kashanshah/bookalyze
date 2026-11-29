CREATE TABLE "invoicing_customers" (
	"organization_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"builtin_template" text,
	"template_id" uuid,
	"labels" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"custom_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"portal_token" text,
	"portal_token_created_at" timestamp with time zone,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoicing_customers_organization_id_contact_id_pk" PRIMARY KEY("organization_id","contact_id"),
	CONSTRAINT "invoicing_customers_one_template" CHECK ("invoicing_customers"."builtin_template" is null or "invoicing_customers"."template_id" is null),
	CONSTRAINT "invoicing_customers_builtin_template_valid" CHECK ("invoicing_customers"."builtin_template" is null or "invoicing_customers"."builtin_template" in ('classic', 'modern', 'minimal', 'bold', 'bilingual', 'amazon_order')),
	CONSTRAINT "invoicing_customers_portal_token_format" CHECK ("invoicing_customers"."portal_token" is null or "invoicing_customers"."portal_token" ~ '^[A-Za-z0-9_-]{32,64}$')
);
--> statement-breakpoint
ALTER TABLE "invoicing_customers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invoicing_customers" ADD CONSTRAINT "invoicing_customers_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoicing_customers" ADD CONSTRAINT "invoicing_customers_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoicing_customers" ADD CONSTRAINT "invoicing_customers_contact_fk" FOREIGN KEY ("organization_id","contact_id") REFERENCES "public"."contacts"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoicing_customers" ADD CONSTRAINT "invoicing_customers_template_fk" FOREIGN KEY ("organization_id","template_id") REFERENCES "public"."invoice_templates"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "invoicing_customers_portal_token_key" ON "invoicing_customers" USING btree ("portal_token") WHERE "invoicing_customers"."portal_token" is not null;--> statement-breakpoint
CREATE POLICY "invoicing_customers_tenant_isolation" ON "invoicing_customers" AS PERMISSIVE FOR ALL TO public USING ("invoicing_customers"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("invoicing_customers"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
-- The customer portal (`/p/<token>`, Invoicing Pro) carries only its token. This finds the
-- company and customer for a token, without opening any tenant's rows; the page then reads the
-- customer's documents inside that company (withOrg).
CREATE OR REPLACE FUNCTION customer_portal_by_token(p_token text)
RETURNS TABLE (organization_id uuid, contact_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.organization_id, c.contact_id FROM invoicing_customers c
  WHERE c.portal_token = p_token
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION customer_portal_by_token(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION customer_portal_by_token(text) TO app_runtime;--> statement-breakpoint
-- The invoicing job also has work when a payment schedule's milestone is near (Invoicing Pro):
-- an open document whose `data.schedule` has a milestone due within the week.
CREATE OR REPLACE FUNCTION invoicing_due_orgs() RETURNS TABLE (organization_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.organization_id FROM recurring_profiles r
  WHERE r.status = 'active' AND r.next_on IS NOT NULL AND r.next_on <= current_date
  UNION
  SELECT d.organization_id FROM documents d
  WHERE d.status IN ('issued', 'sent', 'viewed', 'partly_paid')
    AND d.due_date IS NOT NULL AND d.due_date <= current_date + 7
  UNION
  SELECT d.organization_id FROM documents d
  WHERE d.status IN ('issued', 'sent', 'viewed', 'partly_paid')
    AND jsonb_typeof(d.data -> 'schedule') = 'array'
    AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(d.data -> 'schedule') m
      WHERE (m ->> 'dueDate') ~ '^\d{4}-\d{2}-\d{2}$' AND (m ->> 'dueDate')::date <= current_date + 7
    )
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION invoicing_due_orgs() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION invoicing_due_orgs() TO app_runtime;

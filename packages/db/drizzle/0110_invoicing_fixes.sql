CREATE TABLE "invoice_late_fees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"fee_number" smallint NOT NULL,
	"fee_on" date NOT NULL,
	"debit_note_id" uuid,
	"claimed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_late_fees_number_valid" CHECK ("invoice_late_fees"."fee_number" between 1 and 12)
);
--> statement-breakpoint
ALTER TABLE "invoice_late_fees" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_accounts" ADD COLUMN "trial_used_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "invoice_late_fees" ADD CONSTRAINT "invoice_late_fees_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_late_fees" ADD CONSTRAINT "invoice_late_fees_invoice_fk" FOREIGN KEY ("organization_id","invoice_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_late_fees_fee_key" ON "invoice_late_fees" USING btree ("organization_id","invoice_id","fee_number");--> statement-breakpoint
CREATE POLICY "invoice_late_fees_tenant_isolation" ON "invoice_late_fees" AS PERMISSIVE FOR ALL TO public USING ("invoice_late_fees"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("invoice_late_fees"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
-- A company already on a live paid plan has used its trial.
UPDATE "billing_accounts" b SET "trial_used_at" = now() WHERE b."trial_used_at" IS NULL AND EXISTS (SELECT 1 FROM "subscriptions" s JOIN "subscription_items" i ON i."organization_id" = s."organization_id" WHERE s."organization_id" = b."organization_id" AND s."status" IN ('active', 'trialing', 'past_due') AND i."item_key" <> 'invoicing_free');

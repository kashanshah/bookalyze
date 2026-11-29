CREATE TABLE "document_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"on_hosted_page" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_attachments_org_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "document_attachments_name_present" CHECK (length(trim("document_attachments"."file_name")) between 1 and 200),
	CONSTRAINT "document_attachments_type_valid" CHECK ("document_attachments"."content_type" in ('application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp')),
	CONSTRAINT "document_attachments_size_valid" CHECK ("document_attachments"."size_bytes" > 0 and "document_attachments"."size_bytes" <= 4194304)
);
--> statement-breakpoint
ALTER TABLE "document_attachments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "document_payments" DROP CONSTRAINT "document_payments_amount_valid";--> statement-breakpoint
ALTER TABLE "document_payments" DROP CONSTRAINT "document_payments_method_valid";--> statement-breakpoint
ALTER TABLE "document_payments" ADD COLUMN "is_refund" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "document_payments" ADD COLUMN "deposit_original_entry_id" uuid;--> statement-breakpoint
ALTER TABLE "invoicing_settings" ADD COLUMN "early_discount" jsonb;--> statement-breakpoint
ALTER TABLE "document_attachments" ADD CONSTRAINT "document_attachments_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_attachments" ADD CONSTRAINT "document_attachments_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_attachments" ADD CONSTRAINT "document_attachments_document_fk" FOREIGN KEY ("organization_id","document_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "document_attachments_storage_key" ON "document_attachments" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "document_attachments_document_idx" ON "document_attachments" USING btree ("organization_id","document_id","created_at");--> statement-breakpoint
ALTER TABLE "document_payments" ADD CONSTRAINT "document_payments_deposit_original_fk" FOREIGN KEY ("organization_id","deposit_original_entry_id") REFERENCES "public"."journal_entries"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_payments_deposit_original_idx" ON "document_payments" USING btree ("deposit_original_entry_id") WHERE "document_payments"."deposit_original_entry_id" is not null;--> statement-breakpoint
CREATE INDEX "document_payments_journal_entry_idx" ON "document_payments" USING btree ("journal_entry_id") WHERE "document_payments"."journal_entry_id" is not null;--> statement-breakpoint
ALTER TABLE "document_payments" ADD CONSTRAINT "document_payments_amount_valid" CHECK ("document_payments"."amount" > 0 or ("document_payments"."amount" < 0 and ("document_payments"."refund_of_payment_id" is not null or "document_payments"."is_refund")));--> statement-breakpoint
ALTER TABLE "document_payments" ADD CONSTRAINT "document_payments_method_valid" CHECK ("document_payments"."method" in ('bank_transfer', 'card', 'cash', 'cheque', 'stripe', 'credit', 'other', 'discount'));--> statement-breakpoint
CREATE POLICY "document_attachments_tenant_isolation" ON "document_attachments" AS PERMISSIVE FOR ALL TO public USING ("document_attachments"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("document_attachments"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "accounts" DROP CONSTRAINT "accounts_system_key_valid";--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_system_key_valid" CHECK ("accounts"."system_key" is null or "accounts"."system_key" in ('accounts_receivable', 'accounts_payable', 'retained_earnings', 'uncategorized_income', 'uncategorized_expense', 'fx_gain', 'fx_loss', 'inventory', 'cost_of_goods_sold', 'opening_balance_equity', 'inventory_write_offs', 'supplier_deposits', 'stripe_clearing', 'stripe_fees', 'sales_discounts'));
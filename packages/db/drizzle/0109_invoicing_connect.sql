CREATE TABLE "stripe_connect_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"event_id" text NOT NULL,
	"type" text NOT NULL,
	"result" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stripe_connect_events_event_key" UNIQUE("event_id"),
	CONSTRAINT "stripe_connect_events_event_id_format" CHECK ("stripe_connect_events"."event_id" ~ '^evt_[A-Za-z0-9]+$')
);
--> statement-breakpoint
ALTER TABLE "stripe_connect_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stripe_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"stripe_account_id" text NOT NULL,
	"payout_id" text NOT NULL,
	"status" text NOT NULL,
	"currency" char(3) NOT NULL,
	"amount" numeric(20, 4) NOT NULL,
	"arrival_date" date NOT NULL,
	"deposit_entry_id" uuid,
	"deposit_original_entry_id" uuid,
	"auto_match" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stripe_payouts_org_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "stripe_payouts_payout_key" UNIQUE("organization_id","payout_id"),
	CONSTRAINT "stripe_payouts_status_valid" CHECK ("stripe_payouts"."status" in ('paid', 'failed', 'canceled'))
);
--> statement-breakpoint
ALTER TABLE "stripe_payouts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "accounts" DROP CONSTRAINT "accounts_system_key_valid";--> statement-breakpoint
ALTER TABLE "document_payments" DROP CONSTRAINT "document_payments_amount_positive";--> statement-breakpoint
ALTER TABLE "document_payments" ADD COLUMN "stripe_charge_id" text;--> statement-breakpoint
ALTER TABLE "document_payments" ADD COLUMN "stripe_checkout_session_id" text;--> statement-breakpoint
ALTER TABLE "document_payments" ADD COLUMN "fee_currency" char(3);--> statement-breakpoint
ALTER TABLE "document_payments" ADD COLUMN "fee_entry_id" uuid;--> statement-breakpoint
ALTER TABLE "document_payments" ADD COLUMN "refund_of_payment_id" uuid;--> statement-breakpoint
ALTER TABLE "invoicing_settings" ADD COLUMN "stripe_account" jsonb;--> statement-breakpoint
ALTER TABLE "invoicing_settings" ADD COLUMN "stripe_connected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "invoicing_settings" ADD COLUMN "stripe_connected_by" uuid;--> statement-breakpoint
ALTER TABLE "stripe_connect_events" ADD CONSTRAINT "stripe_connect_events_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stripe_payouts" ADD CONSTRAINT "stripe_payouts_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stripe_payouts" ADD CONSTRAINT "stripe_payouts_deposit_entry_fk" FOREIGN KEY ("organization_id","deposit_entry_id") REFERENCES "public"."journal_entries"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stripe_payouts" ADD CONSTRAINT "stripe_payouts_deposit_original_entry_fk" FOREIGN KEY ("organization_id","deposit_original_entry_id") REFERENCES "public"."journal_entries"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_payments" ADD CONSTRAINT "document_payments_fee_entry_fk" FOREIGN KEY ("organization_id","fee_entry_id") REFERENCES "public"."journal_entries"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_payments" ADD CONSTRAINT "document_payments_refund_of_fk" FOREIGN KEY ("organization_id","refund_of_payment_id") REFERENCES "public"."document_payments"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoicing_settings" ADD CONSTRAINT "invoicing_settings_stripe_connected_by_user_id_fk" FOREIGN KEY ("stripe_connected_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_payments_refund_of_idx" ON "document_payments" USING btree ("refund_of_payment_id") WHERE "document_payments"."refund_of_payment_id" is not null;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_system_key_valid" CHECK ("accounts"."system_key" is null or "accounts"."system_key" in ('accounts_receivable', 'accounts_payable', 'retained_earnings', 'uncategorized_income', 'uncategorized_expense', 'fx_gain', 'fx_loss', 'inventory', 'cost_of_goods_sold', 'opening_balance_equity', 'inventory_write_offs', 'supplier_deposits', 'stripe_clearing', 'stripe_fees'));--> statement-breakpoint
ALTER TABLE "document_payments" ADD CONSTRAINT "document_payments_amount_valid" CHECK ("document_payments"."amount" > 0 or ("document_payments"."amount" < 0 and "document_payments"."refund_of_payment_id" is not null));--> statement-breakpoint
CREATE POLICY "stripe_connect_events_tenant_isolation" ON "stripe_connect_events" AS PERMISSIVE FOR ALL TO public USING ("stripe_connect_events"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("stripe_connect_events"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "stripe_payouts_tenant_isolation" ON "stripe_payouts" AS PERMISSIVE FOR ALL TO public USING ("stripe_payouts"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("stripe_payouts"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
-- The company a connected Stripe account belongs to, for the Connect webhook (which has only the
-- account id). Outside any tenant, like document_by_token().
CREATE OR REPLACE FUNCTION invoicing_org_for_stripe_account(p_account text)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.organization_id FROM invoicing_settings s WHERE s.stripe_account_id = p_account
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION invoicing_org_for_stripe_account(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION invoicing_org_for_stripe_account(text) TO app_runtime;--> statement-breakpoint
-- Keeps 0108's payment-schedule milestones. The invoicing job also looks for the bank deposits of Stripe payouts not matched yet (two weeks).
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
  UNION
  SELECT p.organization_id FROM stripe_payouts p
  WHERE p.status = 'paid' AND p.deposit_entry_id IS NULL AND p.auto_match
    AND p.arrival_date >= current_date - 14
$$;

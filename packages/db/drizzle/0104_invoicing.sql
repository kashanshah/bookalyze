CREATE TABLE "document_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"type" text NOT NULL,
	"user_id" uuid,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_events_type_present" CHECK (length("document_events"."type") between 1 and 40)
);
--> statement-breakpoint
ALTER TABLE "document_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "document_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"type" text DEFAULT 'item' NOT NULL,
	"item_id" uuid,
	"description" text DEFAULT '' NOT NULL,
	"quantity" numeric(20, 4) DEFAULT '1' NOT NULL,
	"unit" text,
	"unit_price" numeric(24, 4) DEFAULT '0' NOT NULL,
	"discount" jsonb,
	"tax_rate_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"account_id" uuid,
	"amount" numeric(24, 4) DEFAULT '0' NOT NULL,
	"net" numeric(24, 4) DEFAULT '0' NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "document_lines_position_key" UNIQUE("organization_id","document_id","position"),
	CONSTRAINT "document_lines_type_valid" CHECK ("document_lines"."type" in ('item', 'service', 'hours', 'discount', 'heading', 'text', 'subtotal')),
	CONSTRAINT "document_lines_position_valid" CHECK ("document_lines"."position" >= 0)
);
--> statement-breakpoint
ALTER TABLE "document_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "document_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"amount" numeric(24, 4) NOT NULL,
	"paid_on" date NOT NULL,
	"method" text NOT NULL,
	"account_id" uuid,
	"fx_rate" numeric(20, 10),
	"reference" text,
	"notes" text,
	"credit_document_id" uuid,
	"journal_entry_id" uuid,
	"stripe_payment_intent_id" text,
	"fee" numeric(24, 4),
	"voided_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_payments_org_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "document_payments_amount_positive" CHECK ("document_payments"."amount" > 0),
	CONSTRAINT "document_payments_method_valid" CHECK ("document_payments"."method" in ('bank_transfer', 'card', 'cash', 'cheque', 'stripe', 'credit', 'other')),
	CONSTRAINT "document_payments_fx_rate_positive" CHECK ("document_payments"."fx_rate" is null or "document_payments"."fx_rate" > 0)
);
--> statement-breakpoint
ALTER TABLE "document_payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "document_presets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'invoice' NOT NULL,
	"data" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_presets_org_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "document_presets_name_present" CHECK (length(trim("document_presets"."name")) > 0),
	CONSTRAINT "document_presets_kind_valid" CHECK ("document_presets"."kind" in ('invoice', 'quote', 'proforma', 'credit_note', 'debit_note', 'sales_receipt', 'delivery_note', 'commercial_invoice', 'deposit_invoice'))
);
--> statement-breakpoint
ALTER TABLE "document_presets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "document_series" (
	"organization_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"prefix" text NOT NULL,
	"suffix" text DEFAULT '' NOT NULL,
	"next_number" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_series_organization_id_kind_pk" PRIMARY KEY("organization_id","kind"),
	CONSTRAINT "document_series_kind_valid" CHECK ("document_series"."kind" in ('invoice', 'quote', 'proforma', 'credit_note', 'debit_note', 'sales_receipt', 'delivery_note', 'commercial_invoice', 'deposit_invoice')),
	CONSTRAINT "document_series_next_positive" CHECK ("document_series"."next_number" > 0)
);
--> statement-breakpoint
ALTER TABLE "document_series" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"number" integer,
	"number_text" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"contact_id" uuid,
	"currency" char(3) NOT NULL,
	"fx_rate" numeric(20, 10),
	"issue_date" date NOT NULL,
	"due_date" date,
	"expiry_date" date,
	"terms" text,
	"tax_mode" text DEFAULT 'exclusive' NOT NULL,
	"title" text,
	"reference" text,
	"po_number" text,
	"notes" text,
	"footer" text,
	"discount" jsonb,
	"shipping" numeric(24, 4),
	"shipping_tax_rate_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"subtotal" numeric(24, 4) DEFAULT '0' NOT NULL,
	"discount_total" numeric(24, 4) DEFAULT '0' NOT NULL,
	"tax_total" numeric(24, 4) DEFAULT '0' NOT NULL,
	"total" numeric(24, 4) DEFAULT '0' NOT NULL,
	"amount_paid" numeric(24, 4) DEFAULT '0' NOT NULL,
	"builtin_template" text,
	"template_id" uuid,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"source_id" text,
	"related_document_id" uuid,
	"recurring_profile_id" uuid,
	"journal_entry_id" uuid,
	"storage_key" text,
	"file_name" text,
	"share_token" text,
	"issued_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"viewed_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"voided_at" timestamp with time zone,
	"last_reminded_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documents_org_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "documents_kind_valid" CHECK ("documents"."kind" in ('invoice', 'quote', 'proforma', 'credit_note', 'debit_note', 'sales_receipt', 'delivery_note', 'commercial_invoice', 'deposit_invoice')),
	CONSTRAINT "documents_status_valid" CHECK ("documents"."status" in ('draft', 'issued', 'sent', 'viewed', 'partly_paid', 'paid', 'accepted', 'declined', 'expired', 'converted', 'void')),
	CONSTRAINT "documents_source_valid" CHECK ("documents"."source" in ('manual', 'recurring', 'converted', 'marketplace_order', 'api', 'bulk')),
	CONSTRAINT "documents_tax_mode_valid" CHECK ("documents"."tax_mode" in ('exclusive', 'inclusive')),
	CONSTRAINT "documents_number_positive" CHECK ("documents"."number" is null or "documents"."number" > 0),
	CONSTRAINT "documents_numbered_when_issued" CHECK ("documents"."status" = 'draft' or ("documents"."number" is not null and "documents"."number_text" is not null)),
	CONSTRAINT "documents_fx_rate_positive" CHECK ("documents"."fx_rate" is null or "documents"."fx_rate" > 0),
	CONSTRAINT "documents_one_template" CHECK ("documents"."builtin_template" is null or "documents"."template_id" is null),
	CONSTRAINT "documents_builtin_template_valid" CHECK ("documents"."builtin_template" is null or "documents"."builtin_template" in ('classic', 'modern', 'minimal', 'bold', 'bilingual', 'amazon_order')),
	CONSTRAINT "documents_share_token_format" CHECK ("documents"."share_token" is null or "documents"."share_token" ~ '^[A-Za-z0-9_-]{32,64}$'),
	CONSTRAINT "documents_paid_valid" CHECK ("documents"."amount_paid" >= 0),
	CONSTRAINT "documents_due_after_issue" CHECK ("documents"."due_date" is null or "documents"."due_date" >= "documents"."issue_date")
);
--> statement-breakpoint
ALTER TABLE "documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoice_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"kind" text DEFAULT 'service' NOT NULL,
	"sku" text,
	"unit" text,
	"unit_price" numeric(24, 4) NOT NULL,
	"currency" char(3),
	"tax_rate_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"income_account_id" uuid,
	"product_id" uuid,
	"is_archived" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_items_org_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "invoice_items_name_present" CHECK (length(trim("invoice_items"."name")) > 0),
	CONSTRAINT "invoice_items_kind_valid" CHECK ("invoice_items"."kind" in ('product', 'service'))
);
--> statement-breakpoint
ALTER TABLE "invoice_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoice_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"engine" text NOT NULL,
	"based_on" text,
	"design" jsonb,
	"html" text,
	"css" text,
	"is_archived" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_templates_org_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "invoice_templates_name_present" CHECK (length(trim("invoice_templates"."name")) > 0),
	CONSTRAINT "invoice_templates_engine_valid" CHECK ("invoice_templates"."engine" in ('design', 'html')),
	CONSTRAINT "invoice_templates_body_present" CHECK (("invoice_templates"."engine" = 'design' and "invoice_templates"."design" is not null) or ("invoice_templates"."engine" = 'html' and "invoice_templates"."html" is not null)),
	CONSTRAINT "invoice_templates_html_size" CHECK ("invoice_templates"."html" is null or length("invoice_templates"."html") <= 200000),
	CONSTRAINT "invoice_templates_css_size" CHECK ("invoice_templates"."css" is null or length("invoice_templates"."css") <= 100000)
);
--> statement-breakpoint
ALTER TABLE "invoice_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoicing_settings" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"default_terms" text DEFAULT 'net_30' NOT NULL,
	"tax_mode" text DEFAULT 'exclusive' NOT NULL,
	"default_notes" text,
	"default_footer" text,
	"payment_instructions" text,
	"income_account_id" uuid,
	"default_templates" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"reminders" jsonb DEFAULT '{"enabled":true,"days":[-3,1,7,14]}'::jsonb NOT NULL,
	"late_fee" jsonb,
	"email_templates" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"labels" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"custom_fields" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"copy_me" boolean DEFAULT false NOT NULL,
	"stripe_account_id" text,
	"stripe_account_status" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoicing_settings_terms_valid" CHECK ("invoicing_settings"."default_terms" in ('due_on_receipt', 'net_7', 'net_15', 'net_30', 'net_45', 'net_60', 'net_90', 'end_of_month', 'end_of_next_month', 'custom')),
	CONSTRAINT "invoicing_settings_tax_mode_valid" CHECK ("invoicing_settings"."tax_mode" in ('exclusive', 'inclusive'))
);
--> statement-breakpoint
ALTER TABLE "invoicing_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "recurring_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"contact_id" uuid NOT NULL,
	"blueprint" jsonb NOT NULL,
	"frequency" text NOT NULL,
	"every" smallint DEFAULT 1 NOT NULL,
	"starts_on" date NOT NULL,
	"next_on" date,
	"ends_on" date,
	"remaining" integer,
	"auto_send" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"last_run_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_profiles_org_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "recurring_profiles_name_present" CHECK (length(trim("recurring_profiles"."name")) > 0),
	CONSTRAINT "recurring_profiles_frequency_valid" CHECK ("recurring_profiles"."frequency" in ('week', 'month', 'quarter', 'year')),
	CONSTRAINT "recurring_profiles_every_valid" CHECK ("recurring_profiles"."every" between 1 and 52),
	CONSTRAINT "recurring_profiles_status_valid" CHECK ("recurring_profiles"."status" in ('active', 'paused', 'ended')),
	CONSTRAINT "recurring_profiles_remaining_valid" CHECK ("recurring_profiles"."remaining" is null or "recurring_profiles"."remaining" >= 0)
);
--> statement-breakpoint
ALTER TABLE "recurring_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "journal_entries" DROP CONSTRAINT "journal_entries_source_valid";--> statement-breakpoint
ALTER TABLE "subscription_items" DROP CONSTRAINT "subscription_items_key_valid";--> statement-breakpoint
ALTER TABLE "document_events" ADD CONSTRAINT "document_events_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_events" ADD CONSTRAINT "document_events_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_events" ADD CONSTRAINT "document_events_document_fk" FOREIGN KEY ("organization_id","document_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_lines" ADD CONSTRAINT "document_lines_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_lines" ADD CONSTRAINT "document_lines_document_fk" FOREIGN KEY ("organization_id","document_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_lines" ADD CONSTRAINT "document_lines_item_fk" FOREIGN KEY ("organization_id","item_id") REFERENCES "public"."invoice_items"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_lines" ADD CONSTRAINT "document_lines_account_fk" FOREIGN KEY ("organization_id","account_id") REFERENCES "public"."accounts"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_payments" ADD CONSTRAINT "document_payments_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_payments" ADD CONSTRAINT "document_payments_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_payments" ADD CONSTRAINT "document_payments_document_fk" FOREIGN KEY ("organization_id","document_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_payments" ADD CONSTRAINT "document_payments_credit_fk" FOREIGN KEY ("organization_id","credit_document_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_payments" ADD CONSTRAINT "document_payments_account_fk" FOREIGN KEY ("organization_id","account_id") REFERENCES "public"."accounts"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_payments" ADD CONSTRAINT "document_payments_journal_entry_fk" FOREIGN KEY ("organization_id","journal_entry_id") REFERENCES "public"."journal_entries"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_presets" ADD CONSTRAINT "document_presets_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_presets" ADD CONSTRAINT "document_presets_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_series" ADD CONSTRAINT "document_series_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_currency_currencies_code_fk" FOREIGN KEY ("currency") REFERENCES "public"."currencies"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_contact_fk" FOREIGN KEY ("organization_id","contact_id") REFERENCES "public"."contacts"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_template_fk" FOREIGN KEY ("organization_id","template_id") REFERENCES "public"."invoice_templates"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_related_fk" FOREIGN KEY ("organization_id","related_document_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_recurring_fk" FOREIGN KEY ("organization_id","recurring_profile_id") REFERENCES "public"."recurring_profiles"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_journal_entry_fk" FOREIGN KEY ("organization_id","journal_entry_id") REFERENCES "public"."journal_entries"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_currency_currencies_code_fk" FOREIGN KEY ("currency") REFERENCES "public"."currencies"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_income_account_fk" FOREIGN KEY ("organization_id","income_account_id") REFERENCES "public"."accounts"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_product_fk" FOREIGN KEY ("organization_id","product_id") REFERENCES "public"."products"("organization_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_templates" ADD CONSTRAINT "invoice_templates_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_templates" ADD CONSTRAINT "invoice_templates_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoicing_settings" ADD CONSTRAINT "invoicing_settings_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoicing_settings" ADD CONSTRAINT "invoicing_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoicing_settings" ADD CONSTRAINT "invoicing_settings_income_account_fk" FOREIGN KEY ("organization_id","income_account_id") REFERENCES "public"."accounts"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD CONSTRAINT "recurring_profiles_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD CONSTRAINT "recurring_profiles_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD CONSTRAINT "recurring_profiles_contact_fk" FOREIGN KEY ("organization_id","contact_id") REFERENCES "public"."contacts"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_events_document_idx" ON "document_events" USING btree ("organization_id","document_id","at");--> statement-breakpoint
CREATE INDEX "document_payments_document_idx" ON "document_payments" USING btree ("organization_id","document_id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_payments_stripe_key" ON "document_payments" USING btree ("stripe_payment_intent_id") WHERE "document_payments"."stripe_payment_intent_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "document_presets_org_name_key" ON "document_presets" USING btree ("organization_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "documents_org_kind_number_key" ON "documents" USING btree ("organization_id","kind","number") WHERE "documents"."number" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "documents_share_token_key" ON "documents" USING btree ("share_token") WHERE "documents"."share_token" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "documents_storage_key" ON "documents" USING btree ("storage_key") WHERE "documents"."storage_key" is not null;--> statement-breakpoint
CREATE INDEX "documents_org_kind_status_idx" ON "documents" USING btree ("organization_id","kind","status");--> statement-breakpoint
CREATE INDEX "documents_org_contact_idx" ON "documents" USING btree ("organization_id","contact_id");--> statement-breakpoint
CREATE INDEX "documents_org_due_idx" ON "documents" USING btree ("organization_id","due_date");--> statement-breakpoint
CREATE INDEX "documents_org_issue_idx" ON "documents" USING btree ("organization_id","issue_date");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_items_org_name_key" ON "invoice_items" USING btree ("organization_id",lower("name")) WHERE not "invoice_items"."is_archived";--> statement-breakpoint
CREATE UNIQUE INDEX "invoicing_settings_stripe_account_key" ON "invoicing_settings" USING btree ("stripe_account_id") WHERE "invoicing_settings"."stripe_account_id" is not null;--> statement-breakpoint
CREATE INDEX "recurring_profiles_next_idx" ON "recurring_profiles" USING btree ("organization_id","status","next_on");--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_source_valid" CHECK ("journal_entries"."source" in ('manual', 'reversal', 'bank_import', 'wave_import', 'import', 'settlement', 'cogs', 'opening_stock', 'noon', 'purchase', 'ebay', 'stock_removal', 'walmart', 'invoice', 'invoice_payment'));--> statement-breakpoint
ALTER TABLE "subscription_items" ADD CONSTRAINT "subscription_items_key_valid" CHECK ("subscription_items"."item_key" in ('books', 'seller', 'seller_reviews', 'seller_stock', 'seller_plus', 'reviews_only', 'invoicing_free', 'invoicing_pro', 'books_invoicing_pro', 'stock', 'reviews'));--> statement-breakpoint
CREATE POLICY "document_events_tenant_isolation" ON "document_events" AS PERMISSIVE FOR ALL TO public USING ("document_events"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("document_events"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "document_lines_tenant_isolation" ON "document_lines" AS PERMISSIVE FOR ALL TO public USING ("document_lines"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("document_lines"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "document_payments_tenant_isolation" ON "document_payments" AS PERMISSIVE FOR ALL TO public USING ("document_payments"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("document_payments"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "document_presets_tenant_isolation" ON "document_presets" AS PERMISSIVE FOR ALL TO public USING ("document_presets"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("document_presets"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "document_series_tenant_isolation" ON "document_series" AS PERMISSIVE FOR ALL TO public USING ("document_series"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("document_series"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "documents_tenant_isolation" ON "documents" AS PERMISSIVE FOR ALL TO public USING ("documents"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("documents"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "invoice_items_tenant_isolation" ON "invoice_items" AS PERMISSIVE FOR ALL TO public USING ("invoice_items"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("invoice_items"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "invoice_templates_tenant_isolation" ON "invoice_templates" AS PERMISSIVE FOR ALL TO public USING ("invoice_templates"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("invoice_templates"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "invoicing_settings_tenant_isolation" ON "invoicing_settings" AS PERMISSIVE FOR ALL TO public USING ("invoicing_settings"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("invoicing_settings"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "recurring_profiles_tenant_isolation" ON "recurring_profiles" AS PERMISSIVE FOR ALL TO public USING ("recurring_profiles"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("recurring_profiles"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
-- The customer's link to a document (the hosted page) carries only its token. This finds the
-- company and document for a token, without opening any tenant's rows; the page then reads the
-- document inside that company (withOrg).
CREATE OR REPLACE FUNCTION document_by_token(p_token text)
RETURNS TABLE (organization_id uuid, document_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT d.organization_id, d.id FROM documents d
  WHERE d.share_token = p_token AND d.status <> 'draft'
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION document_by_token(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION document_by_token(text) TO app_runtime;--> statement-breakpoint
-- Companies the invoicing job has work for: recurring invoices due, or open documents past or
-- near their due date with reminders on.
CREATE OR REPLACE FUNCTION invoicing_due_orgs() RETURNS TABLE (organization_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.organization_id FROM recurring_profiles r
  WHERE r.status = 'active' AND r.next_on IS NOT NULL AND r.next_on <= current_date
  UNION
  SELECT d.organization_id FROM documents d
  WHERE d.status IN ('issued', 'sent', 'viewed', 'partly_paid')
    AND d.due_date IS NOT NULL AND d.due_date <= current_date + 7
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION invoicing_due_orgs() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION invoicing_due_orgs() TO app_runtime;

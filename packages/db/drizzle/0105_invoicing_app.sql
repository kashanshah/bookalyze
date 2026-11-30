ALTER TABLE "invoicing_settings" ADD COLUMN "seller_email" text;--> statement-breakpoint
ALTER TABLE "invoicing_settings" ADD COLUMN "seller_phone" text;--> statement-breakpoint
ALTER TABLE "invoicing_settings" ADD COLUMN "seller_website" text;--> statement-breakpoint
ALTER TABLE "invoicing_settings" ADD CONSTRAINT "invoicing_settings_seller_contact_length" CHECK (coalesce(length("invoicing_settings"."seller_email"), 0) <= 200 and coalesce(length("invoicing_settings"."seller_phone"), 0) <= 60 and coalesce(length("invoicing_settings"."seller_website"), 0) <= 200);--> statement-breakpoint
-- Invoicing is free on every plan (docs/INVOICING.md): switch it on for every company, once.
-- Until now the module was "coming soon", so an "off" row was never a company's own choice.
-- Idempotent: running it again changes nothing.
INSERT INTO "organization_modules" ("organization_id", "module_key", "enabled", "updated_at")
SELECT o."id", 'invoicing', true, now() FROM "organization" o
ON CONFLICT ("organization_id", "module_key") DO UPDATE SET "enabled" = true, "updated_at" = now()
  WHERE "organization_modules"."enabled" = false;

CREATE TABLE "channel_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"channel_id" uuid NOT NULL,
	"name" text NOT NULL,
	"prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"created_by" uuid,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "channel_keys_key_hash_key" UNIQUE("key_hash"),
	CONSTRAINT "channel_keys_org_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "channel_keys_name_present" CHECK (length(trim("channel_keys"."name")) between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "channel_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "connections" DROP CONSTRAINT "connections_provider_valid";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "website_order" jsonb;--> statement-breakpoint
ALTER TABLE "channel_keys" ADD CONSTRAINT "channel_keys_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_keys" ADD CONSTRAINT "channel_keys_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_keys" ADD CONSTRAINT "channel_keys_channel_fk" FOREIGN KEY ("organization_id","channel_id") REFERENCES "public"."sales_channels"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "channel_keys_channel_idx" ON "channel_keys" USING btree ("channel_id");--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_provider_valid" CHECK ("connections"."provider" in ('wise', 'csv', 'amazon_sp', 'noon', 'ebay', 'walmart', 'amazon_ads', 'walmart_ads', 'woocommerce', 'shopify', 'orders_api'));--> statement-breakpoint
CREATE POLICY "channel_keys_tenant_isolation" ON "channel_keys" AS PERMISSIVE FOR ALL TO public USING ("channel_keys"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("channel_keys"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
-- Checking a site key on an Orders API request, before the company is known: finds the one key
-- with this hash (and nothing else), with its company, channel and whether the channel is on.
CREATE OR REPLACE FUNCTION channel_key_lookup(p_hash text)
RETURNS TABLE (id uuid, organization_id uuid, channel_id uuid, revoked_at timestamptz, channel_active boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT k.id, k.organization_id, k.channel_id, k.revoked_at, c.is_active
  FROM channel_keys k JOIN sales_channels c ON c.id = k.channel_id
  WHERE k.key_hash = p_hash
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION channel_key_lookup(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION channel_key_lookup(text) TO app_runtime;--> statement-breakpoint
-- When a site key was last used, at most once a minute (no write on every request).
CREATE OR REPLACE FUNCTION channel_key_touch(p_id uuid) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  UPDATE channel_keys SET last_used_at = now()
  WHERE id = p_id AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION channel_key_touch(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION channel_key_touch(uuid) TO app_runtime;

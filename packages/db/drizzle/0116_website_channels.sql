ALTER TABLE "sales_channels" DROP CONSTRAINT "sales_channels_kind_valid";--> statement-breakpoint
ALTER TABLE "sales_channels" ADD COLUMN "website_platform" text;--> statement-breakpoint
CREATE UNIQUE INDEX "sales_channels_website_marketplace_key" ON "sales_channels" USING btree ("organization_id","marketplace_id") WHERE "sales_channels"."kind" = 'website';--> statement-breakpoint
ALTER TABLE "sales_channels" ADD CONSTRAINT "sales_channels_website_platform_valid" CHECK (case when "sales_channels"."kind" = 'website'
        then "sales_channels"."website_platform" is not null
          and "sales_channels"."website_platform" in ('shopify', 'woocommerce', 'custom')
          and "sales_channels"."marketplace_id" is not null
        else "sales_channels"."website_platform" is null end);--> statement-breakpoint
ALTER TABLE "sales_channels" ADD CONSTRAINT "sales_channels_kind_valid" CHECK ("sales_channels"."kind" in ('amazon', 'noon', 'ebay', 'walmart', 'website'));
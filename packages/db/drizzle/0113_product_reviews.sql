CREATE TABLE "product_reviews" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid,
	"rating" integer NOT NULL,
	"comment" text,
	"display_name" text NOT NULL,
	"display_detail" text,
	"may_publish" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_reviews_rating_valid" CHECK ("product_reviews"."rating" between 1 and 5),
	CONSTRAINT "product_reviews_status_valid" CHECK ("product_reviews"."status" in ('new', 'published', 'hidden')),
	CONSTRAINT "product_reviews_comment_length" CHECK (length("product_reviews"."comment") <= 1500),
	CONSTRAINT "product_reviews_name_length" CHECK (length(trim("product_reviews"."display_name")) between 1 and 80),
	CONSTRAINT "product_reviews_detail_length" CHECK (length("product_reviews"."display_detail") <= 120),
	CONSTRAINT "product_reviews_publish_allowed" CHECK ("product_reviews"."status" <> 'published' or "product_reviews"."may_publish")
);
--> statement-breakpoint
ALTER TABLE "product_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_reviews_status_idx" ON "product_reviews" USING btree ("status","created_at");--> statement-breakpoint
CREATE POLICY "product_reviews_own" ON "product_reviews" AS PERMISSIVE FOR ALL TO public USING ("product_reviews"."user_id" = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK ("product_reviews"."user_id" = nullif(current_setting('app.user_id', true), '')::uuid and "product_reviews"."status" = 'new');--> statement-breakpoint
CREATE POLICY "product_reviews_support_desk" ON "product_reviews" AS PERMISSIVE FOR ALL TO public USING (current_setting('app.support_desk', true) = 'on') WITH CHECK (current_setting('app.support_desk', true) = 'on');--> statement-breakpoint
-- What bookalyze.com shows: published reviews the person allowed, and only the fields on the page
-- (no person or company IDs, no email).
CREATE OR REPLACE FUNCTION published_product_reviews()
RETURNS TABLE (rating integer, comment text, display_name text, display_detail text, published_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.rating, r.comment, r.display_name, r.display_detail, r.published_at
  FROM product_reviews r
  WHERE r.status = 'published' AND r.may_publish
  ORDER BY r.published_at DESC
  LIMIT 50
$$;

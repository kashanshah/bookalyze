ALTER TABLE "recurring_profiles" ADD COLUMN "collection" text DEFAULT 'invoice' NOT NULL;--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD COLUMN "cancel_policy" text DEFAULT 'anytime' NOT NULL;--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD COLUMN "subscription_status" text;--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD COLUMN "stripe_customer_id" text;--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD COLUMN "stripe_payment_method_id" text;--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD COLUMN "card_label" text;--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD COLUMN "subscribed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD COLUMN "consent" jsonb;--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD COLUMN "cancelled_by" text;--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD CONSTRAINT "recurring_profiles_collection_valid" CHECK ("recurring_profiles"."collection" in ('invoice', 'subscription'));--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD CONSTRAINT "recurring_profiles_cancel_policy_valid" CHECK ("recurring_profiles"."cancel_policy" in ('anytime', 'end_of_term'));--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD CONSTRAINT "recurring_profiles_subscription_status_valid" CHECK ("recurring_profiles"."subscription_status" is null or "recurring_profiles"."subscription_status" in ('pending', 'active', 'cancelled'));--> statement-breakpoint
ALTER TABLE "recurring_profiles" ADD CONSTRAINT "recurring_profiles_cancelled_by_valid" CHECK ("recurring_profiles"."cancelled_by" is null or "recurring_profiles"."cancelled_by" in ('customer', 'company'));
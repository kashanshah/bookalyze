ALTER TABLE "contacts" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "contact_name" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_kind_valid" CHECK ("contacts"."kind" is null or "contacts"."kind" in ('person', 'business'));--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_contact_name_business" CHECK ("contacts"."contact_name" is null or "contacts"."kind" = 'business');
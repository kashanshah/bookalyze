-- A late fee is its own debit note referring to the invoice (docs/INVOICING.md §2).
ALTER TABLE "documents" DROP CONSTRAINT "documents_source_valid";--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_source_valid" CHECK ("documents"."source" in ('manual', 'recurring', 'converted', 'marketplace_order', 'api', 'bulk', 'late_fee'));
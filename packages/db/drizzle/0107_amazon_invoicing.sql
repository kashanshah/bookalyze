CREATE UNIQUE INDEX "documents_marketplace_order_key" ON "documents" USING btree ("organization_id","source_id") WHERE "documents"."source" = 'marketplace_order';--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_marketplace_never_posts" CHECK ("documents"."source" <> 'marketplace_order' or "documents"."journal_entry_id" is null);--> statement-breakpoint
-- Invoicing PR 8: order invoices become documents (source 'marketplace_order', source_id = the
-- order's id). Each order_invoices row is copied with its id, number, printed number, stored PDF
-- (storage key and file name) and when it was sent, so links, files and numbers stay exactly as
-- they were. They're invoices issued already paid: the sale is in the books through settlements,
-- so they never post (documents_marketplace_never_posts).
--
-- Idempotent and safe to re-run: an order that already has its document is skipped. The app
-- calls it for one order (p_order) when it meets an invoice the deploy didn't move yet (one an
-- older app version saved while this one deployed); it runs as the caller, so row-level
-- security keeps it to the caller's company. order_invoices stays, unchanged and deprecated, so
-- a rollback still finds every invoice. A number already used by another document is never
-- taken twice (the shared series makes that impossible; the check is a belt and braces).
CREATE OR REPLACE FUNCTION move_order_invoices_to_documents(p_order uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
  moved integer;
BEGIN
  WITH legacy AS (
    SELECT
      oi.*,
      coalesce(nullif(oi.snapshot->>'number', ''), 'INV-' || lpad(oi.invoice_number::text, 4, '0')) AS number_text
    FROM order_invoices oi
    WHERE (p_order IS NULL OR oi.order_id = p_order)
      AND NOT EXISTS (
        SELECT 1 FROM documents d
        WHERE d.organization_id = oi.organization_id
          AND d.source = 'marketplace_order'
          AND d.source_id = oi.order_id::text
      )
      AND NOT EXISTS (
        SELECT 1 FROM documents d
        WHERE d.organization_id = oi.organization_id
          AND d.kind = 'invoice'
          AND d.number = oi.invoice_number
      )
      AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.id = oi.id)
  ),
  inserted AS (
    INSERT INTO documents (
      id, organization_id, kind, number, number_text, status, currency, issue_date, title,
      reference, notes, shipping, subtotal, discount_total, tax_total, total, amount_paid,
      builtin_template, data, source, source_id, storage_key, file_name, issued_at, sent_at,
      paid_at, created_by, updated_by, created_at, updated_at
    )
    SELECT
      l.id,
      l.organization_id,
      'invoice',
      l.invoice_number,
      l.number_text,
      'paid',
      l.currency,
      coalesce((l.snapshot->>'invoiceDate')::date, l.created_at::date),
      l.title,
      nullif(l.snapshot->>'orderNumber', ''),
      nullif(l.snapshot->>'paymentNote', ''),
      (l.snapshot->>'shipping')::numeric,
      coalesce((SELECT sum((line->>'amount')::numeric) FROM jsonb_array_elements(l.snapshot->'lines') line), 0),
      coalesce((l.snapshot->>'discounts')::numeric, 0) + coalesce((l.snapshot->>'shippingDiscount')::numeric, 0),
      coalesce((l.snapshot->'tax'->>'amount')::numeric, 0),
      coalesce((l.snapshot->>'total')::numeric, 0),
      coalesce((l.snapshot->>'total')::numeric, 0),
      'amazon_order',
      jsonb_build_object(
        'orderInvoice', l.snapshot || jsonb_build_object('number', l.number_text),
        'orderId', l.order_id::text,
        'order', jsonb_build_object(
          'orderNumber', l.snapshot->>'orderNumber',
          'marketplace', l.snapshot->>'marketplace',
          'purchasedOn', l.snapshot->>'purchasedOn'
        ),
        'movedFrom', 'order_invoices'
      ),
      'marketplace_order',
      l.order_id::text,
      l.storage_key,
      l.file_name,
      l.created_at,
      l.sent_at,
      l.created_at,
      l.created_by,
      l.updated_by,
      l.created_at,
      l.updated_at
    FROM legacy l
    ON CONFLICT DO NOTHING
    RETURNING id, organization_id, number_text, total, created_at, created_by, sent_at
  ),
  issued AS (
    INSERT INTO document_events (organization_id, document_id, type, user_id, data, at)
    SELECT i.organization_id, i.id, 'issued', i.created_by,
      jsonb_build_object('number', i.number_text, 'total', i.total::text, 'journalEntryId', NULL, 'source', 'marketplace_order'),
      i.created_at
    FROM inserted i
    RETURNING 1
  ),
  sent AS (
    INSERT INTO document_events (organization_id, document_id, type, user_id, data, at)
    SELECT i.organization_id, i.id, 'sent', NULL, jsonb_build_object('how', 'amazon'), i.sent_at
    FROM inserted i
    WHERE i.sent_at IS NOT NULL
    RETURNING 1
  )
  SELECT count(*) INTO moved FROM inserted;
  RETURN moved;
END;
$$;
--> statement-breakpoint
SELECT move_order_invoices_to_documents();
--> statement-breakpoint
COMMENT ON TABLE "order_invoices" IS 'Deprecated (Invoicing PR 8): order invoices are documents with source marketplace_order. Kept read-only for rollback; drop in a later release.';

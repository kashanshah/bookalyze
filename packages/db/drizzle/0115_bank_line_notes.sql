-- Transactions already synced from a bank get the Notes that new ones now get on sync
-- (core bankNotes): the bank's description, who it came from or went to, the payment
-- reference, the fee taken out and Wise's own transaction number. Notes someone already wrote
-- are kept.
WITH lines AS (
  SELECT DISTINCT ON (l."journal_entry_id")
    l."organization_id",
    l."journal_entry_id",
    l."amount",
    l."fee",
    l."currency",
    NULLIF(regexp_replace(trim(l."description"), '\s+', ' ', 'g'), '') AS description,
    NULLIF(regexp_replace(trim(coalesce(l."counterparty", '')), '\s+', ' ', 'g'), '') AS counterparty,
    NULLIF(regexp_replace(trim(coalesce(l."reference", '')), '\s+', ' ', 'g'), '') AS reference,
    substring(l."external_id" FROM '^wise:[^:]+:(.+?)(?::(?:credit|debit))?$') AS wise_id,
    l."external_id" LIKE 'wise:%' AS is_wise,
    coalesce(c."minor_units", 2) AS places
  FROM "bank_lines" l
  LEFT JOIN "currencies" c ON c."code" = l."currency"
  WHERE l."status" = 'posted' AND l."journal_entry_id" IS NOT NULL
  ORDER BY l."journal_entry_id", l."created_at" DESC
),
parts AS (
  SELECT
    *,
    CASE WHEN counterparty IS NOT NULL AND lower(counterparty) IS DISTINCT FROM lower(description)
      THEN CASE WHEN "amount" > 0 THEN 'From: ' ELSE 'To: ' END || counterparty END AS who,
    CASE WHEN reference IS NOT NULL AND lower(reference) IS DISTINCT FROM lower(description)
      THEN 'Reference: ' || reference END AS ref,
    CASE WHEN "fee" > 0
      THEN CASE WHEN is_wise THEN 'Wise' ELSE 'Bank' END || ' fee: '
        || round("fee", least(places, 4))::text || ' ' || "currency" END AS fee_text,
    CASE WHEN wise_id IS NOT NULL THEN 'Wise transaction: ' || wise_id END AS wise_text
  FROM lines
)
INSERT INTO "transaction_notes" ("organization_id", "journal_entry_id", "notes")
SELECT
  "organization_id",
  "journal_entry_id",
  left(concat_ws(E'\n',
    CASE WHEN description IS NOT NULL
      THEN CASE WHEN is_wise THEN 'Wise' ELSE 'Bank' END || ': ' || description END,
    who, ref, fee_text, wise_text), 5000)
FROM parts
WHERE coalesce(who, ref, fee_text, wise_text) IS NOT NULL OR length(description) > 200
ON CONFLICT ("journal_entry_id") DO NOTHING;

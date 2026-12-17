import { formatDecimal, parseDecimal } from "../money";
import { documentKindInfo, type InvoiceDocumentKind } from "./kinds";
import { type DocumentStatus, isOpen } from "./status";
import { escapeHtml, escapeMultiline } from "./templates/escape";
import { formatDocumentDate, formatMoneyText } from "./templates/format";

/**
 * Customer statements: everything a customer was billed and paid in one currency over a period,
 * with the balance carried in, the balance at the end and how old what's owed is.
 *
 * - Invoices, debit notes, commercial and deposit invoices add to the balance; credit notes take
 *   it off. Sales receipts are paid on the spot and left out; so are quotes, proformas, delivery
 *   notes, drafts and void documents.
 * - Payments take it off. A credit note applied to an invoice is already counted as the credit
 *   note, so that application isn't counted again.
 * - Refunds (negative payments, e.g. refunded in Stripe) put it back: shown as "Refund for …" in
 *   the billed column, and counted off "Paid and credited" rather than as billed.
 */

export type StatementDocument = {
  id: string;
  kind: InvoiceDocumentKind;
  numberText: string | null;
  status: DocumentStatus;
  issueDate: string;
  dueDate: string | null;
  total: string;
  amountPaid: string;
};

export type StatementPayment = {
  documentId: string;
  documentNumber: string | null;
  paidOn: string;
  amount: string;
  method: string;
  reference: string | null;
  /** Set when a credit note paid it: left out (the credit note is the line). */
  creditDocumentId: string | null;
};

export type CustomerStatementLine = {
  date: string;
  /** A refund is money given back (a Stripe refund): it adds to the balance again. */
  type: "document" | "payment" | "refund";
  kind: InvoiceDocumentKind | null;
  /** "Invoice INV-0012", "Payment for INV-0012". */
  description: string;
  /** Adds to the balance (billed). */
  charge: string;
  /** Takes off the balance (paid or credited). */
  credit: string;
  balance: string;
  documentId: string;
};

export const STATEMENT_AGING_BUCKETS = ["current", "1_30", "31_60", "61_90", "over_90"] as const;
export type StatementAgingBucket = (typeof STATEMENT_AGING_BUCKETS)[number];

export const STATEMENT_AGING_LABELS: Record<StatementAgingBucket, string> = {
  current: "Not yet due",
  "1_30": "1–30 days",
  "31_60": "31–60 days",
  "61_90": "61–90 days",
  over_90: "Over 90 days",
};

export type CustomerStatement = {
  from: string;
  to: string;
  currency: string;
  opening: string;
  billed: string;
  paid: string;
  closing: string;
  lines: CustomerStatementLine[];
  aging: Record<StatementAgingBucket, string>;
  /** Everything still owed on open documents (the sum of the aging buckets). */
  due: string;
};

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** The bucket for an amount due on `dueDate`, seen on `asOf`. */
export function agingBucketFor(dueDate: string | null, asOf: string): StatementAgingBucket {
  if (!dueDate || dueDate >= asOf) return "current";
  const late = daysBetween(dueDate, asOf);
  if (late <= 30) return "1_30";
  if (late <= 60) return "31_60";
  if (late <= 90) return "61_90";
  return "over_90";
}

/** What's still owed on open documents, by how late it is on `asOf`. */
export function agingOf(
  documents: readonly StatementDocument[],
  asOf: string,
): { buckets: Record<StatementAgingBucket, string>; due: string } {
  const totals: Record<StatementAgingBucket, bigint> = {
    current: 0n,
    "1_30": 0n,
    "31_60": 0n,
    "61_90": 0n,
    over_90: 0n,
  };
  let due = 0n;
  for (const d of documents) {
    if (documentKindInfo(d.kind).posting !== "receivable") continue;
    if (!isOpen(d.status) || d.issueDate > asOf) continue;
    const owed = parseDecimal(d.total) - parseDecimal(d.amountPaid);
    if (owed <= 0n) continue;
    totals[agingBucketFor(d.dueDate, asOf)] += owed;
    due += owed;
  }
  const buckets = Object.fromEntries(
    STATEMENT_AGING_BUCKETS.map((b) => [b, formatDecimal(totals[b])]),
  ) as Record<StatementAgingBucket, string>;
  return { buckets, due: formatDecimal(due) };
}

/** The sign a document carries on a statement: +1 billed, -1 credited, 0 left out. */
function signOf(d: StatementDocument): 1n | -1n | 0n {
  if (d.status === "draft" || d.status === "void") return 0n;
  const posting = documentKindInfo(d.kind).posting;
  if (posting === "receivable") return 1n;
  if (posting === "reverse") return -1n;
  return 0n;
}

export function buildStatement(input: {
  from: string;
  to: string;
  currency: string;
  documents: readonly StatementDocument[];
  payments: readonly StatementPayment[];
}): CustomerStatement {
  const { from, to } = input;
  const counted = new Map(input.documents.filter((d) => signOf(d) !== 0n).map((d) => [d.id, d]));
  // Payments on what was billed, and money paid back (refunds, stored negative) on anything:
  // a refunded payment or credit paid out from a credit note raises the balance again.
  const payments = input.payments.filter((p) => {
    if (p.creditDocumentId || !counted.has(p.documentId)) return false;
    const sign = signOf(counted.get(p.documentId) as StatementDocument);
    return sign === 1n || (sign === -1n && parseDecimal(p.amount) < 0n);
  });

  let opening = 0n;
  for (const d of counted.values()) {
    if (d.issueDate < from) opening += signOf(d) * parseDecimal(d.total);
  }
  for (const p of payments) if (p.paidOn < from) opening -= parseDecimal(p.amount);

  type Entry = {
    date: string;
    order: number;
    line: Omit<CustomerStatementLine, "balance">;
    delta: bigint;
    /** Counts towards "Paid and credited" (payments, credit notes and refunds) or billed. */
    paidSide: boolean;
  };
  const entries: Entry[] = [];
  for (const d of counted.values()) {
    if (d.issueDate < from || d.issueDate > to) continue;
    const amount = parseDecimal(d.total);
    const sign = signOf(d);
    const label = documentKindInfo(d.kind).label;
    entries.push({
      date: d.issueDate,
      order: 0,
      delta: sign * amount,
      paidSide: sign < 0n,
      line: {
        date: d.issueDate,
        type: "document",
        kind: d.kind,
        description: `${label} ${d.numberText ?? ""}`.trim(),
        charge: formatDecimal(sign > 0n ? amount : 0n),
        credit: formatDecimal(sign < 0n ? amount : 0n),
        documentId: d.id,
      },
    });
  }
  for (const p of payments) {
    if (p.paidOn < from || p.paidOn > to) continue;
    const amount = parseDecimal(p.amount);
    const refund = amount < 0n;
    const size = refund ? -amount : amount;
    const about = `${p.documentNumber ? ` for ${p.documentNumber}` : ""}${p.reference ? ` (${p.reference})` : ""}`;
    entries.push({
      date: p.paidOn,
      order: 1,
      delta: -amount,
      paidSide: true,
      line: {
        date: p.paidOn,
        type: refund ? "refund" : "payment",
        kind: null,
        description: `${refund ? "Refund" : p.method === "discount" ? "Early-payment discount" : p.method === "bank_fee" ? "Bank charges on the payment" : "Payment"}${about}`,
        charge: formatDecimal(refund ? size : 0n),
        credit: formatDecimal(refund ? 0n : size),
        documentId: p.documentId,
      },
    });
  }
  entries.sort((a, b) => (a.date === b.date ? a.order - b.order : a.date < b.date ? -1 : 1));

  let running = opening;
  let billed = 0n;
  let paid = 0n;
  const lines: CustomerStatementLine[] = entries.map((e) => {
    running += e.delta;
    if (e.paidSide) paid -= e.delta;
    else billed += e.delta;
    return { ...e.line, balance: formatDecimal(running) };
  });

  const aging = agingOf([...counted.values()], to);
  return {
    from,
    to,
    currency: input.currency,
    opening: formatDecimal(opening),
    billed: formatDecimal(billed),
    paid: formatDecimal(paid),
    closing: formatDecimal(running),
    lines,
    aging: aging.buckets,
    due: aging.due,
  };
}

// ---------------------------------------------------------------------------------------------
// Printing

export type StatementParty = {
  name: string;
  /** A business's contact person, printed "Attn: …". */
  contactName?: string | null;
  address?: string | null;
  email?: string | null;
  taxNumber?: string | null;
};

const SAFE_COLOR = /^#[0-9a-f]{3,8}$/i;

/**
 * The statement as a self-contained HTML page (no scripts, no external requests: the logo comes
 * in as a data: URL), for the screen and for Chromium to print.
 */
export function renderStatementHtml(input: {
  statement: CustomerStatement;
  seller: StatementParty;
  customer: StatementParty;
  accentColor?: string | null;
  logoUrl?: string | null;
  badge: boolean;
  fontFamily?: string;
}): string {
  const s = input.statement;
  const accent =
    input.accentColor && SAFE_COLOR.test(input.accentColor) ? input.accentColor : "#4C55CA";
  const money = (v: string) => escapeHtml(formatMoneyText(v, s.currency));
  const date = (v: string) => escapeHtml(formatDocumentDate(v));
  const logo =
    input.logoUrl && /^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/i.test(input.logoUrl)
      ? `<img class="logo" src="${escapeHtml(input.logoUrl)}" alt="">`
      : "";
  const party = (p: StatementParty) =>
    [
      `<strong>${escapeHtml(p.name)}</strong>`,
      p.contactName ? `<span>Attn: ${escapeHtml(p.contactName)}</span>` : "",
      p.address ? `<span>${escapeMultiline(p.address)}</span>` : "",
      p.email ? `<span>${escapeHtml(p.email)}</span>` : "",
      p.taxNumber ? `<span>Tax number ${escapeHtml(p.taxNumber)}</span>` : "",
    ]
      .filter(Boolean)
      .join("");
  const rows = s.lines.length
    ? s.lines
        .map(
          (l) => `<tr>
  <td>${date(l.date)}</td>
  <td>${escapeHtml(l.description)}</td>
  <td class="num">${parseDecimal(l.charge) ? money(l.charge) : ""}</td>
  <td class="num">${parseDecimal(l.credit) ? money(l.credit) : ""}</td>
  <td class="num">${money(l.balance)}</td>
</tr>`,
        )
        .join("\n")
    : `<tr><td colspan="5" class="empty">Nothing billed or paid in this period.</td></tr>`;
  const aging = STATEMENT_AGING_BUCKETS.map(
    (b) =>
      `<div><span>${escapeHtml(STATEMENT_AGING_LABELS[b])}</span><strong>${money(s.aging[b])}</strong></div>`,
  ).join("");
  const font =
    input.fontFamily ??
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Statement for ${escapeHtml(input.customer.name)}</title>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ${font}; color: #14151f; font-size: 12px; line-height: 1.5; background: #fff; }
  .page { max-width: 820px; margin: 0 auto; padding: 32px 28px; }
  header { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; border-bottom: 2px solid ${accent}; padding-bottom: 18px; }
  .logo { max-height: 56px; max-width: 200px; display: block; margin-bottom: 10px; }
  h1 { margin: 0; font-size: 26px; letter-spacing: -0.02em; color: ${accent}; }
  .period { color: #696b78; margin-top: 4px; }
  .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin: 22px 0; }
  .parties div { display: grid; gap: 2px; }
  .label { text-transform: uppercase; letter-spacing: 0.08em; font-size: 10px; color: #696b78; margin-bottom: 4px; }
  .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1px; background: #e6e6ea; border: 1px solid #e6e6ea; border-radius: 10px; overflow: hidden; margin-bottom: 22px; }
  .summary div { background: #fff; padding: 12px 14px; display: grid; gap: 2px; }
  .summary span { color: #696b78; font-size: 11px; }
  .summary strong { font-size: 15px; font-variant-numeric: tabular-nums; }
  .summary .closing strong { color: ${accent}; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: start; font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #696b78; font-weight: 600; padding: 8px 6px; border-bottom: 1px solid #e6e6ea; }
  td { padding: 8px 6px; border-bottom: 1px solid #f0f0f3; vertical-align: top; }
  .num { text-align: end; font-variant-numeric: tabular-nums; white-space: nowrap; }
  th.num { text-align: end; }
  .opening td { color: #696b78; }
  .empty { text-align: center; color: #696b78; padding: 24px; }
  .aging { margin-top: 24px; display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
  .aging div { border: 1px solid #e6e6ea; border-radius: 8px; padding: 8px 10px; display: grid; gap: 2px; }
  .aging span { color: #696b78; font-size: 10px; }
  .aging strong { font-variant-numeric: tabular-nums; }
  footer { margin-top: 28px; color: #696b78; font-size: 10px; display: flex; justify-content: space-between; }
  @media (max-width: 560px) { .parties, .summary { grid-template-columns: 1fr 1fr; } .aging { grid-template-columns: 1fr 1fr; } .page { padding: 20px 14px; } }
</style>
</head>
<body>
<div class="page">
  <header>
    <div>${logo}<div>${party(input.seller)}</div></div>
    <div style="text-align:end">
      <h1>Statement</h1>
      <div class="period">${date(s.from)} – ${date(s.to)}</div>
    </div>
  </header>
  <section class="parties">
    <div><div class="label">Statement for</div>${party(input.customer)}</div>
    <div style="text-align:end"><div class="label">Amount due</div><strong style="font-size:22px">${money(s.due)}</strong></div>
  </section>
  <section class="summary">
    <div><span>Balance on ${date(s.from)}</span><strong>${money(s.opening)}</strong></div>
    <div><span>Billed</span><strong>${money(s.billed)}</strong></div>
    <div><span>Paid and credited</span><strong>${money(s.paid)}</strong></div>
    <div class="closing"><span>Balance on ${date(s.to)}</span><strong>${money(s.closing)}</strong></div>
  </section>
  <table>
    <thead><tr><th>Date</th><th>Details</th><th class="num">Billed</th><th class="num">Paid</th><th class="num">Balance</th></tr></thead>
    <tbody>
      <tr class="opening"><td>${date(s.from)}</td><td>Balance brought forward</td><td></td><td></td><td class="num">${money(s.opening)}</td></tr>
      ${rows}
    </tbody>
  </table>
  <section class="aging">${aging}</section>
  <footer><span>${escapeHtml(input.seller.name)}</span>${input.badge ? "<span>Made with Bookalyze</span>" : "<span></span>"}</footer>
</div>
</body>
</html>`;
}

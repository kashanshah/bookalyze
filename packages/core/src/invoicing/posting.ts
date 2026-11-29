import type { JournalLineInput, PreparedEntry, PreparedLine } from "../accounting/journal";
import { minorUnits } from "../currency";
import {
  AMOUNT_SCALE,
  convertUnits,
  divRound,
  formatDecimal,
  parseDecimal,
  RATE_SCALE,
  roundUnits,
} from "../money";
import { documentKindInfo, type InvoiceDocumentKind } from "./kinds";
import { addDaysToDate, dueDateFor, isPaymentTerms } from "./terms";
import type { LineType } from "./totals";

/**
 * How Invoicing documents reach the books (docs/INVOICING.md §6). Pure: the server resolves the
 * accounts and passes them in; these functions only decide the lines.
 *
 * - Issuing an invoice, debit note, commercial or deposit invoice: Dr Accounts receivable,
 *   Cr each income account (per line), Cr each tax rate's account.
 * - A credit note: the same, reversed.
 * - A sales receipt paid into a bank or cash account: Dr that account instead of receivable.
 * - A payment: Dr the bank, Cr receivable. When the rate on the day paid differs from the rate
 *   on the issue date, the difference goes to exchange gains or losses.
 */

/** One income amount to credit: a priced line (or the shipping) with its resolved account. */
export type PostingIncomeLine = {
  accountId: string;
  /** Without tax, after every discount (`LineTotal.net`); negative for a discount line. */
  net: string;
  taxRateIds: readonly string[];
};

/** Tax charged at one rate (`TaxTotal`), with the rate's own account. */
export type PostingTax = { taxRateId: string; accountId: string; amount: string };

export type DocumentPostingInput = {
  kind: InvoiceDocumentKind;
  /** What the customer owes in all (`DocumentTotals.total`). */
  total: string;
  lines: readonly PostingIncomeLine[];
  taxes: readonly PostingTax[];
  /** Accounts receivable, or the bank or cash account a sales receipt was paid into. */
  counterAccountId: string;
  /** Printed on every line ("INV-0042 · Northwind Studio"). */
  description: string;
};

function units(value: string): bigint {
  return parseDecimal(value || "0", AMOUNT_SCALE);
}

function asLine(
  accountId: string,
  signed: bigint,
  description: string,
  taxRateId?: string,
): JournalLineInput | null {
  if (signed === 0n) return null;
  const amount = formatDecimal(signed < 0n ? -signed : signed, AMOUNT_SCALE);
  return {
    accountId,
    description,
    ...(signed > 0n ? { debit: amount } : { credit: amount }),
    ...(taxRateId ? { taxRateId } : {}),
  };
}

/**
 * The journal lines for issuing a document, ready for `prepareJournalEntry` in the document's
 * currency at its exchange rate. Empty for kinds that don't post (quotes, proformas, delivery
 * notes) and for a document worth nothing.
 *
 * Income is grouped per account (and per first tax rate, so the sales tax report can tell what
 * each rate was charged on). A line with several rates is tagged with its first; the tax lines
 * themselves always carry their own rate.
 */
export function documentPostingLines(input: DocumentPostingInput): JournalLineInput[] {
  const { posting } = documentKindInfo(input.kind);
  if (posting === "none") return [];
  // Receivable and paid: Dr the counter account, Cr income and tax. A credit note flips it.
  const sign = posting === "reverse" ? -1n : 1n;

  const groups = new Map<string, { accountId: string; taxRateId?: string; net: bigint }>();
  for (const line of input.lines) {
    const taxRateId = line.taxRateIds[0];
    const key = `${line.accountId}|${taxRateId ?? ""}`;
    const group = groups.get(key) ?? {
      accountId: line.accountId,
      ...(taxRateId ? { taxRateId } : {}),
      net: 0n,
    };
    group.net += units(line.net);
    groups.set(key, group);
  }

  const lines: (JournalLineInput | null)[] = [
    asLine(input.counterAccountId, sign * units(input.total), input.description),
    ...[...groups.values()].map((g) =>
      asLine(g.accountId, -sign * g.net, input.description, g.taxRateId),
    ),
    ...input.taxes.map((t) =>
      asLine(t.accountId, -sign * units(t.amount), input.description, t.taxRateId),
    ),
  ];
  const kept = lines.filter((l): l is JournalLineInput => l !== null);
  // Nothing to post when the document is worth nothing (only the counter line, or none).
  return kept.length >= 2 ? kept : [];
}

export type PaymentPostingInput = {
  documentCurrency: string;
  baseCurrency: string;
  /** In the document's currency, more than zero. */
  amount: string;
  /**
   * The receivable this payment clears, in the main currency, at the document's own rate. For the
   * payment that settles the document it is exactly what's left on receivable, so receivable ends
   * at zero in the main currency too.
   */
  receivableBase: string;
  /** Main-currency units per unit of the document's currency on the day paid ("1" when same). */
  fxRate: string;
  money: { accountId: string; currency: string | null };
  receivableAccountId: string;
  fxGainAccountId: string;
  fxLossAccountId: string;
  description: string;
};

export type PaymentPosting =
  | { ok: true; entry: PreparedEntry; difference: string }
  | { ok: false; field: string; message: string };

/**
 * The entry for money received against a document: Dr the bank or cash account, Cr receivable,
 * with any exchange difference to gains or losses. The bank line is in the account's own
 * currency: the document's, or the main currency (the bank converted it).
 */
export function paymentPosting(input: PaymentPostingInput): PaymentPosting {
  const docCur = input.documentCurrency;
  const baseCur = input.baseCurrency;
  const baseDecimals = minorUnits(baseCur);
  const amount = units(input.amount);
  if (amount <= 0n) return { ok: false, field: "amount", message: "Enter an amount above zero." };
  const rate = input.fxRate.trim() || "1";
  if (!/^\d+(\.\d+)?$/.test(rate) || parseDecimal(rate, RATE_SCALE) <= 0n) {
    return { ok: false, field: "fxRate", message: "Enter an exchange rate above zero." };
  }
  const moneyCurrency = input.money.currency ?? docCur;
  if (moneyCurrency !== docCur && moneyCurrency !== baseCur) {
    return {
      ok: false,
      field: "accountId",
      message: `That account holds ${moneyCurrency}. Choose an account in ${docCur}${docCur === baseCur ? "" : ` or ${baseCur}`}.`,
    };
  }
  const sameCurrency = docCur === baseCur;
  const moneyBase = sameCurrency ? amount : convertUnits(amount, rate, baseDecimals);
  const receivableBase = sameCurrency ? amount : units(input.receivableBase);

  const lines: PreparedLine[] = [];
  const push = (accountId: string, currency: string, value: bigint, base: bigint) => {
    if (value === 0n && base === 0n) return;
    lines.push({
      index: lines.length,
      accountId,
      description: input.description,
      currency,
      amount: formatDecimal(value),
      baseAmount: formatDecimal(base),
    });
  };
  push(
    input.money.accountId,
    moneyCurrency,
    moneyCurrency === docCur ? amount : moneyBase,
    moneyBase,
  );
  push(input.receivableAccountId, docCur, -amount, -receivableBase);
  // Received more in the main currency than the receivable held: a gain (a credit).
  const difference = moneyBase - receivableBase;
  if (difference !== 0n) {
    push(
      difference > 0n ? input.fxGainAccountId : input.fxLossAccountId,
      baseCur,
      -difference,
      -difference,
    );
  }
  return {
    ok: true,
    difference: formatDecimal(difference),
    entry: {
      currency: docCur,
      fxRate: sameCurrency ? "1" : formatDecimal(parseDecimal(rate, RATE_SCALE), RATE_SCALE),
      total: formatDecimal(amount),
      lines,
    },
  };
}

/** The main-currency value of a document amount at a rate, rounded to the main currency. */
export function baseValue(amount: string, fxRate: string | null, baseCurrency: string): string {
  const rate = fxRate?.trim() || "1";
  return formatDecimal(convertUnits(units(amount), rate, minorUnits(baseCurrency)));
}

/**
 * The part of a credit note's receivable (main currency, signed as booked: a credit is negative)
 * that belongs to the amount of it applied to one invoice: its receivable in proportion to the
 * amount applied, rounded to the main currency's minor units. Adding it to the invoice's own
 * receivable leaves what settling the rest of the invoice must clear, so the exchange difference
 * on the cash received is only the real change in rate.
 */
export function appliedCreditReceivable(input: {
  /** The credit note's receivable lines, main currency, summed (negative for a credit). */
  creditReceivableBase: string;
  /** How much of the credit note was applied to the invoice, in its currency. */
  applied: string;
  /** The credit note's total, in its currency. */
  creditTotal: string;
  baseCurrency: string;
}): string {
  const total = units(input.creditTotal);
  if (total === 0n) return "0";
  const applied = units(input.applied);
  const base = units(input.creditReceivableBase);
  if (applied >= total) return formatDecimal(base);
  return formatDecimal(roundUnits(divRound(base * applied, total), minorUnits(input.baseCurrency)));
}

// ---------------------------------------------------------------------------------------------
// Converting one document into another

/** How long a quote is valid by default. */
export const DEFAULT_QUOTE_VALID_DAYS = 30;

/** Line types a delivery note keeps: goods and the rows that shape them, no money rows. */
const DELIVERY_LINE_TYPES: readonly LineType[] = ["item", "service", "hours", "heading", "text"];

export type ConversionDefaults = {
  issueDate: string;
  dueDate: string | null;
  expiryDate: string | null;
  terms: string | null;
  /** Line types carried over (the others are dropped). */
  lineTypes: readonly LineType[] | "all";
  /** Whether the new document copies the shipping and document discount. */
  keepMoneyExtras: boolean;
};

/**
 * What changes when a document becomes another (`canConvert`): it's dated today, the due or
 * expiry date is worked out again for the new kind, and a delivery note drops the money rows.
 * Customer, currency, lines, notes and references carry over unchanged.
 */
export function conversionDefaults(input: {
  to: InvoiceDocumentKind;
  today: string;
  terms: string | null;
  defaultTerms: string;
}): ConversionDefaults {
  const info = documentKindInfo(input.to);
  const termsValue = input.terms && input.terms !== "custom" ? input.terms : input.defaultTerms;
  const terms = isPaymentTerms(termsValue) ? termsValue : "net_30";
  return {
    issueDate: input.today,
    dueDate: info.hasDueDate ? dueDateFor(input.today, terms) : null,
    expiryDate: info.hasExpiry ? addDaysToDate(input.today, DEFAULT_QUOTE_VALID_DAYS) : null,
    terms: info.hasDueDate ? terms : null,
    lineTypes: input.to === "delivery_note" ? DELIVERY_LINE_TYPES : "all",
    keepMoneyExtras: info.showsPrices,
  };
}

/** The status a source document takes once converted: a quote is accepted, others unchanged. */
export function statusAfterConversion(
  from: InvoiceDocumentKind,
  to: InvoiceDocumentKind,
): "accepted" | "converted" | null {
  if (from === "quote" && (to === "invoice" || to === "deposit_invoice")) return "accepted";
  if (from === "proforma" && to === "invoice") return "converted";
  return null;
}

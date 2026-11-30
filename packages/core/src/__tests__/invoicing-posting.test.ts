import { describe, expect, it } from "vitest";
import { type LedgerAccount, prepareJournalEntry } from "../accounting/journal";
import {
  appliedCreditReceivable,
  baseValue,
  conversionDefaults,
  documentPostingLines,
  paymentPosting,
  statusAfterConversion,
} from "../invoicing/posting";
import { computeTotals } from "../invoicing/totals";

const accounts = new Map<string, LedgerAccount>(
  ["ar", "sales", "services", "gst", "pst", "bank", "usdbank", "gain", "loss"].map((id) => [
    id,
    {
      id,
      name: id,
      currency: id === "bank" ? "CAD" : id === "usdbank" ? "USD" : null,
      isArchived: false,
    },
  ]),
);

function debitsAndCredits(lines: ReturnType<typeof documentPostingLines>) {
  const byAccount: Record<string, string> = {};
  for (const l of lines)
    byAccount[`${l.accountId}${l.taxRateId ? `:${l.taxRateId}` : ""}`] = l.debit
      ? `+${l.debit}`
      : `-${l.credit}`;
  return byAccount;
}

describe("documentPostingLines", () => {
  const gst = { id: "g", name: "GST", rate: "5" };
  const pst = { id: "p", name: "PST", rate: "7" };
  const totals = computeTotals({
    currency: "CAD",
    taxMode: "exclusive",
    lines: [
      { type: "item", quantity: "2", unitPrice: "50", taxes: [gst, pst] },
      { type: "service", quantity: "1", unitPrice: "200", taxes: [gst] },
      { type: "discount", quantity: "1", unitPrice: "30", taxes: [gst] },
    ],
    shipping: { amount: "10", taxes: [] },
  });
  const input = {
    total: totals.total,
    lines: [
      { accountId: "sales", net: totals.lines[0]?.net ?? "0", taxRateIds: ["g", "p"] },
      { accountId: "services", net: totals.lines[1]?.net ?? "0", taxRateIds: ["g"] },
      { accountId: "services", net: totals.lines[2]?.net ?? "0", taxRateIds: ["g"] },
      { accountId: "sales", net: totals.shippingNet, taxRateIds: [] },
    ],
    taxes: totals.taxes.map((t) => ({
      taxRateId: t.id,
      accountId: t.id === "g" ? "gst" : "pst",
      amount: t.amount,
    })),
    counterAccountId: "ar",
    description: "INV-0001 · Northwind",
  };

  it("posts an invoice: Dr receivable, Cr income per account and rate, Cr each tax", () => {
    const lines = documentPostingLines({ ...input, kind: "invoice" });
    expect(debitsAndCredits(lines)).toEqual({
      ar: "+300.5000",
      "sales:g": "-100.0000",
      "services:g": "-170.0000",
      sales: "-10.0000",
      "gst:g": "-13.5000",
      "pst:p": "-7.0000",
    });
    const prepared = prepareJournalEntry({ currency: "CAD", baseCurrency: "CAD", lines }, accounts);
    expect(prepared.ok).toBe(true);
  });

  it("reverses for a credit note", () => {
    const lines = documentPostingLines({ ...input, kind: "credit_note" });
    expect(debitsAndCredits(lines).ar).toBe("-300.5000");
    expect(debitsAndCredits(lines)["gst:g"]).toBe("+13.5000");
  });

  it("debits the bank for a sales receipt", () => {
    const lines = documentPostingLines({
      ...input,
      kind: "sales_receipt",
      counterAccountId: "bank",
    });
    expect(debitsAndCredits(lines).bank).toBe("+300.5000");
  });

  it("posts nothing for quotes, proformas, delivery notes and empty documents", () => {
    expect(documentPostingLines({ ...input, kind: "quote" })).toEqual([]);
    expect(documentPostingLines({ ...input, kind: "proforma" })).toEqual([]);
    expect(documentPostingLines({ ...input, kind: "delivery_note" })).toEqual([]);
    expect(
      documentPostingLines({ ...input, kind: "invoice", total: "0", lines: [], taxes: [] }),
    ).toEqual([]);
  });

  it("balances in a foreign currency at the document's rate", () => {
    const lines = documentPostingLines({ ...input, kind: "invoice" });
    const prepared = prepareJournalEntry(
      { currency: "USD", baseCurrency: "CAD", fxRate: "1.3712", lines },
      accounts,
    );
    expect(prepared.ok).toBe(true);
  });
});

describe("paymentPosting", () => {
  const base = {
    receivableAccountId: "ar",
    fxGainAccountId: "gain",
    fxLossAccountId: "loss",
    description: "Payment for INV-0001",
  };
  const sum = (lines: { baseAmount: string }[]) =>
    lines.reduce((s, l) => s + Number(l.baseAmount) * 10_000, 0);

  it("same currency: Dr bank, Cr receivable, no difference", () => {
    const result = paymentPosting({
      ...base,
      documentCurrency: "CAD",
      baseCurrency: "CAD",
      amount: "120.50",
      receivableBase: "120.50",
      fxRate: "1",
      money: { accountId: "bank", currency: "CAD" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entry.lines.map((l) => [l.accountId, l.amount])).toEqual([
      ["bank", "120.5000"],
      ["ar", "-120.5000"],
    ]);
    expect(result.difference).toBe("0.0000");
  });

  it("a foreign invoice paid at a better rate books an exchange gain", () => {
    // Issued at 1.35 (USD 100 = CAD 135), paid at 1.38 into a USD account.
    const result = paymentPosting({
      ...base,
      documentCurrency: "USD",
      baseCurrency: "CAD",
      amount: "100",
      receivableBase: "135",
      fxRate: "1.38",
      money: { accountId: "usdbank", currency: "USD" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(
      result.entry.lines.map((l) => [l.accountId, l.currency, l.amount, l.baseAmount]),
    ).toEqual([
      ["usdbank", "USD", "100.0000", "138.0000"],
      ["ar", "USD", "-100.0000", "-135.0000"],
      ["gain", "CAD", "-3.0000", "-3.0000"],
    ]);
    expect(sum(result.entry.lines)).toBe(0);
  });

  it("settling after a credit note: receivable ends at zero, only the real rate change is booked", () => {
    // USD 100 issued at 3.67 (AED 367 on receivable); a USD 30 credit note at 3.67 (AED 110.10
    // off receivable) is applied; the USD 70 left is paid at 3.70 (AED 259).
    const creditShare = appliedCreditReceivable({
      creditReceivableBase: "-110.10",
      applied: "30",
      creditTotal: "30",
      baseCurrency: "AED",
    });
    expect(creditShare).toBe("-110.1000");
    // What settling must clear: 367 + (−110.10) = 256.90.
    const result = paymentPosting({
      ...base,
      documentCurrency: "USD",
      baseCurrency: "AED",
      amount: "70",
      receivableBase: "256.90",
      fxRate: "3.70",
      money: { accountId: "usdbank", currency: "USD" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // 70 × (3.70 − 3.67) = 2.10, a gain.
    expect(result.difference).toBe("2.1000");
    const ar = result.entry.lines.find((l) => l.accountId === "ar");
    // 367 − 110.10 − 256.90 = 0 on receivable.
    expect(ar?.baseAmount).toBe("-256.9000");
    expect(sum(result.entry.lines)).toBe(0);
  });

  it("takes a credit note's receivable in proportion to the part applied", () => {
    // A USD 50 credit note booked at AED 183.50; USD 20 of it applied to one invoice.
    expect(
      appliedCreditReceivable({
        creditReceivableBase: "-183.50",
        applied: "20",
        creditTotal: "50",
        baseCurrency: "AED",
      }),
    ).toBe("-73.4000");
    // Rounded to the main currency's minor units.
    expect(
      appliedCreditReceivable({
        creditReceivableBase: "-100.00",
        applied: "1",
        creditTotal: "3",
        baseCurrency: "AED",
      }),
    ).toBe("-33.3300");
    expect(
      appliedCreditReceivable({
        creditReceivableBase: "-10",
        applied: "5",
        creditTotal: "0",
        baseCurrency: "AED",
      }),
    ).toBe("0");
  });

  it("paid at a worse rate into a main-currency account books a loss", () => {
    const result = paymentPosting({
      ...base,
      documentCurrency: "USD",
      baseCurrency: "CAD",
      amount: "100",
      receivableBase: "135",
      fxRate: "1.30",
      money: { accountId: "bank", currency: "CAD" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entry.lines.map((l) => [l.accountId, l.currency, l.amount])).toEqual([
      ["bank", "CAD", "130.0000"],
      ["ar", "USD", "-100.0000"],
      ["loss", "CAD", "5.0000"],
    ]);
    expect(sum(result.entry.lines)).toBe(0);
  });

  it("refuses an account in a third currency, naming the field", () => {
    const result = paymentPosting({
      ...base,
      documentCurrency: "USD",
      baseCurrency: "CAD",
      amount: "100",
      receivableBase: "135",
      fxRate: "1.30",
      money: { accountId: "eur", currency: "EUR" },
    });
    expect(result).toMatchObject({ ok: false, field: "accountId" });
  });

  it("refuses zero", () => {
    const result = paymentPosting({
      ...base,
      documentCurrency: "CAD",
      baseCurrency: "CAD",
      amount: "0",
      receivableBase: "0",
      fxRate: "1",
      money: { accountId: "bank", currency: "CAD" },
    });
    expect(result).toMatchObject({ ok: false, field: "amount" });
  });
});

describe("conversions", () => {
  it("dates the new document today and works out its due date", () => {
    expect(
      conversionDefaults({
        to: "invoice",
        today: "2026-11-29",
        terms: null,
        defaultTerms: "net_15",
      }),
    ).toMatchObject({ issueDate: "2026-11-29", dueDate: "2026-12-14", expiryDate: null });
  });

  it("gives a quote an expiry and drops money rows from a delivery note", () => {
    expect(
      conversionDefaults({
        to: "quote",
        today: "2026-11-29",
        terms: "net_30",
        defaultTerms: "net_30",
      }).expiryDate,
    ).toBe("2026-12-29");
    const delivery = conversionDefaults({
      to: "delivery_note",
      today: "2026-11-29",
      terms: "net_30",
      defaultTerms: "net_30",
    });
    expect(delivery.lineTypes).not.toContain("discount");
    expect(delivery.keepMoneyExtras).toBe(false);
    expect(delivery.dueDate).toBeNull();
  });

  it("marks a quote accepted when it becomes an invoice", () => {
    expect(statusAfterConversion("quote", "invoice")).toBe("accepted");
    expect(statusAfterConversion("invoice", "credit_note")).toBeNull();
  });

  it("values an amount in the main currency", () => {
    expect(baseValue("100", "1.3712", "CAD")).toBe("137.1200");
    expect(baseValue("100", null, "JPY")).toBe("100.0000");
  });
});

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  buildRenderModel,
  buildStatement,
  builtinDesign,
  checkEarlyDiscount,
  checkRefundAmount,
  creditLeftToRefund,
  depositMatchScore,
  EARLY_DISCOUNT_LIMITS,
  earlyDiscountFor,
  earlyDiscountOffer,
  earlyDiscountSummary,
  earlyPayAmount,
  effectiveEarlyDiscount,
  INVOICING_PRO_FEATURES,
  parseEarlyDiscount,
  readDocumentEarlyDiscount,
  refundableOnPayment,
  renderDocumentHtml,
  type StatementDocument,
  sampleRenderInput,
} from "../invoicing";
import { modules } from "../modules/registry";
import { formatDecimal, parseDecimal } from "../money";

describe("early-payment discount terms", () => {
  it("checks typed terms", () => {
    expect(checkEarlyDiscount({ percent: "2", days: 10 })).toEqual({
      ok: true,
      terms: { percent: "2", days: 10 },
    });
    expect(checkEarlyDiscount({ percent: "2.50", days: "14" })).toEqual({
      ok: true,
      terms: { percent: "2.5", days: 14 },
    });
    expect(checkEarlyDiscount({ percent: "0", days: 10 })).toMatchObject({
      ok: false,
      field: "percent",
    });
    expect(checkEarlyDiscount({ percent: "51", days: 10 })).toMatchObject({
      ok: false,
      field: "percent",
    });
    expect(checkEarlyDiscount({ percent: "2", days: 0 })).toMatchObject({
      ok: false,
      field: "days",
    });
    expect(
      checkEarlyDiscount({ percent: "2", days: EARLY_DISCOUNT_LIMITS.maxDays + 1 }),
    ).toMatchObject({ ok: false, field: "days" });
    expect(checkEarlyDiscount({ percent: "two", days: 10 }).ok).toBe(false);
  });

  it("reads stored terms and a document's own setting", () => {
    expect(parseEarlyDiscount({ percent: "2", days: 10 })).toEqual({ percent: "2", days: 10 });
    expect(parseEarlyDiscount({ percent: "2", days: "10" })).toBeNull();
    expect(parseEarlyDiscount(null)).toBeNull();
    expect(readDocumentEarlyDiscount({})).toBeNull();
    expect(readDocumentEarlyDiscount({ earlyDiscount: { off: true } })).toBe("off");
    expect(readDocumentEarlyDiscount({ earlyDiscount: { percent: "3", days: 7 } })).toEqual({
      percent: "3",
      days: 7,
    });
    const company = { percent: "2", days: 10 };
    expect(effectiveEarlyDiscount(null, company)).toEqual(company);
    expect(effectiveEarlyDiscount("off", company)).toBeNull();
    expect(effectiveEarlyDiscount({ percent: "1", days: 5 }, company)).toEqual({
      percent: "1",
      days: 5,
    });
    expect(earlyDiscountSummary({ percent: "2.5", days: 1 })).toBe("2.5% off if paid within 1 day");
  });

  it("is a Pro feature on the invoicing_pro module", () => {
    expect(modules.invoicing_pro.features).toContain(INVOICING_PRO_FEATURES.earlyDiscounts);
  });
});

describe("early-payment discount maths", () => {
  const terms = { percent: "2", days: 10 };

  it("works the offer out in the currency's minor units", () => {
    expect(
      earlyDiscountOffer({ terms, total: "1000", currency: "USD", issueDate: "2026-11-29" }),
    ).toEqual({
      percent: "2",
      days: 10,
      deadline: "2026-12-09",
      amount: "20.0000",
      discountedTotal: "980.0000",
    });
    // 2% of 1,234.567 KWD = 24.69134 → 24.691 (3 decimals).
    expect(
      earlyDiscountOffer({ terms, total: "1234.567", currency: "KWD", issueDate: "2026-11-29" })
        ?.amount,
    ).toBe("24.6910");
    // 2% of ¥1,234 = 24.68 → ¥25 (no decimals, half away from zero).
    expect(
      earlyDiscountOffer({ terms, total: "1234", currency: "JPY", issueDate: "2026-11-29" })
        ?.amount,
    ).toBe("25.0000");
    // Nothing to take off.
    expect(
      earlyDiscountOffer({ terms, total: "0.20", currency: "USD", issueDate: "2026-11-29" }),
    ).toBeNull();
    expect(
      earlyDiscountOffer({ terms: null, total: "100", currency: "USD", issueDate: "2026-11-29" }),
    ).toBeNull();
  });

  it("settles only what's left, within the window, once", () => {
    const offer = earlyDiscountOffer({
      terms,
      total: "1000",
      currency: "USD",
      issueDate: "2026-11-29",
    });
    const base = { offer, total: "1000", amountPaid: "0", taken: false };
    expect(earlyDiscountFor({ ...base, pay: "980", on: "2026-12-09" })).toBe("20.0000");
    expect(earlyDiscountFor({ ...base, pay: "980", on: "2026-12-10" })).toBe("0.0000");
    expect(earlyDiscountFor({ ...base, pay: "1000", on: "2026-12-01" })).toBe("0.0000");
    expect(earlyDiscountFor({ ...base, pay: "500", on: "2026-12-01" })).toBe("0.0000");
    expect(earlyDiscountFor({ ...base, pay: "980", on: "2026-12-01", taken: true })).toBe("0.0000");
    // Part paid first, the rest within the window.
    expect(earlyDiscountFor({ ...base, amountPaid: "500", pay: "480", on: "2026-12-05" })).toBe(
      "20.0000",
    );
    expect(earlyPayAmount({ ...base, today: "2026-12-05" })).toBe("980.0000");
    expect(earlyPayAmount({ ...base, amountPaid: "500", today: "2026-12-05" })).toBe("480.0000");
    expect(earlyPayAmount({ ...base, today: "2026-12-10" })).toBeNull();
  });

  it("always leaves a whole minor unit and adds back to the total", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000_000 }),
        fc.integer({ min: 1, max: 5000 }),
        fc.constantFrom("USD", "KWD", "JPY"),
        (cents, bp, currency) => {
          const total = formatDecimal(BigInt(cents) * 100n);
          const percent = (bp / 100).toFixed(2);
          const offer = earlyDiscountOffer({
            terms: { percent, days: 10 },
            total,
            currency,
            issueDate: "2026-01-01",
          });
          if (!offer) return true;
          const step = currency === "JPY" ? 10_000n : currency === "KWD" ? 10n : 100n;
          expect(parseDecimal(offer.amount) % step).toBe(0n);
          expect(parseDecimal(offer.amount) + parseDecimal(offer.discountedTotal)).toBe(
            parseDecimal(total),
          );
          return true;
        },
      ),
    );
  });
});

describe("early-payment discount on the document", () => {
  const withTerms = (status: "draft" | "issued" | "paid", data: Record<string, unknown>) => {
    const input = sampleRenderInput({ status });
    return { ...input, document: { ...input.document, data } };
  };

  it("prints 'Pay by … and save …' under the totals", () => {
    const model = buildRenderModel(
      withTerms("issued", { earlyDiscount: { percent: "2", days: 10 } }),
    );
    // 2% of AED 11,511.15 = 230.223 → 230.22; issued 29 Nov 2026 + 10 days.
    expect(model.earlyDiscount).toEqual({
      percent: "2%",
      deadline: "9 Dec 2026",
      amount: "AED 230.22",
      discountedTotal: "AED 11,280.93",
    });
    const html = renderDocumentHtml(model, { engine: "design", design: builtinDesign("classic") });
    expect(html).toContain("Pay by 9 Dec 2026 and save AED 230.22 (2%)");
  });

  it("drafts use the company's default; issued documents only their own", () => {
    const draft = withTerms("draft", {});
    expect(
      buildRenderModel({
        ...draft,
        settings: { ...draft.settings, earlyDiscount: { percent: "1", days: 5 } },
      }).earlyDiscount?.percent,
    ).toBe("1%");
    const issued = withTerms("issued", {});
    expect(
      buildRenderModel({
        ...issued,
        settings: { ...issued.settings, earlyDiscount: { percent: "1", days: 5 } },
      }).earlyDiscount,
    ).toBeNull();
    expect(
      buildRenderModel({
        ...draft,
        document: { ...draft.document, data: { earlyDiscount: { off: true } } },
        settings: { ...draft.settings, earlyDiscount: { percent: "1", days: 5 } },
      }).earlyDiscount,
    ).toBeNull();
  });

  it("isn't printed once paid", () => {
    expect(
      buildRenderModel(withTerms("paid", { earlyDiscount: { percent: "2", days: 10 } }))
        .earlyDiscount,
    ).toBeNull();
  });
});

describe("matching bank deposits to invoices", () => {
  it("scores the invoice number above the customer's name", () => {
    const inv = { customerName: "Maple & Co. Ltd", numberText: "INV-0012" };
    expect(depositMatchScore({ ...inv, description: "E-TRANSFER INV 0012 MAPLE" })).toBe(2);
    expect(depositMatchScore({ ...inv, description: "Payment from MAPLE CO" })).toBe(1);
    expect(depositMatchScore({ ...inv, description: "Deposit 4412" })).toBe(0);
    expect(depositMatchScore({ ...inv, description: null })).toBe(0);
    // "Ltd" and "Co" alone don't make a match.
    expect(depositMatchScore({ ...inv, description: "Acme Ltd" })).toBe(0);
  });
});

describe("refunds outside Stripe", () => {
  it("leaves what's not refunded yet on a payment", () => {
    expect(refundableOnPayment({ amount: "100", refunds: [] })).toBe("100.0000");
    expect(refundableOnPayment({ amount: "100", refunds: ["-30", "-20.5"] })).toBe("49.5000");
    expect(refundableOnPayment({ amount: "100", refunds: ["-120"] })).toBe("0.0000");
  });

  it("leaves a credit note's unused credit", () => {
    expect(creditLeftToRefund({ total: "300", applied: ["100"], refunds: ["-50"] })).toBe(
      "150.0000",
    );
    expect(creditLeftToRefund({ total: "300", applied: ["300"], refunds: [] })).toBe("0.0000");
  });

  it("refuses zero and more than is left", () => {
    expect(checkRefundAmount("10", "50")).toEqual({ ok: true });
    expect(checkRefundAmount("0", "50").ok).toBe(false);
    expect(checkRefundAmount("50.01", "50")).toEqual({
      ok: false,
      message: "That's more than the 50 that can be refunded.",
    });
  });

  it("raises the statement balance again, and a discount takes it off", () => {
    const documents: StatementDocument[] = [
      {
        id: "a",
        kind: "invoice",
        numberText: "INV-1",
        status: "partly_paid",
        issueDate: "2026-11-01",
        dueDate: "2026-12-01",
        total: "500",
        amountPaid: "300",
      },
      {
        id: "c",
        kind: "credit_note",
        numberText: "CN-1",
        status: "issued",
        issueDate: "2026-11-05",
        dueDate: null,
        total: "80",
        amountPaid: "0",
      },
      {
        id: "d",
        kind: "invoice",
        numberText: "INV-2",
        status: "paid",
        issueDate: "2026-11-06",
        dueDate: "2026-12-06",
        total: "1000",
        amountPaid: "1000",
      },
    ];
    const pay = (documentId: string, amount: string, method = "bank_transfer") => ({
      documentId,
      documentNumber: documentId === "a" ? "INV-1" : documentId === "c" ? "CN-1" : "INV-2",
      paidOn: "2026-11-10",
      amount,
      method,
      reference: null,
      creditDocumentId: null,
    });
    const s = buildStatement({
      from: "2026-11-01",
      to: "2026-11-30",
      currency: "CAD",
      documents,
      payments: [
        pay("a", "500"),
        pay("a", "-200"),
        pay("c", "-80"),
        pay("d", "980"),
        pay("d", "20", "discount"),
      ],
    });
    expect(s.lines.map((l) => [l.description, l.charge, l.credit, l.balance])).toEqual([
      ["Invoice INV-1", "500.0000", "0.0000", "500.0000"],
      ["Credit note CN-1", "0.0000", "80.0000", "420.0000"],
      ["Invoice INV-2", "1000.0000", "0.0000", "1420.0000"],
      ["Payment for INV-1", "0.0000", "500.0000", "920.0000"],
      ["Refund for INV-1", "200.0000", "0.0000", "1120.0000"],
      ["Refund for CN-1", "80.0000", "0.0000", "1200.0000"],
      ["Payment for INV-2", "0.0000", "980.0000", "220.0000"],
      ["Early-payment discount for INV-2", "0.0000", "20.0000", "200.0000"],
    ]);
    expect(s.closing).toBe("200.0000");
  });
});

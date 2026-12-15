import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  BILLING_PACKAGES,
  catalogProblems,
  entitledModules,
  isFreePackage,
  parseLookupKey,
  partsFromModules,
} from "../billing";
import {
  allocate,
  allowedActions,
  canConvert,
  computeTotals,
  daysOverdue,
  defaultSeries,
  displayStatus,
  dueDateFor,
  formatDocumentNumber,
  INVOICE_DOCUMENT_KIND_INFO,
  INVOICE_DOCUMENT_KINDS,
  type LineInput,
  lineProblems,
  postsToBooks,
  seriesProblem,
  statusAfterPayment,
  type TaxRef,
} from "../invoicing";
import { modules, toggleModule } from "../modules/registry";
import { parseDecimal } from "../money";

const vat: TaxRef = { id: "vat", name: "VAT 5%", rate: "5" };
const gst: TaxRef = { id: "gst", name: "GST", rate: "5" };
const pst: TaxRef = { id: "pst", name: "PST", rate: "7" };
const line = (over: Partial<LineInput> = {}): LineInput => ({
  type: "item",
  quantity: "1",
  unitPrice: "100",
  taxes: [],
  ...over,
});

describe("totals: prices before tax", () => {
  it("adds lines, discounts and tax per rate", () => {
    const t = computeTotals({
      currency: "AED",
      taxMode: "exclusive",
      lines: [
        line({ quantity: "2", unitPrice: "40", taxes: [vat] }),
        line({ unitPrice: "100", discount: { kind: "percent", value: "10" }, taxes: [vat] }),
        line({ type: "heading", quantity: "0", unitPrice: "0" }),
      ],
      shipping: { amount: "15", taxes: [vat] },
    });
    expect(t.lines[0]).toMatchObject({ gross: "80.0000", amount: "80.0000", net: "80.0000" });
    expect(t.lines[1]).toMatchObject({ gross: "100.0000", discount: "10.0000", amount: "90.0000" });
    expect(t.lines[2]?.amount).toBe("0.0000");
    expect(t.subtotal).toBe("170.0000");
    expect(t.taxes).toEqual([{ ...vat, taxable: "185.0000", amount: "9.2500" }]);
    expect(t.total).toBe("194.2500");
    expect(t.net).toBe("185.0000");
    expect(t.balance).toBe("194.2500");
  });

  it("shares a document discount across lines and lowers the tax", () => {
    const t = computeTotals({
      currency: "CAD",
      taxMode: "exclusive",
      lines: [line({ unitPrice: "100", taxes: [gst] }), line({ unitPrice: "50", taxes: [] })],
      discount: { kind: "amount", value: "30" },
    });
    expect(t.discount).toBe("30.0000");
    expect(t.lines.map((l) => l.documentDiscount)).toEqual(["20.0000", "10.0000"]);
    expect(t.taxes[0]).toMatchObject({ taxable: "80.0000", amount: "4.0000" });
    expect(t.total).toBe("124.0000");
  });

  it("stacks two rates on one line (GST and PST)", () => {
    const t = computeTotals({
      currency: "CAD",
      taxMode: "exclusive",
      lines: [line({ unitPrice: "200", taxes: [gst, pst] })],
    });
    expect(t.taxes.map((x) => x.amount)).toEqual(["10.0000", "14.0000"]);
    expect(t.total).toBe("224.0000");
  });

  it("rounds to the currency's minor units, three for KWD and none for JPY", () => {
    const kwd = computeTotals({
      currency: "KWD",
      taxMode: "exclusive",
      lines: [line({ quantity: "3", unitPrice: "1.2345", taxes: [] })],
    });
    expect(kwd.total).toBe("3.7040");
    const jpy = computeTotals({
      currency: "JPY",
      taxMode: "exclusive",
      lines: [line({ quantity: "3", unitPrice: "333.3333", taxes: [{ ...vat, rate: "10" }] })],
    });
    expect(jpy.lines[0]?.amount).toBe("1000.0000");
    expect(jpy.taxTotal).toBe("100.0000");
  });

  it("treats a discount line as money off", () => {
    const t = computeTotals({
      currency: "USD",
      taxMode: "exclusive",
      lines: [line({ unitPrice: "100" }), line({ type: "discount", unitPrice: "15" })],
    });
    expect(t.lines[1]?.amount).toBe("-15.0000");
    expect(t.total).toBe("85.0000");
    expect(t.net).toBe("85.0000");
  });

  it("shows running subtotals", () => {
    const t = computeTotals({
      currency: "USD",
      taxMode: "exclusive",
      lines: [
        line({ unitPrice: "10" }),
        line({ unitPrice: "5" }),
        line({ type: "subtotal", quantity: "0", unitPrice: "0" }),
      ],
    });
    expect(t.lines[2]?.runningSubtotal).toBe("15.0000");
  });

  it("works out what is still owed, and credit when overpaid", () => {
    const base = { currency: "USD", taxMode: "exclusive" as const, lines: [line()] };
    expect(computeTotals({ ...base, paid: "40" })).toMatchObject({
      balance: "60.0000",
      credit: "0.0000",
    });
    expect(computeTotals({ ...base, paid: "120" })).toMatchObject({
      balance: "0.0000",
      credit: "20.0000",
    });
  });

  it("never takes off more than the amount", () => {
    const t = computeTotals({
      currency: "USD",
      taxMode: "exclusive",
      lines: [line({ unitPrice: "10", discount: { kind: "amount", value: "50" } })],
      discount: { kind: "percent", value: "100" },
    });
    expect(t.lines[0]?.amount).toBe("0.0000");
    expect(t.total).toBe("0.0000");
  });
});

describe("totals: prices including tax", () => {
  it("keeps the typed total and takes the tax out", () => {
    const t = computeTotals({
      currency: "AED",
      taxMode: "inclusive",
      lines: [line({ unitPrice: "105", taxes: [vat] }), line({ unitPrice: "10.50", taxes: [vat] })],
    });
    expect(t.total).toBe("115.5000");
    expect(t.taxTotal).toBe("5.5000");
    expect(t.net).toBe("110.0000");
  });

  it("splits two rates out of one price", () => {
    const t = computeTotals({
      currency: "CAD",
      taxMode: "inclusive",
      lines: [line({ unitPrice: "112", taxes: [gst, pst] })],
    });
    expect(t.taxes.map((x) => x.amount)).toEqual(["5.0000", "7.0000"]);
    expect(t.net).toBe("100.0000");
  });
});

describe("totals always add up", () => {
  const amount = fc
    .integer({ min: 0, max: 100_000_00 })
    .map((n) => `${Math.floor(n / 100)}.${String(n % 100).padStart(2, "0")}`);
  const qty = fc.integer({ min: 1, max: 50 }).map(String);
  const taxes = fc.subarray([vat, pst]);
  const lines = fc.array(
    fc.record({ quantity: qty, unitPrice: amount, taxes }).map((l) => line(l)),
    { minLength: 1, maxLength: 12 },
  );

  it("line nets plus shipping equal the net, and net plus tax equals the total", () => {
    fc.assert(
      fc.property(
        lines,
        fc.constantFrom("exclusive" as const, "inclusive" as const),
        fc.option(fc.integer({ min: 0, max: 60 })),
        amount,
        (ls, taxMode, pct, ship) => {
          const t = computeTotals({
            currency: "USD",
            taxMode,
            lines: ls,
            discount: pct == null ? null : { kind: "percent", value: String(pct) },
            shipping: { amount: ship, taxes: [vat] },
          });
          const sum = (xs: string[]) => xs.reduce((s, x) => s + parseDecimal(x), 0n);
          expect(sum([...t.lines.map((l) => l.net), t.shippingNet])).toBe(parseDecimal(t.net));
          expect(parseDecimal(t.net) + parseDecimal(t.taxTotal)).toBe(parseDecimal(t.total));
          expect(sum(t.lines.map((l) => l.documentDiscount))).toBe(parseDecimal(t.discount));
          // Every figure is in whole cents.
          for (const x of [t.total, t.taxTotal, t.net, ...t.lines.map((l) => l.net)]) {
            expect(parseDecimal(x) % 100n).toBe(0n);
          }
        },
      ),
    );
  });
});

describe("allocate", () => {
  it("splits in whole steps that add up", () => {
    expect(allocate(1000n, [1n, 1n, 1n], 100n)).toEqual([400n, 300n, 300n]);
    expect(allocate(-1000n, [2n, 1n], 100n)).toEqual([-700n, -300n]);
    expect(allocate(500n, [0n, 0n], 100n)).toEqual([0n, 0n]);
  });
});

describe("line checks", () => {
  it("explains bad figures", () => {
    expect(lineProblems(line({ quantity: "two" }))).toMatch(/Quantity/);
    expect(lineProblems(line({ unitPrice: "1.23456" }))).toMatch(/Price/);
    expect(lineProblems(line({ discount: { kind: "percent", value: "120" } }))).toMatch(/100%/);
    expect(lineProblems(line({ type: "text", quantity: "", unitPrice: "" }))).toBeNull();
    expect(lineProblems(line())).toBeNull();
  });
});

describe("payment terms", () => {
  it("counts from the issue date", () => {
    expect(dueDateFor("2026-11-29", "due_on_receipt")).toBe("2026-11-29");
    expect(dueDateFor("2026-11-29", "net_30")).toBe("2026-12-29");
    expect(dueDateFor("2026-01-31", "end_of_month")).toBe("2026-01-31");
    expect(dueDateFor("2026-01-15", "end_of_next_month")).toBe("2026-02-28");
    expect(dueDateFor("2026-11-29", "custom", "2026-12-05")).toBe("2026-12-05");
    expect(dueDateFor("2026-11-29", "custom", "2026-11-01")).toBe("2026-11-29");
  });
});

describe("statuses", () => {
  it("shows overdue invoices and expired quotes without storing it", () => {
    const today = "2026-11-29";
    expect(displayStatus({ kind: "invoice", status: "sent", dueDate: "2026-11-01" }, today)).toBe(
      "overdue",
    );
    expect(displayStatus({ kind: "invoice", status: "paid", dueDate: "2026-11-01" }, today)).toBe(
      "paid",
    );
    expect(
      displayStatus(
        { kind: "quote", status: "sent", dueDate: null, expiryDate: "2026-11-20" },
        today,
      ),
    ).toBe("expired");
    expect(daysOverdue("2026-11-19", today)).toBe(10);
    expect(daysOverdue(null, today)).toBe(0);
  });

  it("offers what fits the state", () => {
    expect(allowedActions("invoice", "draft")).toEqual(["edit", "issue", "delete"]);
    expect(allowedActions("invoice", "sent")).toContain("record_payment");
    expect(allowedActions("invoice", "paid")).not.toContain("record_payment");
    expect(allowedActions("quote", "sent")).toEqual(
      expect.arrayContaining(["accept", "decline", "convert"]),
    );
    expect(allowedActions("invoice", "void")).toEqual([]);
    expect(allowedActions("delivery_note", "issued")).not.toContain("record_payment");
  });

  it("moves with payments", () => {
    expect(statusAfterPayment("sent", 100n, 100n, false, true)).toBe("paid");
    expect(statusAfterPayment("sent", 100n, 40n, false, true)).toBe("partly_paid");
    expect(statusAfterPayment("partly_paid", 100n, 0n, true, true)).toBe("viewed");
    expect(statusAfterPayment("paid", 100n, 0n, false, false)).toBe("issued");
    expect(statusAfterPayment("void", 100n, 100n, false, false)).toBe("void");
  });
});

describe("document kinds", () => {
  it("knows what posts and what converts", () => {
    expect(postsToBooks("invoice")).toBe(true);
    expect(postsToBooks("quote")).toBe(false);
    expect(postsToBooks("delivery_note")).toBe(false);
    expect(canConvert("quote", "invoice")).toBe(true);
    expect(canConvert("invoice", "quote")).toBe(false);
    for (const kind of INVOICE_DOCUMENT_KINDS) {
      const info = INVOICE_DOCUMENT_KIND_INFO[kind];
      expect(info.kind).toBe(kind);
      for (const to of info.convertsTo) expect(INVOICE_DOCUMENT_KINDS).toContain(to);
      expect(info.payable && info.posting === "none").toBe(false);
    }
  });

  it("numbers each kind in its own series", () => {
    expect(formatDocumentNumber(7, defaultSeries("quote"))).toBe("QUO-0007");
    expect(formatDocumentNumber(12, { prefix: "INV-{YYYY}-", suffix: "" }, "2026-11-29")).toBe(
      "INV-2026-0012",
    );
    expect(seriesProblem({ prefix: "INV<", suffix: "" })).not.toBeNull();
    expect(seriesProblem({ prefix: "CN-{YY}/", suffix: "" })).toBeNull();
  });
});

describe("invoicing in the plans", () => {
  const billing = { now: new Date("2027-06-01T00:00:00Z"), billingStartsOn: "2026-01-01" };

  it("gives invoicing and the books free, without a card", () => {
    expect(isFreePackage("invoicing_free")).toBe(true);
    expect(isFreePackage("invoicing_pro")).toBe(false);
    const free = entitledModules({ status: "active", items: ["invoicing_free"] }, billing);
    expect(free.modules).toEqual(["accounting", "banking", "invoicing"]);
  });

  it("puts free invoicing in every package and Pro in its own, Books + Pro and Seller Plus", () => {
    for (const p of Object.values(BILLING_PACKAGES)) expect(p.modules).toContain("invoicing");
    const pro = Object.values(BILLING_PACKAGES)
      .filter((p) => p.modules.includes("invoicing_pro"))
      .map((p) => p.key)
      .sort();
    expect(pro).toEqual(["books_invoicing_pro", "invoicing_pro", "seller_plus"]);
    expect(catalogProblems()).toEqual([]);
  });

  it("reads the new lookup keys", () => {
    expect(parseLookupKey("books_invoicing_pro_year")).toEqual({
      key: "books_invoicing_pro",
      interval: "year",
    });
    expect(parseLookupKey("invoicing_free_month")).toEqual({
      key: "invoicing_free",
      interval: "month",
    });
    expect(parseLookupKey("books_month")).toEqual({ key: "books", interval: "month" });
  });

  it("ticks Invoicing Pro from what's switched on", () => {
    expect(partsFromModules(["invoicing"])).toEqual([]);
    expect(partsFromModules(["invoicing", "invoicing_pro"])).toEqual(["invoicing_pro"]);
    expect(partsFromModules(["accounting", "banking", "invoicing", "invoicing_pro"])).toEqual([
      "invoicing_pro",
    ]);
    expect(
      partsFromModules(["accounting", "banking", "invoicing", "invoicing_pro", "books_pro"]),
    ).toEqual(["books", "invoicing_pro"]);
  });

  it("needs Invoicing on before Invoicing Pro", () => {
    expect(modules.invoicing_pro.requires).toEqual(["invoicing"]);
    expect(toggleModule([], "invoicing_pro", true).ok).toBe(false);
    expect(toggleModule(["invoicing"], "invoicing_pro", true).ok).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { connectEventAction } from "../invoicing/pay-now";
import {
  cardLabel,
  customerCanCancel,
  isFirstInvoiceOnly,
  readDocumentRepeat,
  type SubscriptionTerms,
  scheduleLines,
  subscriptionCadence,
  subscriptionCancelText,
  subscriptionConsentText,
  subscriptionEnd,
  subscriptionSummary,
} from "../invoicing/subscription";

const base: SubscriptionTerms = {
  company: "Maple & Co.",
  amount: "CA$49.00",
  frequency: "month",
  every: 1,
  policy: "anytime",
  end: null,
};

describe("subscription wording", () => {
  it("says how often", () => {
    expect(subscriptionCadence("month", 1)).toBe("every month");
    expect(subscriptionCadence("week", 2)).toBe("every 2 weeks");
  });

  it("asks for consent to an open-ended subscription that can be cancelled any time", () => {
    expect(subscriptionConsentText(base)).toBe(
      "I agree that Maple & Co. will charge CA$49.00 to this card today, then CA$49.00 every month until I cancel. I can cancel any time from any of my invoices. Each payment comes with a receipt.",
    );
    expect(subscriptionSummary(base)).toBe("CA$49.00 every month, until you cancel");
    expect(subscriptionCancelText(base)).toMatch(/^You can cancel any time\./);
  });

  it("charges a first invoice's own total today, then the schedule's amount", () => {
    const setup: SubscriptionTerms = { ...base, amount: "US$452.00", today: "US$565.00" };
    expect(subscriptionConsentText(setup)).toBe(
      "I agree that Maple & Co. will charge US$565.00 to this card today, then US$452.00 every month until I cancel. I can cancel any time from any of my invoices. Each payment comes with a receipt.",
    );
    expect(subscriptionSummary(setup)).toBe("US$452.00 every month, until you cancel");
  });

  it("states a fixed term that can't be cancelled, with its end", () => {
    const term: SubscriptionTerms = {
      ...base,
      policy: "end_of_term",
      end: { lastOn: "1 Oct 2027", payments: 11 },
    };
    const text = subscriptionConsentText(term);
    expect(text).toContain("until 1 Oct 2027 (11 more payments)");
    expect(text).toContain("can't be cancelled before it ends");
    expect(subscriptionCancelText(term)).toBe(
      "This subscription runs until 1 Oct 2027 and can't be cancelled before then. Questions? Contact Maple & Co.",
    );
  });

  it("lets a fixed end be cancelled earlier when the company allows it", () => {
    const text = subscriptionConsentText({ ...base, end: { lastOn: "1 Oct 2027", payments: 1 } });
    expect(text).toContain("(1 more payment)");
    expect(text).toContain("I can cancel any time before then");
  });
});

describe("subscriptionEnd", () => {
  const schedule = {
    startsOn: "2026-01-31",
    frequency: "month" as const,
    every: 1,
    endsOn: null,
    remaining: 3,
  };

  it("counts the payments left and the last date", () => {
    expect(subscriptionEnd(schedule, "2026-02-28")).toEqual({ lastOn: "2026-04-30", payments: 3 });
  });

  it("stops at an end date", () => {
    expect(
      subscriptionEnd({ ...schedule, remaining: null, endsOn: "2026-05-15" }, "2026-02-28"),
    ).toEqual({ lastOn: "2026-04-30", payments: 3 });
  });

  it("is open-ended without a count or date", () => {
    expect(subscriptionEnd({ ...schedule, remaining: null }, "2026-02-28")).toBeNull();
  });
});

describe("customerCanCancel", () => {
  const sub = {
    collection: "subscription",
    cancelPolicy: "anytime",
    subscriptionStatus: "active",
    status: "active",
  };
  it("only for a running subscription the company lets them cancel", () => {
    expect(customerCanCancel(sub)).toBe(true);
    expect(customerCanCancel({ ...sub, cancelPolicy: "end_of_term" })).toBe(false);
    expect(customerCanCancel({ ...sub, subscriptionStatus: "pending" })).toBe(false);
    expect(customerCanCancel({ ...sub, status: "ended" })).toBe(false);
    expect(customerCanCancel({ ...sub, collection: "invoice" })).toBe(false);
  });
});

describe("cardLabel", () => {
  it("names the card", () => {
    expect(cardLabel("visa", "4242")).toBe("Visa ending 4242");
    expect(cardLabel("amex", "0005")).toBe("American Express ending 0005");
    expect(cardLabel("something_new", "1111")).toBe("Card ending 1111");
    expect(cardLabel("visa", null)).toBeNull();
  });
});

describe("a subscription's payment events", () => {
  it("carry the schedule, the step and the consent", () => {
    const action = connectEventAction({
      id: "evt_1",
      type: "checkout.session.completed",
      account: "acct_1",
      created: 1_790_000_000,
      data: {
        object: {
          id: "cs_1",
          mode: "payment",
          payment_status: "paid",
          payment_intent: "pi_1",
          amount_total: 4900,
          currency: "cad",
          metadata: {
            organization_id: "org",
            document_id: "doc",
            source: "bookalyze_pay_now",
            recurring_profile_id: "profile",
            subscription: "start",
            consent: "I agree…",
          },
        },
      },
    });
    expect(action).toMatchObject({
      kind: "paid",
      meta: { profileId: "profile", subscription: "start", consent: "I agree…" },
    });
  });
});

describe("readDocumentRepeat", () => {
  it("reads a draft's choice", () => {
    expect(
      readDocumentRepeat({
        repeat: {
          collection: "subscription",
          frequency: "year",
          every: 1,
          end: "after",
          count: 3,
          endsOn: "2030-01-01",
          cancelPolicy: "end_of_term",
        },
      }),
    ).toEqual({
      collection: "subscription",
      frequency: "year",
      every: 1,
      end: "after",
      count: 3,
      endsOn: null,
      cancelPolicy: "end_of_term",
    });
  });

  it("ignores nothing or nonsense", () => {
    expect(readDocumentRepeat({})).toBeNull();
    expect(readDocumentRepeat(null)).toBeNull();
    expect(
      readDocumentRepeat({ repeat: { collection: "x", frequency: "month", every: 1 } }),
    ).toBeNull();
    expect(
      readDocumentRepeat({ repeat: { collection: "invoice", frequency: "day", every: 1 } }),
    ).toBeNull();
  });
});

describe("a subscription invoice's price", () => {
  it("is printed per period", async () => {
    const { buildRenderModel, sampleRenderInput } = await import("../invoicing/templates");
    const input = sampleRenderInput({ kind: "invoice", currency: "CAD", countryCode: "CA" });
    const plain = buildRenderModel(input);
    expect(plain.totals.per).toBe("");
    input.document = {
      ...input.document,
      data: { ...(input.document.data ?? {}), subscription: { frequency: "year", every: 1 } },
    };
    const sub = buildRenderModel(input);
    expect(sub.totals.per).toBe("year");
    expect(sub.totals.total).toBe(`${plain.totals.total} / year`);
  });

  it("on a first invoice with a setup fee, shows its total, then the price per period", async () => {
    const { buildRenderModel, builtinDesign, renderDocumentHtml, sampleRenderInput } = await import(
      "../invoicing/templates"
    );
    const input = sampleRenderInput({ kind: "invoice", currency: "USD", countryCode: "CA" });
    const tax = { id: "hst", name: "HST", rate: "13" };
    input.document = {
      ...input.document,
      currency: "USD",
      taxMode: "exclusive",
      discount: null,
      shipping: null,
      data: { repeat: { collection: "subscription", frequency: "month", every: 1 } },
    };
    input.lines = [
      {
        type: "service",
        description: "SEO",
        quantity: "1",
        unit: null,
        unitPrice: "400",
        discount: null,
        taxes: [tax],
      },
      {
        type: "service",
        description: "Setup",
        quantity: "1",
        unit: null,
        unitPrice: "100",
        discount: null,
        taxes: [tax],
        data: { firstOnly: true },
      },
    ];
    const model = buildRenderModel(input);
    expect(model.totals.total).toBe("USD 565.00");
    expect(model.totals.afterwards).toBe("USD 452.00 / month");
    const html = renderDocumentHtml(model, { engine: "design", design: builtinDesign("classic") });
    expect(html).toContain("USD 452.00 / month");
    expect(html).not.toContain("USD 565.00 / month");
  });

  it("reads a draft's subscription choice too", async () => {
    const { readSubscriptionPeriod, subscriptionPer } = await import("../invoicing/subscription");
    expect(
      readSubscriptionPeriod({
        repeat: { collection: "subscription", frequency: "month", every: 2 },
      }),
    ).toEqual({ frequency: "month", every: 2 });
    expect(
      readSubscriptionPeriod({ repeat: { collection: "invoice", frequency: "month", every: 1 } }),
    ).toBeNull();
    expect(subscriptionPer("month", 2)).toBe("2 months");
  });
});

describe("first-invoice-only lines", () => {
  const lines = [
    { description: "SEO, monthly", data: { sku: "SEO" } },
    { description: "Setup", data: { firstOnly: true } },
    { description: "Note" },
  ];

  it("reads the mark only when it's exactly true", () => {
    expect(isFirstInvoiceOnly({ firstOnly: true })).toBe(true);
    expect(isFirstInvoiceOnly({ firstOnly: "true" })).toBe(false);
    expect(isFirstInvoiceOnly(null)).toBe(false);
  });

  it("keeps every line on the first invoice, without the mark", () => {
    const first = scheduleLines(lines, true);
    expect(first.map((l) => l.description)).toEqual(["SEO, monthly", "Setup", "Note"]);
    expect(first[1]?.data).toEqual({});
    expect(first[0]?.data).toEqual({ sku: "SEO" });
  });

  it("leaves marked lines off the invoices that repeat", () => {
    expect(scheduleLines(lines, false).map((l) => l.description)).toEqual(["SEO, monthly", "Note"]);
  });
});

import { describe, expect, it } from "vitest";
import {
  addMonthsClamped,
  advanceRecurring,
  agingBucketFor,
  buildStatement,
  DEFAULT_REMINDER_DAYS,
  emailKindFor,
  fillEmailPlaceholders,
  firstRecurringOn,
  invoiceReminderDue,
  invoicingEmailText,
  lateFeeAmount,
  lateFeeBasis,
  lateFeeDue,
  lateFeeSummary,
  nextRecurringOn,
  normalizeReminderDays,
  parseLateFeeRule,
  recurringDateAt,
  recurringPreview,
  reminderDayLabel,
  reminderRepeatFor,
  reminderScheduleFor,
  renderStatementHtml,
  type StatementDocument,
} from "../invoicing";

describe("reminders", () => {
  const days = DEFAULT_REMINDER_DAYS;
  const base = { dueDate: "2026-12-10", days, lastRemindedOn: null, issueDate: "2026-11-10" };

  it("sends 3 days before, then 1, 7 and 14 days after the due date", () => {
    expect(invoiceReminderDue({ ...base, today: "2026-12-06" })).toBeNull();
    expect(invoiceReminderDue({ ...base, today: "2026-12-07" })).toEqual({
      day: -3,
      on: "2026-12-07",
    });
    expect(invoiceReminderDue({ ...base, today: "2026-12-11" })?.day).toBe(1);
    expect(invoiceReminderDue({ ...base, today: "2026-12-17" })?.day).toBe(7);
    expect(invoiceReminderDue({ ...base, today: "2026-12-24" })?.day).toBe(14);
  });

  it("sends once a day at most, and never a step twice", () => {
    expect(
      invoiceReminderDue({ ...base, today: "2026-12-07", lastRemindedOn: "2026-12-07" }),
    ).toBeNull();
    // The -3 reminder went out; the next days have nothing until day 1.
    expect(
      invoiceReminderDue({ ...base, today: "2026-12-08", lastRemindedOn: "2026-12-07" }),
    ).toBeNull();
    expect(
      invoiceReminderDue({ ...base, today: "2026-12-11", lastRemindedOn: "2026-12-07" })?.day,
    ).toBe(1);
  });

  it("catches up a missed day, but not an old step", () => {
    expect(invoiceReminderDue({ ...base, today: "2026-12-13" })?.day).toBe(1);
    expect(invoiceReminderDue({ ...base, today: "2026-12-14" })).toBeNull();
  });

  it("skips steps that fell before the document was issued", () => {
    expect(
      invoiceReminderDue({ ...base, issueDate: "2026-12-09", today: "2026-12-09" }),
    ).toBeNull();
    expect(invoiceReminderDue({ ...base, issueDate: "2026-12-09", today: "2026-12-11" })?.day).toBe(
      1,
    );
  });

  it("needs a due date", () => {
    expect(invoiceReminderDue({ ...base, dueDate: null, today: "2026-12-11" })).toBeNull();
  });

  it("uses the default schedule without Pro, and a clean custom one with it", () => {
    const custom = { enabled: true, days: [30, -10, 3, 3, 0, 1.5] };
    expect(reminderScheduleFor(custom, false)).toEqual([-3, 1, 7, 14]);
    expect(reminderScheduleFor(custom, true)).toEqual([0, 3, 30]);
    expect(reminderScheduleFor({ enabled: false, days: [1] }, true)).toEqual([]);
    expect(reminderScheduleFor({ enabled: true, days: [] }, true)).toEqual([-3, 1, 7, 14]);
    expect(normalizeReminderDays([200, -8, 5])).toEqual([5]);
  });

  it("keeps reminding every so many days after the last step until it's paid", () => {
    const repeating = { ...base, repeatDays: 7 };
    // Day 14 is the last step; then 21, 28, 35…
    expect(invoiceReminderDue({ ...repeating, today: "2026-12-24" })?.day).toBe(14);
    expect(
      invoiceReminderDue({ ...repeating, today: "2026-12-30", lastRemindedOn: "2026-12-24" }),
    ).toBeNull();
    expect(
      invoiceReminderDue({ ...repeating, today: "2026-12-31", lastRemindedOn: "2026-12-24" }),
    ).toEqual({ day: 21, on: "2026-12-31" });
    expect(
      invoiceReminderDue({ ...repeating, today: "2027-01-07", lastRemindedOn: "2026-12-31" })?.day,
    ).toBe(28);
    // A missed day is caught up; an old repeat isn't.
    expect(
      invoiceReminderDue({ ...repeating, today: "2027-01-09", lastRemindedOn: "2026-12-31" })?.day,
    ).toBe(28);
    expect(
      invoiceReminderDue({ ...repeating, today: "2027-01-10", lastRemindedOn: "2026-12-31" }),
    ).toBeNull();
    // Without a repeat, nothing after day 14.
    expect(
      invoiceReminderDue({ ...base, today: "2026-12-31", lastRemindedOn: "2026-12-24" }),
    ).toBeNull();
  });

  it("stops repeating a year after the due date", () => {
    const repeating = { ...base, repeatDays: 30 };
    // 14 + 30 × 11 = 344 is the last repeat; 374 would be past a year.
    expect(
      invoiceReminderDue({ ...repeating, today: "2027-11-19", lastRemindedOn: "2027-10-20" })?.day,
    ).toBe(344);
    expect(
      invoiceReminderDue({ ...repeating, today: "2027-12-19", lastRemindedOn: "2027-11-19" }),
    ).toBeNull();
  });

  it("repeats only with Pro, reminders on and a sensible interval", () => {
    expect(reminderRepeatFor({ enabled: true, repeatDays: 7 }, true)).toBe(7);
    expect(reminderRepeatFor({ enabled: true, repeatDays: 7 }, false)).toBeNull();
    expect(reminderRepeatFor({ enabled: false, repeatDays: 7 }, true)).toBeNull();
    expect(reminderRepeatFor({ enabled: true, repeatDays: 1 }, true)).toBeNull();
    expect(reminderRepeatFor({ enabled: true, repeatDays: null }, true)).toBeNull();
    expect(reminderRepeatFor({ enabled: true }, true)).toBeNull();
  });

  it("labels steps plainly", () => {
    expect(reminderDayLabel(-3)).toBe("3 days before it's due");
    expect(reminderDayLabel(0)).toBe("on the due date");
    expect(reminderDayLabel(1)).toBe("1 day late");
  });
});

describe("recurring dates", () => {
  it("keeps the day of the month, clamped to short months", () => {
    expect(addMonthsClamped("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsClamped("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonthsClamped("2026-01-31", 2)).toBe("2026-03-31");
    expect(addMonthsClamped("2026-11-30", 3)).toBe("2027-02-28");
    expect(addMonthsClamped("2026-12-15", -12)).toBe("2025-12-15");
  });

  it("works each run out from the start date, so month ends don't drift", () => {
    const runs = [0, 1, 2, 3].map((n) => recurringDateAt("2026-01-31", "month", 1, n));
    expect(runs).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
    expect(nextRecurringOn("2026-01-31", "month", 1, "2026-02-28")).toBe("2026-03-31");
  });

  it("handles leap days on yearly schedules", () => {
    expect(recurringDateAt("2028-02-29", "year", 1, 1)).toBe("2029-02-28");
    expect(recurringDateAt("2028-02-29", "year", 1, 4)).toBe("2032-02-29");
    expect(nextRecurringOn("2028-02-29", "year", 1, "2029-02-28")).toBe("2030-02-28");
  });

  it("steps weeks, quarters and multiples", () => {
    expect(recurringDateAt("2026-12-28", "week", 2, 1)).toBe("2027-01-11");
    expect(nextRecurringOn("2026-12-28", "week", 1, "2027-03-01")).toBe("2027-03-08");
    expect(recurringDateAt("2026-11-30", "quarter", 1, 1)).toBe("2027-02-28");
    expect(recurringDateAt("2026-11-30", "quarter", 1, 2)).toBe("2027-05-30");
    expect(nextRecurringOn("2026-01-15", "month", 3, "2026-01-15")).toBe("2026-04-15");
    expect(nextRecurringOn("2026-01-15", "month", 1, "2025-06-01")).toBe("2026-01-15");
  });

  it("finds the next run far from the start", () => {
    expect(nextRecurringOn("2020-01-31", "month", 1, "2026-11-29")).toBe("2026-11-30");
    expect(nextRecurringOn("2020-01-06", "week", 1, "2026-11-29")).toBe("2026-11-30");
  });

  it("starts today or later", () => {
    const s = { startsOn: "2026-10-31", frequency: "month" as const, every: 1 };
    expect(firstRecurringOn(s, "2026-11-29")).toBe("2026-11-30");
    expect(firstRecurringOn({ ...s, startsOn: "2026-12-05" }, "2026-11-29")).toBe("2026-12-05");
    expect(firstRecurringOn({ ...s, startsOn: "2026-11-29" }, "2026-11-29")).toBe("2026-11-29");
  });

  it("stops after a count or on a date", () => {
    const schedule = {
      startsOn: "2026-01-31",
      frequency: "month" as const,
      every: 1,
      endsOn: null,
      remaining: 2,
    };
    expect(advanceRecurring(schedule, "2026-01-31")).toEqual({
      nextOn: "2026-02-28",
      remaining: 1,
      ended: false,
    });
    expect(advanceRecurring({ ...schedule, remaining: 1 }, "2026-02-28")).toEqual({
      nextOn: null,
      remaining: 0,
      ended: true,
    });
    expect(
      advanceRecurring({ ...schedule, remaining: null, endsOn: "2026-03-15" }, "2026-02-28"),
    ).toEqual({ nextOn: null, remaining: null, ended: true });
    expect(recurringPreview({ ...schedule, remaining: 3 }, "2026-01-31", 5)).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
    ]);
    expect(
      recurringPreview({ ...schedule, remaining: null, endsOn: "2026-02-28" }, "2026-01-31"),
    ).toEqual(["2026-01-31", "2026-02-28"]);
  });
});

describe("late fees", () => {
  const percent = parseLateFeeRule({
    kind: "percent",
    value: "1.5",
    afterDays: 7,
    repeat: "monthly",
  });
  const fixed = parseLateFeeRule({ kind: "amount", value: "25", afterDays: 0, repeat: "once" });

  it("reads stored rules safely", () => {
    expect(percent).toEqual({ kind: "percent", value: "1.5", afterDays: 7, repeat: "monthly" });
    expect(parseLateFeeRule(null)).toBeNull();
    expect(parseLateFeeRule({ kind: "percent", value: "150", afterDays: 1 })).toBeNull();
    expect(parseLateFeeRule({ kind: "amount", value: "-5", afterDays: 1 })).toBeNull();
    expect(parseLateFeeRule({ kind: "amount", value: "abc", afterDays: 1 })).toBeNull();
    expect(parseLateFeeRule({ kind: "amount", value: "5", afterDays: 1 })?.repeat).toBe("once");
  });

  it("works out exact amounts in the currency's minor units", () => {
    if (!percent || !fixed) throw new Error("rules");
    expect(lateFeeAmount(percent, "1000.0000", "CAD")).toBe("15.0000");
    expect(lateFeeAmount(percent, "333.3300", "CAD")).toBe("5.0000");
    expect(lateFeeAmount(percent, "1234.5670", "KWD")).toBe("18.5190");
    expect(lateFeeAmount(percent, "1001", "JPY")).toBe("15.0000");
    expect(lateFeeAmount(fixed, "10", "USD")).toBe("25.0000");
    expect(lateFeeAmount(fixed, "0", "USD")).toBe("0.0000");
  });

  it("adds the first fee after the grace days, then monthly", () => {
    if (!percent || !fixed) throw new Error("rules");
    const base = { rule: percent, dueDate: "2026-11-01", balance: "200", currency: "CAD" };
    const none = { count: 0, lastOn: null };
    expect(lateFeeDue({ ...base, today: "2026-11-07", applied: none })).toBeNull();
    expect(lateFeeDue({ ...base, today: "2026-11-08", applied: none })).toEqual({
      amount: "3.0000",
      number: 1,
    });
    expect(
      lateFeeDue({ ...base, today: "2026-12-07", applied: { count: 1, lastOn: "2026-11-08" } }),
    ).toBeNull();
    expect(
      lateFeeDue({ ...base, today: "2026-12-08", applied: { count: 1, lastOn: "2026-11-08" } })
        ?.number,
    ).toBe(2);
    expect(
      lateFeeDue({ ...base, today: "2027-12-08", applied: { count: 12, lastOn: "2027-10-08" } }),
    ).toBeNull();
    // Once: never again. Zero days of grace still waits until the day after the due date.
    const once = { ...base, rule: fixed };
    expect(lateFeeDue({ ...once, today: "2026-11-01", applied: none })).toBeNull();
    expect(lateFeeDue({ ...once, today: "2026-11-02", applied: none })?.amount).toBe("25.0000");
    expect(
      lateFeeDue({ ...once, today: "2026-12-30", applied: { count: 1, lastOn: "2026-11-02" } }),
    ).toBeNull();
    expect(lateFeeDue({ ...base, balance: "0", today: "2026-11-30", applied: none })).toBeNull();
  });

  it("with a payment schedule, counts from the overdue milestone and charges on what's overdue", () => {
    if (!percent) throw new Error("rules");
    const schedule = [
      {
        label: "Deposit",
        kind: "amount" as const,
        value: "300",
        dueDate: "2026-11-01",
        amount: "300",
      },
      {
        label: "Balance",
        kind: "amount" as const,
        value: "700",
        dueDate: "2026-12-31",
        amount: "700",
      },
    ];
    const basis = lateFeeBasis({
      dueDate: "2026-12-31",
      schedule,
      total: "1000",
      amountPaid: "100",
      today: "2026-11-20",
    });
    // The deposit is overdue (200 of it unpaid); the balance isn't due yet.
    expect(basis).toEqual({ dueDate: "2026-11-01", balance: "200.0000" });
    expect(
      lateFeeDue({
        rule: percent,
        ...basis,
        today: "2026-11-20",
        currency: "CAD",
        applied: { count: 0, lastOn: null },
      }),
    ).toEqual({ amount: "3.0000", number: 1 });
    // The deposit paid: the next milestone isn't due, so no fee.
    const later = lateFeeBasis({
      dueDate: "2026-12-31",
      schedule,
      total: "1000",
      amountPaid: "300",
      today: "2026-11-20",
    });
    expect(later.dueDate).toBe("2026-12-31");
    // Without a schedule: the invoice's own due date and everything owed.
    expect(
      lateFeeBasis({
        dueDate: "2026-11-01",
        schedule: [],
        total: "1000",
        amountPaid: "100",
        today: "2026-11-20",
      }),
    ).toEqual({ dueDate: "2026-11-01", balance: "900.0000" });
  });

  it("describes a rule", () => {
    if (!percent || !fixed) throw new Error("rules");
    expect(lateFeeSummary(percent)).toBe(
      "1.5% of what's owed, 7 days after the due date, then every month until paid",
    );
    expect(lateFeeSummary({ ...percent, value: "10" })).toContain("10% of");
    expect(lateFeeSummary(fixed, "USD")).toBe("USD 25, the day after the due date");
  });
});

describe("customer statements", () => {
  const doc = (over: Partial<StatementDocument>): StatementDocument => ({
    id: "d1",
    kind: "invoice",
    numberText: "INV-1",
    status: "sent",
    issueDate: "2026-10-01",
    dueDate: "2026-10-31",
    total: "100",
    amountPaid: "0",
    ...over,
  });

  it("buckets what's owed by how late it is", () => {
    expect(agingBucketFor(null, "2026-11-30")).toBe("current");
    expect(agingBucketFor("2026-11-30", "2026-11-30")).toBe("current");
    expect(agingBucketFor("2026-11-29", "2026-11-30")).toBe("1_30");
    expect(agingBucketFor("2026-10-31", "2026-11-30")).toBe("1_30");
    expect(agingBucketFor("2026-10-30", "2026-11-30")).toBe("31_60");
    expect(agingBucketFor("2026-09-01", "2026-11-30")).toBe("61_90");
    expect(agingBucketFor("2026-08-01", "2026-11-30")).toBe("over_90");
  });

  it("carries the opening balance, runs the balance and ages what's open", () => {
    const documents = [
      doc({
        id: "a",
        numberText: "INV-1",
        issueDate: "2026-09-15",
        dueDate: "2026-10-15",
        total: "500",
        amountPaid: "200",
        status: "partly_paid",
      }),
      doc({
        id: "b",
        numberText: "INV-2",
        issueDate: "2026-11-05",
        dueDate: "2026-12-05",
        total: "300",
      }),
      doc({
        id: "c",
        kind: "credit_note",
        numberText: "CN-1",
        issueDate: "2026-11-10",
        dueDate: null,
        total: "50",
        status: "issued",
      }),
      doc({ id: "v", numberText: "INV-3", issueDate: "2026-11-11", total: "999", status: "void" }),
      doc({ id: "q", kind: "quote", numberText: "Q-1", issueDate: "2026-11-12", total: "777" }),
      doc({
        id: "r",
        kind: "sales_receipt",
        numberText: "SR-1",
        issueDate: "2026-11-12",
        total: "40",
        status: "paid",
      }),
    ];
    const payments = [
      {
        documentId: "a",
        documentNumber: "INV-1",
        paidOn: "2026-09-20",
        amount: "100",
        method: "bank_transfer",
        reference: null,
        creditDocumentId: null,
      },
      {
        documentId: "a",
        documentNumber: "INV-1",
        paidOn: "2026-11-02",
        amount: "100",
        method: "bank_transfer",
        reference: "e-transfer",
        creditDocumentId: null,
      },
      // The credit note applied to INV-2: counted once, as the credit note.
      {
        documentId: "b",
        documentNumber: "INV-2",
        paidOn: "2026-11-10",
        amount: "50",
        method: "credit",
        reference: "CN-1",
        creditDocumentId: "c",
      },
      {
        documentId: "r",
        documentNumber: "SR-1",
        paidOn: "2026-11-12",
        amount: "40",
        method: "card",
        reference: null,
        creditDocumentId: null,
      },
    ];
    const s = buildStatement({
      from: "2026-11-01",
      to: "2026-11-30",
      currency: "CAD",
      documents,
      payments,
    });
    expect(s.opening).toBe("400.0000");
    expect(s.lines.map((l) => [l.description, l.balance])).toEqual([
      ["Payment for INV-1 (e-transfer)", "300.0000"],
      ["Invoice INV-2", "600.0000"],
      ["Credit note CN-1", "550.0000"],
    ]);
    expect(s.billed).toBe("300.0000");
    expect(s.paid).toBe("150.0000");
    expect(s.closing).toBe("550.0000");
    // INV-1 owes 300 (46 days late), INV-2 owes 300 (not due yet; its stored paid doesn't include the credit here).
    expect(s.aging["31_60"]).toBe("300.0000");
    expect(s.aging.current).toBe("300.0000");
    expect(s.due).toBe("600.0000");
  });

  it("prints safely", () => {
    const s = buildStatement({
      from: "2026-11-01",
      to: "2026-11-30",
      currency: "AED",
      documents: [],
      payments: [],
    });
    const html = renderStatementHtml({
      statement: s,
      seller: { name: "Acme <b>" },
      customer: { name: "<script>alert(1)</script>" },
      accentColor: "red;}</style><script>",
      logoUrl: "https://evil.example/x.png",
      badge: true,
    });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("evil.example");
    expect(html).toContain("#4C55CA");
    expect(html).toContain("Nothing billed or paid in this period.");
    expect(html).toContain("Made with Bookalyze");
  });
});

describe("customer statements with refunds", () => {
  it("shows a Stripe refund as a refund that adds back, not as a payment", () => {
    const s = buildStatement({
      from: "2026-11-01",
      to: "2026-11-30",
      currency: "CAD",
      documents: [
        {
          id: "a",
          kind: "invoice",
          numberText: "INV-7",
          status: "partly_paid",
          issueDate: "2026-11-02",
          dueDate: "2026-12-02",
          total: "100",
          amountPaid: "60",
        },
      ],
      payments: [
        {
          documentId: "a",
          documentNumber: "INV-7",
          paidOn: "2026-11-05",
          amount: "100",
          method: "stripe",
          reference: "pi_1",
          creditDocumentId: null,
        },
        {
          documentId: "a",
          documentNumber: "INV-7",
          paidOn: "2026-11-09",
          amount: "-40",
          method: "stripe",
          reference: "pi_1",
          creditDocumentId: null,
        },
      ],
    });
    const refund = s.lines.find((l) => l.type === "refund");
    expect(refund).toMatchObject({
      description: "Refund for INV-7 (pi_1)",
      charge: "40.0000",
      credit: "0.0000",
      balance: "40.0000",
    });
    expect(
      s.lines.some((l) => l.description.startsWith("Payment") && l.credit.startsWith("-")),
    ).toBe(false);
    // Billed is only what was invoiced; paid is net of the refund.
    expect(s.billed).toBe("100.0000");
    expect(s.paid).toBe("60.0000");
    expect(s.closing).toBe("40.0000");
  });
});

describe("invoicing emails", () => {
  const vars = {
    customer: "Northwind",
    company: "Acme",
    number: "INV-0012",
    amount: "CAD 50.00",
    due_date: "10 Dec 2026",
  };

  it("fills placeholders and keeps unknown ones", () => {
    expect(fillEmailPlaceholders("Hi {customer}, {nope}", vars)).toBe("Hi Northwind, {nope}");
  });

  it("uses the company's own words when saved, else the default", () => {
    expect(invoicingEmailText("invoice", vars).subject).toBe("Invoice INV-0012 from Acme");
    expect(
      invoicingEmailText("invoice", vars, { invoice: { subject: "Bill {number}", body: "" } }),
    ).toEqual({
      subject: "Bill INV-0012",
      body: expect.stringContaining("Here's invoice INV-0012 for CAD 50.00, due 10 Dec 2026."),
    });
  });

  it("greets a business's contact person by default, and {customer} stays its name", () => {
    const text = invoicingEmailText("invoice", { ...vars, contact: "Jane" });
    expect(text.body.startsWith("Hi Jane,")).toBe(true);
    expect(fillEmailPlaceholders("{customer}", { ...vars, contact: "Jane" })).toBe("Northwind");
  });

  it("picks the email for each kind", () => {
    expect(emailKindFor("debit_note")).toBe("invoice");
    expect(emailKindFor("sales_receipt")).toBe("receipt");
    expect(emailKindFor("delivery_note")).toBe("document");
  });
});

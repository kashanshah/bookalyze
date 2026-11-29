import { describe, expect, it } from "vitest";
import {
  applyPaymentsToSchedule,
  buildRenderModel,
  builtinDesign,
  type CustomFieldDef,
  can,
  checkCustomFieldValues,
  customFieldKey,
  depositSchedule,
  INVOICING_PRO_FEATURES,
  labelOverride,
  mergeLabelOverrides,
  nextMilestoneDue,
  parseCustomFieldDefs,
  parseLabelOverrides,
  INTERNAL_UNLIMITED_PLAN as plan,
  printedCustomFields,
  readSchedule,
  reminderDueDate,
  renderDocumentHtml,
  resolveLabels,
  resolveSchedule,
  sampleRenderInput,
} from "../index";

const defs: CustomFieldDef[] = parseCustomFieldDefs([
  { label: "Project code", type: "text", on: "document" },
  { label: "Site visit", type: "date", on: "document" },
  { label: "Hours budget", type: "number", on: "document", showOnPdf: false },
  { label: "Phase", type: "select", on: "line", options: ["Design", "Build"] },
  { label: "Account", type: "text", on: "customer" },
]);

describe("custom field definitions", () => {
  it("makes stable, unique keys from names", () => {
    expect(customFieldKey("Project code")).toBe("project_code");
    expect(customFieldKey("Project code", ["project_code"])).toBe("project_code_2");
    expect(customFieldKey("2nd contact")).toBe("f_2nd_contact");
    expect(customFieldKey("Café № 1")).toBe("cafe_no_1");
    expect(customFieldKey("!!!")).toBe("field");
  });

  it("cleans what settings hold: types, places, duplicates, empty choices", () => {
    const parsed = parseCustomFieldDefs([
      { key: "a", label: "A", type: "weird", on: "nowhere" },
      { key: "a", label: "Again" },
      { label: "Choice", type: "select", options: [] },
      { label: "   " },
      "not an object",
    ]);
    expect(parsed).toEqual([
      { key: "a", label: "A", type: "text", on: "document", options: [], showOnPdf: true },
      { key: "again", label: "Again", type: "text", on: "document", options: [], showOnPdf: true },
      {
        key: "choice",
        label: "Choice",
        type: "text",
        on: "document",
        options: [],
        showOnPdf: true,
      },
    ]);
    expect(parseCustomFieldDefs(null)).toEqual([]);
  });

  it("keeps at most 30 fields", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ label: `Field ${i}` }));
    expect(parseCustomFieldDefs(many)).toHaveLength(30);
  });
});

describe("custom field values", () => {
  it("checks numbers, dates and choices, and drops unknown or blank fields", () => {
    const { values, errors } = checkCustomFieldValues(defs, "document", {
      project_code: "  PRJ-118 ",
      site_visit: "29/11/2026",
      hours_budget: "12.5",
      stray: "ignored",
      account: "belongs to customers",
    });
    expect(values).toEqual({ project_code: "PRJ-118", hours_budget: "12.5" });
    expect(errors).toEqual({ site_visit: "Site visit must be a date (YYYY-MM-DD)." });
    expect(checkCustomFieldValues(defs, "line", { phase: "Paint" }).errors.phase).toBe(
      "Phase must be one of: Design, Build.",
    );
    expect(checkCustomFieldValues(defs, "document", { hours_budget: "lots" }).errors).toEqual({
      hours_budget: "Hours budget must be a number.",
    });
  });

  it("prints only fields marked to print, in settings order, dates formatted", () => {
    expect(
      printedCustomFields(defs, "document", {
        hours_budget: "12",
        site_visit: "2026-11-29",
        project_code: "PRJ-118",
      }),
    ).toEqual([
      { key: "project_code", label: "Project code", value: "PRJ-118" },
      { key: "site_visit", label: "Site visit", value: "29 Nov 2026" },
    ]);
  });
});

describe("custom fields in the render model", () => {
  it("prints a draft's values through today's definitions", () => {
    const input = sampleRenderInput({ status: "draft" });
    input.settings.customFieldDefs = defs;
    input.document.data = { customFieldValues: { project_code: "PRJ-9" } };
    const lines = [...input.lines];
    lines[1] = { ...lines[1]!, data: { customFieldValues: { phase: "Build" } } };
    input.lines = lines;
    input.contact = { ...input.contact!, customFieldValues: { account: "ACC-7" } };
    const model = buildRenderModel(input);
    expect(model.customFields).toEqual([
      { key: "project_code", label: "Project code", value: "PRJ-9" },
    ]);
    expect(model.meta.some((m) => m.value === "PRJ-9")).toBe(true);
    expect(model.lines.some((l) => l.fields.phase === "Build")).toBe(true);
    expect(model.customer?.customFields).toEqual([
      { key: "account", label: "Account", value: "ACC-7" },
    ]);
  });

  it("prints a draft's values not at all without Invoicing Pro (no definitions)", () => {
    const input = sampleRenderInput({ status: "draft" });
    input.settings.customFieldDefs = [];
    input.document.data = { customFieldValues: { project_code: "PRJ-9" } };
    expect(buildRenderModel(input).customFields).toEqual([]);
  });

  it("prints an issued document's frozen lists, whatever settings say now", () => {
    const input = sampleRenderInput({ customFields: true });
    input.settings.customFieldDefs = [];
    const model = buildRenderModel(input);
    expect(model.customFields).toEqual([
      { key: "project_code", label: "Project code", value: "PRJ-118" },
    ]);
    expect(model.customer?.customFields[0]?.value).toBe("ACC-2201");
    const html = renderDocumentHtml(model, { engine: "design", design: builtinDesign("classic") });
    expect(html).toContain("PRJ-118");
  });
});

describe("labels", () => {
  it("renames for every kind, or one kind, with the kind's own winning", () => {
    const overrides = { "Bill to": "Client", "quote:Bill to": "Prepared for", Invoice: "Facture" };
    expect(labelOverride(overrides, "Bill to", "invoice")).toBe("Client");
    expect(labelOverride(overrides, "Bill to", "quote")).toBe("Prepared for");
    expect(labelOverride(overrides, "Due date", "quote")).toBeNull();
    expect(resolveLabels(overrides, "quote").billTo).toBe("Prepared for");
  });

  it("renames the document's title too", () => {
    const input = sampleRenderInput({ registered: false });
    input.settings.labels = { "invoice:Invoice": "Facture" };
    expect(buildRenderModel(input).title).toBe("Facture");
    input.settings.labels = { "quote:Invoice": "Facture" };
    expect(buildRenderModel(input).title).toBe("Invoice");
  });

  it("cleans a labels form, and a customer's labels win over the company's", () => {
    expect(
      parseLabelOverrides({
        "Bill to": "  Client ",
        Total: "Total",
        Notes: "",
        Bad: 4,
        "quote:Total": "x".repeat(200),
      }),
    ).toEqual({ "Bill to": "Client", "quote:Total": "x".repeat(80) });
    expect(parseLabelOverrides([])).toEqual({});
    expect(
      mergeLabelOverrides({ "Bill to": "Client", Notes: "Remarks" }, { "Bill to": "Facturer à" }),
    ).toEqual({ "Bill to": "Facturer à", Notes: "Remarks" });
  });
});

describe("payment schedules", () => {
  const milestones = depositSchedule({
    depositPercent: "30",
    depositDue: "2026-11-29",
    balanceDue: "2026-12-29",
  });

  it("splits a total by percent, the last payment taking the rounding", () => {
    const result = resolveSchedule({ total: "100.0100", currency: "CAD", milestones });
    expect(result).toMatchObject({
      ok: true,
      milestones: [{ amount: "30.0000" }, { amount: "70.0100" }],
    });
    const thirds = resolveSchedule({
      total: "100",
      currency: "CAD",
      milestones: [
        { label: "1", kind: "percent", value: "33.3333", dueDate: "2026-12-01" },
        { label: "2", kind: "percent", value: "33.3333", dueDate: "2026-12-02" },
        { label: "3", kind: "percent", value: "33.3334", dueDate: "2026-12-03" },
      ],
    });
    expect(thirds.ok && thirds.milestones.map((m) => m.amount)).toEqual([
      "33.3300",
      "33.3300",
      "33.3400",
    ]);
  });

  it("rounds to the currency: three decimals for KWD, none for JPY", () => {
    const kwd = resolveSchedule({ total: "10.0005", currency: "KWD", milestones });
    expect(kwd.ok && kwd.milestones.map((m) => m.amount)).toEqual(["3.0000", "7.0010"]);
    const jpy = resolveSchedule({ total: "1001", currency: "JPY", milestones });
    expect(jpy.ok && jpy.milestones.map((m) => m.amount)).toEqual(["300.0000", "701.0000"]);
  });

  it("mixes fixed amounts and percents", () => {
    const result = resolveSchedule({
      total: "1000",
      currency: "CAD",
      milestones: [
        { label: "Booking fee", kind: "amount", value: "250", dueDate: "2026-11-29" },
        { label: "Rest", kind: "percent", value: "75", dueDate: "2026-12-29" },
      ],
    });
    expect(result.ok && result.milestones.map((m) => m.amount)).toEqual(["250.0000", "750.0000"]);
  });

  it("refuses schedules that don't add up or are out of order", () => {
    const refuse = (m: Parameters<typeof resolveSchedule>[0]["milestones"], total = "1000") =>
      resolveSchedule({ total, currency: "CAD", milestones: m, issueDate: "2026-11-01" });
    expect(refuse([milestones[0]!])).toMatchObject({ ok: false, field: "schedule" });
    expect(
      refuse([
        { label: "A", kind: "percent", value: "60", dueDate: "2026-11-29" },
        { label: "B", kind: "percent", value: "60", dueDate: "2026-12-29" },
      ]),
    ).toMatchObject({ ok: false, message: "The percentages add up to more than 100%." });
    expect(
      refuse([
        { label: "A", kind: "percent", value: "30", dueDate: "2026-11-29" },
        { label: "B", kind: "percent", value: "60", dueDate: "2026-12-29" },
      ]),
    ).toMatchObject({ ok: false, message: "The percentages must add up to 100%." });
    expect(
      refuse([
        { label: "A", kind: "amount", value: "100", dueDate: "2026-11-29" },
        { label: "B", kind: "amount", value: "100", dueDate: "2026-12-29" },
      ]),
    ).toMatchObject({ ok: false, message: expect.stringContaining("800 short") });
    expect(
      refuse([
        { label: "A", kind: "percent", value: "50", dueDate: "2026-12-29" },
        { label: "B", kind: "percent", value: "50", dueDate: "2026-11-29" },
      ]),
    ).toMatchObject({ ok: false, field: "schedule.1.dueDate" });
    expect(
      refuse([
        { label: "A", kind: "percent", value: "50", dueDate: "2026-10-01" },
        { label: "B", kind: "percent", value: "50", dueDate: "2026-11-29" },
      ]),
    ).toMatchObject({ ok: false, field: "schedule.0.dueDate" });
    expect(refuse(milestones, "0")).toMatchObject({ ok: false });
    expect(resolveSchedule({ total: "1", currency: "CAD", milestones: [] })).toEqual({
      ok: true,
      milestones: [],
    });
  });

  it("applies payments to the milestones in order", () => {
    const resolved = resolveSchedule({ total: "1000", currency: "CAD", milestones });
    if (!resolved.ok) throw new Error("expected a schedule");
    const states = (paid: string, today: string) =>
      applyPaymentsToSchedule(resolved.milestones, paid, today).map((m) => [m.state, m.balance]);
    expect(states("0", "2026-11-01")).toEqual([
      ["open", "300.0000"],
      ["open", "700.0000"],
    ]);
    expect(states("100", "2026-12-01")).toEqual([
      ["overdue", "200.0000"],
      ["open", "700.0000"],
    ]);
    expect(states("400", "2026-12-01")).toEqual([
      ["paid", "0.0000"],
      ["partly_paid", "600.0000"],
    ]);
    expect(states("1000", "2027-01-30")).toEqual([
      ["paid", "0.0000"],
      ["paid", "0.0000"],
    ]);
    expect(nextMilestoneDue(resolved.milestones, "300")?.label).toBe("Balance");
    expect(nextMilestoneDue(resolved.milestones, "1000")).toBeNull();
  });

  it("counts reminders from the next unpaid milestone", () => {
    const resolved = resolveSchedule({ total: "1000", currency: "CAD", milestones });
    if (!resolved.ok) throw new Error("expected a schedule");
    expect(reminderDueDate("2026-12-29", resolved.milestones, "0")).toBe("2026-11-29");
    expect(reminderDueDate("2026-12-29", resolved.milestones, "300")).toBe("2026-12-29");
    expect(reminderDueDate("2026-12-29", [], "0")).toBe("2026-12-29");
    expect(reminderDueDate(null, null, "0")).toBeNull();
  });

  it("reads a stored schedule defensively", () => {
    expect(
      readSchedule([
        { label: "Deposit", kind: "percent", value: "30", dueDate: "2026-11-29", amount: "30" },
        { label: "Broken", dueDate: "soon", amount: "x" },
        null,
      ]),
    ).toEqual([
      { label: "Deposit", kind: "percent", value: "30", dueDate: "2026-11-29", amount: "30" },
    ]);
    expect(readSchedule("nope")).toEqual([]);
  });

  it("prints the schedule on the document", () => {
    const input = sampleRenderInput({ schedule: true, currency: "CAD", countryCode: "CA" });
    input.document.amountPaid = "100";
    input.settings.today = "2026-12-01";
    const model = buildRenderModel(input);
    expect(model.schedule.map((m) => m.state)).toEqual(["overdue", "open"]);
    expect(model.schedule[0]?.label).toBe("Deposit");
  });
});

describe("Invoicing Pro gating", () => {
  it("gives every Pro feature with the invoicing_pro module, and none without it", () => {
    for (const feature of Object.values(INVOICING_PRO_FEATURES)) {
      expect(can(plan, ["invoicing", "invoicing_pro"], feature)).toBe(true);
      expect(can(plan, ["invoicing"], feature)).toBe(false);
    }
  });
});

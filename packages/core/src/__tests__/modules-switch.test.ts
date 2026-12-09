import { describe, expect, it } from "vitest";
import { companySwitchTarget, switchNoticeLabel } from "../modules/switch";

const FULL = ["accounting", "banking", "entity", "invoicing", "commerce"] as const;
const INVOICING_ONLY = ["invoicing"] as const;
const ID = "3f2b8c1e-4d5a-4b6c-9e7f-0a1b2c3d4e5f";

describe("companySwitchTarget", () => {
  it("keeps a section page", () => {
    expect(companySwitchTarget("/invoicing/invoices", "", FULL)).toEqual({
      path: "/invoicing/invoices",
      query: "",
    });
    expect(companySwitchTarget("/accounting/reports/profit-and-loss", "", FULL).path).toBe(
      "/accounting/reports/profit-and-loss",
    );
  });

  it("goes home from home", () => {
    expect(companySwitchTarget("/", "", FULL)).toEqual({ path: "/", query: "" });
    expect(companySwitchTarget("", "", FULL)).toEqual({ path: "/", query: "" });
  });

  it("goes up to the list from a record's page", () => {
    expect(companySwitchTarget(`/invoicing/documents/${ID}`, "", FULL).path).toBe(
      "/invoicing/documents",
    );
    expect(companySwitchTarget(`/invoicing/customers/${ID}/statement`, "", FULL).path).toBe(
      "/invoicing/customers",
    );
    expect(companySwitchTarget(`/accounting/reconcile/${ID}`, "", FULL).path).toBe(
      "/accounting/reconcile",
    );
    expect(companySwitchTarget("/commerce/profit/products/pnl/SKU-123", "", FULL).path).toBe(
      "/commerce/profit/products/pnl",
    );
  });

  it("leaves create and edit screens for their list", () => {
    expect(companySwitchTarget("/invoicing/new", "", FULL).path).toBe("/invoicing");
    expect(companySwitchTarget("/accounting/journal/new", "", FULL).path).toBe(
      "/accounting/journal",
    );
    expect(companySwitchTarget(`/invoicing/documents/${ID}/edit`, "", FULL).path).toBe(
      "/invoicing/documents",
    );
  });

  it("keeps dates, tabs and statuses but drops filters that name a record", () => {
    expect(
      companySwitchTarget(
        "/accounting/transactions",
        "?from=2026-01-01&to=2026-03-31&account=abc&q=rent&contact=x&tab=all",
        FULL,
      ).query,
    ).toBe("from=2026-01-01&to=2026-03-31&tab=all");
    expect(companySwitchTarget("/invoicing/invoices", "status=overdue", FULL).query).toBe(
      "status=overdue",
    );
  });

  it("goes home when the other company doesn't use the section", () => {
    expect(
      companySwitchTarget("/accounting/transactions", "from=2026-01-01", INVOICING_ONLY),
    ).toEqual({
      path: "/",
      query: "",
      moved: "accounting",
    });
    expect(companySwitchTarget("/company/documents", "", INVOICING_ONLY).moved).toBe("entity");
  });

  it("goes to the module's start when a page needs another module", () => {
    expect(companySwitchTarget("/invoicing/amazon-requests", "", INVOICING_ONLY)).toEqual({
      path: "/invoicing",
      query: "",
      moved: "commerce",
    });
    expect(companySwitchTarget("/invoicing/amazon-requests", "", FULL).path).toBe(
      "/invoicing/amazon-requests",
    );
  });

  it("keeps settings and help in every company, and sends unknown sections home", () => {
    expect(companySwitchTarget("/settings/members", "", INVOICING_ONLY).path).toBe(
      "/settings/members",
    );
    expect(companySwitchTarget(`/help/${ID}`, "", INVOICING_ONLY).path).toBe("/help");
    expect(companySwitchTarget("/nowhere/at-all", "", FULL)).toEqual({ path: "/", query: "" });
  });

  it("ignores odd segments that could escape the company", () => {
    expect(companySwitchTarget("/../../admin", "", FULL)).toEqual({ path: "/", query: "" });
    expect(companySwitchTarget("//evil.example/x", "", FULL)).toEqual({ path: "/", query: "" });
  });
});

describe("switchNoticeLabel", () => {
  it("names known modules only", () => {
    expect(switchNoticeLabel("accounting")).toBe("Accounting");
    expect(switchNoticeLabel("nope")).toBeUndefined();
  });
});

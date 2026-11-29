import { describe, expect, it } from "vitest";
import { SAMPLES } from "../content/invoicing";
import { cleanNumber, formatDate, formatMoney, paperTotals, sampleDocument } from "./invoice";

describe("the site's invoices", () => {
  it("formats exact amounts in each currency's decimals", () => {
    expect(formatMoney("4441.5000", "AED")).toBe("AED 4,441.50");
    expect(formatMoney("1250", "USD")).toBe("$1,250.00");
    expect(formatMoney("12.3450", "KWD")).toBe("KWD 12.345");
    expect(formatMoney("1500.0000", "JPY")).toBe("¥1,500".replace("¥", "JPY "));
    expect(formatMoney("-5.0000", "GBP")).toBe("−£5.00");
  });

  it("treats half-typed numbers as zero", () => {
    expect(cleanNumber("")).toBe("0");
    expect(cleanNumber("1.2.3")).toBe("0");
    expect(cleanNumber("1,250.5")).toBe("1250.5");
    expect(cleanNumber(".5")).toBe("0.5");
  });

  it("adds every sample up exactly", () => {
    for (const s of SAMPLES) {
      const t = paperTotals(sampleDocument(s));
      const units = (v: string) => BigInt(v.replace(".", ""));
      expect(units(t.net) + units(t.taxTotal), s.id).toBe(units(t.total));
    }
    const uae = SAMPLES.find((s) => s.id === "uae");
    if (!uae) throw new Error("missing sample");
    expect(formatMoney(paperTotals(sampleDocument(uae)).total, "AED")).toBe("AED 4,441.50");
  });

  it("writes dates without time zones", () => {
    expect(formatDate("2026-11-29")).toBe("29 Nov 2026");
    expect(formatDate("")).toBe("");
  });
});

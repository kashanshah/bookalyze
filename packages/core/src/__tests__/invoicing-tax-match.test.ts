import { describe, expect, it } from "vitest";
import { matchTaxRate, plainRate } from "../invoicing/tax-match";

const RATES = [
  { id: "hst13", name: "HST 13% (Ontario)", rate: "13.0000" },
  { id: "hst15", name: "HST 15% (NB, NL, PE)", rate: "15.0000" },
  { id: "gst5", name: "GST 5%", rate: "5.0000" },
  { id: "qst", name: "QST 9.975% (Quebec)", rate: "9.9750" },
  { id: "zero", name: "Zero-rated 0%", rate: "0.0000" },
];

const found = (q: string) => {
  const m = matchTaxRate(RATES, q);
  return m.kind === "found" ? m.rate.id : m.kind;
};

describe("plainRate", () => {
  it("writes a stored rate the way people do", () => {
    expect(plainRate("13.0000")).toBe("13");
    expect(plainRate("9.9750")).toBe("9.975");
    expect(plainRate("0.0000")).toBe("0");
    expect(plainRate("05")).toBe("5");
  });
});

describe("matchTaxRate", () => {
  it("takes the exact name, in any case", () => {
    expect(found("hst 13% (ontario)")).toBe("hst13");
    expect(found("GST 5%")).toBe("gst5");
  });

  it("finds a rate by a word of its name when only one has it", () => {
    expect(found("GST")).toBe("gst5");
    expect(found("qst")).toBe("qst");
    expect(found("zero-rated")).toBe("zero");
  });

  it("finds a rate by its percentage, alone or with a word", () => {
    expect(found("13%")).toBe("hst13");
    expect(found("HST 13")).toBe("hst13");
    expect(found("13% HST")).toBe("hst13");
    expect(found("9.975%")).toBe("qst");
    expect(found("HST 15% tax")).toBe("hst15");
  });

  it("says when a word fits several rates", () => {
    const m = matchTaxRate(RATES, "HST");
    expect(m.kind).toBe("ambiguous");
    if (m.kind === "ambiguous") expect(m.rates.map((r) => r.id)).toEqual(["hst13", "hst15"]);
  });

  it("finds nothing for a rate that isn't there", () => {
    expect(found("VAT")).toBe("none");
    expect(found("HST 14%")).toBe("none");
    expect(found("")).toBe("none");
    expect(found("tax")).toBe("none");
  });
});

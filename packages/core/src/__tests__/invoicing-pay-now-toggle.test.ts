import { describe, expect, it } from "vitest";
import {
  buildRenderModel,
  builtinDesign,
  payNowTurnedOff,
  renderDocumentHtml,
  sampleRenderInput,
} from "../invoicing";

describe("Pay now per document", () => {
  it("is on unless the document turns it off", () => {
    expect(payNowTurnedOff({ payNow: false })).toBe(true);
    expect(payNowTurnedOff({ payNow: true })).toBe(false);
    expect(payNowTurnedOff({})).toBe(false);
    expect(payNowTurnedOff(null)).toBe(false);
    expect(payNowTurnedOff("x")).toBe(false);
  });

  it("drops the Pay now button from a document that turned it off", () => {
    const design = { engine: "design" as const, design: builtinDesign("classic") };
    const on = sampleRenderInput({ kind: "invoice" });
    on.settings = { ...on.settings, payNow: { enabled: true, url: "https://pay.example/x" } };
    const onModel = buildRenderModel(on);
    expect(onModel.payment.payNowEnabled).toBe(true);
    expect(onModel.payment.payNowUrl).toBe("https://pay.example/x");
    expect(renderDocumentHtml(onModel, design)).toMatch(/Pay now/i);

    const off = {
      ...on,
      document: { ...on.document, data: { ...on.document.data, payNow: false } },
    };
    const offModel = buildRenderModel(off);
    expect(offModel.payment.payNowEnabled).toBe(false);
    expect(offModel.payment.payNowUrl).toBe("");
    expect(renderDocumentHtml(offModel, design)).not.toMatch(/Pay now/i);
  });
});

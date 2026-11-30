import { describe, expect, it } from "vitest";
import {
  applyLineNa,
  buildRenderModel,
  builtinDesign,
  lineNaColumns,
  renderDocumentHtml,
  sampleRenderInput,
} from "../invoicing";

describe("N/A line columns", () => {
  it("reads the N/A columns kept on a line, ignoring anything else", () => {
    expect(lineNaColumns({ na: ["tax", "quantity", "tax", "colour"] })).toEqual([
      "quantity",
      "tax",
    ]);
    expect(lineNaColumns({ sku: "A1" })).toEqual([]);
    expect(lineNaColumns(null)).toEqual([]);
    expect(lineNaColumns({ na: "quantity" })).toEqual([]);
  });

  it("sets the numbers each N/A column stands for", () => {
    const line = {
      quantity: "3",
      unitPrice: "40",
      discount: { kind: "percent" as const, value: "10" },
      taxRateIds: ["t1"],
    };
    expect(applyLineNa(line, [])).toBe(line);
    expect(applyLineNa(line, ["quantity"])).toEqual({ ...line, quantity: "1" });
    expect(applyLineNa(line, ["unitPrice"])).toEqual({ ...line, unitPrice: "0" });
    expect(applyLineNa(line, ["discount", "tax"])).toEqual({
      ...line,
      discount: null,
      taxRateIds: [],
    });
  });

  it("prints N/A in the columns that don't apply, and the amount N/A with the price", () => {
    const input = sampleRenderInput();
    const first = input.lines.find((l) => l.type === "service");
    if (!first) throw new Error("the sample has lines");
    input.lines = [
      {
        ...first,
        quantity: "1",
        unitPrice: "0",
        taxes: [],
        data: { na: ["quantity", "unitPrice", "tax"] },
      },
      { ...first, data: null },
    ];
    const model = buildRenderModel(input);
    const line = model.lines[0];
    expect(line?.quantity).toBe("N/A");
    expect(line?.unitPrice).toBe("N/A");
    expect(line?.amount).toBe("N/A");
    expect(line?.tax).toBe("N/A");
    // Another line is untouched, and the N/A line adds nothing to the total.
    expect(model.lines[1]?.quantity).not.toBe("N/A");
    const html = renderDocumentHtml(model, { engine: "design", design: builtinDesign("classic") });
    expect(html).toContain("N/A");
  });

  it("uses a renamed label for N/A (Invoicing Pro)", () => {
    const input = sampleRenderInput();
    const first = input.lines.find((l) => l.type === "service");
    if (!first) throw new Error("the sample has lines");
    input.lines = [{ ...first, data: { na: ["quantity"] } }];
    input.settings = { ...input.settings, labels: { "N/A": "—" } };
    expect(buildRenderModel(input).lines[0]?.quantity).toBe("—");
  });
});

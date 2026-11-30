import { describe, expect, it } from "vitest";
import {
  buildRenderModel,
  builtinDesign,
  type CustomFieldDef,
  checkCustomFieldValues,
  parseCustomFieldDefs,
  readPrintedCustomFields,
  renderDocumentHtml,
  sampleRenderInput,
} from "../invoicing";

const def: CustomFieldDef = {
  key: "bank",
  label: "Bank details",
  type: "textarea",
  on: "document",
  options: [],
  showOnPdf: true,
};

describe("long-text custom fields", () => {
  it("is a type settings keep", () => {
    expect(
      parseCustomFieldDefs([{ key: "bank", label: "Bank details", type: "textarea" }])[0]?.type,
    ).toBe("textarea");
  });

  it("keeps line breaks, trims each line and folds blank runs", () => {
    const { values } = checkCustomFieldValues([def], "document", {
      bank: "  Column NA \r\nAccount 123\n\n\n\nRouting 9 ",
    });
    expect(values.bank).toBe("Column NA\nAccount 123\n\nRouting 9");
  });

  it("allows longer values than a one-line field", () => {
    const { values } = checkCustomFieldValues([def], "document", { bank: "x".repeat(1500) });
    expect(values.bank).toHaveLength(1500);
    const short = checkCustomFieldValues([{ ...def, type: "text" }], "document", {
      bank: "a\nb",
    });
    expect(short.values.bank).toBe("a b");
  });

  it("keeps the lines of a printed value and prints them on separate lines", () => {
    expect(readPrintedCustomFields([{ key: "bank", label: "Bank", value: "A\nB" }])[0]?.value).toBe(
      "A\nB",
    );
    const input = sampleRenderInput({ kind: "invoice", status: "sent" });
    input.document = {
      ...input.document,
      data: {
        ...(input.document.data as Record<string, unknown>),
        customFields: [{ key: "bank", label: "Bank details", value: "Column NA\nAccount 123" }],
      },
    };
    const html = renderDocumentHtml(buildRenderModel(input), {
      engine: "design",
      design: builtinDesign("classic"),
    });
    expect(html).toContain('class="value lines">Column NA\nAccount 123<');
  });
});

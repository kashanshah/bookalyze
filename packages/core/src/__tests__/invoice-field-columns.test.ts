import { describe, expect, it } from "vitest";
import {
  buildRenderModel,
  DEFAULT_DESIGN,
  type DocumentDesign,
  fieldColumn,
  fieldColumnKey,
  type LinesBlock,
  MAX_FIELD_COLUMNS,
  parseDesign,
  renderDocumentHtml,
  sampleRenderInput,
} from "../index";

function withColumns(columns: unknown): DocumentDesign {
  const raw = JSON.parse(JSON.stringify(DEFAULT_DESIGN));
  for (const block of raw.blocks) if (block.type === "lines") block.columns = columns;
  const parsed = parseDesign(raw);
  if (!parsed.ok) throw new Error(parsed.problems.join("; "));
  return parsed.design;
}

const linesOf = (design: DocumentDesign) =>
  design.blocks.find((b): b is LinesBlock => b.type === "lines");

/** The sample's first item line carries the custom field "Batch" (key `batch`). */
function render(columns: unknown) {
  const model = buildRenderModel(sampleRenderInput({ kind: "invoice", customFields: true }));
  return renderDocumentHtml(model, { engine: "design", design: withColumns(columns) });
}

describe("custom fields as line columns", () => {
  it("names a field column by its key", () => {
    expect(fieldColumn("project_code")).toBe("field:project_code");
    expect(fieldColumnKey("field:project_code")).toBe("project_code");
    expect(fieldColumnKey("amount")).toBeNull();
    expect(fieldColumnKey("field:Bad Key")).toBeNull();
  });

  it("keeps field columns in a saved design, drops bad ones and caps how many", () => {
    const many = Array.from({ length: MAX_FIELD_COLUMNS + 2 }, (_, i) => `field:f${i}`);
    const columns = linesOf(
      withColumns([
        "description",
        "field:batch",
        "field:Bad Key",
        "field:batch",
        "amount",
        ...many,
      ]),
    )?.columns;
    expect(columns?.slice(0, 3)).toEqual(["description", "field:batch", "amount"]);
    expect(columns?.filter((c) => c.startsWith("field:"))).toHaveLength(MAX_FIELD_COLUMNS);
  });

  it("prints the field as its own column, not again under the description", () => {
    const html = render(["description", "field:batch", "quantity", "amount"]);
    expect(html).toContain("<th>Batch</th>");
    expect(html).toContain('<td class="field nowrap">B-2026-11</td>');
    expect(html).not.toContain("Batch: B-2026-11");
  });

  it("prints the field under the description when it isn't a column", () => {
    const html = render(["description", "quantity", "amount"]);
    expect(html).toContain("Batch: B-2026-11");
    expect(html).not.toContain("<th>Batch</th>");
  });

  it("leaves out a field column no line has a value for", () => {
    const html = render(["description", "field:project_code", "amount"]);
    expect(html).not.toContain("project_code");
  });
});

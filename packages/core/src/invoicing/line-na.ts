/**
 * "N/A" on a line: a column that doesn't apply prints "N/A" instead of a number. The choice is
 * kept in `document_lines.data.na` and the line's numbers are set to match, so totals, posting
 * and reports need to know nothing about it:
 * - quantity N/A: charged once (quantity 1);
 * - price N/A: nothing charged (price 0), and the amount prints N/A too;
 * - discount N/A: no discount on the line;
 * - tax N/A: no tax on the line.
 */

export const LINE_NA_COLUMNS = ["quantity", "unitPrice", "discount", "tax"] as const;
export type LineNaColumn = (typeof LINE_NA_COLUMNS)[number];

export function isLineNaColumn(value: unknown): value is LineNaColumn {
  return (LINE_NA_COLUMNS as readonly unknown[]).includes(value);
}

/** The N/A columns kept in a line's `data`, in a fixed order, without repeats or unknowns. */
export function lineNaColumns(data: unknown): LineNaColumn[] {
  const raw =
    data && typeof data === "object" ? (data as { na?: unknown }).na : (undefined as unknown);
  if (!Array.isArray(raw)) return [];
  return LINE_NA_COLUMNS.filter((c) => raw.includes(c));
}

type NaLine = {
  quantity: string;
  unitPrice: string;
  discount?: { kind: "percent" | "amount"; value: string } | null;
  taxRateIds?: readonly string[];
};

/** The line's numbers as its N/A columns make them (see the module comment). */
export function applyLineNa<T extends NaLine>(line: T, na: readonly LineNaColumn[]): T {
  if (na.length === 0) return line;
  const next = { ...line };
  if (na.includes("quantity")) next.quantity = "1";
  if (na.includes("unitPrice")) next.unitPrice = "0";
  if (na.includes("discount")) next.discount = null;
  if (na.includes("tax") && next.taxRateIds !== undefined) next.taxRateIds = [];
  return next;
}

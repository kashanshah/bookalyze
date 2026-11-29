import {
  type BuiltinTemplateName,
  DEFAULT_BLOCKS,
  DEFAULT_DESIGN,
  type DesignBlock,
  type DocumentDesign,
  type LineColumn,
} from "./design";

/**
 * The six built-in templates every company has, free. Each is a design (the same JSON the Pro
 * designer edits), coloured by the company's accent from Brand unless it fixes its own. Their
 * names are what `documents.builtin_template` stores.
 */

const COLUMNS: LineColumn[] = [
  "description",
  "hs_code",
  "origin",
  "quantity",
  "unit",
  "price",
  "discount",
  "tax",
  "amount",
];

const block = <T extends DesignBlock["type"]>(
  type: T,
  options: Partial<Extract<DesignBlock, { type: T }>> = {},
): Extract<DesignBlock, { type: T }> => ({ ...DEFAULT_BLOCKS[type], ...options });

const classic: DocumentDesign = {
  ...DEFAULT_DESIGN,
  font: "serif",
  fontSize: 10,
  radius: 2,
  blocks: [
    block("header", { layout: "split", titleSize: "lg", rule: true }),
    block("parties"),
    block("meta", { style: "list", placement: "beside_parties" }),
    block("lines", { columns: COLUMNS, headerStyle: "underline", rows: "lined" }),
    block("totals", { style: "plain" }),
    block("notes"),
    block("payment"),
    block("footer"),
  ],
};

const modern: DocumentDesign = {
  ...DEFAULT_DESIGN,
  font: "geist",
  radius: 8,
  accentBar: "top",
  blocks: [
    block("header", { layout: "split", titleSize: "xl" }),
    block("meta", { style: "grid", placement: "own_row" }),
    block("parties"),
    block("lines", { columns: ["position", ...COLUMNS], headerStyle: "subtle", rows: "lined" }),
    block("totals", { style: "boxed" }),
    block("notes"),
    block("payment"),
    block("footer"),
  ],
};

const minimal: DocumentDesign = {
  ...DEFAULT_DESIGN,
  font: "geist",
  fontSize: 9,
  radius: 0,
  uppercaseTitles: true,
  colors: { ...DEFAULT_DESIGN.colors, accent: "#111827", line: "#EDEEF1" },
  page: { size: "A4", margins: { top: 20, right: 20, bottom: 20, left: 20 } },
  blocks: [
    block("header", { layout: "stacked", titleSize: "md", showCompanyDetails: true }),
    block("parties", { showContactDetails: false }),
    block("meta", { style: "list", placement: "beside_parties" }),
    block("lines", { columns: COLUMNS, headerStyle: "underline", rows: "plain", showSku: false }),
    block("totals", { style: "plain" }),
    block("notes"),
    block("payment"),
    block("footer", { align: "start" }),
  ],
};

const bold: DocumentDesign = {
  ...DEFAULT_DESIGN,
  font: "geist",
  radius: 10,
  blocks: [
    block("header", { layout: "band", titleSize: "xl" }),
    block("parties"),
    block("meta", { style: "panel", placement: "beside_parties" }),
    block("lines", { columns: COLUMNS, headerStyle: "accent", rows: "striped" }),
    block("totals", { style: "band" }),
    block("notes"),
    block("payment"),
    block("footer", { align: "center" }),
  ],
};

const bilingual: DocumentDesign = {
  ...DEFAULT_DESIGN,
  font: "geist",
  bilingual: true,
  radius: 6,
  blocks: [
    block("header", { layout: "split", titleSize: "lg", rule: true }),
    block("parties"),
    block("meta", { style: "list", placement: "beside_parties" }),
    block("lines", { columns: COLUMNS, headerStyle: "subtle", rows: "lined" }),
    block("totals", { style: "band" }),
    block("notes"),
    block("payment"),
    block("footer"),
  ],
};

/** The look of the original order invoice (the retired pdf-lib renderer), as a design. */
const amazonOrder: DocumentDesign = {
  ...DEFAULT_DESIGN,
  font: "geist",
  fontSize: 9.5,
  radius: 0,
  uppercaseTitles: true,
  page: { size: "A4", margins: { top: 17, right: 17, bottom: 17, left: 17 } },
  colors: {
    ...DEFAULT_DESIGN.colors,
    text: "#1C2129",
    muted: "#666B75",
    line: "#DBDEE5",
    panel: "#F6F7F9",
  },
  blocks: [
    block("header", { layout: "split", titleSize: "lg", rule: true, showArabicTitle: true }),
    block("parties", { showShipTo: false, showContactDetails: false }),
    block("meta", {
      style: "panel",
      placement: "beside_parties",
      fields: [
        "issue_date",
        "order_number",
        "marketplace",
        "purchased_on",
        "due_date",
        "po_number",
        "reference",
      ],
    }),
    block("lines", {
      columns: ["description", "quantity", "price", "tax", "amount"],
      headerStyle: "accent",
      rows: "lined",
      showSku: true,
    }),
    block("totals", { style: "band" }),
    block("notes"),
    block("payment"),
    block("footer"),
  ],
};

export const BUILTIN_DESIGNS: Record<BuiltinTemplateName, DocumentDesign> = {
  classic,
  modern,
  minimal,
  bold,
  bilingual,
  amazon_order: amazonOrder,
};

export const BUILTIN_TEMPLATE_INFO: Record<
  BuiltinTemplateName,
  { label: string; description: string }
> = {
  classic: {
    label: "Classic",
    description: "A serif letterhead look with a fine rule. Formal and timeless.",
  },
  modern: { label: "Modern", description: "A colour strip, big title and details in a row." },
  minimal: { label: "Minimal", description: "Black and white, lots of space, nothing extra." },
  bold: { label: "Bold", description: "Your colour across the top and on the total." },
  bilingual: {
    label: "Bilingual EN/AR",
    description: "English and Arabic side by side, for the Gulf.",
  },
  amazon_order: {
    label: "Amazon order",
    description: "The marketplace order invoice: order number, marketplace and date.",
  },
};

/** A built-in design by name; unknown names get Classic. */
export function builtinDesign(name: string | null | undefined): DocumentDesign {
  return (name && BUILTIN_DESIGNS[name as BuiltinTemplateName]) || BUILTIN_DESIGNS.classic;
}

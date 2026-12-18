import { normalizeHexColor } from "../../commerce/brand";

/**
 * A document design: the JSON every built-in template is, and what the Pro designer edits. It is
 * a page (size and margins), a font, colours, and blocks in the order they print, each with its
 * own options. `parseDesign` checks a design from the database or the designer against this
 * shape and fills anything missing, so the renderer only ever sees a complete, valid design.
 */

/** The built-in templates, by the name stored on documents (`documents.builtin_template`). */
export const BUILTIN_TEMPLATE_NAMES = [
  "classic",
  "modern",
  "minimal",
  "bold",
  "bilingual",
  "amazon_order",
] as const;
export type BuiltinTemplateName = (typeof BUILTIN_TEMPLATE_NAMES)[number];

export function isBuiltinTemplateName(value: string): value is BuiltinTemplateName {
  return (BUILTIN_TEMPLATE_NAMES as readonly string[]).includes(value);
}

export const DOCUMENT_PAGE_SIZES = ["A4", "Letter"] as const;
export type DocumentPageSize = (typeof DOCUMENT_PAGE_SIZES)[number];

/** Page sizes in millimetres. */
export const PAGE_DIMENSIONS_MM: Record<DocumentPageSize, { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  Letter: { width: 215.9, height: 279.4 },
};

/**
 * Fonts a design can use. Every stack ends in Noto Sans Arabic, so Arabic text prints whatever
 * the main font. The files ship with the app (`/invoice-fonts/`, SIL Open Font License) and are
 * the only fonts the PDF renderer loads.
 */
export const DESIGN_FONTS = {
  geist: {
    label: "Geist",
    hint: "Clean and modern.",
    stack: `"Geist", "Noto Sans Arabic", system-ui, sans-serif`,
  },
  serif: {
    label: "Source Serif",
    hint: "Classic and formal.",
    stack: `"Source Serif 4", "Noto Sans Arabic", Georgia, serif`,
  },
  arabic: {
    label: "Noto Sans Arabic",
    hint: "Arabic first, for documents mostly in Arabic.",
    stack: `"Noto Sans Arabic", "Geist", system-ui, sans-serif`,
  },
  mono: {
    label: "Geist Mono",
    hint: "Typewriter figures, for a technical look.",
    stack: `"Geist Mono", "Noto Sans Arabic", ui-monospace, monospace`,
  },
} as const;
export type DesignFont = keyof typeof DESIGN_FONTS;
export const DESIGN_FONT_KEYS = Object.keys(DESIGN_FONTS) as DesignFont[];

export const BLOCK_TYPES = [
  "header",
  "parties",
  "meta",
  "lines",
  "totals",
  "notes",
  "payment",
  "custom_text",
  "footer",
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

export const BLOCK_LABELS: Record<BlockType, string> = {
  header: "Header",
  parties: "Bill to and ship to",
  meta: "Document details",
  lines: "Lines",
  totals: "Totals",
  notes: "Notes and terms",
  payment: "How to pay",
  custom_text: "Your own text",
  footer: "Footer",
};

export const LINE_COLUMNS = [
  "position",
  "description",
  "quantity",
  "unit",
  "price",
  "discount",
  "tax",
  "amount",
  "hs_code",
  "origin",
  "weight",
] as const;
export type BuiltinLineColumn = (typeof LINE_COLUMNS)[number];
/** A line custom field as its own column: `field:` and the field's key ("field:project_code"). */
export type FieldLineColumn = `field:${string}`;
export type LineColumn = BuiltinLineColumn | FieldLineColumn;

/** At most this many custom-field columns in one table. */
export const MAX_FIELD_COLUMNS = 6;
const FIELD_KEY = /^[a-z][a-z0-9_]{0,39}$/;

export function fieldColumn(key: string): FieldLineColumn {
  return `field:${key}`;
}

/** The custom field's key for a `field:` column, or null for a built-in column. */
export function fieldColumnKey(column: string): string | null {
  if (!column.startsWith("field:")) return null;
  const key = column.slice("field:".length);
  return FIELD_KEY.test(key) ? key : null;
}

function lineColumns(value: unknown, fallback: LineColumn[]): LineColumn[] {
  if (!Array.isArray(value)) return fallback;
  const seen = new Set<LineColumn>();
  let fields = 0;
  for (const item of value) {
    if (typeof item !== "string") continue;
    if ((LINE_COLUMNS as readonly string[]).includes(item)) {
      seen.add(item as BuiltinLineColumn);
    } else if (
      fieldColumnKey(item) &&
      fields < MAX_FIELD_COLUMNS &&
      !seen.has(item as LineColumn)
    ) {
      seen.add(item as FieldLineColumn);
      fields += 1;
    }
  }
  return [...seen];
}

/** Columns that show money; a document that hides prices (a delivery note) drops them. */
export const PRICE_COLUMNS: readonly LineColumn[] = ["price", "discount", "tax", "amount"];

export const META_FIELDS = [
  "number",
  "issue_date",
  "due_date",
  "expiry_date",
  "terms",
  "po_number",
  "reference",
  "order_number",
  "marketplace",
  "purchased_on",
  "balance_due",
] as const;
export type MetaField = (typeof META_FIELDS)[number];

export type HeaderBlock = {
  type: "header";
  /** split: company left, title right. stacked: title above. centered. band: on an accent band. */
  layout: "split" | "stacked" | "centered" | "band";
  showLogo: boolean;
  showCompanyDetails: boolean;
  titleSize: "md" | "lg" | "xl";
  /** A rule in the accent colour under the header. */
  rule: boolean;
  /** The title in Arabic under the English one (bilingual designs always show it). */
  showArabicTitle: boolean;
};

export type PartiesBlock = {
  type: "parties";
  showShipTo: boolean;
  showTaxNumbers: boolean;
  showContactDetails: boolean;
};

export type MetaBlock = {
  type: "meta";
  /** list: label and value rows. grid: a row of small cells. panel: rows on a tinted panel. */
  style: "list" | "grid" | "panel";
  fields: MetaField[];
  /** Beside the parties (one row) or under them. */
  placement: "beside_parties" | "own_row";
};

export type LinesBlock = {
  type: "lines";
  columns: LineColumn[];
  headerStyle: "accent" | "subtle" | "underline";
  rows: "lined" | "striped" | "plain";
  showSku: boolean;
};

export type TotalsBlock = {
  type: "totals";
  /** How the total row stands out. */
  style: "plain" | "band" | "boxed";
  showTaxBreakdown: boolean;
  showBalanceDue: boolean;
};

export type NotesBlock = { type: "notes"; showNotes: boolean; showRegistrationNote: boolean };

/**
 * One way to pay, in the order they print: the company's own text ("ACH transfer" and its
 * details), the card payment link (when the company takes card payments), or "How to pay you"
 * from Invoicing settings. A blank title prints no heading.
 */
export type PaymentMethod =
  | { kind: "text"; title: string; details: string }
  | { kind: "card"; title: string }
  | { kind: "settings"; title: string };

export type PaymentBlock = {
  type: "payment";
  methods: PaymentMethod[];
};

export type CustomTextBlock = {
  type: "custom_text";
  title: string;
  body: string;
  align: "start" | "center" | "end";
};

export type FooterBlock = {
  type: "footer";
  /** The footer from Company → Brand (bank details, a thank-you line). */
  showBrandFooter: boolean;
  /** The footer typed on the document. */
  showDocumentFooter: boolean;
  align: "start" | "center";
};

export type DesignBlock =
  | HeaderBlock
  | PartiesBlock
  | MetaBlock
  | LinesBlock
  | TotalsBlock
  | NotesBlock
  | PaymentBlock
  | CustomTextBlock
  | FooterBlock;

export type DocumentDesign = {
  version: 1;
  page: {
    size: DocumentPageSize;
    /** Millimetres. A letterhead's own margins take over when the company has one. */
    margins: { top: number; right: number; bottom: number; left: number };
  };
  font: DesignFont;
  colors: {
    /** null: the company's accent colour from Brand. */
    accent: string | null;
    text: string;
    muted: string;
    /** Rules and table lines. */
    line: string;
    /** Panels and striped rows. */
    panel: string;
  };
  /** Base type size in points. */
  fontSize: number;
  /** Titles and table headings in capitals. */
  uppercaseTitles: boolean;
  /** Corner rounding of panels, in points. */
  radius: number;
  /** A strip of accent colour across the top of the page or down the start side. */
  accentBar: "none" | "top" | "start";
  /** English and Arabic side by side: Arabic labels and titles, Arabic sections right to left. */
  bilingual: boolean;
  /**
   * Prints "Made with Bookalyze" at the foot of the page. Free invoicing always prints it; with
   * Invoicing Pro the design decides, and the built-in designs (and new ones) leave it off.
   */
  badge: boolean;
  blocks: DesignBlock[];
};

export const DESIGN_LIMITS = {
  blocks: 24,
  customTitle: 120,
  customBody: 4000,
  paymentMethods: 8,
  marginMin: 0,
  marginMax: 60,
  fontSizeMin: 7,
  fontSizeMax: 13,
  radiusMax: 16,
} as const;

/** Every block with its default options, for the designer's "Add block" menu. */
export const DEFAULT_BLOCKS: { [K in BlockType]: Extract<DesignBlock, { type: K }> } = {
  header: {
    type: "header",
    layout: "split",
    showLogo: true,
    showCompanyDetails: true,
    titleSize: "lg",
    rule: false,
    showArabicTitle: false,
  },
  parties: { type: "parties", showShipTo: true, showTaxNumbers: true, showContactDetails: true },
  meta: {
    type: "meta",
    style: "list",
    fields: [
      "number",
      "issue_date",
      "due_date",
      "expiry_date",
      "terms",
      "po_number",
      "reference",
      "order_number",
      "marketplace",
      "purchased_on",
    ],
    placement: "beside_parties",
  },
  lines: {
    type: "lines",
    columns: ["description", "quantity", "price", "tax", "amount"],
    headerStyle: "underline",
    rows: "lined",
    showSku: true,
  },
  totals: { type: "totals", style: "plain", showTaxBreakdown: true, showBalanceDue: true },
  notes: { type: "notes", showNotes: true, showRegistrationNote: true },
  payment: {
    type: "payment",
    methods: [
      { kind: "settings", title: "" },
      { kind: "card", title: "" },
    ],
  },
  custom_text: { type: "custom_text", title: "", body: "", align: "start" },
  footer: { type: "footer", showBrandFooter: true, showDocumentFooter: true, align: "start" },
};

export const DEFAULT_DESIGN: DocumentDesign = {
  version: 1,
  page: { size: "A4", margins: { top: 14, right: 15, bottom: 14, left: 15 } },
  font: "geist",
  colors: {
    accent: null,
    text: "#111827",
    muted: "#6B7280",
    line: "#E5E7EB",
    panel: "#F6F7F9",
  },
  fontSize: 9.5,
  uppercaseTitles: false,
  radius: 6,
  accentBar: "none",
  bilingual: false,
  badge: false,
  blocks: [
    DEFAULT_BLOCKS.header,
    DEFAULT_BLOCKS.parties,
    DEFAULT_BLOCKS.meta,
    DEFAULT_BLOCKS.lines,
    DEFAULT_BLOCKS.totals,
    DEFAULT_BLOCKS.notes,
    DEFAULT_BLOCKS.payment,
    DEFAULT_BLOCKS.footer,
  ],
};

// ---------------------------------------------------------------------------------------------
// Validation

export type DesignParseResult =
  | { ok: true; design: DocumentDesign; problems: string[] }
  | { ok: false; problems: string[] };

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function num(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value * 10) / 10));
}

/** Plain text only: control characters removed, trimmed to `max`. */
/**
 * The ways to pay. Designs saved before the list had two switches (instructions from settings,
 * then the Pay now link); they become the same two entries, so they print as before.
 */
function paymentMethods(raw: Record<string, unknown>): PaymentMethod[] {
  if (!Array.isArray(raw.methods)) {
    const methods: PaymentMethod[] = [];
    if (bool(raw.showInstructions, true)) methods.push({ kind: "settings", title: "" });
    if (bool(raw.showPayNow, true)) methods.push({ kind: "card", title: "" });
    return methods;
  }
  const methods: PaymentMethod[] = [];
  for (const item of raw.methods.slice(0, DESIGN_LIMITS.paymentMethods)) {
    if (!item || typeof item !== "object") continue;
    const m = item as Record<string, unknown>;
    const title = text(m.title, DESIGN_LIMITS.customTitle);
    if (m.kind === "text") {
      methods.push({ kind: "text", title, details: text(m.details, DESIGN_LIMITS.customBody) });
    } else if (m.kind === "card" || m.kind === "settings") {
      methods.push({ kind: m.kind, title });
    }
  }
  return methods;
}

function text(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point.
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, max);
}

function list<T extends string>(value: unknown, allowed: readonly T[], fallback: T[]): T[] {
  if (!Array.isArray(value)) return fallback;
  const seen = new Set<T>();
  for (const item of value) {
    if (typeof item === "string" && (allowed as readonly string[]).includes(item)) {
      seen.add(item as T);
    }
  }
  return [...seen];
}

function color(value: unknown, fallback: string): string {
  return normalizeHexColor(typeof value === "string" ? value : null) ?? fallback;
}

function parseBlock(raw: unknown): DesignBlock | null {
  if (!isObj(raw) || typeof raw.type !== "string") return null;
  const type = raw.type as BlockType;
  switch (type) {
    case "header": {
      const d = DEFAULT_BLOCKS.header;
      return {
        type,
        layout: pick(raw.layout, ["split", "stacked", "centered", "band"], d.layout),
        showLogo: bool(raw.showLogo, d.showLogo),
        showCompanyDetails: bool(raw.showCompanyDetails, d.showCompanyDetails),
        titleSize: pick(raw.titleSize, ["md", "lg", "xl"], d.titleSize),
        rule: bool(raw.rule, d.rule),
        showArabicTitle: bool(raw.showArabicTitle, d.showArabicTitle),
      };
    }
    case "parties": {
      const d = DEFAULT_BLOCKS.parties;
      return {
        type,
        showShipTo: bool(raw.showShipTo, d.showShipTo),
        showTaxNumbers: bool(raw.showTaxNumbers, d.showTaxNumbers),
        showContactDetails: bool(raw.showContactDetails, d.showContactDetails),
      };
    }
    case "meta": {
      const d = DEFAULT_BLOCKS.meta;
      return {
        type,
        style: pick(raw.style, ["list", "grid", "panel"], d.style),
        fields: list(raw.fields, META_FIELDS, d.fields),
        placement: pick(raw.placement, ["beside_parties", "own_row"], d.placement),
      };
    }
    case "lines": {
      const d = DEFAULT_BLOCKS.lines;
      const columns = lineColumns(raw.columns, d.columns);
      // A table always says what each line is.
      if (!columns.includes("description")) columns.unshift("description");
      return {
        type,
        columns,
        headerStyle: pick(raw.headerStyle, ["accent", "subtle", "underline"], d.headerStyle),
        rows: pick(raw.rows, ["lined", "striped", "plain"], d.rows),
        showSku: bool(raw.showSku, d.showSku),
      };
    }
    case "totals": {
      const d = DEFAULT_BLOCKS.totals;
      return {
        type,
        style: pick(raw.style, ["plain", "band", "boxed"], d.style),
        showTaxBreakdown: bool(raw.showTaxBreakdown, d.showTaxBreakdown),
        showBalanceDue: bool(raw.showBalanceDue, d.showBalanceDue),
      };
    }
    case "notes": {
      const d = DEFAULT_BLOCKS.notes;
      return {
        type,
        showNotes: bool(raw.showNotes, d.showNotes),
        showRegistrationNote: bool(raw.showRegistrationNote, d.showRegistrationNote),
      };
    }
    case "payment": {
      return { type, methods: paymentMethods(raw) };
    }
    case "custom_text":
      return {
        type,
        title: text(raw.title, DESIGN_LIMITS.customTitle),
        body: text(raw.body, DESIGN_LIMITS.customBody),
        align: pick(raw.align, ["start", "center", "end"], "start"),
      };
    case "footer": {
      const d = DEFAULT_BLOCKS.footer;
      return {
        type,
        showBrandFooter: bool(raw.showBrandFooter, d.showBrandFooter),
        showDocumentFooter: bool(raw.showDocumentFooter, d.showDocumentFooter),
        align: pick(raw.align, ["start", "center"], d.align),
      };
    }
    default:
      return null;
  }
}

/**
 * Checks a design (from the database, the designer or an API call) and returns a complete one.
 * Unknown keys are dropped and missing options take their defaults; it only fails when the
 * input isn't a design at all. `problems` lists what was dropped, for the designer to show.
 */
export function parseDesign(raw: unknown): DesignParseResult {
  if (!isObj(raw)) return { ok: false, problems: ["A design must be an object."] };
  const problems: string[] = [];
  if (raw.version !== undefined && raw.version !== 1) {
    return { ok: false, problems: ["This design was made by a newer version."] };
  }
  const page = isObj(raw.page) ? raw.page : {};
  const margins = isObj(page.margins) ? page.margins : {};
  const colors = isObj(raw.colors) ? raw.colors : {};
  const d = DEFAULT_DESIGN;
  const m = (key: "top" | "right" | "bottom" | "left") =>
    num(margins[key], DESIGN_LIMITS.marginMin, DESIGN_LIMITS.marginMax, d.page.margins[key]);

  const blocks: DesignBlock[] = [];
  const rawBlocks = Array.isArray(raw.blocks) ? raw.blocks : null;
  if (!rawBlocks) problems.push("The design had no blocks; the standard ones were used.");
  for (const item of (rawBlocks ?? d.blocks).slice(0, DESIGN_LIMITS.blocks)) {
    const block = parseBlock(item);
    if (block) blocks.push(block);
    else problems.push("A block of an unknown type was left out.");
  }
  if (rawBlocks && rawBlocks.length > DESIGN_LIMITS.blocks) {
    problems.push(`Only the first ${DESIGN_LIMITS.blocks} blocks are kept.`);
  }
  // A document without its lines and totals isn't a document. Unique blocks appear once.
  const seen = new Set<BlockType>();
  const unique = blocks.filter((b) => {
    if (b.type === "custom_text") return true;
    if (seen.has(b.type)) return false;
    seen.add(b.type);
    return true;
  });
  if (!seen.has("lines")) {
    unique.push(DEFAULT_BLOCKS.lines);
    problems.push("The lines block can't be removed; it was put back.");
  }
  if (!seen.has("totals")) {
    unique.push(DEFAULT_BLOCKS.totals);
    problems.push("The totals block can't be removed; it was put back.");
  }

  const accent =
    colors.accent === null || colors.accent === undefined
      ? null
      : normalizeHexColor(typeof colors.accent === "string" ? colors.accent : null);

  return {
    ok: true,
    problems,
    design: {
      version: 1,
      page: {
        size: pick(page.size, DOCUMENT_PAGE_SIZES, d.page.size),
        margins: { top: m("top"), right: m("right"), bottom: m("bottom"), left: m("left") },
      },
      font: pick(raw.font, DESIGN_FONT_KEYS, d.font),
      colors: {
        accent,
        text: color(colors.text, d.colors.text),
        muted: color(colors.muted, d.colors.muted),
        line: color(colors.line, d.colors.line),
        panel: color(colors.panel, d.colors.panel),
      },
      fontSize: num(raw.fontSize, DESIGN_LIMITS.fontSizeMin, DESIGN_LIMITS.fontSizeMax, d.fontSize),
      uppercaseTitles: bool(raw.uppercaseTitles, d.uppercaseTitles),
      radius: num(raw.radius, 0, DESIGN_LIMITS.radiusMax, d.radius),
      accentBar: pick(raw.accentBar, ["none", "top", "start"], d.accentBar),
      bilingual: bool(raw.bilingual, d.bilingual),
      badge: bool(raw.badge, d.badge),
      blocks: unique,
    },
  };
}

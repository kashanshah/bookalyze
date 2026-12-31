import { isDarkColor, normalizeHexColor } from "../../commerce/brand";
import {
  type BuiltinLineColumn,
  DESIGN_FONTS,
  type DocumentDesign,
  type FooterBlock,
  fieldColumnKey,
  type HeaderBlock,
  type LineColumn,
  type LinesBlock,
  type MetaBlock,
  PAGE_DIMENSIONS_MM,
  type PartiesBlock,
  type PaymentBlock,
  PRICE_COLUMNS,
  type TotalsBlock,
} from "./design";
import { renderTemplate, TemplateSyntaxError } from "./engine";
import { cssString, escapeHtml, escapeMultiline } from "./escape";
import { fontFaceCss, INVOICE_FONT_PATH } from "./fonts";
import type { LabelKey } from "./labels";
import type { LabelPair, RenderModel, RenderModelLine } from "./model";
import { templateView } from "./placeholders";
import { safeResourceUrl, sanitizeCss, sanitizeHtml } from "./sanitize";

/**
 * Turns a render model and a template into one standalone HTML document: inline CSS, print CSS
 * (@page size and margins, page numbers), no JavaScript and no outside requests except our own
 * fonts and assets. The same string is the editor's live preview (an <iframe srcdoc>) and, printed
 * by Chromium, the PDF.
 */

export type RenderTemplate =
  | { engine: "design"; design: DocumentDesign }
  | { engine: "html"; html: string; css?: string | null };

export type RenderOptions = {
  /** Where the template fonts load from. Default "/invoice-fonts/". */
  fontBaseUrl?: string;
  /** URL prefixes images may load from besides data: (the logo, uploaded template images). */
  assetPrefixes?: readonly string[];
};

const MM_PER_PT = 25.4 / 72;

const BADGE_TEXT = "Made with Bookalyze · Free invoicing";

/**
 * Screens narrower than the page (phones) get the page without its margins. At the page's own
 * width and wider it's drawn as on paper, so the editor's preview matches the PDF.
 */
function narrowScreen(pageWidthMm: number): string {
  return `@media screen and (max-width: ${mm(pageWidthMm - 1)})`;
}

/**
 * The on-screen copy of the badge, placed where the PDF prints it: in the bottom margin of the
 * page, at its left edge, in the same font, size and colour (`@bottom-left` in `pageCss`).
 * Page margin boxes are physical, so this is `left` in right-to-left documents too.
 */
function screenBadgeCss(
  margins: { bottom: number; left: number },
  font: string,
  pageWidth: number,
): string {
  return `
.badge { display: none; }
@media screen {
  .sheet { position: relative; }
  .badge { display: flex; align-items: center; position: absolute; left: ${mm(margins.left)}; bottom: 0; height: ${mm(margins.bottom)}; font-family: ${font}; font-size: 7pt; color: #9CA3AF; }
}
${narrowScreen(pageWidth)} {
  .badge { position: static; height: auto; margin-top: 16pt; }
}`;
}

function mm(value: number): string {
  return `${Math.round(value * 100) / 100}mm`;
}

/** The page margins in mm: the design's, or the letterhead's reserved space. */
function pageMargins(model: RenderModel, design: Pick<DocumentDesign, "page">) {
  const d = design.page.margins;
  const lh = model.brand.letterhead;
  const base = { top: d.top, right: d.right, bottom: d.bottom, left: d.left };
  if (!lh) return { all: base, first: base };
  const fromLetterhead = {
    top: Math.max(lh.top * MM_PER_PT, 8),
    right: Math.max(lh.right * MM_PER_PT, 8),
    bottom: Math.max(lh.bottom * MM_PER_PT, 10),
    left: Math.max(lh.left * MM_PER_PT, 8),
  };
  return lh.pages === "all"
    ? { all: fromLetterhead, first: fromLetterhead }
    : { all: base, first: fromLetterhead };
}

function pageCss(
  model: RenderModel,
  design: Pick<DocumentDesign, "page">,
  footerFont: string,
  badge: boolean,
) {
  const size = design.page.size;
  const { all, first } = pageMargins(model, design);
  const margin = (m: typeof all) => `${mm(m.top)} ${mm(m.right)} ${mm(m.bottom)} ${mm(m.left)}`;
  const pageLabel = `${model.number} · ${model.labels.page} `;
  return `
@page { size: ${size}; margin: ${margin(all)};
  @bottom-right { content: ${cssString(pageLabel)} counter(page) ${cssString(` ${model.labels.of} `)} counter(pages); font-family: ${footerFont}; font-size: 7pt; color: #9CA3AF; }${
    badge
      ? `\n  @bottom-left { content: ${cssString(BADGE_TEXT)}; font-family: ${footerFont}; font-size: 7pt; color: #9CA3AF; }`
      : ""
  }
}
@page :first { margin: ${margin(first)}; }`;
}

// ---------------------------------------------------------------------------------------------
// Design templates

function designCss(model: RenderModel, design: DocumentDesign, options: RenderOptions): string {
  const accent = normalizeHexColor(design.colors.accent) ?? model.brand.accent;
  const onAccent = isDarkColor(accent) ? "#FFFFFF" : "#111827";
  const font = DESIGN_FONTS[design.font].stack;
  const { width, height } = PAGE_DIMENSIONS_MM[design.page.size];
  const { first } = pageMargins(model, design);
  const lh = model.brand.letterhead;
  const preview = lh?.previewImageUrl
    ? safeResourceUrl(lh.previewImageUrl, "image", { assetPrefixes: options.assetPrefixes })
    : null;
  const upper = design.uppercaseTitles ? "uppercase" : "none";
  const tracking = design.uppercaseTitles ? "0.08em" : "0";
  const fs = design.fontSize;

  return `
${fontFaceCss(options.fontBaseUrl ?? INVOICE_FONT_PATH)}
${pageCss(model, design, font, model.forceBadge || design.badge)}
${screenBadgeCss(first, font, width)}
:root {
  --accent: ${accent}; --on-accent: ${onAccent};
  --text: ${design.colors.text}; --muted: ${design.colors.muted};
  --line: ${design.colors.line}; --panel: ${design.colors.panel};
  --radius: ${design.radius}pt; --fs: ${fs}pt;
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: ${font}; font-size: var(--fs); line-height: 1.45; color: var(--text);
  -webkit-print-color-adjust: exact; print-color-adjust: exact; font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1; text-rendering: geometricPrecision; }
.doc { position: relative; }
p { margin: 0; }
h1, h2, h3 { margin: 0; font-weight: 600; }
.ar { font-family: "Noto Sans Arabic", ${font}; direction: rtl; unicode-bidi: isolate; }
.muted { color: var(--muted); }
.bi { display: inline-flex; flex-wrap: wrap; align-items: baseline; column-gap: 0.45em; }
.strong { font-weight: 600; }
.num { text-align: end; white-space: nowrap; }
.eyebrow { font-size: 0.78em; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 4pt; display: flex; gap: 6pt; align-items: baseline; }
.eyebrow .ar { text-transform: none; letter-spacing: 0; font-size: 1.05em; }
.block { margin-top: 14pt; }
.block:first-child { margin-top: 0; }
.avoid { break-inside: avoid; }

/* Accent bar */
.accent-bar-top { display: none; }
${design.accentBar === "top" ? `@page :first { ${["top-left-corner", "top-left", "top-center", "top-right", "top-right-corner"].map((box) => `@${box} { content: ""; background: linear-gradient(${accent}, ${accent}) top / 100% 5pt no-repeat; margin-inline: -1pt; }`).join(" ")} }` : ""}
.accent-bar-start .doc { border-inline-start: 4pt solid var(--accent); padding-inline-start: 14pt; }

/* Header */
.header { display: flex; justify-content: space-between; align-items: flex-start; gap: 24pt; }
.header .brand { min-width: 0; flex: 1 1 auto; }
.header .logo { display: block; max-width: 60%; object-fit: contain; object-position: left top; margin-bottom: 10pt; }
.header .company { font-size: 1.2em; font-weight: 600; letter-spacing: -0.01em; }
.header .company-ar { display: inline-block; font-size: 1.1em; font-weight: 700; margin-top: 1pt; }
.header .details { color: var(--muted); margin-top: 4pt; font-size: 0.92em; line-height: 1.42; }
.header .title-block { text-align: end; flex: 0 0 auto; }
.header h1 { color: var(--accent); font-weight: 650; line-height: 1.05; text-transform: ${upper}; letter-spacing: ${design.uppercaseTitles ? "0.04em" : "-0.02em"}; }
.header h1.md { font-size: 1.9em; } .header h1.lg { font-size: 2.5em; } .header h1.xl { font-size: 3.3em; }
.header .title-ar { font-size: 1.35em; font-weight: 700; color: var(--accent); margin-top: 3pt; }
.header .doc-number { font-size: 1.1em; font-weight: 600; margin-top: 6pt; }
.header.stacked { flex-direction: column; gap: 14pt; }
.header.stacked .title-block { text-align: start; order: -1; }
.header.centered { flex-direction: column; align-items: center; text-align: center; gap: 12pt; }
.header.centered .title-block, .header.centered .brand { text-align: center; }
.header.centered .logo { margin-inline: auto; object-position: center top; max-width: 50%; }
.header.band { background: var(--accent); color: var(--on-accent); padding: 20pt 22pt; border-radius: var(--radius); align-items: center; }
.header.band h1, .header.band .title-ar, .header.band .details, .header.band .doc-number { color: var(--on-accent); }
.header.band .details { opacity: 0.85; }
.header-rule { height: 2pt; background: var(--accent); margin-top: 12pt; }

/* Parties and details */
.parties { display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: 20pt; align-items: start; }
.party .name { font-size: 1.1em; font-weight: 600; }
.party .line { color: var(--muted); white-space: pre-line; }
.party .empty { color: var(--muted); font-style: italic; }
.meta-list { display: grid; gap: 3pt; }
.meta-list .row { display: flex; justify-content: space-between; gap: 12pt; }
.meta-list .row .label { color: var(--muted); }
.meta-list .row .value { font-weight: 600; text-align: end; white-space: nowrap; }
.meta-list .row .value.lines { white-space: pre-line; }
.meta-list .label .ar { margin-inline-start: 4pt; font-size: 0.95em; }
.meta-panel { background: var(--panel); border-radius: var(--radius); padding: 10pt 12pt; }
.meta-grid { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 0; border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden; }
.meta-grid .cell { padding: 8pt 10pt; border-inline-end: 1px solid var(--line); }
.meta-grid .cell:last-child { border-inline-end: 0; }
.meta-grid .label { font-size: 0.78em; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 600; }
.meta-grid .label .ar { text-transform: none; letter-spacing: 0; display: block; }
.meta-grid .value { font-weight: 600; margin-top: 2pt; white-space: pre-line; }

/* Lines */
table.lines { width: 100%; border-collapse: collapse; }
table.lines th { font-size: 0.78em; font-weight: 600; text-transform: ${upper}; letter-spacing: ${tracking}; text-align: start; padding: 7pt 8pt; vertical-align: bottom; }
table.lines th .ar { display: block; text-transform: none; letter-spacing: 0; font-size: 1.1em; font-weight: 700; margin-top: 1pt; }
table.lines th.num { text-align: end; }
table.lines td { padding: 6pt 8pt; vertical-align: top; }
table.lines td.field.nowrap { white-space: nowrap; }
table.lines tr { break-inside: avoid; }
table.lines thead { display: table-header-group; }
table.lines.head-accent th { background: var(--accent); color: var(--on-accent); }
table.lines.head-accent th:first-child { border-start-start-radius: var(--radius); border-end-start-radius: var(--radius); }
table.lines.head-accent th:last-child { border-start-end-radius: var(--radius); border-end-end-radius: var(--radius); }
table.lines.head-subtle th { background: var(--panel); color: var(--muted); }
table.lines.head-underline th { color: var(--muted); border-bottom: 1.5pt solid var(--text); }
table.lines.rows-lined tbody td { border-bottom: 0.75pt solid var(--line); }
table.lines.rows-striped tbody tr.item:nth-child(even) td { background: var(--panel); }
table.lines td.desc { width: 100%; }
table.lines .desc .main { font-weight: 500; }
table.lines .desc .more { color: var(--muted); white-space: pre-line; }
table.lines .desc .sub { color: var(--muted); font-size: 0.88em; margin-top: 1pt; white-space: pre-line; }
table.lines td.field { white-space: pre-line; }
table.lines td.pos { color: var(--muted); width: 1%; }
table.lines tr.heading td { font-weight: 600; padding-top: 10pt; color: var(--text); }
table.lines tr.text td { color: var(--muted); white-space: pre-line; }
table.lines tr.subtotal td { font-weight: 600; background: var(--panel); }
table.lines tr.discount td { color: var(--muted); }

/* Totals */
.totals-wrap { display: flex; justify-content: flex-end; }
.totals { width: 48%; min-width: 210pt; break-inside: avoid; }
.totals .row { display: flex; justify-content: space-between; gap: 12pt; padding: 4pt 8pt; }
.totals .row .label { color: var(--muted); }
.totals .row .label .ar { margin-inline-start: 6pt; }
.totals .row .value { text-align: end; white-space: nowrap; }
.totals .row.small { font-size: 0.9em; padding-top: 1pt; padding-bottom: 1pt; }
.totals .row.total { font-size: 1.25em; font-weight: 650; margin-top: 4pt; padding-top: 8pt; padding-bottom: 8pt; }
.totals .row.total .label { color: var(--text); }
.totals.plain .row.total { border-top: 1.5pt solid var(--text); }
.totals.band .row.total { background: var(--accent); color: var(--on-accent); border-radius: var(--radius); padding-inline: 10pt; }
.totals.band .row.total .label { color: var(--on-accent); }
.totals.boxed { background: var(--panel); border-radius: var(--radius); padding: 6pt 4pt; }
.totals.boxed .row.total { color: var(--accent); border-top: 1px solid var(--line); }
.totals .row.balance { font-weight: 650; font-size: 1.05em; border-top: 0.75pt solid var(--line); margin-top: 2pt; padding-top: 6pt; }
.totals .row.balance .label { color: var(--text); }
.early-discount { margin-top: 8pt; text-align: end; font-weight: 500; color: var(--accent); }
.early-discount p { margin: 0; }
.early-discount .ar { display: block; color: var(--muted); font-weight: 400; }
.schedule { margin-top: 10pt; break-inside: avoid; }
.schedule table { width: 100%; border-collapse: collapse; }
.schedule th { text-align: start; font-weight: 500; color: var(--muted); font-size: 0.9em; padding: 3pt 6pt; border-bottom: 0.75pt solid var(--line); }
.schedule td { padding: 4pt 6pt; border-bottom: 0.5pt solid var(--line); }
.schedule .num { text-align: end; white-space: nowrap; }
.schedule tr.paid td { color: var(--muted); }
.schedule tr.overdue td.state { color: #B42318; }
.tax-note { color: var(--muted); font-size: 0.88em; text-align: end; margin-top: 4pt; }

/* Notes, payment, custom text, footer */
.section-title { font-size: 0.78em; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 4pt; }
.section-title .ar { text-transform: none; letter-spacing: 0; margin-inline-start: 6pt; font-size: 1.05em; }
.prose { white-space: pre-line; }
.two-col > .block { margin-top: 0; }
.two-col { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20pt; }
.paynow { display: inline-block; margin-top: 8pt; background: var(--accent); color: var(--on-accent); text-decoration: none; font-weight: 600; padding: 6pt 14pt; border-radius: 999px; }
.pay-method + .pay-method { margin-top: 10pt; }
.pay-method { break-inside: avoid; }
.pay-method-title { font-weight: 600; margin-bottom: 2pt; }
.pay-method > .paynow:first-child, .pay-method-title + .paynow { margin-top: 2pt; }
.paynow-url { display: block; color: var(--muted); font-size: 0.85em; margin-top: 4pt; word-break: break-all; }
.custom.center { text-align: center; } .custom.end { text-align: end; }
.footer { border-top: 0.75pt solid var(--line); padding-top: 10pt; color: var(--muted); font-size: 0.88em; }
.footer.center { text-align: center; }
.footer p + p { margin-top: 4pt; }

/* Status stamp */
.stamp { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 10; }
.stamp span { font-size: 92pt; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; transform: rotate(-28deg); opacity: 0.07; color: #111827; }
.stamp.danger span { color: #DC2626; opacity: 0.16; }
.stamp.success { inset: auto; top: 0; inset-inline-end: 0; display: block; }
.stamp.success span { display: inline-block; font-size: 14pt; opacity: 0.85; color: #15803D; border: 2pt solid #15803D; border-radius: 6pt; padding: 3pt 10pt; transform: rotate(-8deg); }

@media screen {
  html { background: #EEF0F3; }
  body { padding: 24px 0; }
  .sheet { width: ${width}mm; min-height: ${height}mm; margin: 0 auto; background: #FFFFFF; padding: ${mm(first.top)} ${mm(first.right)} ${mm(first.bottom)} ${mm(first.left)}; box-shadow: 0 1px 2px rgba(16,24,40,.06), 0 8px 24px rgba(16,24,40,.08); border-radius: 2px;${preview ? ` background-image: url(${cssString(preview)}); background-size: 100% auto; background-repeat: no-repeat;` : ""} }
  .stamp { position: absolute; }
  .accent-bar-top { display: block; height: 5pt; background: var(--accent); margin: -${mm(first.top)} -${mm(first.right)} ${mm(first.top - 5 * MM_PER_PT)} -${mm(first.left)}; }
}
${narrowScreen(width)} {
  body { padding: 0; }
  .sheet { width: auto; min-height: 0; box-shadow: none; padding: 20px; }
}
`;
}

function bi(label: LabelPair, bilingual: boolean): string {
  return bilingual
    ? `<span class="bi"><span>${escapeHtml(label.en)}</span><span class="ar" lang="ar">${escapeHtml(label.ar)}</span></span>`
    : escapeHtml(label.en);
}

function labelPair(model: RenderModel, key: LabelKey): LabelPair {
  return { en: model.labels[key], ar: model.labelsArabic[key] };
}

function logoHtml(model: RenderModel, options: RenderOptions): string {
  if (!model.brand.logoUrl || model.brand.letterhead) return "";
  const url = safeResourceUrl(model.brand.logoUrl, "image", {
    assetPrefixes: options.assetPrefixes,
  });
  if (!url) return "";
  const height = Math.min(Math.max(model.brand.logoHeight, 16), 160);
  return `<img class="logo" src="${escapeHtml(url)}" alt="" style="height:${height}pt;max-height:${height}pt">`;
}

function sellerDetails(model: RenderModel): string {
  const s = model.seller;
  const contact = [s.email, s.phone, s.website].filter(Boolean).join(" · ");
  const parts = [
    s.tradeName,
    ...s.addressLines,
    contact,
    s.taxNumber ? `${s.taxNumberLabel} ${s.taxNumber}` : "",
    s.tradeLicense ? `${model.labels.tradeLicense} ${s.tradeLicense}` : "",
  ].filter(Boolean);
  return parts.map((p) => `<div>${escapeHtml(p)}</div>`).join("");
}

function headerHtml(
  model: RenderModel,
  block: HeaderBlock,
  design: DocumentDesign,
  options: RenderOptions,
): string {
  const logo = block.showLogo ? logoHtml(model, options) : "";
  const arabicName =
    model.seller.nameArabic && (design.bilingual || block.layout !== "band")
      ? `<div class="company-ar ar" lang="ar">${escapeHtml(model.seller.nameArabic)}</div>`
      : "";
  const brand = `<div class="brand">${logo}<div class="company">${escapeHtml(model.seller.name)}</div>${arabicName}${
    block.showCompanyDetails ? `<div class="details">${sellerDetails(model)}</div>` : ""
  }</div>`;
  const titleAr =
    design.bilingual || block.showArabicTitle
      ? `<div class="title-ar ar" lang="ar">${escapeHtml(model.titleArabic)}</div>`
      : "";
  const title = `<div class="title-block"><h1 class="${block.titleSize}">${escapeHtml(model.title)}</h1>${titleAr}<div class="doc-number">${escapeHtml(model.number)}</div></div>`;
  return `<header class="block header ${block.layout}">${brand}${title}</header>${
    block.rule && block.layout !== "band" ? `<div class="header-rule"></div>` : ""
  }`;
}

function partyHtml(
  model: RenderModel,
  heading: LabelPair,
  party: {
    name: string;
    contactName?: string;
    company?: string;
    addressLines: string[];
    email?: string;
    phone?: string;
    taxNumber?: string;
    customFields?: { label: string; value: string }[];
  } | null,
  block: PartiesBlock,
  bilingual: boolean,
): string {
  if (!party) {
    return `<div class="party"><div class="eyebrow">${bi(heading, bilingual)}</div><div class="empty">${escapeHtml(model.labels.noCustomer)}</div></div>`;
  }
  const lines = [
    party.contactName ? `${model.labels.attention} ${party.contactName}` : "",
    party.company && party.company !== party.name ? party.company : "",
    ...party.addressLines,
    block.showContactDetails ? (party.email ?? "") : "",
    block.showContactDetails ? (party.phone ?? "") : "",
    block.showTaxNumbers && party.taxNumber ? `${model.labels.taxNumber} ${party.taxNumber}` : "",
    ...(party.customFields ?? []).map((f) => `${f.label}: ${f.value}`),
  ].filter(Boolean);
  return `<div class="party"><div class="eyebrow">${bi(heading, bilingual)}</div><div class="name">${escapeHtml(party.name)}</div>${lines
    .map((l) => `<div class="line">${escapeHtml(l)}</div>`)
    .join("")}</div>`;
}

function metaRows(model: RenderModel, block: MetaBlock) {
  const rows = model.meta.filter(
    (m) => m.field === "custom" || (block.fields as readonly string[]).includes(m.field),
  );
  return [...rows, ...model.exportDetails.map((e) => ({ field: "custom" as const, ...e }))];
}

function metaHtml(model: RenderModel, block: MetaBlock, bilingual: boolean): string {
  const rows = metaRows(model, block);
  if (rows.length === 0) return "";
  if (block.style === "grid") {
    return `<div class="meta-grid">${rows
      .map(
        (r) =>
          `<div class="cell"><div class="label">${bi(r.label, bilingual)}</div><div class="value">${escapeHtml(r.value)}</div></div>`,
      )
      .join("")}</div>`;
  }
  return `<div class="meta-list${block.style === "panel" ? " meta-panel" : ""}">${rows
    .map(
      (r) =>
        `<div class="row"><span class="label">${bi(r.label, bilingual)}</span><span class="value${r.value.includes("\n") ? " lines" : ""}">${escapeHtml(r.value)}</span></div>`,
    )
    .join("")}</div>`;
}

function partiesHtml(
  model: RenderModel,
  block: PartiesBlock,
  meta: MetaBlock | null,
  bilingual: boolean,
): string {
  const cells = [partyHtml(model, labelPair(model, "billTo"), model.customer, block, bilingual)];
  if (block.showShipTo && model.shipTo) {
    cells.push(partyHtml(model, labelPair(model, "shipTo"), model.shipTo, block, bilingual));
  }
  if (meta && meta.placement === "beside_parties") {
    const html = metaHtml(model, meta, bilingual);
    if (html) cells.push(`<div class="party">${html}</div>`);
  }
  const cols = Math.max(cells.length, 2);
  return `<section class="block parties avoid" style="--cols:${cols}">${cells.join("")}</section>`;
}

const COLUMN_LABEL: Record<BuiltinLineColumn, LabelKey> = {
  position: "position",
  description: "description",
  quantity: "quantity",
  unit: "unit",
  price: "price",
  discount: "discount",
  tax: "tax",
  amount: "amount",
  hs_code: "hsCode",
  origin: "origin",
  weight: "weight",
};

const NUMERIC_COLUMNS = new Set<LineColumn>([
  "quantity",
  "price",
  "discount",
  "tax",
  "amount",
  "weight",
]);

/** A custom-field column's heading: the field's label, from the first line that has it. */
function fieldColumnLabel(model: RenderModel, key: string): string {
  for (const line of model.lines) {
    const field = line.customFields.find((f) => f.key === key);
    if (field) return field.label;
  }
  return key;
}

/** The columns that print: the design's, less money for documents without prices, less empty ones. */
export function visibleColumns(model: RenderModel, block: LinesBlock): LineColumn[] {
  const used = model.lineColumnsUsed;
  return block.columns.filter((c) => {
    const key = fieldColumnKey(c);
    if (key) return model.lines.some((l) => l.customFields.some((f) => f.key === key));
    if (!model.showPrices && PRICE_COLUMNS.includes(c)) return false;
    if (c === "unit") return used.unit;
    if (c === "discount") return used.discount;
    if (c === "tax") return used.tax;
    if (c === "hs_code") return used.hsCode;
    if (c === "origin") return used.origin;
    if (c === "weight") return used.weight;
    return true;
  });
}

function cell(
  line: RenderModelLine,
  column: LineColumn,
  block: LinesBlock,
  model: RenderModel,
  asColumns: ReadonlySet<string>,
): string {
  const key = fieldColumnKey(column);
  if (key) {
    const value = line.customFields.find((f) => f.key === key)?.value ?? "";
    // Short values (codes, dates) stay on one line; longer text wraps like the description.
    return `<td class="field${value.length <= 20 && !value.includes("\n") ? " nowrap" : ""}">${escapeHtml(value)}</td>`;
  }
  switch (column as BuiltinLineColumn) {
    case "position":
      return `<td class="pos">${escapeHtml(line.position)}</td>`;
    case "description": {
      const subs = [
        block.showSku && line.sku ? `${model.labels.sku} ${line.sku}` : "",
        // Fields with a column of their own aren't repeated here.
        ...line.customFields
          .filter((f) => !asColumns.has(f.key))
          .map((f) => `${f.label}: ${f.value}`),
      ].filter(Boolean);
      const [first = "", ...more] = line.description.split("\n");
      return `<td class="desc"><div class="main">${escapeHtml(first)}</div>${
        more.length ? `<div class="more">${escapeHtml(more.join("\n"))}</div>` : ""
      }${subs.map((s) => `<div class="sub">${escapeHtml(s)}</div>`).join("")}</td>`;
    }
    case "quantity":
      return `<td class="num">${escapeHtml(line.quantity)}${line.unit && !block.columns.includes("unit") ? ` <span class="muted">${escapeHtml(line.unit)}</span>` : ""}</td>`;
    case "unit":
      return `<td>${escapeHtml(line.unit)}</td>`;
    case "price":
      return `<td class="num">${escapeHtml(line.unitPrice)}</td>`;
    case "discount":
      return `<td class="num">${escapeHtml(line.discount)}</td>`;
    case "tax":
      return `<td class="num">${escapeHtml(line.tax)}</td>`;
    case "amount":
      return `<td class="num">${escapeHtml(line.amount)}</td>`;
    case "hs_code":
      return `<td>${escapeHtml(line.hsCode)}</td>`;
    case "origin":
      return `<td>${escapeHtml(line.origin)}</td>`;
    case "weight":
      return `<td class="num">${escapeHtml(line.weight)}</td>`;
  }
}

function linesHtml(model: RenderModel, block: LinesBlock, bilingual: boolean): string {
  const columns = visibleColumns(model, block);
  const asColumns = new Set(columns.map(fieldColumnKey).filter((k): k is string => k !== null));
  const head = columns
    .map((c) => {
      const key = fieldColumnKey(c);
      // A field's label is the company's own words, in one language: printed once.
      if (key) return `<th>${escapeHtml(fieldColumnLabel(model, key))}</th>`;
      const builtin = c as BuiltinLineColumn;
      const label =
        builtin === "amount" || builtin === "price"
          ? {
              en: `${model.labels[COLUMN_LABEL[builtin]]}${builtin === "amount" ? ` (${model.currency})` : ""}`,
              ar: model.labelsArabic[COLUMN_LABEL[builtin]],
            }
          : labelPair(model, COLUMN_LABEL[builtin]);
      return `<th class="${NUMERIC_COLUMNS.has(c) ? "num" : ""}">${bi(label, bilingual)}</th>`;
    })
    .join("");
  const span = columns.length;
  const amountIndex = columns.indexOf("amount");
  const rows = model.lines
    .map((line) => {
      if (line.isHeading) {
        return `<tr class="heading"><td colspan="${span}">${escapeHtml(line.description)}</td></tr>`;
      }
      if (line.isText) {
        return `<tr class="text"><td colspan="${span}">${escapeMultiline(line.description)}</td></tr>`;
      }
      if (line.isSubtotal) {
        if (amountIndex === -1) return "";
        const label = line.description || model.labels.subtotal;
        return `<tr class="subtotal"><td colspan="${amountIndex}" class="num">${escapeHtml(label)}</td><td class="num">${escapeHtml(line.amount)}</td>${
          span - amountIndex - 1 > 0 ? `<td colspan="${span - amountIndex - 1}"></td>` : ""
        }</tr>`;
      }
      return `<tr class="item${line.isDiscount ? " discount" : ""}">${columns.map((c) => cell(line, c, block, model, asColumns)).join("")}</tr>`;
    })
    .join("");
  return `<section class="block"><table class="lines head-${block.headerStyle} rows-${block.rows}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></section>`;
}

function totalsHtml(model: RenderModel, block: TotalsBlock, bilingual: boolean): string {
  if (!model.showPrices) return "";
  const t = model.totals;
  const row = (label: string, value: string, cls = "") =>
    `<div class="row ${cls}"><span class="label">${label}</span><span class="value">${escapeHtml(value)}</span></div>`;
  const rows: string[] = [];
  if (t.hasAdjustments || (model.taxInclusive && t.hasTax)) {
    rows.push(row(bi(labelPair(model, "subtotal"), bilingual), t.subtotal));
  }
  if (t.hasDiscount) {
    rows.push(
      row(bi({ en: t.discountLabel, ar: model.labelsArabic.discount }, bilingual), t.discount),
    );
  }
  if (t.hasShipping) rows.push(row(bi(labelPair(model, "shipping"), bilingual), t.shipping));
  if (!model.taxInclusive && t.hasTax) {
    if (block.showTaxBreakdown) {
      for (const tax of t.taxes) {
        rows.push(
          row(
            bi({ en: tax.label, ar: `${model.labelsArabic.tax} ${tax.rate}` }, bilingual),
            tax.amount,
          ),
        );
      }
    } else {
      rows.push(row(bi(labelPair(model, "tax"), bilingual), t.taxTotal));
    }
  }
  rows.push(row(bi(t.totalLabel, bilingual), t.total, "total"));
  if (t.afterwards) {
    rows.push(row(bi({ en: "Then", ar: "ثم" }, bilingual), t.afterwards, "small"));
  }
  if (model.taxInclusive && t.hasTax) {
    for (const tax of t.taxes) {
      rows.push(
        row(
          bi(
            {
              en: `${model.labels.includesTax} ${tax.label}`,
              ar: `${model.labelsArabic.includesTax} ${model.labelsArabic.tax} ${tax.rate}`,
            },
            bilingual,
          ),
          tax.amount,
          "small",
        ),
      );
    }
  }
  if (t.hasPayments) {
    rows.push(row(bi(labelPair(model, "paid"), bilingual), t.paid));
    if (block.showBalanceDue) {
      rows.push(row(bi(labelPair(model, "balanceDue"), bilingual), t.balance, "balance"));
    }
  }
  return `<section class="block totals-wrap"><div class="totals ${block.style}">${rows.join("")}</div></section>${earlyDiscountHtml(model, bilingual)}${scheduleHtml(model, bilingual)}`;
}

/** "Pay by 12 Dec 2026 and save AED 20.00 (2%)", under the totals. */
function earlyDiscountHtml(model: RenderModel, bilingual: boolean): string {
  const offer = model.earlyDiscount;
  if (!offer) return "";
  const en = `${model.labels.payBy} ${offer.deadline} ${model.labels.andSave} ${offer.amount} (${offer.percent})`;
  const ar = bilingual
    ? `<span class="ar" dir="rtl" lang="ar">${escapeHtml(`${model.labelsArabic.payBy} ${offer.deadline} ${model.labelsArabic.andSave} ${offer.amount}`)}</span>`
    : "";
  return `<section class="block early-discount avoid"><p>${escapeHtml(en)}</p>${ar}</section>`;
}

const MILESTONE_STATE: Record<RenderModel["schedule"][number]["state"], LabelKey> = {
  paid: "paidStamp",
  partly_paid: "partlyPaid",
  open: "dueDate",
  overdue: "overdue",
};

/** Deposits and milestones under the totals, when the document has a schedule. */
function scheduleHtml(model: RenderModel, bilingual: boolean): string {
  if (model.schedule.length === 0) return "";
  const rows = model.schedule
    .map(
      (m) =>
        `<tr class="${m.state}"><td>${escapeHtml(m.label)}</td><td>${escapeHtml(m.dueDate)}</td><td class="num">${escapeHtml(m.amount)}</td><td class="num state">${
          m.state === "open"
            ? escapeHtml(m.balance)
            : escapeHtml(model.labels[MILESTONE_STATE[m.state]])
        }</td></tr>`,
    )
    .join("");
  return `<section class="block schedule avoid"><div class="section-title">${bi(labelPair(model, "paymentSchedule"), bilingual)}</div><table><thead><tr><th>${bi(labelPair(model, "milestone"), bilingual)}</th><th>${bi(labelPair(model, "dueDate"), bilingual)}</th><th class="num">${bi(labelPair(model, "amount"), bilingual)}</th><th class="num">${bi(labelPair(model, "balanceDue"), bilingual)}</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

function notesHtml(
  model: RenderModel,
  block: DocumentDesign["blocks"][number] & { type: "notes" },
  bilingual: boolean,
): string {
  const parts: string[] = [];
  if (block.showNotes && model.notes) {
    parts.push(
      `<div class="avoid"><div class="section-title">${bi(labelPair(model, "notes"), bilingual)}</div><div class="prose">${escapeHtml(model.notes)}</div></div>`,
    );
  }
  const small: string[] = [];
  if (model.taxInclusive && model.showPrices && model.totals.hasTax)
    small.push(model.labels.pricesIncludeTax);
  if (block.showRegistrationNote && model.seller.registrationNote)
    small.push(model.seller.registrationNote);
  if (small.length)
    parts.push(`<div class="muted">${small.map((s) => `<p>${escapeHtml(s)}</p>`).join("")}</div>`);
  if (parts.length === 0) return "";
  return `<section class="block notes">${parts.join('<div style="height:10pt"></div>')}</section>`;
}

function paymentHtml(model: RenderModel, block: PaymentBlock, bilingual: boolean): string {
  if (!model.showPrices) return "";
  const p = model.payment;
  const card = p.payNowUrl || p.payNowEnabled;
  const methods = block.methods
    .map((m) => {
      let body = "";
      if (m.kind === "settings") {
        body = p.instructions ? `<div class="prose">${escapeHtml(p.instructions)}</div>` : "";
      } else if (m.kind === "text") {
        body = m.details.trim() ? `<div class="prose">${escapeHtml(m.details.trim())}</div>` : "";
      } else if (card) {
        body = p.payNowUrl
          ? `<a class="paynow" href="${escapeHtml(p.payNowUrl)}">${escapeHtml(model.labels.payNow)}</a><span class="paynow-url">${escapeHtml(p.payNowUrl)}</span>`
          : `<span class="paynow">${escapeHtml(model.labels.payNow)}</span>`;
      }
      if (!body) return "";
      const title = m.title.trim();
      return `<div class="pay-method">${title ? `<div class="pay-method-title">${escapeHtml(title)}</div>` : ""}${body}</div>`;
    })
    .filter(Boolean);
  if (methods.length === 0) return "";
  return `<section class="block payment avoid"><div class="section-title">${bi(labelPair(model, "howToPay"), bilingual)}</div>${methods.join("")}</section>`;
}

function footerHtml(model: RenderModel, block: FooterBlock): string {
  const parts = [
    block.showDocumentFooter ? model.documentFooter : "",
    block.showBrandFooter ? model.brandFooter : "",
  ].filter(Boolean);
  if (parts.length === 0) return "";
  return `<footer class="block footer avoid ${block.align}">${parts
    .map((p) => `<p class="prose">${escapeHtml(p)}</p>`)
    .join("")}</footer>`;
}

function stampHtml(model: RenderModel): string {
  if (!model.stamp) return "";
  return `<div class="stamp ${model.stamp.tone}" aria-hidden="true"><span>${escapeHtml(model.stamp.label.en)}</span></div>`;
}

function badgeHtml(model: RenderModel, design: { badge: boolean }): string {
  if (!(model.forceBadge || design.badge)) return "";
  // On paper it prints in the page margin (@page); this copy is for the on-screen preview.
  return `<div class="badge" aria-hidden="true">${escapeHtml(BADGE_TEXT)}</div>`;
}

function renderDesign(model: RenderModel, design: DocumentDesign, options: RenderOptions): string {
  const bilingual = design.bilingual;
  const meta = (design.blocks.find((b) => b.type === "meta") as MetaBlock | undefined) ?? null;
  const hasParties = design.blocks.some((b) => b.type === "parties");
  const rendered = design.blocks.map((block) => {
    switch (block.type) {
      case "header":
        return headerHtml(model, block, design, options);
      case "parties":
        return partiesHtml(model, block, meta, bilingual);
      case "meta": {
        if (hasParties && block.placement === "beside_parties") return "";
        const html = metaHtml(model, block, bilingual);
        return html ? `<section class="block avoid">${html}</section>` : "";
      }
      case "lines":
        return linesHtml(model, block, bilingual);
      case "totals":
        return totalsHtml(model, block, bilingual);
      case "notes":
        return notesHtml(model, block, bilingual);
      case "payment":
        return paymentHtml(model, block, bilingual);
      case "custom_text":
        if (!block.title && !block.body) return "";
        return `<section class="block custom avoid ${block.align}">${block.title ? `<div class="section-title">${escapeHtml(block.title)}</div>` : ""}<div class="prose">${escapeHtml(block.body)}</div></section>`;
      case "footer":
        return footerHtml(model, block);
      default:
        return "";
    }
  });
  // Notes and How to pay side by side when both print, to keep documents on one page.
  const parts: string[] = [];
  design.blocks.forEach((block, i) => {
    const html = rendered[i] ?? "";
    const next = design.blocks[i + 1];
    const nextHtml = rendered[i + 1] ?? "";
    if (block.type === "notes" && next?.type === "payment" && html && nextHtml) {
      parts.push(`<div class="block two-col">${html}${nextHtml}</div>`);
      rendered[i + 1] = "";
      return;
    }
    if (html) parts.push(html);
  });
  const body = parts.join("\n");
  const bar = design.accentBar === "top" ? `<div class="accent-bar-top"></div>` : "";
  const bodyClass = design.accentBar === "start" ? "accent-bar-start" : "";
  return documentShell(
    model,
    designCss(model, design, options),
    `<div class="sheet"><div class="doc">${bar}${stampHtml(model)}${body}</div>${badgeHtml(model, design)}</div>`,
    PAGE_DIMENSIONS_MM[design.page.size],
    bodyClass,
  );
}

function documentShell(
  model: RenderModel,
  css: string,
  body: string,
  page: { width: number; height: number },
  bodyClass = "",
): string {
  return `<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="page-size" content="${page.width}x${page.height}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(`${model.title} ${model.number}`)}</title>
<style>${css}</style>
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ""}>
${body}
</body>
</html>`;
}

// ---------------------------------------------------------------------------------------------
// Uploaded HTML templates

function htmlTemplateCss(model: RenderModel, options: RenderOptions): string {
  const page = {
    page: { size: "A4", margins: { top: 16, right: 16, bottom: 16, left: 16 } },
  } as const;
  return `
${fontFaceCss(options.fontBaseUrl ?? INVOICE_FONT_PATH)}
${pageCss(model, page, DESIGN_FONTS.geist.stack, model.forceBadge)}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: ${DESIGN_FONTS.geist.stack}; font-size: 9.5pt; line-height: 1.45; color: #111827; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
[lang="ar"], .ar { font-family: "Noto Sans Arabic", ${DESIGN_FONTS.geist.stack}; }
${screenBadgeCss(pageMargins(model, page).first, DESIGN_FONTS.geist.stack, PAGE_DIMENSIONS_MM.A4.width)}
@media screen { html { background: #EEF0F3; } body { padding: 24px 0; } .sheet { width: 210mm; min-height: 297mm; margin: 0 auto; background: #FFFFFF; padding: 16mm; box-shadow: 0 8px 24px rgba(16,24,40,.08); } }
${narrowScreen(PAGE_DIMENSIONS_MM.A4.width)} { body { padding: 0; } .sheet { width: auto; min-height: 0; padding: 20px; box-shadow: none; } }
`;
}

function renderHtmlTemplate(
  model: RenderModel,
  template: { html: string; css?: string | null },
  options: RenderOptions,
): string {
  const sanitizeOptions = { assetPrefixes: options.assetPrefixes };
  // 1. The template as uploaded, cleaned (placeholders kept in URLs so they can be filled).
  const source = sanitizeHtml(template.html, { ...sanitizeOptions, allowPlaceholders: true }).html;
  const css = template.css
    ? sanitizeCss(template.css, { ...sanitizeOptions, allowPlaceholders: true }).css
    : "";
  // 2. Filled in: every value escaped.
  // A broken template (saved before a check, or edited by hand) prints what's wrong instead of
  // failing the whole page.
  let filled: string;
  try {
    filled = renderTemplate(`${css ? `<style>${css}</style>` : ""}${source}`, templateView(model));
  } catch (error) {
    if (!(error instanceof TemplateSyntaxError)) throw error;
    filled = `<div class="template-error"><strong>This template has a problem.</strong> ${escapeHtml(error.message)}</div>`;
  }
  // 3. The result cleaned again, so nothing a value carried can load or run.
  const clean = sanitizeHtml(filled, sanitizeOptions).html;
  return documentShell(
    model,
    htmlTemplateCss(model, options),
    `<div class="sheet">${clean}${badgeHtml(model, { badge: false })}</div>`,
    PAGE_DIMENSIONS_MM.A4,
  );
}

/** The complete HTML document for a model and a template. */
export function renderDocumentHtml(
  model: RenderModel,
  template: RenderTemplate,
  options: RenderOptions = {},
): string {
  return template.engine === "design"
    ? renderDesign(model, template.design, options)
    : renderHtmlTemplate(model, template, options);
}

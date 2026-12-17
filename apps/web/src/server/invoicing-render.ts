import "server-only";
import {
  BUILTIN_TEMPLATE_INFO,
  BUILTIN_TEMPLATE_NAMES,
  buildRenderModel,
  builtinDesign,
  type DocumentPageSize,
  type DocumentStatus,
  INVOICING_PRO_FEATURES,
  isBuiltinTemplateName,
  isMarketplaceSource,
  isOpen,
  MARKETPLACE_DEFAULT_TEMPLATE,
  marketplaceRenderParts,
  mergeLabelOverrides,
  type OrderInvoice,
  orderInvoiceFileName,
  parseCustomFieldDefs,
  parseDesign,
  parseEarlyDiscount,
  type RenderBrand,
  type RenderDocumentInput,
  type RenderInput,
  type RenderLineInput,
  type RenderModel,
  type RenderSeller,
  type RenderSettings,
  type RenderTemplate,
  readCustomFieldValues,
  readOrderInvoiceSnapshot,
  renderDocumentHtml,
  type TaxRef,
} from "@bookalyze/core";
import {
  type DocumentDetail,
  type DocumentRow,
  getContact,
  getDocument,
  getDocumentRow,
  getInvoicingCustomer,
  getInvoicingSettings,
  getTemplate,
  type InvoicingCustomerRow,
  type InvoicingSettingsRow,
  listTaxRates,
  listTemplates,
  type Transaction,
} from "@bookalyze/db";
import { nowIn } from "@/lib/dates";
import type { PreviewDocument } from "@/lib/validation/invoicing-preview";
import { inOrg } from "@/server/accounting";
import { type BrandFile, type DocumentBrand, loadDocumentBrand } from "@/server/brand";
import { env } from "@/server/env";
import { hasInvoicingPro, type InvoicingContext } from "@/server/invoicing";
import { inlineTemplateAssets, templateAssetPrefix } from "@/server/invoicing-templates";
import { sellerOf } from "@/server/order-invoices";
import { PDF_FONT_BASE, type PdfLetterhead, renderPdf } from "@/server/pdf-render";

/**
 * Renders Invoicing documents: loads everything a document prints (company, customer, tax rates,
 * brand, settings and template), builds the render model in core and returns the HTML, or the PDF
 * printed from it. The editor's live preview runs the same core renderer in the browser.
 */

/** Where the browser loads template fonts from (apps/web/public/invoice-fonts). */
export const BROWSER_FONT_BASE = "/invoice-fonts/";

export type RenderTarget = "screen" | "pdf";

export type RenderedDocument = {
  html: string;
  model: RenderModel;
  /** "INV-0042.pdf", or "Draft invoice.pdf". */
  fileName: string;
  pageSize: DocumentPageSize;
  letterhead: PdfLetterhead | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function dataUrl(file: BrandFile | null): string | null {
  if (!file?.contentType.startsWith("image/")) return null;
  return `data:${file.contentType};base64,${Buffer.from(file.bytes).toString("base64")}`;
}

/** The brand as the renderer needs it: images inlined as data: URLs, nothing fetched. */
export function renderBrandOf(brand: DocumentBrand, target: RenderTarget): RenderBrand {
  return {
    accentColor: brand.accentColor,
    footer: brand.footer,
    nameArabic: brand.nameArabic,
    logoUrl: dataUrl(brand.logo),
    logoHeight: brand.logoHeight,
    letterhead: brand.letterhead
      ? {
          top: brand.letterheadTop,
          bottom: brand.letterheadBottom,
          left: brand.letterheadLeft,
          right: brand.letterheadRight,
          pages: brand.letterheadPages,
          // On paper the server draws the letterhead under the page; on screen an image one is
          // shown behind the preview.
          previewImageUrl: target === "screen" ? dataUrl(brand.letterhead) : null,
        }
      : null,
  };
}

/** The design or HTML template a document prints with, and its page size. */
async function resolveTemplate(
  tx: Transaction,
  ctx: InvoicingContext,
  choice: {
    kind: string;
    status: DocumentStatus;
    templateId: string | null;
    builtinTemplate: string | null;
  },
  settings: InvoicingSettingsRow | null,
  customer: InvoicingCustomerRow | null = null,
): Promise<{ template: RenderTemplate; pageSize: DocumentPageSize }> {
  // Custom templates need Invoicing Pro. A document already issued with one keeps its look after
  // Pro ends; drafts fall back to a built-in template (the independence rule), as issuing does.
  const pro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates);
  let templateId =
    choice.templateId && (pro || choice.status !== "draft") ? choice.templateId : null;
  let builtin = choice.builtinTemplate;
  // A draft without its own template uses the customer's (Pro), then the kind's default.
  if (!templateId && !builtin && customer && choice.status === "draft") {
    if (customer.templateId) templateId = customer.templateId;
    else if (customer.builtinTemplate && isBuiltinTemplateName(customer.builtinTemplate)) {
      builtin = customer.builtinTemplate;
    }
  }
  if (!templateId && !builtin) {
    const preferred = settings?.defaultTemplates?.[choice.kind] ?? null;
    if (preferred && isBuiltinTemplateName(preferred)) builtin = preferred;
    else if (preferred && UUID.test(preferred)) templateId = preferred;
  }
  if (templateId && (pro || choice.status !== "draft")) {
    const row = await getTemplate(tx, templateId);
    if (row && row.engine === "html" && row.html) {
      return { template: { engine: "html", html: row.html, css: row.css }, pageSize: "A4" };
    }
    if (row && row.engine === "design") {
      const parsed = parseDesign(row.design);
      if (parsed.ok) {
        return {
          template: { engine: "design", design: parsed.design },
          pageSize: parsed.design.page.size,
        };
      }
    }
  }
  const design = builtinDesign(builtin && isBuiltinTemplateName(builtin) ? builtin : "classic");
  return { template: { engine: "design", design }, pageSize: design.page.size };
}

type Parts = {
  document: Omit<RenderDocumentInput, "shippingTaxes" | "data"> & {
    shippingTaxRateIds: readonly string[];
    data: Record<string, unknown>;
    contactId: string | null;
    shareToken: string | null;
    templateId: string | null;
    builtinTemplate: string | null;
  };
  lines: (Omit<RenderLineInput, "taxes"> & { taxRateIds: readonly string[] })[];
};

function isLabelOverrides(raw: unknown): raw is Record<string, string> {
  return Boolean(raw) && typeof raw === "object" && !Array.isArray(raw);
}

/** The brand a document was issued with (`data.brand`), over the live one. */
function issuedBrand(brand: RenderBrand, data: Record<string, unknown>): RenderBrand {
  const frozen = data.brand;
  if (!frozen || typeof frozen !== "object") return brand;
  const b = frozen as { accentColor?: unknown; footer?: unknown; nameArabic?: unknown };
  return {
    ...brand,
    ...(typeof b.accentColor === "string" ? { accentColor: b.accentColor } : {}),
    ...(typeof b.footer === "string" || b.footer === null
      ? { footer: b.footer as string | null }
      : {}),
    ...(typeof b.nameArabic === "string" || b.nameArabic === null
      ? { nameArabic: b.nameArabic as string | null }
      : {}),
  };
}

/** The company as the seller, its brand and print settings: everything but the document. */
async function renderBasics(tx: Transaction, ctx: InvoicingContext, target: RenderTarget) {
  const [settings, rates, sellerInfo, brand] = await Promise.all([
    getInvoicingSettings(tx),
    listTaxRates(tx, { includeArchived: true }),
    sellerOf(tx, ctx.profile),
    loadDocumentBrand(tx),
  ]);
  const seller: RenderSeller = {
    legalName: sellerInfo.seller.legalName,
    tradeName: sellerInfo.seller.tradeName,
    address: sellerInfo.seller.address,
    email: settings?.sellerEmail ?? null,
    phone: settings?.sellerPhone ?? null,
    website: settings?.sellerWebsite ?? null,
    taxNumber: sellerInfo.seller.taxNumber,
    tradeLicense: sellerInfo.seller.tradeLicense,
    countryCode: ctx.profile.countryCode,
    registered: sellerInfo.seller.registered,
  };
  const payNowReady =
    Boolean(settings?.stripeAccountId) && settings?.stripeAccountStatus === "active";
  const printSettings: RenderSettings = {
    paymentInstructions: settings?.paymentInstructions ?? null,
    payNow: payNowReady ? { enabled: true, url: null } : null,
    labels: hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customFields) ? settings?.labels : null,
    forceBadge: !hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.noBadge),
    // Without Pro a draft prints no custom fields (the independence rule); issued documents
    // print what was frozen when they were issued.
    customFieldDefs: hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customFields)
      ? parseCustomFieldDefs(settings?.customFields)
      : [],
    // The company's default early-payment discount, for drafts; issued documents print theirs.
    earlyDiscount: hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.earlyDiscounts)
      ? parseEarlyDiscount(settings?.earlyDiscount)
      : null,
    today: nowIn(ctx.profile.timezone).date,
  };
  return {
    settings,
    rates,
    seller,
    brandFiles: brand,
    brand: renderBrandOf(brand, target),
    printSettings,
    missingAddress: sellerInfo.missingAddress,
  };
}

async function render(
  tx: Transaction,
  ctx: InvoicingContext,
  parts: Parts,
  target: RenderTarget,
): Promise<RenderedDocument> {
  const [basics, contact, customer] = await Promise.all([
    renderBasics(tx, ctx, target),
    parts.document.contactId ? getContact(tx, parts.document.contactId) : Promise.resolve(null),
    parts.document.contactId && hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates)
      ? getInvoicingCustomer(tx, parts.document.contactId)
      : Promise.resolve(null),
  ]);
  const { settings, rates } = basics;
  const brand = basics.brandFiles;
  const byId = new Map<string, TaxRef>(
    rates.map((r) => [r.id, { id: r.id, name: r.name, rate: String(r.rate) }]),
  );
  const taxesOf = (ids: readonly string[]) =>
    ids.map((id) => byId.get(id)).filter((t): t is TaxRef => Boolean(t));
  const { template, pageSize } = await resolveTemplate(tx, ctx, parts.document, settings, customer);
  const pro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customFields);
  const doc = parts.document;

  const input: RenderInput = {
    document: {
      ...doc,
      shippingTaxes: taxesOf(doc.shippingTaxRateIds),
      data: doc.data,
    },
    lines: parts.lines.map((l) => ({ ...l, taxes: taxesOf(l.taxRateIds) })),
    contact: contact
      ? {
          name: contact.name,
          contactName: contact.contactName,
          email: contact.email,
          phone: contact.phone,
          taxNumber: contact.taxNumber,
          address: contact.address,
          customFieldValues: pro ? readCustomFieldValues(customer?.customFields) : null,
        }
      : null,
    seller: basics.seller,
    brand: issuedBrand(basics.brand, doc.data),
    settings: {
      ...basics.printSettings,
      // An issued document prints the labels it was issued with (`data.labels`); older ones,
      // issued before labels were kept, and drafts use the live ones.
      labels:
        doc.status !== "draft" && isLabelOverrides(doc.data.labels)
          ? doc.data.labels
          : pro && customer
            ? mergeLabelOverrides(basics.printSettings.labels, customer.labels)
            : basics.printSettings.labels,
      payNow: basics.printSettings.payNow
        ? {
            enabled: true,
            url:
              doc.shareToken && isOpen(doc.status)
                ? new URL(`/d/${doc.shareToken}`, env().BETTER_AUTH_URL).toString()
                : null,
          }
        : null,
    },
  };
  const model = buildRenderModel(input);
  const rendered = renderDocumentHtml(model, template, {
    fontBaseUrl: target === "pdf" ? PDF_FONT_BASE : BROWSER_FONT_BASE,
    assetPrefixes: [templateAssetPrefix()],
  });
  // The PDF printer loads nothing from the network: uploaded template images go in as data: URIs.
  const html =
    target === "pdf" && template.engine === "html"
      ? await inlineTemplateAssets(rendered, ctx.org.id)
      : rendered;
  const name = doc.numberText ?? `Draft ${model.title.toLowerCase()}`;
  return {
    html,
    model,
    fileName: `${name.replace(/[^\w .#-]+/g, "-").trim() || "document"}.pdf`,
    pageSize,
    letterhead:
      target === "pdf" && brand.letterhead
        ? {
            bytes: brand.letterhead.bytes,
            contentType: brand.letterhead.contentType,
            pages: brand.letterheadPages,
          }
        : null,
  };
}

function partsOfDocument(doc: DocumentDetail, relatedNumber: string | null): Parts {
  return {
    document: {
      kind: doc.kind as RenderDocumentInput["kind"],
      numberText: doc.numberText,
      status: doc.status as DocumentStatus,
      currency: doc.currency,
      issueDate: doc.issueDate,
      dueDate: doc.dueDate,
      expiryDate: doc.expiryDate,
      terms: doc.terms,
      taxMode: doc.taxMode === "inclusive" ? "inclusive" : "exclusive",
      title: doc.title,
      reference: doc.reference,
      poNumber: doc.poNumber,
      notes: doc.notes,
      footer: doc.footer,
      discount: doc.discount ?? null,
      shipping: doc.shipping,
      amountPaid: doc.amountPaid,
      relatedNumber,
      shippingTaxRateIds: doc.shippingTaxRateIds,
      data: doc.data,
      contactId: doc.contactId,
      shareToken: doc.shareToken,
      templateId: doc.templateId,
      builtinTemplate: doc.builtinTemplate,
    },
    lines: doc.lines.map((l) => ({
      type: l.type as RenderLineInput["type"],
      description: l.description,
      quantity: l.quantity,
      unit: l.unit,
      unitPrice: l.unitPrice,
      discount: l.discount ?? null,
      taxRateIds: l.taxRateIds,
      data: l.data,
    })),
  };
}

/** A saved document rendered, or null when it isn't this company's. */
export async function renderDocument(
  ctx: InvoicingContext,
  documentId: string,
  target: RenderTarget = "screen",
): Promise<RenderedDocument | null> {
  if (!UUID.test(documentId)) return null;
  return inOrg(ctx, async (tx) => {
    const doc = await getDocument(tx, documentId);
    if (!doc) return null;
    if (isMarketplaceSource(doc.source)) return renderMarketplaceDocument(tx, ctx, doc, target);
    const related = doc.relatedDocumentId ? await getDocumentRow(tx, doc.relatedDocumentId) : null;
    return render(tx, ctx, partsOfDocument(doc, related?.numberText ?? null), target);
  });
}

/** An unsaved draft from the editor, rendered (nothing is saved). */
export async function renderDraftPreview(
  ctx: InvoicingContext,
  draft: PreviewDocument,
  target: RenderTarget = "screen",
): Promise<RenderedDocument> {
  return inOrg(ctx, (tx) =>
    render(
      tx,
      ctx,
      {
        document: {
          kind: draft.kind,
          numberText: null,
          status: "draft",
          currency: draft.currency,
          issueDate: draft.issueDate,
          dueDate: draft.dueDate,
          expiryDate: draft.expiryDate,
          terms: draft.terms,
          taxMode: draft.taxMode,
          title: draft.title,
          reference: draft.reference,
          poNumber: draft.poNumber,
          notes: draft.notes,
          footer: draft.footer,
          discount: draft.discount,
          shipping: draft.shipping,
          amountPaid: "0",
          shippingTaxRateIds: draft.shippingTaxRateIds,
          data: draft.shipTo ? { shipTo: draft.shipTo } : {},
          contactId: draft.contactId,
          shareToken: null,
          templateId: draft.templateId,
          builtinTemplate: draft.builtinTemplate,
        },
        lines: draft.lines.map((l) => ({
          type: l.type,
          description: l.description,
          quantity: l.quantity,
          unit: l.unit,
          unitPrice: l.unitPrice,
          discount: l.discount,
          taxRateIds: l.taxRateIds,
          data: l.data ?? null,
        })),
      },
      target,
    ),
  );
}

/** Prints a rendered document to PDF, with the company's letterhead under it. */
export function printDocument(rendered: RenderedDocument): Promise<Uint8Array> {
  return renderPdf(rendered.html, {
    title: `${rendered.model.title} ${rendered.model.number}`,
    letterhead: rendered.letterhead,
  });
}

export { BUILTIN_TEMPLATE_NAMES };

/** A custom template as the editor's live preview needs it. */
export type PreviewTemplate = { id: string; name: string; template: RenderTemplate };

/**
 * What the editor needs to render its live preview in the browser with core's renderer: the
 * seller, brand (images inlined) and print settings, and the company's own templates when it
 * has Invoicing Pro.
 */
export async function loadPreviewContext(ctx: InvoicingContext): Promise<{
  seller: RenderSeller;
  brand: RenderBrand;
  settings: RenderSettings;
  templates: PreviewTemplate[];
  missingAddress: boolean;
  /** Where uploaded template images load from, for `renderDocumentHtml`'s `assetPrefixes`. */
  assetPrefixes: string[];
}> {
  return inOrg(ctx, async (tx) => {
    const basics = await renderBasics(tx, ctx, "screen");
    const templates: PreviewTemplate[] = [];
    if (hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates)) {
      for (const row of await listTemplates(tx)) {
        if (row.engine === "html" && row.html) {
          templates.push({
            id: row.id,
            name: row.name,
            template: { engine: "html", html: row.html, css: row.css },
          });
        } else if (row.engine === "design") {
          const parsed = parseDesign(row.design);
          if (parsed.ok) {
            templates.push({
              id: row.id,
              name: row.name,
              template: { engine: "design", design: parsed.design },
            });
          }
        }
      }
    }
    return {
      seller: basics.seller,
      brand: basics.brand,
      settings: basics.printSettings,
      templates,
      missingAddress: basics.missingAddress,
      assetPrefixes: [templateAssetPrefix()],
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Marketplace order invoices (PR 8)

/**
 * Prints an order invoice's frozen figures with a template. Already paid on the marketplace, so
 * no payment instructions or Pay now; the brand is the company's current one (as the original
 * order invoices were). Custom labels follow Pro; the "Made with Bookalyze" badge is never
 * forced on an order invoice.
 */
function renderMarketplaceSnapshot(input: {
  snapshot: OrderInvoice;
  status: DocumentStatus;
  countryCode: string;
  brand: DocumentBrand;
  template: RenderTemplate;
  pageSize: DocumentPageSize;
  labels: Record<string, string> | null;
  target: RenderTarget;
}): RenderedDocument {
  const parts = marketplaceRenderParts(input.snapshot, {
    status: input.status,
    countryCode: input.countryCode,
  });
  const model = buildRenderModel({
    ...parts,
    brand: renderBrandOf(input.brand, input.target),
    settings: {
      paymentInstructions: null,
      payNow: null,
      labels: input.labels,
      forceBadge: false,
    },
  });
  const html = renderDocumentHtml(model, input.template, {
    fontBaseUrl: input.target === "pdf" ? PDF_FONT_BASE : BROWSER_FONT_BASE,
  });
  return {
    html,
    model,
    fileName: orderInvoiceFileName(input.snapshot.number),
    pageSize: input.pageSize,
    letterhead:
      input.target === "pdf" && input.brand.letterhead
        ? {
            bytes: input.brand.letterhead.bytes,
            contentType: input.brand.letterhead.contentType,
            pages: input.brand.letterheadPages,
          }
        : null,
  };
}

async function renderMarketplaceDocument(
  tx: Transaction,
  ctx: InvoicingContext,
  doc: Pick<
    DocumentRow,
    "kind" | "status" | "templateId" | "builtinTemplate" | "data" | "numberText"
  >,
  target: RenderTarget,
): Promise<RenderedDocument | null> {
  const snapshot = readOrderInvoiceSnapshot(doc.data);
  if (!snapshot) return null;
  const [settings, brand] = await Promise.all([getInvoicingSettings(tx), loadDocumentBrand(tx)]);
  const { template, pageSize } = await resolveTemplate(
    tx,
    ctx,
    {
      kind: doc.kind,
      status: doc.status as DocumentStatus,
      templateId: doc.templateId,
      builtinTemplate:
        doc.builtinTemplate ?? (doc.templateId ? null : MARKETPLACE_DEFAULT_TEMPLATE),
    },
    settings,
  );
  return renderMarketplaceSnapshot({
    // The number as issued wins (an old order invoice saved before numbers were printed).
    snapshot: { ...snapshot, number: doc.numberText || snapshot.number },
    status: doc.status as DocumentStatus,
    countryCode: ctx.profile.countryCode,
    brand,
    template,
    pageSize,
    labels: hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customFields)
      ? (settings?.labels ?? null)
      : null,
    target,
  });
}

/** An order's invoice (a marketplace document) printed to PDF with its template. */
export async function printMarketplaceDocument(
  ctx: InvoicingContext,
  doc: DocumentRow,
): Promise<{ bytes: Uint8Array; fileName: string } | null> {
  const rendered = await inOrg(ctx, (tx) => renderMarketplaceDocument(tx, ctx, doc, "pdf"));
  if (!rendered) return null;
  return { bytes: await printDocument(rendered), fileName: rendered.fileName };
}

/**
 * A sample order invoice printed with the "Amazon order" template and unsaved brand settings,
 * for Company → Brand. Never saved or numbered.
 */
export async function printOrderInvoiceSample(input: {
  snapshot: OrderInvoice;
  countryCode: string;
  brand: DocumentBrand;
}): Promise<Uint8Array> {
  const design = builtinDesign(MARKETPLACE_DEFAULT_TEMPLATE);
  const rendered = renderMarketplaceSnapshot({
    snapshot: input.snapshot,
    status: "paid",
    countryCode: input.countryCode,
    brand: input.brand,
    template: { engine: "design", design },
    pageSize: design.page.size,
    labels: null,
    target: "pdf",
  });
  return printDocument(rendered);
}

/** Which templates an order invoice can print with: built-ins, and the company's own with Pro. */
export async function marketplaceTemplateChoices(
  ctx: InvoicingContext,
): Promise<{ value: string; label: string; custom: boolean }[]> {
  const builtins = BUILTIN_TEMPLATE_NAMES.map((name) => ({
    value: name,
    label: BUILTIN_TEMPLATE_INFO[name].label,
    custom: false,
  }));
  if (!hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates)) return builtins;
  const own = await inOrg(ctx, (tx) => listTemplates(tx));
  return [...builtins, ...own.map((t) => ({ value: t.id, label: t.name, custom: true }))];
}

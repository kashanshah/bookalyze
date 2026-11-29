import "server-only";
import {
  BUILTIN_TEMPLATE_NAMES,
  buildRenderModel,
  builtinDesign,
  type DocumentPageSize,
  type DocumentStatus,
  INVOICING_PRO_FEATURES,
  isBuiltinTemplateName,
  isOpen,
  parseDesign,
  type RenderBrand,
  type RenderDocumentInput,
  type RenderInput,
  type RenderLineInput,
  type RenderModel,
  type RenderTemplate,
  renderDocumentHtml,
  type TaxRef,
} from "@bookalyze/core";
import {
  type DocumentDetail,
  getContact,
  getDocument,
  getDocumentRow,
  getInvoicingSettings,
  getTemplate,
  type InvoicingSettingsRow,
  listTaxRates,
  type Transaction,
} from "@bookalyze/db";
import type { PreviewDocument } from "@/lib/validation/invoicing-preview";
import { inOrg } from "@/server/accounting";
import { type BrandFile, type DocumentBrand, loadDocumentBrand } from "@/server/brand";
import { env } from "@/server/env";
import { hasInvoicingPro, type InvoicingContext } from "@/server/invoicing";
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
): Promise<{ template: RenderTemplate; pageSize: DocumentPageSize }> {
  let templateId = choice.templateId;
  let builtin = choice.builtinTemplate;
  if (!templateId && !builtin) {
    const preferred = settings?.defaultTemplates?.[choice.kind] ?? null;
    if (preferred && isBuiltinTemplateName(preferred)) builtin = preferred;
    else if (preferred && UUID.test(preferred)) templateId = preferred;
  }
  // Custom templates need Invoicing Pro. A document already issued with one keeps its look after
  // Pro ends; new documents fall back to a built-in template (the independence rule).
  const pro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates);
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

async function render(
  tx: Transaction,
  ctx: InvoicingContext,
  parts: Parts,
  target: RenderTarget,
): Promise<RenderedDocument> {
  const [settings, rates, contact, sellerInfo, brand] = await Promise.all([
    getInvoicingSettings(tx),
    listTaxRates(tx, { includeArchived: true }),
    parts.document.contactId ? getContact(tx, parts.document.contactId) : Promise.resolve(null),
    sellerOf(tx, ctx.profile),
    loadDocumentBrand(tx),
  ]);
  const byId = new Map<string, TaxRef>(
    rates.map((r) => [r.id, { id: r.id, name: r.name, rate: String(r.rate) }]),
  );
  const taxesOf = (ids: readonly string[]) =>
    ids.map((id) => byId.get(id)).filter((t): t is TaxRef => Boolean(t));
  const { template, pageSize } = await resolveTemplate(tx, ctx, parts.document, settings);
  const doc = parts.document;
  const payNowReady =
    Boolean(settings?.stripeAccountId) && settings?.stripeAccountStatus === "active";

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
          email: contact.email,
          phone: contact.phone,
          taxNumber: contact.taxNumber,
          address: contact.address,
        }
      : null,
    seller: {
      legalName: sellerInfo.seller.legalName,
      tradeName: sellerInfo.seller.tradeName,
      address: sellerInfo.seller.address,
      taxNumber: sellerInfo.seller.taxNumber,
      tradeLicense: sellerInfo.seller.tradeLicense,
      countryCode: ctx.profile.countryCode,
      registered: sellerInfo.seller.registered,
    },
    brand: renderBrandOf(brand, target),
    settings: {
      paymentInstructions: settings?.paymentInstructions ?? null,
      payNow: payNowReady
        ? {
            enabled: true,
            url:
              doc.shareToken && isOpen(doc.status)
                ? new URL(`/d/${doc.shareToken}`, env().BETTER_AUTH_URL).toString()
                : null,
          }
        : null,
      labels: hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customFields) ? settings?.labels : null,
      forceBadge: !hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.noBadge),
    },
  };
  const model = buildRenderModel(input);
  const html = renderDocumentHtml(model, template, {
    fontBaseUrl: target === "pdf" ? PDF_FONT_BASE : BROWSER_FONT_BASE,
  });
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

import {
  type BuiltinTemplateName,
  buildRenderModel,
  builtinDesign,
  type DocumentStatus,
  INVOICE_FONT_PATH,
  type RenderInput,
  type RenderModel,
  renderDocumentHtml,
  type TaxRef,
} from "@bookalyze/core";
import type { TemplateId } from "../content/invoicing";
import { cleanNumber, type PaperDocument, paperTotals } from "./invoice";

/**
 * The site's invoices drawn by the app's own renderer: core `buildRenderModel` (every figure
 * worked out and formatted) and `renderDocumentHtml` (one standalone HTML page, the same one the
 * app previews and prints to PDF). The free generator and the /invoicing hero show that page in a
 * sandboxed frame (components/invoice-frame.tsx), so what you see is what the app would send.
 */

/**
 * The template fonts, from this site: a copy of the app's `apps/web/public/invoice-fonts` in
 * `public/invoice-fonts` (a test keeps it complete). Same origin, so the frame loads them without
 * depending on the app being deployed first.
 */
export const INVOICE_FONT_BASE_URL = INVOICE_FONT_PATH;

/** The site's template ids as the renderer names them. */
export function builtinName(template: TemplateId): BuiltinTemplateName {
  return template === "amazon" ? "amazon_order" : template;
}

export type PaperRenderOptions = {
  template: TemplateId;
  /** The company's accent colour as a hex ("#4F46E5"); the renderer's default when not given. */
  accent?: string;
  /** "issued" prints no stamp; "draft" stamps DRAFT; "paid" stamps PAID and shows it paid. */
  status?: DocumentStatus;
  /** The Amazon order template's order number and marketplace. */
  order?: { id: string; marketplace: string };
  /** "Made with Bookalyze" in the footer; on unless the generator's visitor turns it off. */
  badge?: boolean;
};

/** "Line one\nLine two" with the tax number, as typed, on its own last line. */
function addressOf(party: PaperDocument["from"]): string {
  return [...party.lines, party.taxId ?? ""]
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * A document as the renderer's input. Tax numbers print exactly as typed ("TRN 1002…"), under the
 * address, as the generator's form asks for them. The badge prints unless `badge: false`.
 */
export function paperRenderInput(doc: PaperDocument, options: PaperRenderOptions): RenderInput {
  const status = options.status ?? "issued";
  const rate = doc.tax ? cleanNumber(doc.tax.rate) : "0";
  const taxes: TaxRef[] =
    doc.tax && rate !== "0" ? [{ id: "tax", name: doc.tax.name.trim() || "Tax", rate }] : [];
  const paid = status === "paid" ? paperTotals(doc).total : "0";
  return {
    document: {
      kind: "invoice",
      numberText: doc.number.trim() || null,
      status,
      currency: doc.currency,
      issueDate: doc.issueDate,
      dueDate: doc.dueDate || null,
      expiryDate: null,
      terms: null,
      taxMode: "exclusive",
      title: doc.title.trim() || null,
      reference: null,
      poNumber: null,
      notes: doc.notes?.trim() || null,
      footer: null,
      discount: null,
      shipping: null,
      amountPaid: paid,
      data: {
        ...(doc.arabicTitle ? { titleArabic: doc.arabicTitle } : {}),
        ...(options.order
          ? {
              order: {
                orderNumber: options.order.id,
                marketplace: options.order.marketplace,
                purchasedOn: doc.issueDate,
              },
            }
          : {}),
      },
    },
    lines: doc.lines.map((l) => ({
      type: "item" as const,
      description: l.description.trim() || "Item",
      quantity: cleanNumber(l.quantity),
      unit: null,
      unitPrice: cleanNumber(l.unitPrice),
      discount: null,
      taxes,
    })),
    contact: {
      name: doc.to.name.trim() || "Your customer",
      address: addressOf(doc.to),
    },
    seller: {
      legalName: doc.from.name.trim() || "Your company",
      address: addressOf(doc.from),
      // Not "registered": the tax number is already in the address, as typed.
      countryCode: "",
      registered: false,
    },
    brand: {
      accentColor: options.accent ?? null,
      footer: null,
      nameArabic: null,
      logoUrl: null,
      logoHeight: 40,
      letterhead: null,
    },
    settings: { paymentInstructions: null, forceBadge: options.badge !== false },
  };
}

export function paperRenderModel(doc: PaperDocument, options: PaperRenderOptions): RenderModel {
  return buildRenderModel(paperRenderInput(doc, options));
}

/** The document as one HTML page, in a built-in template, ready for a sandboxed frame. */
export function renderPaperHtml(
  doc: PaperDocument,
  options: PaperRenderOptions,
  fontBaseUrl: string = INVOICE_FONT_BASE_URL,
): string {
  try {
    return renderDocumentHtml(
      paperRenderModel(doc, options),
      {
        engine: "design",
        design: {
          ...builtinDesign(builtinName(options.template)),
          // The built-in designs print the badge themselves; follow the option instead.
          badge: options.badge !== false,
        },
      },
      { fontBaseUrl },
    );
  } catch {
    return "<!doctype html><p style='font:14px system-ui;padding:24px;color:#666'>The invoice will appear once the details make sense.</p>";
  }
}

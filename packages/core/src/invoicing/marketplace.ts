import type { OrderInvoice } from "../commerce/invoices";
import { minorUnits } from "../currency";
import { formatDecimal, parseDecimal } from "../money";
import { documentKindInfo, type InvoiceDocumentKind } from "./kinds";
import type { DocumentStatus } from "./status";
import { formatMoneyText } from "./templates/format";
import type {
  RenderDocumentInput,
  RenderLineInput,
  RenderParty,
  RenderSeller,
} from "./templates/model";
import type { DocumentTotals } from "./totals";

/**
 * Marketplace order invoices (docs/INVOICING.md §1.6, PR 8). An invoice for an Amazon order is a
 * `documents` row with `source = "marketplace_order"` and `source_id` = the order's id. The sale
 * is already in the books through the marketplace's settlements, so these documents never post:
 * no journal entry, no payments, no void that reverses anything. They're issued already paid
 * ("Paid on Amazon.ae") and keep the order's own figures, frozen in `data.orderInvoice`.
 */

export const MARKETPLACE_DOCUMENT_SOURCES = ["marketplace_order"] as const;
export type MarketplaceDocumentSource = (typeof MARKETPLACE_DOCUMENT_SOURCES)[number];

/** The template an order invoice prints with unless the seller picks another. */
export const MARKETPLACE_DEFAULT_TEMPLATE = "amazon_order" as const;

/** Whether a document came from a marketplace order (and so must never reach the books). */
export function isMarketplaceSource(source: string | null | undefined): boolean {
  return (MARKETPLACE_DOCUMENT_SOURCES as readonly string[]).includes(source ?? "");
}

/**
 * Whether issuing a document posts it to the books. Quotes, proformas and delivery notes never
 * do; nor does any marketplace document, whatever its kind: settlements already booked the sale.
 */
export function documentPostsToBooks(doc: { kind: InvoiceDocumentKind; source?: string | null }) {
  if (isMarketplaceSource(doc.source)) return false;
  return documentKindInfo(doc.kind).posting !== "none";
}

/** "Paid on Amazon.ae": how a marketplace document's status reads. */
export function paidOnLabel(marketplace: string | null | undefined): string {
  const name = marketplace?.trim();
  return name ? `Paid on ${name}` : "Paid on the marketplace";
}

/**
 * The file name an order invoice is stored and sent to Amazon under: the number with anything
 * but letters, digits, dot, dash and underscore made a dash ("INV-0001.pdf"). Unchanged from the
 * original order invoices, so files and Amazon uploads keep the same names.
 */
export function orderInvoiceFileName(number: string): string {
  return `${number.replace(/[^A-Za-z0-9._-]+/g, "-")}.pdf`;
}

function isObj(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The order invoice a marketplace document froze (`data.orderInvoice`), or null when the data
 * doesn't hold one. Defensive: it's JSON from the database.
 */
export function readOrderInvoiceSnapshot(data: unknown): OrderInvoice | null {
  if (!isObj(data) || !isObj(data.orderInvoice)) return null;
  const s = data.orderInvoice;
  if (typeof s.number !== "string" || typeof s.currency !== "string") return null;
  if (typeof s.total !== "string" || !Array.isArray(s.lines)) return null;
  if (!isObj(s.seller) || !isObj(s.buyer)) return null;
  return s as unknown as OrderInvoice;
}

const units = (value: string | null | undefined) => (value ? parseDecimal(value) : 0n);

/** What the order's figures add up to, in the document's stored totals. */
function figures(snapshot: OrderInvoice) {
  const subtotal = snapshot.lines.reduce((sum, line) => sum + units(line.amount), 0n);
  const discount = units(snapshot.discounts) + units(snapshot.shippingDiscount);
  const shipping = units(snapshot.shipping);
  const tax = units(snapshot.tax?.amount);
  const total = units(snapshot.total);
  return { subtotal, discount, shipping, tax, total };
}

/** The `data` a marketplace document keeps: the frozen order invoice and the order's details. */
export function marketplaceDocumentData(
  snapshot: OrderInvoice,
  orderId: string,
): Record<string, unknown> {
  return {
    orderInvoice: snapshot,
    orderId,
    order: {
      orderNumber: snapshot.orderNumber,
      marketplace: snapshot.marketplace,
      purchasedOn: snapshot.purchasedOn,
    },
  };
}

/**
 * The `documents` columns for an order invoice: an invoice, issued already paid, with the
 * order's figures as its totals. Nothing here posts: the caller stores it as is.
 */
export function marketplaceDocumentFields(snapshot: OrderInvoice, orderId: string) {
  const f = figures(snapshot);
  return {
    kind: "invoice" as const,
    status: "paid" as const,
    numberText: snapshot.number,
    title: snapshot.title,
    currency: snapshot.currency,
    issueDate: snapshot.invoiceDate,
    reference: snapshot.orderNumber,
    notes: snapshot.paymentNote,
    shipping: f.shipping === 0n ? null : formatDecimal(f.shipping),
    subtotal: formatDecimal(f.subtotal),
    discountTotal: formatDecimal(f.discount),
    taxTotal: formatDecimal(f.tax),
    total: formatDecimal(f.total),
    amountPaid: formatDecimal(f.total),
    data: marketplaceDocumentData(snapshot, orderId),
  };
}

/** One unit's price from a line total, rounded half up to cents; exact when it divides. */
function unitPriceOf(amount: string, quantity: number): string {
  const total = units(amount);
  if (quantity <= 1) return formatDecimal(total);
  const q = BigInt(quantity);
  if (total % q === 0n) return formatDecimal(total / q);
  const cents = (total * 2n + q * 100n) / (q * 200n);
  return formatDecimal(cents * 100n);
}

/** The buyer as the customer on the printout, or null when nothing is known about them. */
function buyerParty(snapshot: OrderInvoice): RenderParty | null {
  const { name, company, taxNumber, address } = snapshot.buyer;
  const shown = name?.trim() || company?.trim() || "";
  if (!shown && !taxNumber && !address) return null;
  return {
    name: shown || "Customer",
    company: name?.trim() ? company : null,
    taxNumber,
    address,
  };
}

export type MarketplaceRenderParts = {
  document: RenderDocumentInput;
  lines: RenderLineInput[];
  totals: DocumentTotals;
  contact: RenderParty | null;
  seller: RenderSeller;
};

/**
 * What the template engine needs to print an order invoice with any template: the order's own
 * figures (Amazon's total is the total, never a sum the renderer works out), the seller and buyer
 * as frozen, and the order's number, marketplace and purchase date in the details. A refund is
 * printed as a detail. Pure.
 */
export function marketplaceRenderParts(
  snapshot: OrderInvoice,
  options: {
    status?: DocumentStatus;
    /** The company's country, for the tax's name ("VAT", "GST/HST"). */
    countryCode: string;
  },
): MarketplaceRenderParts {
  const f = figures(snapshot);
  const currency = snapshot.currency;
  const lineTotals = snapshot.lines.map((line) => {
    const amount = formatDecimal(units(line.amount));
    return {
      gross: amount,
      discount: "0.0000",
      amount,
      documentDiscount: "0.0000",
      net: amount,
      runningSubtotal: null,
    };
  });
  const registered = snapshot.title === "Tax invoice";
  const taxes = snapshot.tax
    ? [
        {
          id: "marketplace",
          name: snapshot.tax.label,
          // The marketplace reports an amount, not a rate.
          rate: "",
          taxable: "0.0000",
          amount: formatDecimal(units(snapshot.tax.amount)),
        },
      ]
    : [];
  const totals: DocumentTotals = {
    currency,
    decimals: minorUnits(currency),
    lines: lineTotals,
    subtotal: formatDecimal(f.subtotal),
    discount: formatDecimal(f.discount),
    shipping: formatDecimal(f.shipping),
    shippingNet: formatDecimal(f.shipping),
    taxes,
    taxTotal: formatDecimal(f.tax),
    net: formatDecimal(f.total - f.tax),
    total: formatDecimal(f.total),
    paid: formatDecimal(f.total),
    balance: "0.0000",
    credit: "0.0000",
  };
  const customFields = snapshot.refunded
    ? [{ label: "Refunded", value: formatMoneyText(snapshot.refunded, currency) }]
    : [];
  return {
    document: {
      kind: "invoice",
      numberText: snapshot.number,
      status: options.status ?? "paid",
      currency,
      issueDate: snapshot.invoiceDate,
      dueDate: null,
      expiryDate: null,
      terms: null,
      taxMode: "exclusive",
      title: snapshot.title,
      reference: null,
      poNumber: null,
      notes: snapshot.paymentNote,
      footer: null,
      discount: null,
      shipping: f.shipping === 0n ? null : formatDecimal(f.shipping),
      amountPaid: formatDecimal(f.total),
      data: {
        ...(snapshot.titleArabic ? { titleArabic: snapshot.titleArabic } : {}),
        order: {
          orderNumber: snapshot.orderNumber,
          marketplace: snapshot.marketplace,
          purchasedOn: snapshot.purchasedOn,
        },
        ...(customFields.length ? { customFields } : {}),
      },
    },
    lines: snapshot.lines.map((line) => ({
      type: "item",
      description: line.title,
      quantity: String(line.quantity),
      unit: null,
      unitPrice: line.unitPrice ?? unitPriceOf(line.amount, line.quantity),
      discount: null,
      taxes: [],
      data: line.sku ? { sku: line.sku } : null,
    })),
    totals,
    contact: buyerParty(snapshot),
    seller: {
      legalName: snapshot.seller.legalName,
      tradeName: snapshot.seller.tradeName,
      address: snapshot.seller.address,
      taxNumber: snapshot.seller.taxNumber,
      tradeLicense: snapshot.seller.tradeLicense,
      countryCode: options.countryCode,
      registered,
    },
  };
}

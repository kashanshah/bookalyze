import "server-only";
import {
  formatDocumentNumber,
  formatInvoiceNumber,
  INVOICING_PRO_FEATURES,
  type InvoiceBuyer,
  type InvoiceItem,
  type InvoiceNumbering,
  type InvoiceSeller,
  invoiceRegistration,
  isAmazonRegion,
  isBuiltinTemplateName,
  MARKETPLACE_DEFAULT_TEMPLATE,
  prepareOrderInvoice,
  readOrderInvoiceSnapshot,
  salesTaxName,
} from "@bookalyze/core";
import {
  type DocumentRow,
  getBranding,
  getChannelForSync,
  getEntityDetails,
  getMarketplaceDocument,
  getOrder,
  getSeries,
  getTemplate,
  listIdentifiers,
  listTaxRegistrations,
  type MarketplaceTemplate,
  nextMarketplaceNumber,
  saveMarketplaceDocument,
  setMarketplaceDocumentFile,
  type Transaction,
} from "@bookalyze/db";
import { nowIn } from "@/lib/dates";
import type { InvoiceBuyerFields, InvoiceDraft } from "@/lib/invoice-draft";
import { inOrg } from "@/server/accounting";
import { AmazonError, orderBuyerIdentity } from "@/server/amazon";
import { type CommerceContext, openAmazonCredentials } from "@/server/commerce";
import { hasInvoicingPro } from "@/server/invoicing";
import { marketplaceTemplateChoices, printMarketplaceDocument } from "@/server/invoicing-render";
import { logError, logWarn } from "@/server/log";
import { PdfRenderError } from "@/server/pdf-render";
import { invoiceKey, putStoredFile, removeStoredFile, storageDriver } from "@/server/storage";

const ROLE_NOTE =
  "Amazon didn't share the buyer's name or tax number. In Seller Central → Develop Apps, give the app the Tax Invoicing role, authorize it again, and paste the new refresh token in Commerce → Channels. You can type the details from the customer's message.";
const UNREACHABLE_NOTE =
  "Amazon couldn't be reached just now. You can type the buyer's name and tax number from their message.";
const EMPTY_NOTE =
  "Amazon didn't have a name or tax number for this order. Add them if the customer sent them.";
const OFFLINE_NOTE =
  "This marketplace isn't connected, so the buyer's name and tax number aren't available from Amazon. You can type them.";

const emptyBuyer = (): InvoiceBuyer => ({
  name: null,
  company: null,
  taxNumber: null,
  address: null,
});

const fields = (buyer: InvoiceBuyer): InvoiceBuyerFields => ({
  name: buyer.name ?? "",
  company: buyer.company ?? "",
  taxNumber: buyer.taxNumber ?? "",
  address: buyer.address ?? "",
});

function dayIn(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** The company's prefix and suffix for invoice numbers. */
const numberingOf = (brand: {
  invoicePrefix: string;
  invoiceSuffix: string;
}): InvoiceNumbering => ({
  prefix: brand.invoicePrefix,
  suffix: brand.invoiceSuffix,
});

/** The company as the seller on its documents: names, address and tax registration. */
export async function sellerOf(
  tx: Transaction,
  profile: CommerceContext["profile"],
): Promise<{ seller: InvoiceSeller; missingAddress: boolean }> {
  const details = await getEntityDetails(tx);
  const identifiers = await listIdentifiers(tx);
  const registrations = await listTaxRegistrations(tx);
  const fromIdentifier =
    identifiers.find((row) => row.kind === "ae_trn" || row.kind === "ca_gst")?.value ?? null;
  // A tax invoice needs a registration in the company's own country, with its number.
  const { registered, taxNumber } = invoiceRegistration({
    country: profile.countryCode,
    registrations,
    identifierNumber: fromIdentifier,
  });
  const address = details.registeredAddress?.trim() || null;
  return {
    missingAddress: !address,
    seller: {
      legalName: profile.legalName,
      tradeName: profile.tradeName,
      address,
      tradeLicense: identifiers.find((row) => row.kind === "ae_trade_license")?.value ?? null,
      taxNumber,
      taxName: salesTaxName(profile.countryCode),
      registered,
    },
  };
}

type StoredItem = {
  title: string | null;
  sku: string | null;
  quantityOrdered: number;
  itemPrice: string | null;
  itemTax: string | null;
  shippingPrice: string | null;
  shippingTax: string | null;
  promotionDiscount: string | null;
  shippingDiscount: string | null;
};

/** An order's saved items as invoice items. A null shipping discount is "not known" (older sync). */
const invoiceItems = (items: readonly StoredItem[]): InvoiceItem[] =>
  items.map((item) => ({
    title: item.title,
    sku: item.sku,
    quantity: item.quantityOrdered,
    itemPrice: item.itemPrice,
    itemTax: item.itemTax,
    shippingPrice: item.shippingPrice,
    shippingTax: item.shippingTax,
    promotionDiscount: item.promotionDiscount,
    ...(item.shippingDiscount === null ? {} : { shippingDiscount: item.shippingDiscount }),
  }));

function sellerLines(seller: InvoiceSeller): { label: string; value: string }[] {
  const lines = [
    { label: "Legal name", value: seller.legalName },
    seller.tradeName && seller.tradeName !== seller.legalName
      ? { label: "Trade name", value: seller.tradeName }
      : null,
    { label: "Address", value: seller.address ?? "" },
    seller.tradeLicense ? { label: "Trade license", value: seller.tradeLicense } : null,
    seller.taxNumber
      ? {
          label:
            seller.taxName === "VAT"
              ? "TRN"
              : seller.taxName === "GST/HST"
                ? "GST/HST number"
                : "Tax number",
          value: seller.taxNumber,
        }
      : null,
  ];
  return lines.filter((line): line is { label: string; value: string } => Boolean(line?.value));
}

async function buyerFromAmazon(
  ctx: CommerceContext,
  channelId: string,
  externalId: string,
): Promise<{ buyer: InvoiceBuyer; note: string | null }> {
  const channel = await inOrg(ctx, (tx) => getChannelForSync(tx, channelId));
  const region = String(channel?.connection.settings.region ?? "");
  if (!channel?.connection.secret || channel.connection.status === "disconnected") {
    return { buyer: emptyBuyer(), note: OFFLINE_NOTE };
  }
  if (!isAmazonRegion(region)) return { buyer: emptyBuyer(), note: OFFLINE_NOTE };
  try {
    const creds = openAmazonCredentials(
      ctx.org.id,
      channel.connection.id,
      channel.connection.secret,
    );
    const found = await orderBuyerIdentity(creds, region, externalId);
    const buyer = { ...found, address: null };
    const note = buyer.name || buyer.company || buyer.taxNumber ? null : EMPTY_NOTE;
    return { buyer, note };
  } catch (error) {
    if (error instanceof AmazonError && error.code === "forbidden") {
      return { buyer: emptyBuyer(), note: ROLE_NOTE };
    }
    // Amazon errors are logged where they happen; anything else would be lost here.
    if (!(error instanceof AmazonError)) {
      logError("invoice.buyer_lookup_failed", error, { orgId: ctx.org.id, order: externalId });
    }
    return { buyer: emptyBuyer(), note: UNREACHABLE_NOTE };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The template a document prints with, as the dialog's picker names it. */
function templateValue(doc: Pick<DocumentRow, "builtinTemplate" | "templateId"> | null): string {
  return doc?.templateId ?? doc?.builtinTemplate ?? MARKETPLACE_DEFAULT_TEMPLATE;
}

/**
 * The picked template, checked: any built-in; one of the company's own only with Invoicing Pro,
 * unless it's the one the invoice already prints with (an issued document keeps its look).
 */
async function chooseTemplate(
  ctx: CommerceContext,
  tx: Transaction,
  choice: string | null,
  existing: DocumentRow | null,
): Promise<{ ok: true; template: MarketplaceTemplate } | { ok: false; message: string }> {
  const value = choice?.trim() || templateValue(existing);
  if (isBuiltinTemplateName(value)) {
    return { ok: true, template: { builtinTemplate: value, templateId: null } };
  }
  if (!UUID.test(value)) return { ok: false, message: "Choose a template from the list." };
  const kept = existing?.templateId === value;
  if (!kept && !hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates)) {
    return {
      ok: false,
      message: "Your own templates come with Invoicing Pro. Choose a built-in template.",
    };
  }
  const row = await getTemplate(tx, value);
  if (!row || (row.isArchived && !kept)) {
    return { ok: false, message: "That template is no longer here. Choose another." };
  }
  return { ok: true, template: { builtinTemplate: null, templateId: value } };
}

/** The dialog's contents. Asks Amazon for the buyer's name and tax number only when none is saved yet. */
export async function loadOrderInvoiceDraft(
  ctx: CommerceContext,
  orderId: string,
): Promise<{ ok: true; draft: InvoiceDraft } | { ok: false; message: string }> {
  const found = await inOrg(ctx, async (tx) => {
    const order = await getOrder(tx, orderId);
    if (!order) return null;
    const invoice = await getMarketplaceDocument(tx, orderId);
    const seller = await sellerOf(tx, ctx.profile);
    const series = invoice ? null : await getSeries(tx, "invoice");
    return { order, invoice, seller, series };
  });
  if (!found) return { ok: false, message: "This order is no longer here." };
  const { order: row, invoice, seller, series } = found;
  if (!row.items.length || row.order.total == null) {
    return { ok: false, message: "You can create an invoice once Amazon has priced this order." };
  }
  const saved = invoice ? readOrderInvoiceSnapshot(invoice.data) : null;

  const lookedUp = saved
    ? { buyer: saved.buyer, note: null as string | null }
    : await buyerFromAmazon(ctx, row.order.channelId, row.order.externalId);
  const today = nowIn(ctx.profile.timezone).date;
  const preview = prepareOrderInvoice({
    // A new invoice's number is only taken when it's saved.
    number:
      invoice?.numberText ||
      formatDocumentNumber(
        series?.nextNumber ?? 1,
        series ?? {
          prefix: "INV-",
          suffix: "",
        },
        today,
      ),
    seller: seller.seller,
    buyer: lookedUp.buyer,
    orderNumber: row.order.externalId,
    marketplace: row.channel.name,
    currency: row.order.currency ?? row.channel.currency,
    purchasedOn: dayIn(row.order.purchasedAt, ctx.profile.timezone),
    invoiceDate: invoice?.issueDate ?? today,
    total: row.order.total,
    refunded: row.order.refunded,
    items: invoiceItems(row.items),
  });

  return {
    ok: true,
    draft: {
      existingNumber: invoice ? preview.number : null,
      seller: sellerLines(seller.seller),
      missingAddress: seller.missingAddress,
      buyer: fields(lookedUp.buyer),
      amazonNote: lookedUp.note,
      lines: preview.lines,
      shipping: preview.shipping,
      discounts: preview.discounts,
      shippingDiscount: preview.shippingDiscount ?? null,
      tax: preview.tax ? { label: preview.tax.label, amount: preview.tax.amount } : null,
      total: preview.total,
      refunded: preview.refunded,
      currency: preview.currency,
      registrationNote: preview.registrationNote,
      title: preview.title,
      template: templateValue(invoice),
      templates: await marketplaceTemplateChoices(ctx),
    },
  };
}

/**
 * Prints an order's invoice with its template and keeps the PDF on the document, so the next
 * download and Send to Amazon use the same file. A copy that's out of date by the time it's
 * stored (corrected meanwhile) is still returned but not kept.
 */
export async function storeOrderInvoicePdf(
  ctx: CommerceContext,
  doc: DocumentRow,
): Promise<{ bytes: Uint8Array; fileName: string; key: string | null } | null> {
  const printed = await printMarketplaceDocument(ctx, doc);
  if (!printed) return null;
  if (storageDriver() === "none") return { ...printed, key: null };
  const key = invoiceKey(ctx.org.id, doc.id, printed.fileName);
  await putStoredFile({ key, bytes: printed.bytes, contentType: "application/pdf" });
  const kept = await inOrg(ctx, (tx) =>
    setMarketplaceDocumentFile(tx, {
      id: doc.id,
      storageKey: key,
      fileName: printed.fileName,
      printedVersion: doc.updatedAt,
    }),
  );
  if (!kept) {
    await removeStoredFile(key);
    return { ...printed, key: null };
  }
  return { ...printed, key };
}

/**
 * Creates the order's invoice, or corrects the one it has (same number and date). It's an
 * Invoicing document (`source = "marketplace_order"`), issued already paid, that never posts:
 * the sale is in the books through settlements. The PDF is printed with the chosen template
 * now when it can be; otherwise on the first download.
 */
export async function issueOrderInvoice(
  ctx: CommerceContext,
  orderId: string,
  buyer: InvoiceBuyer,
  templateChoice: string | null = null,
): Promise<
  | {
      ok: true;
      id: string;
      number: string;
      created: boolean;
      before: InvoiceBuyer | null;
    }
  | { ok: false; message: string }
> {
  const result = await inOrg(ctx, async (tx) => {
    const order = await getOrder(tx, orderId);
    if (!order) return { ok: false as const, message: "This order is no longer here." };
    if (!order.items.length || order.order.total == null) {
      return {
        ok: false as const,
        message: "You can create an invoice once Amazon has priced this order.",
      };
    }
    const { seller, missingAddress } = await sellerOf(tx, ctx.profile);
    if (missingAddress) {
      return {
        ok: false as const,
        message: "Add the company's registered address before creating an invoice.",
      };
    }
    const existing = await getMarketplaceDocument(tx, orderId);
    const chosen = await chooseTemplate(ctx, tx, templateChoice, existing);
    if (!chosen.ok) return chosen;
    const before = existing ? (readOrderInvoiceSnapshot(existing.data)?.buyer ?? null) : null;
    const invoiceDate = existing?.issueDate ?? nowIn(ctx.profile.timezone).date;
    // An issued number never changes, even when the series' prefix or suffix does later.
    const numbered = existing
      ? { number: existing.number ?? 0, numberText: existing.numberText ?? "" }
      : await nextMarketplaceNumber(tx, ctx.org.id, invoiceDate);
    const snapshot = prepareOrderInvoice({
      number: numbered.numberText,
      seller,
      buyer,
      orderNumber: order.order.externalId,
      marketplace: order.channel.name,
      currency: order.order.currency ?? order.channel.currency,
      purchasedOn: dayIn(order.order.purchasedAt, ctx.profile.timezone),
      invoiceDate,
      total: order.order.total,
      refunded: order.order.refunded,
      items: invoiceItems(order.items),
    });
    const doc = await saveMarketplaceDocument(tx, {
      orgId: ctx.org.id,
      orderId,
      existing,
      id: crypto.randomUUID(),
      number: numbered.number,
      snapshot,
      template: chosen.template,
      userId: ctx.session.user.id,
    });
    return {
      ok: true as const,
      doc,
      created: !existing,
      before,
      previousKey: existing?.storageKey ?? null,
    };
  });
  if (!result.ok) return result;

  // Print it now so it's ready to download and send; a failure only means printing on first use.
  let storedKey: string | null = null;
  try {
    storedKey = (await storeOrderInvoicePdf(ctx, result.doc))?.key ?? null;
  } catch (error) {
    if (error instanceof PdfRenderError) {
      logWarn("invoice.print_deferred", { orgId: ctx.org.id, invoiceId: result.doc.id }, error);
    } else {
      logError("invoice.file_save_failed", error, { orgId: ctx.org.id, invoiceId: result.doc.id });
    }
  }
  if (result.previousKey && result.previousKey !== storedKey) {
    await removeStoredFile(result.previousKey);
  }
  return {
    ok: true,
    id: result.doc.id,
    number: result.doc.numberText ?? "",
    created: result.created,
    before: result.before,
  };
}

/**
 * A sample invoice with the company's real seller details and made-up lines, for the brand
 * preview. Never saved or numbered.
 */
export async function sampleInvoice(
  tx: Transaction,
  profile: CommerceContext["profile"],
  numbering?: InvoiceNumbering,
): Promise<ReturnType<typeof prepareOrderInvoice>> {
  const { seller } = await sellerOf(tx, profile);
  const today = nowIn(profile.timezone).date;
  return prepareOrderInvoice({
    number: formatInvoiceNumber(1, numbering ?? numberingOf(await getBranding(tx)), today),
    seller: { ...seller, address: seller.address ?? "Your registered address" },
    buyer: {
      name: "Sample customer",
      company: null,
      taxNumber: null,
      address: "12 Example Street\nSample City",
    },
    orderNumber: "000-0000000-0000000",
    marketplace: "Sample marketplace",
    currency: profile.baseCurrency,
    purchasedOn: today,
    invoiceDate: today,
    total: "130.0000",
    refunded: null,
    items: [
      {
        title: "Sample product, set of 4",
        sku: "SAMPLE-01",
        quantity: 2,
        itemPrice: "100.0000",
        itemTax: null,
        shippingPrice: "10.0000",
        shippingTax: null,
        promotionDiscount: null,
        shippingDiscount: "10.0000",
      },
      {
        title: "Sample accessory",
        sku: "SAMPLE-02",
        quantity: 1,
        itemPrice: "30.0000",
        itemTax: null,
        shippingPrice: null,
        shippingTax: null,
        promotionDiscount: null,
        shippingDiscount: null,
      },
    ],
  });
}

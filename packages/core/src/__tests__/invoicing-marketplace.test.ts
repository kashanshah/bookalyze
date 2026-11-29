import { describe, expect, it } from "vitest";
import {
  BUILTIN_TEMPLATE_NAMES,
  buildRenderModel,
  builtinDesign,
  documentPostsToBooks,
  isMarketplaceSource,
  MARKETPLACE_DEFAULT_TEMPLATE,
  marketplaceDocumentFields,
  marketplaceRenderParts,
  orderInvoiceFileName,
  paidOnLabel,
  prepareOrderInvoice,
  readOrderInvoiceSnapshot,
  renderDocumentHtml,
} from "../index";

const ORDER_ID = "8f0c3a8e-2f2d-4f55-9b0e-2b4a1c1e0a01";

function snapshot(registered = true, refunded: string | null = null) {
  return prepareOrderInvoice({
    number: "INV-0042",
    seller: {
      legalName: "Sample Trading LLC",
      tradeName: "Sample",
      address: "Office 1, Dubai",
      tradeLicense: "TL-1",
      taxNumber: "100000000000003",
      taxName: "VAT",
      registered,
    },
    buyer: { name: "Sample Buyer", company: "Buyer Co", taxNumber: "TRN-9", address: null },
    orderNumber: "402-1234567-1234567",
    marketplace: "Amazon.ae",
    currency: "AED",
    purchasedOn: "2026-10-01",
    invoiceDate: "2026-10-05",
    total: "236.2500",
    refunded,
    items: [
      {
        title: "Sample product",
        sku: "SKU-1",
        quantity: 2,
        itemPrice: "200.0000",
        itemTax: "10.0000",
        shippingPrice: "15.0000",
        shippingTax: "0.7500",
        promotionDiscount: "4.5000",
        shippingDiscount: "0.0000",
      },
      {
        title: "Accessory",
        sku: null,
        quantity: 3,
        itemPrice: "15.0000",
        itemTax: "0.0000",
        shippingPrice: null,
        shippingTax: null,
        promotionDiscount: null,
        shippingDiscount: null,
      },
    ],
  });
}

describe("marketplace documents", () => {
  it("never post to the books, whatever the kind", () => {
    expect(isMarketplaceSource("marketplace_order")).toBe(true);
    expect(isMarketplaceSource("manual")).toBe(false);
    expect(isMarketplaceSource(null)).toBe(false);
    expect(documentPostsToBooks({ kind: "invoice", source: "marketplace_order" })).toBe(false);
    expect(documentPostsToBooks({ kind: "credit_note", source: "marketplace_order" })).toBe(false);
    expect(documentPostsToBooks({ kind: "invoice", source: "manual" })).toBe(true);
    expect(documentPostsToBooks({ kind: "quote", source: "manual" })).toBe(false);
  });

  it("names the file and the status as before", () => {
    expect(orderInvoiceFileName("INV-0042")).toBe("INV-0042.pdf");
    expect(orderInvoiceFileName("INV/2026 #7")).toBe("INV-2026-7.pdf");
    expect(paidOnLabel("Amazon.ae")).toBe("Paid on Amazon.ae");
    expect(paidOnLabel(null)).toBe("Paid on the marketplace");
    expect(BUILTIN_TEMPLATE_NAMES).toContain(MARKETPLACE_DEFAULT_TEMPLATE);
  });

  it("maps an order invoice to an issued, paid invoice with the order's figures", () => {
    const s = snapshot();
    const fields = marketplaceDocumentFields(s, ORDER_ID);
    expect(fields).toMatchObject({
      kind: "invoice",
      status: "paid",
      numberText: "INV-0042",
      title: "Tax invoice",
      currency: "AED",
      issueDate: "2026-10-05",
      reference: "402-1234567-1234567",
      shipping: "15.0000",
      subtotal: "215.0000",
      discountTotal: "4.5000",
      taxTotal: "10.7500",
      total: "236.2500",
      amountPaid: "236.2500",
    });
    expect(fields.data).toMatchObject({
      orderId: ORDER_ID,
      order: { orderNumber: "402-1234567-1234567", marketplace: "Amazon.ae" },
    });
    // The frozen order invoice reads back.
    expect(readOrderInvoiceSnapshot(fields.data)).toEqual(s);
    expect(readOrderInvoiceSnapshot({})).toBeNull();
    expect(readOrderInvoiceSnapshot({ orderInvoice: { number: 1 } })).toBeNull();
  });

  it("prints Amazon's total, the order details and the buyer with any template", () => {
    const parts = marketplaceRenderParts(snapshot(true, "20.0000"), { countryCode: "AE" });
    const model = buildRenderModel({
      ...parts,
      brand: {
        accentColor: null,
        footer: null,
        nameArabic: null,
        logoUrl: null,
        logoHeight: 40,
        letterhead: null,
      },
      settings: { paymentInstructions: null },
    });
    expect(model.title).toBe("Tax invoice");
    expect(model.number).toBe("INV-0042");
    expect(model.totals.total).toBe("AED 236.25");
    expect(model.totals.balance).toBe("AED 0.00");
    expect(model.totals.taxes[0]?.label).toBe("VAT");
    expect(model.totals.taxes[0]?.rate).toBe("");
    expect(model.stamp?.tone).toBe("success");
    expect(model.customer?.name).toBe("Sample Buyer");
    expect(model.customer?.company).toBe("Buyer Co");
    expect(model.seller.taxNumber).toBe("100000000000003");
    expect(model.lines.map((l) => l.amount)).toEqual(["200.00", "15.00"]);
    expect(model.lines.map((l) => l.unitPrice)).toEqual(["100.00", "5.00"]);
    expect(model.lines[0]?.sku).toBe("SKU-1");
    const meta = Object.fromEntries(model.meta.map((m) => [m.label.en, m.value]));
    expect(meta).toMatchObject({ Marketplace: "Amazon.ae", Refunded: "AED 20.00" });
    expect(model.notes).toContain("Amazon has already collected this payment");

    for (const name of BUILTIN_TEMPLATE_NAMES) {
      const html = renderDocumentHtml(model, { engine: "design", design: builtinDesign(name) });
      expect(html).toContain("402-1234567-1234567");
      expect(html).toContain("236.25");
    }
  });

  it("labels Amazon's tax for an unregistered seller and says so", () => {
    const parts = marketplaceRenderParts(snapshot(false), { countryCode: "AE" });
    expect(parts.seller.registered).toBe(false);
    const model = buildRenderModel({
      ...parts,
      brand: {
        accentColor: null,
        footer: null,
        nameArabic: null,
        logoUrl: null,
        logoHeight: 40,
        letterhead: null,
      },
      settings: { paymentInstructions: null },
    });
    expect(model.title).toBe("Invoice");
    expect(model.seller.taxNumber).toBe("");
    expect(model.seller.registrationNote).toBe("Not registered for VAT.");
    expect(model.totals.taxes[0]?.label).toBe("Tax reported by Amazon");
  });

  it("fills a unit price for invoices saved before unit prices were kept", () => {
    const s = snapshot();
    const old = { ...s, lines: s.lines.map(({ unitPrice: _u, ...line }) => line) };
    const parts = marketplaceRenderParts(old, { countryCode: "AE" });
    expect(parts.lines.map((l) => l.unitPrice)).toEqual(["100.0000", "5.0000"]);
  });
});

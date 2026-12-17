import { documentKindInfo, type InvoiceDocumentKind } from "../kinds";
import { resolveSchedule } from "../schedules";
import { computeTotals } from "../totals";
import type { RenderInput, RenderLineInput } from "./model";

/**
 * A made-up document for template previews (the template gallery, the designer, the dev page and
 * tests). Synthetic data only.
 */
export function sampleRenderInput(
  options: {
    kind?: InvoiceDocumentKind;
    currency?: string;
    countryCode?: string;
    registered?: boolean;
    status?: RenderInput["document"]["status"];
    /** Thirty-odd lines, to see how a design breaks across pages. */
    long?: boolean;
    /** Sample custom fields on the document, a line and the customer. */
    customFields?: boolean;
    /** A deposit and a balance (invoices only). */
    schedule?: boolean;
  } = {},
): RenderInput {
  const kind = options.kind ?? "invoice";
  const currency = options.currency ?? "AED";
  const countryCode = options.countryCode ?? "AE";
  const registered = options.registered ?? true;
  const vat = {
    id: "vat5",
    name: countryCode === "CA" ? "HST" : "VAT",
    rate: countryCode === "CA" ? "13" : "5",
  };
  const taxes = registered ? [vat] : [];
  const lines: RenderLineInput[] = [
    {
      type: "heading",
      description: "Design",
      quantity: "0",
      unit: null,
      unitPrice: "0",
      discount: null,
      taxes: [],
    },
    {
      type: "service",
      description: "Brand identity: logo, colours and type",
      quantity: "1",
      unit: null,
      unitPrice: "4500",
      discount: null,
      taxes,
      data: { sku: "DS-ID" },
    },
    {
      type: "hours",
      description: "Website design\nHome, product and checkout pages",
      quantity: "24",
      unit: "hour",
      unitPrice: "180",
      discount: { kind: "percent", value: "10" },
      taxes,
    },
    {
      type: "heading",
      description: "Goods",
      quantity: "0",
      unit: null,
      unitPrice: "0",
      discount: null,
      taxes: [],
    },
    {
      type: "item",
      description: "Oak side table, natural finish",
      quantity: "2",
      unit: null,
      unitPrice: "1250",
      discount: null,
      taxes,
      data: {
        sku: "TBL-OAK-01",
        hsCode: kind === "commercial_invoice" ? "9403.60" : "",
        origin: kind === "commercial_invoice" ? "AE" : "",
      },
    },
  ];
  if (options.long) {
    const rooms = ["Lobby", "Meeting room", "Studio", "Kitchen", "Terrace", "Store room"];
    rooms.forEach((room, r) => {
      lines.push({
        type: "heading",
        description: room,
        quantity: "0",
        unit: null,
        unitPrice: "0",
        discount: null,
        taxes: [],
      });
      for (let i = 1; i <= 5; i++) {
        lines.push({
          type: i % 2 ? "item" : "service",
          description:
            i % 2
              ? `${["Walnut", "Oak", "Ash", "Teak", "Maple"][i - 1]} panel ${r + 1}.${i}, 120 × 60 cm`
              : `Fitting and finishing, ${room.toLowerCase()} (${i} of 5)`,
          quantity: String(i + r),
          unit: i % 2 ? null : "hour",
          unitPrice: String(85 + r * 15 + i * 10),
          discount: null,
          taxes,
          data: i % 2 ? { sku: `PNL-${r + 1}${i}` } : null,
        });
      }
      lines.push({
        type: "subtotal",
        description: `${room} subtotal`,
        quantity: "0",
        unit: null,
        unitPrice: "0",
        discount: null,
        taxes: [],
      });
    });
  }
  if (options.customFields) {
    const first = lines.find((l) => l.type === "item");
    if (first) {
      first.data = {
        ...(first.data ?? {}),
        customFields: [{ key: "batch", label: "Batch", value: "B-2026-11" }],
      };
    }
  }
  const info = documentKindInfo(kind);
  const shipping = kind === "delivery_note" ? null : "75";
  let schedule: unknown[] | null = null;
  if (options.schedule && info.payable) {
    const totals = computeTotals({
      currency,
      taxMode: "exclusive",
      lines: lines.map((l) => ({ ...l })),
      shipping: shipping ? { amount: shipping, taxes } : null,
    });
    const resolved = resolveSchedule({
      total: totals.total,
      currency,
      milestones: [
        { label: "Deposit", kind: "percent", value: "30", dueDate: "2026-11-29" },
        { label: "Balance on delivery", kind: "percent", value: "70", dueDate: "2026-12-29" },
      ],
    });
    schedule = resolved.ok ? resolved.milestones : null;
  }
  return {
    document: {
      kind,
      numberText: options.status === "draft" ? null : `${info.prefix}0042`,
      status: options.status ?? "issued",
      currency,
      issueDate: "2026-11-29",
      dueDate: info.hasDueDate ? "2026-12-29" : null,
      expiryDate: info.hasExpiry ? "2026-12-29" : null,
      terms: info.hasDueDate ? "net_30" : null,
      taxMode: "exclusive",
      title: null,
      reference: "Atlas showroom",
      poNumber: "PO-4471",
      notes: "Thank you for your business.\nPlease quote the invoice number with your payment.",
      footer: null,
      discount: null,
      shipping,
      shippingTaxes: taxes,
      amountPaid: "0",
      data: {
        shipTo: {
          name: "Atlas Interiors warehouse",
          address: "Warehouse 9, Al Quoz 3\nDubai, UAE",
        },
        ...(options.customFields
          ? {
              customFields: [{ key: "project_code", label: "Project code", value: "PRJ-118" }],
              customerFields: [{ key: "account_number", label: "Account", value: "ACC-2201" }],
            }
          : {}),
        ...(schedule ? { schedule } : {}),
        ...(kind === "commercial_invoice"
          ? {
              export: {
                incoterms: "DAP Riyadh",
                originCountry: "United Arab Emirates",
                grossWeight: "38 kg",
                packages: "3",
              },
            }
          : {}),
      },
    },
    lines,
    contact: {
      name: "Atlas Interiors",
      contactName: "Layla Haddad",
      company: "Atlas Interiors FZ-LLC",
      email: "accounts@atlas.example",
      phone: null,
      taxNumber: registered ? "100000000000099" : null,
      address: "Villa 4, Street 12\nJumeirah 1, Dubai, UAE",
    },
    seller: {
      legalName: "Sample Trading LLC",
      tradeName: "Sample Studio",
      address: "Office 1204, Bay Square 3\nBusiness Bay, Dubai, UAE",
      email: "billing@sample.example",
      phone: "+971 4 000 0000",
      website: "sample.example",
      taxNumber: registered ? "100000000000003" : null,
      tradeLicense: "1234567",
      countryCode,
      registered,
    },
    brand: {
      accentColor: "#0F766E",
      footer: "Sample Trading LLC · Registered in Dubai · Thank you for your business.",
      nameArabic: "سامبل للتجارة ش.ذ.م.م",
      logoUrl: null,
      logoHeight: 40,
      letterhead: null,
    },
    settings: {
      paymentInstructions:
        "Bank transfer to Sample Bank\nIBAN AE07 0331 2345 6789 0123 456 · SWIFT SAMPAEAD",
      payNow: { enabled: true, url: null },
      labels: null,
      forceBadge: true,
    },
  };
}

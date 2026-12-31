import { documentKindInfo } from "../kinds";
import type { TemplateValue } from "./engine";
import { DOCUMENT_LABELS, type LabelKey } from "./labels";
import type { RenderModel } from "./model";

/**
 * What an uploaded HTML template can print: the view `templateView` builds from a render model,
 * and the documented list of placeholders (`TEMPLATE_PLACEHOLDERS`) the template editor shows.
 * Every value is a display string, already formatted; templates only place them.
 */

export type PlaceholderDoc = {
  /** "invoice.number", or "lines" for a list. */
  path: string;
  /** What it is, in plain words. */
  description: string;
  /** A sample value (or "list" / "yes or no"). */
  example: string;
  /** "value" prints; "list" repeats with {{#…}}…{{/…}}; "flag" is for {{#if}}. */
  type: "value" | "list" | "flag";
  /** For values inside a list: the list's path. */
  within?: string;
  group:
    | "Document"
    | "Your company"
    | "Customer"
    | "Lines"
    | "Totals"
    | "Payment"
    | "Custom fields"
    | "Brand"
    | "Labels";
};

const lines = (values: string[]) => values.map((v) => v);

const fieldMap = (fields: readonly { key: string; value: string }[]) =>
  Object.fromEntries(fields.filter((f) => f.key).map((f) => [f.key, f.value]));
const fieldList = (fields: readonly { key: string; label: string; value: string }[]) =>
  fields.map((f) => ({ key: f.key, label: f.label, value: f.value }));

/** The data an uploaded template is filled with. */
export function templateView(model: RenderModel): TemplateValue {
  const labels: Record<string, string> = {};
  const labelsArabic: Record<string, string> = {};
  for (const key of Object.keys(DOCUMENT_LABELS) as LabelKey[]) {
    labels[key] = model.labels[key];
    labelsArabic[key] = model.labelsArabic[key];
  }
  const t = model.totals;
  return {
    invoice: {
      title: model.title,
      titleArabic: model.titleArabic,
      number: model.number,
      kind: model.kind,
      kindLabel: documentKindInfo(model.kind).label,
      status: model.status,
      isDraft: model.isDraft,
      issueDate: model.dates.issue,
      dueDate: model.dates.due,
      expiryDate: model.dates.expiry,
      currency: model.currency,
      poNumber: model.meta.find((m) => m.field === "po_number")?.value ?? "",
      reference: model.meta.find((m) => m.field === "reference")?.value ?? "",
      terms: model.meta.find((m) => m.field === "terms")?.value ?? "",
      notes: model.notes,
      notesLines: lines(model.notes ? model.notes.split("\n") : []),
      footer: model.documentFooter,
      showPrices: model.showPrices,
      taxInclusive: model.taxInclusive,
      fields: fieldMap(model.customFields),
      customFields: fieldList(model.customFields),
    },
    schedule: model.schedule.map((m) => ({
      label: m.label,
      dueDate: m.dueDate,
      amount: m.amount,
      paid: m.paid,
      balance: m.balance,
      state: m.state,
      isPaid: m.state === "paid",
      isOverdue: m.state === "overdue",
    })),
    hasSchedule: model.schedule.length > 0,
    meta: model.meta.map((m) => ({ label: m.label.en, labelArabic: m.label.ar, value: m.value })),
    shipment: model.exportDetails.map((e) => ({
      label: e.label.en,
      labelArabic: e.label.ar,
      value: e.value,
    })),
    seller: {
      name: model.seller.name,
      nameArabic: model.seller.nameArabic,
      tradeName: model.seller.tradeName,
      address: model.seller.addressLines.join(", "),
      addressLines: model.seller.addressLines,
      email: model.seller.email,
      phone: model.seller.phone,
      website: model.seller.website,
      taxNumber: model.seller.taxNumber,
      taxNumberLabel: model.seller.taxNumberLabel,
      tradeLicense: model.seller.tradeLicense,
      registrationNote: model.seller.registrationNote,
    },
    customer: model.customer
      ? {
          name: model.customer.name,
          contactName: model.customer.contactName,
          company: model.customer.company,
          address: model.customer.addressLines.join(", "),
          addressLines: model.customer.addressLines,
          email: model.customer.email,
          phone: model.customer.phone,
          taxNumber: model.customer.taxNumber,
          fields: fieldMap(model.customer.customFields),
          customFields: fieldList(model.customer.customFields),
        }
      : null,
    shipTo: model.shipTo
      ? {
          name: model.shipTo.name,
          address: model.shipTo.addressLines.join(", "),
          addressLines: model.shipTo.addressLines,
        }
      : null,
    lines: model.lines.map((l) => ({
      position: l.position,
      description: l.description,
      sku: l.sku,
      quantity: l.quantity,
      unit: l.unit,
      unitPrice: l.unitPrice,
      discount: l.discount,
      tax: l.tax,
      amount: l.amount,
      hsCode: l.hsCode,
      origin: l.origin,
      weight: l.weight,
      isItem: l.priced,
      isHeading: l.isHeading,
      isText: l.isText,
      isSubtotal: l.isSubtotal,
      fields: l.fields,
      customFields: fieldList(l.customFields),
    })),
    totals: {
      subtotal: t.subtotal,
      showSubtotal: t.hasAdjustments || (model.taxInclusive && t.hasTax),
      discount: t.discount,
      discountLabel: t.discountLabel,
      hasDiscount: t.hasDiscount,
      shipping: t.shipping,
      hasShipping: t.hasShipping,
      taxes: t.taxes.map((x) => ({
        label: x.label,
        rate: x.rate,
        taxable: x.taxable,
        amount: x.amount,
      })),
      taxTotal: t.taxTotal,
      hasTax: t.hasTax,
      total: t.total,
      totalLabel: t.totalLabel.en,
      totalLabelArabic: t.totalLabel.ar,
      paid: t.paid,
      balance: t.balance,
      hasPayments: t.hasPayments,
    },
    payment: {
      instructions: model.payment.instructions,
      payNowUrl: model.payment.payNowUrl,
      payNowEnabled: model.payment.payNowEnabled,
    },
    brand: {
      accent: model.brand.accent,
      onAccent: model.brand.onAccent,
      logoUrl: model.brand.letterhead ? "" : model.brand.logoUrl,
      footer: model.brandFooter,
    },
    labels,
    labelsArabic,
  };
}

const label = (key: LabelKey): PlaceholderDoc => ({
  path: `labels.${key}`,
  description: `The word for "${DOCUMENT_LABELS[key].en}" (renamed if you changed it). labelsArabic.${key} is the Arabic.`,
  example: DOCUMENT_LABELS[key].en,
  type: "value",
  group: "Labels",
});

/** Every placeholder an uploaded template can use, for the placeholder reference. */
export const TEMPLATE_PLACEHOLDERS: readonly PlaceholderDoc[] = [
  {
    path: "invoice.title",
    description: "The document's title: Invoice, Tax invoice, Quote…",
    example: "Tax invoice",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.titleArabic",
    description: "The title in Arabic.",
    example: "فاتورة ضريبية",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.number",
    description: "The document number (Draft until issued).",
    example: "INV-0012",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.kindLabel",
    description: "The kind of document.",
    example: "Invoice",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.kind",
    description: "The kind as a code: invoice, quote, credit_note…",
    example: "invoice",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.status",
    description: "draft, issued, sent, paid, void…",
    example: "issued",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.isDraft",
    description: "Whether it's still a draft.",
    example: "yes or no",
    type: "flag",
    group: "Document",
  },
  {
    path: "invoice.issueDate",
    description: "The issue date.",
    example: "7 Oct 2026",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.dueDate",
    description: "When it's due (empty for kinds without one).",
    example: "6 Nov 2026",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.expiryDate",
    description: "When a quote expires.",
    example: "6 Nov 2026",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.terms",
    description: "Payment terms.",
    example: "Within 30 days",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.poNumber",
    description: "The customer's PO number.",
    example: "PO-4471",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.reference",
    description: "Your reference.",
    example: "Project Atlas",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.currency",
    description: "The currency code.",
    example: "AED",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.notes",
    description: "Notes on the document. Use white-space: pre-line to keep line breaks.",
    example: "Thank you for your business.",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.notesLines",
    description:
      "The notes, one line at a time: {{#invoice.notesLines}}{{.}}<br>{{/invoice.notesLines}}.",
    example: "list",
    type: "list",
    group: "Document",
  },
  {
    path: "invoice.footer",
    description: "The footer typed on the document.",
    example: "Registered in Dubai",
    type: "value",
    group: "Document",
  },
  {
    path: "invoice.showPrices",
    description: "No for delivery notes, which list goods without prices.",
    example: "yes or no",
    type: "flag",
    group: "Document",
  },
  {
    path: "invoice.taxInclusive",
    description: "Whether prices include tax.",
    example: "yes or no",
    type: "flag",
    group: "Document",
  },
  {
    path: "meta",
    description: "Every detail that applies (number, dates, PO, terms…), ready to list.",
    example: "list",
    type: "list",
    group: "Document",
  },
  {
    path: "label",
    within: "meta",
    description: "The detail's name.",
    example: "Due date",
    type: "value",
    group: "Document",
  },
  {
    path: "labelArabic",
    within: "meta",
    description: "Its name in Arabic.",
    example: "تاريخ الاستحقاق",
    type: "value",
    group: "Document",
  },
  {
    path: "value",
    within: "meta",
    description: "Its value.",
    example: "6 Nov 2026",
    type: "value",
    group: "Document",
  },
  {
    path: "shipment",
    description:
      "Commercial invoices: Incoterms, origin, weight, packages (label, labelArabic, value).",
    example: "list",
    type: "list",
    group: "Document",
  },

  {
    path: "seller.name",
    description: "Your legal name.",
    example: "Kazomo Trading LLC",
    type: "value",
    group: "Your company",
  },
  {
    path: "seller.nameArabic",
    description: "Your name in Arabic (Company → Brand).",
    example: "كازومو للتجارة",
    type: "value",
    group: "Your company",
  },
  {
    path: "seller.tradeName",
    description: "Your trade name, when it differs.",
    example: "Kazomo",
    type: "value",
    group: "Your company",
  },
  {
    path: "seller.address",
    description: "Your address on one line.",
    example: "Office 12, Business Bay, Dubai",
    type: "value",
    group: "Your company",
  },
  {
    path: "seller.addressLines",
    description:
      "Your address, line by line: {{#seller.addressLines}}{{.}}<br>{{/seller.addressLines}}.",
    example: "list",
    type: "list",
    group: "Your company",
  },
  {
    path: "seller.email",
    description: "Your email.",
    example: "billing@example.com",
    type: "value",
    group: "Your company",
  },
  {
    path: "seller.phone",
    description: "Your phone.",
    example: "+971 4 000 0000",
    type: "value",
    group: "Your company",
  },
  {
    path: "seller.website",
    description: "Your website.",
    example: "example.com",
    type: "value",
    group: "Your company",
  },
  {
    path: "seller.taxNumber",
    description: "Your tax number, when registered.",
    example: "100000000000003",
    type: "value",
    group: "Your company",
  },
  {
    path: "seller.taxNumberLabel",
    description: "What your tax number is called: TRN, GST/HST number…",
    example: "TRN",
    type: "value",
    group: "Your company",
  },
  {
    path: "seller.tradeLicense",
    description: "Your trade licence number.",
    example: "1234567",
    type: "value",
    group: "Your company",
  },
  {
    path: "seller.registrationNote",
    description: '"Not registered for VAT." when that applies.',
    example: "Not registered for VAT.",
    type: "value",
    group: "Your company",
  },

  {
    path: "customer",
    description: "The customer; wrap their details in {{#customer}}…{{/customer}}.",
    example: "yes or no",
    type: "flag",
    group: "Customer",
  },
  {
    path: "customer.name",
    description: "The customer's name.",
    example: "Atlas Interiors",
    type: "value",
    group: "Customer",
  },
  {
    path: "customer.company",
    description: "Their company, when it differs.",
    example: "Atlas Interiors FZ-LLC",
    type: "value",
    group: "Customer",
  },
  {
    path: "customer.address",
    description: "Their address on one line.",
    example: "Villa 4, Jumeirah, Dubai",
    type: "value",
    group: "Customer",
  },
  {
    path: "customer.addressLines",
    description: "Their address, line by line.",
    example: "list",
    type: "list",
    group: "Customer",
  },
  {
    path: "customer.email",
    description: "Their email.",
    example: "accounts@atlas.example",
    type: "value",
    group: "Customer",
  },
  {
    path: "customer.phone",
    description: "Their phone.",
    example: "+971 50 000 0000",
    type: "value",
    group: "Customer",
  },
  {
    path: "customer.contactName",
    description: "A business customer's contact person (empty when none).",
    example: "Layla Haddad",
    type: "value",
    group: "Customer",
  },
  {
    path: "customer.taxNumber",
    description: "Their tax number.",
    example: "100000000000099",
    type: "value",
    group: "Customer",
  },
  {
    path: "shipTo",
    description: "A ship-to address, when there is one (name, address, addressLines).",
    example: "yes or no",
    type: "flag",
    group: "Customer",
  },
  {
    path: "shipTo.name",
    description: "Who it ships to.",
    example: "Atlas warehouse",
    type: "value",
    group: "Customer",
  },
  {
    path: "shipTo.address",
    description: "Where it ships, on one line.",
    example: "Al Quoz 3, Dubai",
    type: "value",
    group: "Customer",
  },
  {
    path: "shipTo.addressLines",
    description: "Where it ships, line by line.",
    example: "list",
    type: "list",
    group: "Customer",
  },

  {
    path: "lines",
    description: "The lines: {{#lines}}…{{/lines}} repeats for each one.",
    example: "list",
    type: "list",
    group: "Lines",
  },
  {
    path: "position",
    within: "lines",
    description: "1, 2, 3… (empty for headings and text).",
    example: "1",
    type: "value",
    group: "Lines",
  },
  {
    path: "description",
    within: "lines",
    description: "What it is.",
    example: "Website design",
    type: "value",
    group: "Lines",
  },
  {
    path: "sku",
    within: "lines",
    description: "The SKU.",
    example: "WD-01",
    type: "value",
    group: "Lines",
  },
  {
    path: "quantity",
    within: "lines",
    description: "How many.",
    example: "2",
    type: "value",
    group: "Lines",
  },
  {
    path: "unit",
    within: "lines",
    description: "The unit: hour, kg, box…",
    example: "hour",
    type: "value",
    group: "Lines",
  },
  {
    path: "unitPrice",
    within: "lines",
    description: "Price of one.",
    example: "1,250.00",
    type: "value",
    group: "Lines",
  },
  {
    path: "discount",
    within: "lines",
    description: "The line's discount.",
    example: "10%",
    type: "value",
    group: "Lines",
  },
  {
    path: "tax",
    within: "lines",
    description: "Tax rates on the line.",
    example: "5%",
    type: "value",
    group: "Lines",
  },
  {
    path: "amount",
    within: "lines",
    description: "The line's amount (or the running subtotal on a subtotal row).",
    example: "2,500.00",
    type: "value",
    group: "Lines",
  },
  {
    path: "hsCode",
    within: "lines",
    description: "HS code, for customs.",
    example: "9403.60",
    type: "value",
    group: "Lines",
  },
  {
    path: "origin",
    within: "lines",
    description: "Country of origin.",
    example: "AE",
    type: "value",
    group: "Lines",
  },
  {
    path: "weight",
    within: "lines",
    description: "Weight.",
    example: "12 kg",
    type: "value",
    group: "Lines",
  },
  {
    path: "isItem",
    within: "lines",
    description: "A priced line (not a heading, text or subtotal).",
    example: "yes or no",
    type: "flag",
    group: "Lines",
  },
  {
    path: "isHeading",
    within: "lines",
    description: "A section heading.",
    example: "yes or no",
    type: "flag",
    group: "Lines",
  },
  {
    path: "isText",
    within: "lines",
    description: "A line of text only.",
    example: "yes or no",
    type: "flag",
    group: "Lines",
  },
  {
    path: "isSubtotal",
    within: "lines",
    description: "A running subtotal.",
    example: "yes or no",
    type: "flag",
    group: "Lines",
  },

  {
    path: "totals.subtotal",
    description: "The lines added up.",
    example: "AED 2,500.00",
    type: "value",
    group: "Totals",
  },
  {
    path: "totals.showSubtotal",
    description: "Whether a subtotal is worth showing.",
    example: "yes or no",
    type: "flag",
    group: "Totals",
  },
  {
    path: "totals.discount",
    description: "The document discount.",
    example: "-AED 250.00",
    type: "value",
    group: "Totals",
  },
  {
    path: "totals.discountLabel",
    description: '"Discount", with the percentage when there is one.',
    example: "Discount (10%)",
    type: "value",
    group: "Totals",
  },
  {
    path: "totals.hasDiscount",
    description: "Whether there's a document discount.",
    example: "yes or no",
    type: "flag",
    group: "Totals",
  },
  {
    path: "totals.shipping",
    description: "Shipping.",
    example: "AED 30.00",
    type: "value",
    group: "Totals",
  },
  {
    path: "totals.hasShipping",
    description: "Whether there's shipping.",
    example: "yes or no",
    type: "flag",
    group: "Totals",
  },
  {
    path: "totals.taxes",
    description: "Each tax rate: {{#totals.taxes}}{{label}} {{amount}}{{/totals.taxes}}.",
    example: "list",
    type: "list",
    group: "Totals",
  },
  {
    path: "label",
    within: "totals.taxes",
    description: "The rate's name.",
    example: "VAT 5%",
    type: "value",
    group: "Totals",
  },
  {
    path: "rate",
    within: "totals.taxes",
    description: "The rate.",
    example: "5%",
    type: "value",
    group: "Totals",
  },
  {
    path: "taxable",
    within: "totals.taxes",
    description: "What it's charged on.",
    example: "AED 2,250.00",
    type: "value",
    group: "Totals",
  },
  {
    path: "amount",
    within: "totals.taxes",
    description: "The tax.",
    example: "AED 112.50",
    type: "value",
    group: "Totals",
  },
  {
    path: "totals.taxTotal",
    description: "All tax.",
    example: "AED 112.50",
    type: "value",
    group: "Totals",
  },
  {
    path: "totals.hasTax",
    description: "Whether there's any tax.",
    example: "yes or no",
    type: "flag",
    group: "Totals",
  },
  {
    path: "totals.total",
    description:
      'The total (with its period on a subscription\'s invoice: "AED 2,362.50 / month").',
    example: "AED 2,362.50",
    type: "value",
    group: "Totals",
  },
  {
    path: "totals.afterwards",
    description:
      'A subscription\'s first invoice with a setup fee: what each later invoice comes to ("AED 2,100.00 / month"); empty otherwise.',
    example: "",
    type: "value",
    group: "Totals",
  },
  {
    path: "totals.per",
    description: 'A subscription\'s period ("month", "2 weeks"); empty on other documents.',
    example: "month",
    type: "value",
    group: "Totals",
  },
  {
    path: "totals.totalLabel",
    description: '"Total", "Total credit" or "Total paid".',
    example: "Total",
    type: "value",
    group: "Totals",
  },
  {
    path: "totals.totalLabelArabic",
    description: "The same in Arabic.",
    example: "الإجمالي",
    type: "value",
    group: "Totals",
  },
  {
    path: "totals.paid",
    description: "Paid so far.",
    example: "-AED 1,000.00",
    type: "value",
    group: "Totals",
  },
  {
    path: "totals.balance",
    description: "Still to pay.",
    example: "AED 1,362.50",
    type: "value",
    group: "Totals",
  },
  {
    path: "totals.hasPayments",
    description: "Whether anything has been paid.",
    example: "yes or no",
    type: "flag",
    group: "Totals",
  },

  {
    path: "payment.instructions",
    description: "How to pay: bank details and so on (Invoicing → Settings).",
    example: "IBAN AE07 0331 2345 6789 0123 456",
    type: "value",
    group: "Payment",
  },
  {
    path: "payment.payNowUrl",
    description: "The Pay now link, when card payments are on.",
    example: "https://app.bookalyze.com/d/…",
    type: "value",
    group: "Payment",
  },
  {
    path: "payment.payNowEnabled",
    description: "Whether card payments are on.",
    example: "yes or no",
    type: "flag",
    group: "Payment",
  },

  {
    path: "brand.accent",
    description: "Your accent colour.",
    example: "#1F2937",
    type: "value",
    group: "Brand",
  },
  {
    path: "brand.onAccent",
    description: "A text colour that reads on the accent.",
    example: "#FFFFFF",
    type: "value",
    group: "Brand",
  },
  {
    path: "brand.logoUrl",
    description: 'Your logo, for <img src="{{brand.logoUrl}}">.',
    example: "data:image/png;base64,…",
    type: "value",
    group: "Brand",
  },
  {
    path: "brand.footer",
    description: "The footer from Company → Brand.",
    example: "Thank you for your business.",
    type: "value",
    group: "Brand",
  },

  {
    path: "invoice.customFields",
    description:
      "The document's custom fields that print, as a list of {{label}} and {{value}} (Settings → Custom fields).",
    example: "list",
    type: "list",
    group: "Custom fields",
  },
  {
    path: "invoice.fields.KEY",
    description:
      "One document custom field by its key, e.g. {{invoice.fields.project_code}}. Keys are shown in Settings.",
    example: "PRJ-118",
    type: "value",
    group: "Custom fields",
  },
  {
    path: "customer.customFields",
    description: "The customer's custom fields that print, as {{label}} and {{value}}.",
    example: "list",
    type: "list",
    group: "Custom fields",
  },
  {
    path: "customer.fields.KEY",
    description: "One customer custom field by its key, e.g. {{customer.fields.account_number}}.",
    example: "ACC-2201",
    type: "value",
    group: "Custom fields",
  },
  {
    path: "customFields",
    description: "Inside {{#lines}}: the line's custom fields, as {{label}} and {{value}}.",
    example: "list",
    type: "list",
    within: "lines",
    group: "Custom fields",
  },
  {
    path: "fields.KEY",
    description: "Inside {{#lines}}: one line custom field by its key, e.g. {{fields.batch}}.",
    example: "B-2026-11",
    type: "value",
    within: "lines",
    group: "Custom fields",
  },
  {
    path: "hasSchedule",
    description: "Whether the invoice is split into a deposit and milestones.",
    example: "yes or no",
    type: "flag",
    group: "Payment",
  },
  {
    path: "schedule",
    description:
      "Each payment of the schedule: {{label}}, {{dueDate}}, {{amount}}, {{paid}}, {{balance}}, {{#if isPaid}}, {{#if isOverdue}}.",
    example: "list",
    type: "list",
    group: "Payment",
  },

  {
    path: "labelsArabic",
    description: "Every label below in Arabic, for bilingual templates: {{labelsArabic.billTo}}.",
    example: "فاتورة إلى",
    type: "value",
    group: "Labels",
  },
  ...(Object.keys(DOCUMENT_LABELS) as LabelKey[]).map(label),
];

/** A starting point for "Start from Classic HTML": every common placeholder, plainly styled. */
export const STARTER_HTML_TEMPLATE = {
  html: `<header class="top">
  <div>
    {{#if brand.logoUrl}}<img class="logo" src="{{brand.logoUrl}}" alt="">{{/if}}
    <div class="company">{{seller.name}}</div>
    {{#seller.addressLines}}<div class="muted">{{.}}</div>{{/seller.addressLines}}
    {{#if seller.taxNumber}}<div class="muted">{{seller.taxNumberLabel}} {{seller.taxNumber}}</div>{{/if}}
  </div>
  <div class="title">
    <h1>{{invoice.title}}</h1>
    <div class="number">{{invoice.number}}</div>
  </div>
</header>

<section class="parties">
  <div>
    <div class="eyebrow">{{labels.billTo}}</div>
    {{#customer}}
      <div class="strong">{{name}}</div>
      {{#if contactName}}<div class="muted">{{labels.attention}} {{contactName}}</div>{{/if}}
      {{#addressLines}}<div class="muted">{{.}}</div>{{/addressLines}}
      {{#if taxNumber}}<div class="muted">{{labels.taxNumber}} {{taxNumber}}</div>{{/if}}
    {{/customer}}
  </div>
  <div class="meta">
    {{#meta}}<div class="row"><span class="muted">{{label}}</span><span class="strong">{{value}}</span></div>{{/meta}}
  </div>
</section>

<table class="lines">
  <thead>
    <tr>
      <th>{{labels.description}}</th>
      <th class="num">{{labels.quantity}}</th>
      {{#if invoice.showPrices}}<th class="num">{{labels.price}}</th><th class="num">{{labels.amount}}</th>{{/if}}
    </tr>
  </thead>
  <tbody>
    {{#lines}}
      {{#if isItem}}
        <tr>
          <td>{{description}}{{#if sku}}<div class="muted">{{labels.sku}} {{sku}}</div>{{/if}}</td>
          <td class="num">{{quantity}}</td>
          {{#if invoice.showPrices}}<td class="num">{{unitPrice}}</td><td class="num">{{amount}}</td>{{/if}}
        </tr>
      {{/if}}
      {{#if isHeading}}<tr><td colspan="4" class="strong">{{description}}</td></tr>{{/if}}
      {{#if isText}}<tr><td colspan="4" class="muted">{{description}}</td></tr>{{/if}}
    {{/lines}}
  </tbody>
</table>

{{#if invoice.showPrices}}
<section class="totals">
  {{#if totals.showSubtotal}}<div class="row"><span>{{labels.subtotal}}</span><span>{{totals.subtotal}}</span></div>{{/if}}
  {{#if totals.hasDiscount}}<div class="row"><span>{{totals.discountLabel}}</span><span>{{totals.discount}}</span></div>{{/if}}
  {{#if totals.hasShipping}}<div class="row"><span>{{labels.shipping}}</span><span>{{totals.shipping}}</span></div>{{/if}}
  {{#totals.taxes}}<div class="row"><span>{{label}}</span><span>{{amount}}</span></div>{{/totals.taxes}}
  <div class="row total"><span>{{totals.totalLabel}}</span><span>{{totals.total}}</span></div>
  {{#if totals.afterwards}}<div class="row"><span>Then</span><span>{{totals.afterwards}}</span></div>{{/if}}
  {{#if totals.hasPayments}}<div class="row"><span>{{labels.balanceDue}}</span><span>{{totals.balance}}</span></div>{{/if}}
</section>
{{/if}}

{{#if invoice.notes}}<section class="notes"><div class="eyebrow">{{labels.notes}}</div><div class="pre">{{invoice.notes}}</div></section>{{/if}}
{{#if payment.instructions}}<section class="notes"><div class="eyebrow">{{labels.howToPay}}</div><div class="pre">{{payment.instructions}}</div></section>{{/if}}
{{#if brand.footer}}<footer class="pre muted">{{brand.footer}}</footer>{{/if}}
`,
  css: `.top { display: flex; justify-content: space-between; gap: 24pt; }
.logo { height: 40pt; margin-bottom: 8pt; }
.company { font-size: 13pt; font-weight: 600; }
.title { text-align: right; }
.title h1 { margin: 0; font-size: 26pt; color: {{brand.accent}}; }
.number { font-weight: 600; margin-top: 4pt; }
.muted { color: #6B7280; }
.strong { font-weight: 600; }
.eyebrow { font-size: 7.5pt; font-weight: 600; text-transform: uppercase; letter-spacing: .08em; color: #6B7280; margin-bottom: 4pt; }
.parties { display: flex; justify-content: space-between; gap: 24pt; margin-top: 24pt; }
.meta .row { display: flex; justify-content: space-between; gap: 16pt; }
table.lines { width: 100%; border-collapse: collapse; margin-top: 24pt; }
table.lines th { text-align: left; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .06em; color: #6B7280; border-bottom: 1.5pt solid #111827; padding: 6pt; }
table.lines td { padding: 8pt 6pt; border-bottom: .75pt solid #E5E7EB; vertical-align: top; }
.num { text-align: right; white-space: nowrap; }
.totals { margin-left: auto; width: 45%; margin-top: 14pt; }
.totals .row { display: flex; justify-content: space-between; padding: 3pt 6pt; }
.totals .total { font-size: 12pt; font-weight: 700; border-top: 1.5pt solid #111827; margin-top: 4pt; padding-top: 6pt; }
.notes { margin-top: 20pt; }
.pre { white-space: pre-line; }
footer { margin-top: 24pt; border-top: .75pt solid #E5E7EB; padding-top: 8pt; font-size: 8.5pt; }
`,
} as const;

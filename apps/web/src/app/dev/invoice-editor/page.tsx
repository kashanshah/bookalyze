import {
  addDaysToDate,
  BUILTIN_TEMPLATE_INFO,
  BUILTIN_TEMPLATE_NAMES,
  type CustomFieldDef,
  dueDateFor,
  INVOICE_DOCUMENT_KINDS,
  type InvoiceDocumentKind,
  sampleRenderInput,
} from "@bookalyze/core";
import { notFound } from "next/navigation";
import { DocumentEditor } from "@/app/o/[slug]/invoicing/_components/editor";
import {
  type EditorData,
  type EditorLine,
  REPEAT_OFF,
} from "@/app/o/[slug]/invoicing/_components/editor-types";
import { referenceOptions } from "@/lib/reference-options";

export const metadata = { title: "Invoice editor" };

const line = (patch: Partial<EditorLine> & { key: string }): EditorLine => ({
  type: "service",
  itemId: "",
  description: "",
  quantity: "1",
  unit: "",
  unitPrice: "",
  discount: null,
  taxRateIds: [],
  accountId: "",
  sku: "",
  hsCode: "",
  origin: "",
  weight: "",
  customFields: {},
  na: [],
  firstOnly: false,
  ...patch,
});

/**
 * Development-only: the document editor with made-up data and no database, to check its layout
 * (phone width, dark mode). Saving and issuing need a real company and fail here. Synthetic data.
 */
export default async function InvoiceEditorDevPage({
  searchParams,
}: {
  searchParams: Promise<{
    kind?: string;
    empty?: string;
    pro?: string;
    stripe?: string;
    repeat?: string;
  }>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_DEV_LOG !== "true") notFound();
  const query = await searchParams;
  const kind: InvoiceDocumentKind = (INVOICE_DOCUMENT_KINDS as readonly string[]).includes(
    query.kind ?? "",
  )
    ? (query.kind as InvoiceDocumentKind)
    : "invoice";
  const pro = Boolean(query.pro);
  const sample = sampleRenderInput({ kind, currency: "CAD", countryCode: "CA" });
  // `?pro=1`: Invoicing Pro on, with custom fields and a deposit schedule filled in.
  const defs: CustomFieldDef[] = pro
    ? [
        {
          key: "project_code",
          label: "Project code",
          type: "text",
          on: "document",
          options: [],
          showOnPdf: true,
        },
        {
          key: "site",
          label: "Site",
          type: "select",
          on: "document",
          options: ["Toronto studio", "Ottawa office"],
          showOnPdf: true,
        },
        { key: "phase", label: "Phase", type: "text", on: "line", options: [], showOnPdf: true },
        {
          key: "bank_details",
          label: "Bank details",
          type: "textarea",
          on: "document",
          options: [],
          showOnPdf: true,
        },
      ]
    : [];
  const today = "2026-11-29";
  const hst = { id: "00000000-0000-4000-8000-000000000013", name: "HST", rate: "13" };
  const data: EditorData = {
    baseCurrency: "CAD",
    locale: "en-CA",
    today,
    documentId: null,
    defaultTerms: "net_30",
    numberPreview: kind === "quote" ? "QUO-0007" : "INV-0042",
    initial: {
      kind,
      contactId: query.empty ? "" : "00000000-0000-4000-8000-000000000001",
      currency: "CAD",
      fxRate: "",
      issueDate: today,
      terms: "net_30",
      dueDate: dueDateFor(today, "net_30"),
      expiryDate: kind === "quote" ? addDaysToDate(today, 30) : "",
      taxMode: "exclusive",
      title: "",
      reference: "",
      poNumber: "",
      notes: "Thanks for your business.",
      footer: "",
      discount: null,
      shipping: "",
      shippingTaxRateIds: [],
      shipTo: null,
      exportDetails: null,
      template: "",
      customFields: pro
        ? {
            project_code: "PRJ-118",
            site: "Toronto studio",
            bank_details: "Column National Association\nAccount 1234567\nRouting 121145349",
          }
        : {},
      schedule: pro
        ? [
            { label: "Deposit", kind: "percent", value: "30", dueDate: today },
            {
              label: "Balance",
              kind: "percent",
              value: "70",
              dueDate: dueDateFor(today, "net_30"),
            },
          ]
        : [],
      lines: query.empty
        ? []
        : [
            line({
              key: "a",
              description: "Brand identity: logo, colours and type",
              unitPrice: "4500",
              taxRateIds: [hst.id],
              customFields: pro ? { phase: "Discovery" } : {},
            }),
            line({
              key: "b",
              type: "hours",
              description: "Website design\nHome, product and checkout pages",
              quantity: "24",
              unit: "hour",
              unitPrice: "180",
              discount: { kind: "percent", value: "10" },
              taxRateIds: [hst.id],
            }),
            line({
              key: "n",
              description: "Project management (included)",
              na: ["quantity", "unitPrice", "tax"],
            }),
            line({
              key: "c",
              type: "item",
              description: "Oak side table, natural finish",
              quantity: "2",
              unitPrice: "1250",
              taxRateIds: [hst.id],
            }),
          ],
      paidIntoAccountId: "",
      paidMethod: "card",
      earlyDiscount: pro
        ? { mode: "custom", percent: "2", days: "10" }
        : { mode: "default", percent: "", days: "" },
      payNow: true,
      // `?repeat=subscription` opens the editor with a yearly subscription set up.
      repeat:
        query.repeat === "subscription"
          ? { ...REPEAT_OFF, on: true, collection: "subscription", frequency: "year" }
          : REPEAT_OFF,
    },
    customers: [
      {
        id: "00000000-0000-4000-8000-000000000001",
        name: "Northwind Traders",
        email: "billing@northwind.example",
        phone: null,
        address: "100 King St W\nToronto, ON M5X 1A9",
        taxNumber: null,
        contactName: "Jordan Lee",
      },
      {
        id: "00000000-0000-4000-8000-000000000002",
        name: "Maple Leaf Studio",
        email: null,
        phone: null,
        address: null,
        taxNumber: null,
        contactName: null,
      },
    ],
    vendors: [{ id: "00000000-0000-4000-8000-000000000003", name: "Office Depot" }],
    items: [
      {
        id: "00000000-0000-4000-8000-000000000010",
        name: "Bookkeeping, monthly",
        description: "Reconciliation and reports",
        kind: "service",
        sku: "BK-M",
        unit: "month",
        unitPrice: "400",
        currency: null,
        taxRateIds: [hst.id],
        incomeAccountId: null,
      },
    ],
    taxRates: [hst],
    presets: [],
    presetLimit: 3,
    presetCount: 0,
    incomeAccounts: [
      { id: "00000000-0000-4000-8000-000000000020", name: "Sales", code: "4000", currency: null },
    ],
    moneyAccounts: [
      {
        id: "00000000-0000-4000-8000-000000000030",
        name: "RBC Chequing",
        code: "1010",
        currency: "CAD",
      },
    ],
    currencies: referenceOptions().currencies,
    templates: BUILTIN_TEMPLATE_NAMES.map((name) => ({
      value: name,
      label: BUILTIN_TEMPLATE_INFO[name].label,
      description: BUILTIN_TEMPLATE_INFO[name].description,
      custom: false,
    })),
    defaultTemplate: "",
    customTemplatesAllowed: pro,
    customFieldDefs: defs,
    schedulesAllowed: pro,
    earlyDiscountAllowed: pro,
    earlyDiscountDefault: pro ? { percent: "2", days: 10 } : null,
    payNowReady: query.stripe !== "0",
    assetPrefixes: [],
    preview: {
      seller: sample.seller,
      brand: sample.brand,
      settings: { ...sample.settings, customFieldDefs: defs, today },
      templates: [],
    },
    missingAddress: false,
  };
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <DocumentEditor slug="dev" data={data} />
    </div>
  );
}

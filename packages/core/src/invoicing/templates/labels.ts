/**
 * Every word a template prints, in English and Arabic. Invoicing Pro can rename or translate the
 * English ones (`invoicing_settings.labels`, keyed by the English text: { "Bill to": "Facturer à" });
 * bilingual templates print the Arabic beside them.
 */

export const DOCUMENT_LABELS = {
  billTo: { en: "Bill to", ar: "فاتورة إلى" },
  shipTo: { en: "Ship to", ar: "الشحن إلى" },
  from: { en: "From", ar: "من" },
  number: { en: "Number", ar: "الرقم" },
  issueDate: { en: "Date", ar: "التاريخ" },
  dueDate: { en: "Due date", ar: "تاريخ الاستحقاق" },
  expiryDate: { en: "Valid until", ar: "صالح حتى" },
  terms: { en: "Terms", ar: "شروط الدفع" },
  poNumber: { en: "PO number", ar: "رقم أمر الشراء" },
  reference: { en: "Reference", ar: "المرجع" },
  orderNumber: { en: "Order", ar: "رقم الطلب" },
  marketplace: { en: "Marketplace", ar: "المتجر" },
  purchasedOn: { en: "Purchased", ar: "تاريخ الشراء" },
  relatedDocument: { en: "For", ar: "بخصوص" },
  position: { en: "#", ar: "#" },
  description: { en: "Description", ar: "الوصف" },
  quantity: { en: "Qty", ar: "الكمية" },
  unit: { en: "Unit", ar: "الوحدة" },
  price: { en: "Price", ar: "السعر" },
  discount: { en: "Discount", ar: "الخصم" },
  tax: { en: "Tax", ar: "الضريبة" },
  amount: { en: "Amount", ar: "المبلغ" },
  hsCode: { en: "HS code", ar: "رمز النظام المنسق" },
  origin: { en: "Origin", ar: "المنشأ" },
  weight: { en: "Weight", ar: "الوزن" },
  sku: { en: "SKU", ar: "رمز المنتج" },
  subtotal: { en: "Subtotal", ar: "المجموع الفرعي" },
  shipping: { en: "Shipping", ar: "الشحن" },
  total: { en: "Total", ar: "الإجمالي" },
  totalCredit: { en: "Total credit", ar: "إجمالي الإشعار" },
  totalPaid: { en: "Total paid", ar: "إجمالي المدفوع" },
  paid: { en: "Paid", ar: "المدفوع" },
  balanceDue: { en: "Balance due", ar: "الرصيد المستحق" },
  includesTax: { en: "Includes", ar: "يشمل" },
  pricesIncludeTax: { en: "Prices include tax.", ar: "الأسعار تشمل الضريبة." },
  taxNumber: { en: "Tax number", ar: "الرقم الضريبي" },
  attention: { en: "Attn:", ar: "عناية:" },
  tradeLicense: { en: "Trade licence", ar: "الرخصة التجارية" },
  notes: { en: "Notes", ar: "ملاحظات" },
  howToPay: { en: "How to pay", ar: "طريقة الدفع" },
  payNow: { en: "Pay now", ar: "ادفع الآن" },
  payOnline: { en: "Pay online", ar: "ادفع عبر الإنترنت" },
  incoterms: { en: "Incoterms", ar: "شروط التسليم" },
  countryOfOrigin: { en: "Country of origin", ar: "بلد المنشأ" },
  exportDetails: { en: "Shipment", ar: "تفاصيل الشحنة" },
  draft: { en: "Draft", ar: "مسودة" },
  notApplicable: { en: "N/A", ar: "لا ينطبق" },
  void: { en: "Void", ar: "ملغاة" },
  paidStamp: { en: "Paid", ar: "مدفوعة" },
  paymentSchedule: { en: "Payment schedule", ar: "جدول الدفعات" },
  payBy: { en: "Pay by", ar: "ادفع قبل" },
  andSave: { en: "and save", ar: "ووفّر" },
  milestone: { en: "Payment", ar: "الدفعة" },
  partlyPaid: { en: "Partly paid", ar: "مدفوعة جزئياً" },
  overdue: { en: "Overdue", ar: "متأخرة" },
  page: { en: "Page", ar: "صفحة" },
  of: { en: "of", ar: "من" },
  madeWith: { en: "Made with Bookalyze", ar: "صُنع باستخدام Bookalyze" },
  noCustomer: { en: "No customer yet", ar: "لا يوجد عميل" },
} as const;

export type LabelKey = keyof typeof DOCUMENT_LABELS;

export type ResolvedLabels = Record<LabelKey, string>;

/** Longest a renamed label may be. */
export const LABEL_MAX_LENGTH = 80;
/** Most renamed labels a company (or a customer) keeps. */
export const LABEL_MAX_OVERRIDES = 200;

/**
 * Renamed labels are keyed by the English text ("Bill to"), or by `<kind>:<English>` for one
 * kind of document only ("quote:Total" → "Estimated total"). A kind's title is a label too:
 * "Invoice", "Tax invoice", "Quote"… (so "invoice:Invoice" → "Tax Invoice").
 */
export type LabelOverrides = Record<string, string>;

/** The override for one English label, for a kind: the kind's own, else the company-wide one. */
export function labelOverride(
  overrides: LabelOverrides | null | undefined,
  english: string,
  kind?: string | null,
): string | null {
  if (!overrides) return null;
  const pick = (v: unknown) =>
    typeof v === "string" && v.trim() ? v.trim().slice(0, LABEL_MAX_LENGTH) : null;
  return (kind ? pick(overrides[`${kind}:${english}`]) : null) ?? pick(overrides[english]);
}

/** The English labels with the company's renamed ones applied (for one kind, when given). */
export function resolveLabels(
  overrides?: LabelOverrides | null,
  kind?: string | null,
): ResolvedLabels {
  const out = {} as ResolvedLabels;
  for (const key of Object.keys(DOCUMENT_LABELS) as LabelKey[]) {
    const english = DOCUMENT_LABELS[key].en;
    out[key] = labelOverride(overrides, english, kind) ?? english;
  }
  return out;
}

/**
 * Cleans a map of renamed labels from a form, the database or an API call: string values only,
 * trimmed, blanks (and values equal to their key) dropped, at most 200.
 */
export function parseLabelOverrides(raw: unknown): LabelOverrides {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const out: LabelOverrides = {};
  let count = 0;
  for (const [key, value] of Object.entries(raw)) {
    if (count >= LABEL_MAX_OVERRIDES) break;
    const k = key.trim().slice(0, 120);
    if (!k || typeof value !== "string") continue;
    const v = value.trim().slice(0, LABEL_MAX_LENGTH);
    const english = k.includes(":") ? k.slice(k.indexOf(":") + 1) : k;
    if (!v || v === english) continue;
    out[k] = v;
    count++;
  }
  return out;
}

/** A customer's renamed labels over the company's (a customer's language wins). */
export function mergeLabelOverrides(
  company: LabelOverrides | null | undefined,
  customer: LabelOverrides | null | undefined,
): LabelOverrides {
  return { ...(company ?? {}), ...(customer ?? {}) };
}

/** Every English label a template prints, for the labels editor (titles first). */
export function printedLabelTexts(): string[] {
  return [...new Set(Object.values(DOCUMENT_LABELS).map((l) => l.en))];
}

export function arabicLabels(): ResolvedLabels {
  const out = {} as ResolvedLabels;
  for (const key of Object.keys(DOCUMENT_LABELS) as LabelKey[]) {
    out[key] = DOCUMENT_LABELS[key].ar;
  }
  return out;
}

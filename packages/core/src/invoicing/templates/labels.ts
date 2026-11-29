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
  tradeLicense: { en: "Trade licence", ar: "الرخصة التجارية" },
  notes: { en: "Notes", ar: "ملاحظات" },
  howToPay: { en: "How to pay", ar: "طريقة الدفع" },
  payNow: { en: "Pay now", ar: "ادفع الآن" },
  payOnline: { en: "Pay online", ar: "ادفع عبر الإنترنت" },
  incoterms: { en: "Incoterms", ar: "شروط التسليم" },
  countryOfOrigin: { en: "Country of origin", ar: "بلد المنشأ" },
  exportDetails: { en: "Shipment", ar: "تفاصيل الشحنة" },
  draft: { en: "Draft", ar: "مسودة" },
  void: { en: "Void", ar: "ملغاة" },
  paidStamp: { en: "Paid", ar: "مدفوعة" },
  page: { en: "Page", ar: "صفحة" },
  of: { en: "of", ar: "من" },
  madeWith: { en: "Made with Bookalyze", ar: "صُنع باستخدام Bookalyze" },
  noCustomer: { en: "No customer yet", ar: "لا يوجد عميل" },
} as const;

export type LabelKey = keyof typeof DOCUMENT_LABELS;

export type ResolvedLabels = Record<LabelKey, string>;

/** The English labels with the company's renamed ones applied. */
export function resolveLabels(overrides?: Record<string, string> | null): ResolvedLabels {
  const out = {} as ResolvedLabels;
  for (const key of Object.keys(DOCUMENT_LABELS) as LabelKey[]) {
    const english = DOCUMENT_LABELS[key].en;
    const custom = overrides?.[english];
    out[key] = typeof custom === "string" && custom.trim() ? custom.trim().slice(0, 80) : english;
  }
  return out;
}

export function arabicLabels(): ResolvedLabels {
  const out = {} as ResolvedLabels;
  for (const key of Object.keys(DOCUMENT_LABELS) as LabelKey[]) {
    out[key] = DOCUMENT_LABELS[key].ar;
  }
  return out;
}

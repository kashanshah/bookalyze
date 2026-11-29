import { formatMoney, INVOICE_DOCUMENT_KIND_INFO, type InvoiceDocumentKind } from "@bookalyze/core";

/** What happened to a document, in a few words ("Issued", "Payment of $120.00 recorded"). */
export function eventLabel(
  event: { type: string; data: Record<string, unknown> },
  doc: { kind: string; currency: string },
  locale?: string,
): string {
  const kind = INVOICE_DOCUMENT_KIND_INFO[doc.kind as InvoiceDocumentKind]?.label ?? "Document";
  const money = (value: unknown) =>
    typeof value === "string" ? formatMoney(value, doc.currency, locale) : "";
  const d = event.data;
  switch (event.type) {
    case "created":
      return d.source === "converted"
        ? `${kind} created from another document`
        : d.source === "api"
          ? `${kind} created by an assistant`
          : `${kind} created as a draft`;
    case "issued":
      return d.source === "marketplace_order" ? `${kind} issued for the order` : `${kind} issued`;
    case "edited":
      return d.source === "marketplace_order" ? "Buyer details corrected" : "Edited";
    case "sent":
      return d.how === "manual"
        ? "Marked as sent"
        : d.how === "amazon"
          ? "Sent to the buyer through Amazon"
          : "Sent to the customer";
    case "viewed":
      return "Opened by the customer";
    case "paid":
      return d.amount ? `Payment of ${money(d.amount)} recorded, now paid in full` : "Paid in full";
    case "payment":
      return d.amount ? `Payment of ${money(d.amount)} recorded` : "Payment recorded";
    case "payment_removed":
      return d.amount ? `Payment of ${money(d.amount)} removed` : "Payment removed";
    case "credited":
      return d.amount
        ? `${money(d.amount)} credited${typeof d.creditNote === "string" ? ` by ${d.creditNote}` : ""}`
        : "Credit applied";
    case "credit_removed":
      return "Credit removed";
    case "converted":
      return `Turned into a ${
        INVOICE_DOCUMENT_KIND_INFO[d.to as InvoiceDocumentKind]?.label.toLowerCase() ?? "document"
      }`;
    case "accepted":
      return "Accepted by the customer";
    case "declined":
      return "Declined by the customer";
    case "voided":
      return typeof d.reason === "string" && d.reason ? `Voided: ${d.reason}` : "Voided";
    case "reminded":
      return "Reminder sent";
    default:
      return event.type.replaceAll("_", " ");
  }
}

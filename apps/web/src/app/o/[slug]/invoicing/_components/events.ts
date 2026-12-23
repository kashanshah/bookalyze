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
          : d.source === "recurring"
            ? `${kind} made by a recurring schedule`
            : d.source === "late_fee"
              ? "Late fee added as a debit note"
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
    case "emailed": {
      const to = Array.isArray(d.to) ? d.to.filter((x) => typeof x === "string") : [];
      return to.length ? `Emailed to ${to.join(", ")}` : "Emailed to the customer";
    }
    case "viewed":
      return d.first === false ? "Opened again by the customer" : "Opened by the customer";
    case "paid":
      return d.amount
        ? `Payment of ${money(d.amount)} recorded${paidHow(d, money)}, now paid in full`
        : "Paid in full";
    case "payment":
      return d.amount
        ? `Payment of ${money(d.amount)} recorded${paidHow(d, money)}`
        : "Payment recorded";
    case "refunded":
      return d.amount ? `Refund of ${money(d.amount)} paid back` : "Refund paid back";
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
      return typeof d.name === "string" && d.name
        ? `Accepted online by ${d.name}${typeof d.comment === "string" && d.comment ? `: “${d.comment}”` : ""}`
        : "Accepted by the customer";
    case "declined":
      return typeof d.name === "string" && d.name
        ? `Declined online by ${d.name}${typeof d.comment === "string" && d.comment ? `: “${d.comment}”` : ""}`
        : "Declined by the customer";
    case "archived":
      return d.all ? "Archived with the other void documents" : "Archived";
    case "unarchived":
      return "Restored to the lists";
    case "voided":
      return typeof d.reason === "string" && d.reason ? `Voided: ${d.reason}` : "Voided";
    case "reminded": {
      const day = typeof d.day === "number" ? d.day : null;
      if (d.manual) {
        const to = Array.isArray(d.to) && d.to.length ? ` to ${d.to.join(", ")}` : "";
        if (day === null || day <= 0) return `Reminder sent${to}`;
        return `Reminder sent${to}, ${day} ${day === 1 ? "day" : "days"} late`;
      }
      if (day === null) return "Reminder sent";
      if (day < 0)
        return `Reminder sent, ${-day} ${day === -1 ? "day" : "days"} before the due date`;
      if (day === 0) return "Reminder sent on the due date";
      return `Reminder sent, ${day} ${day === 1 ? "day" : "days"} late`;
    }
    case "late_fee":
      return d.amount
        ? `Late fee of ${money(d.amount)} added${typeof d.debitNote === "string" ? ` (${d.debitNote})` : ""}`
        : "Late fee added";
    case "recurring_held":
      return typeof d.reason === "string" && d.reason
        ? `Made by a recurring schedule but kept as a draft: ${d.reason}`
        : "Made by a recurring schedule but kept as a draft";
    case "subscribed":
      return typeof d.card === "string" && d.card
        ? `Customer subscribed, paying with ${d.card}`
        : "Customer subscribed";
    case "subscription_charged":
      return typeof d.card === "string" && d.card
        ? `Subscription payment taken from ${d.card}`
        : "Subscription payment taken";
    case "subscription_charge_failed":
      return typeof d.reason === "string" && d.reason
        ? `Subscription payment didn't go through: ${d.reason}`
        : "Subscription payment didn't go through";
    case "subscription_first":
      return typeof d.name === "string" && d.name
        ? `Made the first invoice of the subscription ${d.name}`
        : "Made the first invoice of a subscription";
    case "subscription_cancelled":
      return d.by === "customer"
        ? "Subscription cancelled by the customer"
        : "Subscription cancelled";
    default:
      return event.type.replaceAll("_", " ");
  }
}

/** " from bank deposit JE-0042, with an early-payment discount of $46.00". */
function paidHow(d: Record<string, unknown>, money: (value: unknown) => string): string {
  const parts: string[] = [];
  if (typeof d.deposit === "string") parts.push(` from bank deposit ${d.deposit}`);
  if (typeof d.earlyDiscount === "string") {
    parts.push(` with an early-payment discount of ${money(d.earlyDiscount)}`);
  }
  return parts.join(",");
}

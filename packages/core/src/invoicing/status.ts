import { documentKindInfo, type InvoiceDocumentKind } from "./kinds";

/**
 * A document's stored status. "Overdue" is never stored: it is shown when a payable document is
 * still open after its due date (`displayStatus`).
 */
export const DOCUMENT_STATUSES = [
  "draft",
  "issued",
  "sent",
  "viewed",
  "partly_paid",
  "paid",
  "accepted",
  "declined",
  "expired",
  "converted",
  "void",
] as const;

export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export type DisplayStatus = DocumentStatus | "overdue";

export const DOCUMENT_STATUS_LABELS: Record<DisplayStatus, string> = {
  draft: "Draft",
  issued: "Issued",
  sent: "Sent",
  viewed: "Viewed",
  partly_paid: "Partly paid",
  paid: "Paid",
  accepted: "Accepted",
  declined: "Declined",
  expired: "Expired",
  converted: "Converted",
  void: "Void",
  overdue: "Overdue",
};

export function isDocumentStatus(value: string): value is DocumentStatus {
  return (DOCUMENT_STATUSES as readonly string[]).includes(value);
}

/** Statuses in which a document is out with the customer and not finished. */
const OPEN: readonly DocumentStatus[] = ["issued", "sent", "viewed", "partly_paid"];

export function isOpen(status: DocumentStatus): boolean {
  return OPEN.includes(status);
}

/** Whether the document can still be edited freely (only drafts; issued ones are corrected). */
export function isEditable(status: DocumentStatus): boolean {
  return status === "draft";
}

/**
 * The status to show: "overdue" for a payable, open document past its due date, "expired" for an
 * open quote past its expiry date.
 */
export function displayStatus(
  doc: {
    kind: InvoiceDocumentKind;
    status: DocumentStatus;
    dueDate: string | null;
    expiryDate?: string | null;
  },
  today: string,
): DisplayStatus {
  const info = documentKindInfo(doc.kind);
  if (info.payable && isOpen(doc.status) && doc.dueDate && doc.dueDate < today) return "overdue";
  if (info.hasExpiry && isOpen(doc.status) && doc.expiryDate && doc.expiryDate < today) {
    return "expired";
  }
  return doc.status;
}

/** Days past due (0 when not overdue). */
export function daysOverdue(dueDate: string | null, today: string): number {
  if (!dueDate || dueDate >= today) return 0;
  const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

export type DocumentAction =
  | "edit"
  | "issue"
  | "send"
  | "record_payment"
  | "void"
  | "accept"
  | "decline"
  | "convert"
  | "delete";

/** What can be done with a document in its current state. */
export function allowedActions(
  kind: InvoiceDocumentKind,
  status: DocumentStatus,
): DocumentAction[] {
  const info = documentKindInfo(kind);
  const actions: DocumentAction[] = [];
  if (status === "draft") actions.push("edit", "issue", "delete");
  if (status !== "draft" && status !== "void") actions.push("send");
  if (info.payable && isOpen(status)) actions.push("record_payment");
  if (kind === "quote" && isOpen(status)) actions.push("accept", "decline");
  if (info.convertsTo.length > 0 && status !== "draft" && status !== "void") {
    actions.push("convert");
  }
  if (status !== "draft" && status !== "void" && status !== "converted") actions.push("void");
  return actions;
}

/**
 * The status after the amount paid changes: paid in full, partly paid, or back to the status it
 * had before any payment (sent or viewed when it was, else issued).
 */
export function statusAfterPayment(
  current: DocumentStatus,
  total: bigint,
  paid: bigint,
  wasViewed: boolean,
  wasSent: boolean,
): DocumentStatus {
  if (current === "void" || current === "draft") return current;
  if (paid >= total && total > 0n) return "paid";
  if (paid > 0n) return "partly_paid";
  if (wasViewed) return "viewed";
  if (wasSent) return "sent";
  return "issued";
}

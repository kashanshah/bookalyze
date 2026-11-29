import {
  type DisplayStatus,
  DOCUMENT_STATUS_LABELS,
  type DocumentStatus,
  displayStatus,
  type InvoiceDocumentKind,
  isMarketplaceSource,
  paidOnLabel,
} from "@bookalyze/core";
import { Badge } from "@/components/ui/badge";

type Variant =
  | "default"
  | "secondary"
  | "outline"
  | "success"
  | "warning"
  | "primary"
  | "destructive";

/** Colour is for what needs attention: overdue in red, part-paid in amber, paid in green. */
const VARIANTS: Record<DisplayStatus, Variant> = {
  draft: "outline",
  issued: "secondary",
  sent: "primary",
  viewed: "primary",
  partly_paid: "warning",
  paid: "success",
  accepted: "success",
  declined: "secondary",
  expired: "warning",
  converted: "secondary",
  void: "outline",
  overdue: "destructive",
};

/** A document's status as people read it: "Overdue" and "Expired" are worked out from today. */
export function DocumentStatusBadge({
  doc,
  today,
  className,
}: {
  doc: {
    kind: string;
    status: string;
    dueDate: string | null;
    expiryDate?: string | null;
    /** A marketplace order's invoice: where it was paid ("Amazon.ae"). */
    marketplace?: string | null;
    source?: string | null;
  };
  today: string;
  className?: string;
}) {
  const status = displayStatus(
    {
      kind: doc.kind as InvoiceDocumentKind,
      status: doc.status as DocumentStatus,
      dueDate: doc.dueDate,
      expiryDate: doc.expiryDate ?? null,
    },
    today,
  );
  return (
    <Badge
      variant={VARIANTS[status]}
      className={
        status === "void" ? `text-muted-foreground line-through ${className ?? ""}` : className
      }
    >
      {status === "paid" && isMarketplaceSource(doc.source)
        ? paidOnLabel(doc.marketplace)
        : DOCUMENT_STATUS_LABELS[status]}
    </Badge>
  );
}

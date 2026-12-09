"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Amount } from "@/components/accounting/amount";
import { Button } from "@/components/ui/button";
import { removeInvoicePaymentAction } from "../actions";

const METHOD_LABELS: Record<string, string> = {
  bank_transfer: "Bank transfer",
  card: "Card",
  cash: "Cash",
  cheque: "Cheque",
  stripe: "Card (online)",
  credit: "Credit note",
  discount: "Early-payment discount",
  bank_fee: "Bank fees",
  other: "Other",
};

/** What a row is, in a few words. */
function rowLabel(p: { method: string; isRefund: boolean; fromDeposit: boolean }): string {
  const how = METHOD_LABELS[p.method] ?? p.method;
  if (p.isRefund) return `Refund · ${how}`;
  if (p.fromDeposit) return "Bank deposit";
  return how;
}

/** Payments and credits on a document, each removable while the document is open. */
export function PaymentList({
  slug,
  documentId,
  currency,
  locale,
  canRemove,
  payments,
}: {
  slug: string;
  documentId: string;
  currency: string;
  locale: string;
  canRemove: boolean;
  payments: {
    id: string;
    amount: string;
    paidOn: string;
    paidOnLabel: string;
    method: string;
    reference: string | null;
    fromCredit: boolean;
    /** Money paid back (a negative amount). */
    isRefund?: boolean;
    /** A bank deposit recorded against the document (removing it puts the deposit back). */
    fromDeposit?: boolean;
  }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <ul className="divide-y rounded-xl border">
      {payments.map((p) => (
        <li key={p.id} className="flex items-start justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm">
              {rowLabel({
                method: p.method,
                isRefund: Boolean(p.isRefund),
                fromDeposit: Boolean(p.fromDeposit),
              })}
            </p>
            <p className="break-words text-muted-foreground text-xs">
              {p.paidOnLabel}
              {p.reference ? ` · ${p.reference}` : ""}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Amount value={p.amount} currency={currency} locale={locale} className="text-sm" />
            {canRemove && !p.fromCredit && p.method !== "discount" ? (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Remove this payment"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    if (
                      !window.confirm(
                        p.fromDeposit
                          ? "Remove this payment? The bank deposit goes back to how it was."
                          : p.isRefund
                            ? "Remove this refund? Its entry in your books is reversed."
                            : "Remove this payment? Its entry in your books is reversed.",
                      )
                    )
                      return;
                    const result = await removeInvoicePaymentAction(slug, documentId, p.id);
                    if (!result.ok) {
                      toast.error(result.message);
                      return;
                    }
                    toast.success("Payment removed");
                    router.refresh();
                  })
                }
              >
                <Trash2 />
              </Button>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

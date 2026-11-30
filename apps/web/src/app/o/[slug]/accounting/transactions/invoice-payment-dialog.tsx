"use client";

import { formatMoney } from "@bookalyze/core";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { invoicesForDepositAction, matchDepositAction } from "../../invoicing/money-actions";
import type { TxFormContext, TxRow } from "./types";

type Invoice = Awaited<ReturnType<typeof invoicesForDepositAction>>["invoices"][number];

const isZero = (v: string) => /^0*(\.0*)?$/.test(v);

/**
 * "Record as payment for INV-…": a bank deposit becomes an open invoice's payment. Nothing new
 * is posted for the money; what the deposit was categorized as moves to Accounts receivable.
 */
export function InvoicePaymentDialog({
  row,
  ctx,
  onClose,
  preview,
}: {
  row: TxRow | null;
  ctx: TxFormContext;
  onClose: () => void;
  /** Development previews: invoices instead of asking the server. */
  preview?: Invoice[];
}) {
  const router = useRouter();
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [chosen, setChosen] = useState("");
  const [pending, start] = useTransition();
  const entryId = row?.id ?? null;

  useEffect(() => {
    if (!entryId) return;
    if (preview) {
      setInvoices(preview);
      setChosen(preview[0]?.documentId ?? "");
      return;
    }
    let live = true;
    setInvoices(null);
    invoicesForDepositAction(ctx.slug, entryId)
      .then((r) => {
        if (!live) return;
        setInvoices(r.invoices);
        setChosen(r.invoices[0]?.documentId ?? "");
      })
      .catch(() => live && setInvoices([]));
    return () => {
      live = false;
    };
  }, [ctx.slug, entryId, preview]);

  const money = (v: string, currency: string) => formatMoney(v, currency, ctx.locale);
  const picked = invoices?.find((i) => i.documentId === chosen);
  const exact = (i: Invoice) =>
    row ? sameAmount(i.balance, row.amount) || !isZero(i.discount) : false;

  return (
    <Dialog open={Boolean(row)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record as an invoice payment</DialogTitle>
          <DialogDescription>
            {row
              ? `${money(row.amount, row.currency)} on ${row.date}. It becomes the invoice's payment; the deposit stays here and isn't counted twice.`
              : null}
          </DialogDescription>
        </DialogHeader>
        {invoices === null ? (
          <div className="grid gap-2">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        ) : invoices.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground text-sm">
            No open {row?.currency} invoices issued on or before this date owe at least this much.
          </p>
        ) : (
          <div
            role="radiogroup"
            aria-label="Open invoices"
            className="-m-1 grid max-h-80 grid-cols-[minmax(0,1fr)] gap-2 overflow-y-auto p-1"
          >
            {invoices.map((i) => (
              <label
                key={i.documentId}
                className={cn(
                  "flex cursor-pointer items-start justify-between gap-3 rounded-xl border px-4 py-3 transition-colors hover:border-foreground/30",
                  chosen === i.documentId && "border-primary bg-primary/5 ring-1 ring-primary",
                )}
              >
                <input
                  type="radio"
                  name="invoice"
                  value={i.documentId}
                  checked={chosen === i.documentId}
                  onChange={() => setChosen(i.documentId)}
                  className="sr-only"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-sm">
                    {i.numberText}
                    {i.contactName ? (
                      <span className="font-normal text-muted-foreground"> · {i.contactName}</span>
                    ) : null}
                  </span>
                  <span className="block text-muted-foreground text-xs">
                    {i.dueDate ? `Due ${i.dueDate} · ` : ""}
                    {exact(i) ? "Settles it" : "Part payment"}
                    {!isZero(i.discount)
                      ? ` with an early-payment discount of ${money(i.discount, i.currency)}`
                      : ""}
                  </span>
                </span>
                <span className="shrink-0 text-end text-sm tabular-nums">
                  {money(i.balance, i.currency)}
                  <span className="block text-muted-foreground text-xs">owed</span>
                </span>
              </label>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={pending || !picked || !row}
            onClick={() =>
              start(async () => {
                if (!picked || !row) return;
                const result = await matchDepositAction(ctx.slug, picked.documentId, row.id);
                if (!result.ok) {
                  toast.error(result.message);
                  return;
                }
                toast.success(
                  result.status === "paid"
                    ? `${picked.numberText} is paid`
                    : `Recorded as a payment for ${picked.numberText}`,
                );
                onClose();
                router.refresh();
              })
            }
          >
            {pending ? "Recording…" : picked ? `Record for ${picked.numberText}` : "Record"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "120.5000" and "120.50" are the same amount (string compare without floats). */
function sameAmount(a: string, b: string): boolean {
  const norm = (v: string) => {
    const [w = "0", f = ""] = v.split(".");
    return `${w.replace(/^0+(?=\d)/, "")}.${f.replace(/0+$/, "")}`;
  };
  return norm(a) === norm(b);
}

"use client";

import {
  allowedActions,
  type DocumentStatus,
  INVOICE_DOCUMENT_KIND_INFO,
  type InvoiceDocumentKind,
} from "@bookalyze/core";
import {
  Archive,
  ArchiveRestore,
  Check,
  Copy,
  Download,
  Eye,
  Link2,
  Mail,
  MoreHorizontal,
  PencilLine,
  Repeat,
  Send,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isTouchDevice } from "@/lib/clipboard";
import {
  answerQuoteAction,
  archiveDocumentAction,
  convertDocumentAction,
  deleteDocumentAction,
  duplicateDocumentAction,
  markDocumentSentAction,
  voidDocumentAction,
} from "../actions";
import { PaymentDialog, shareCustomerLink, VoidForm } from "./document-actions";
import { SEND_AFTER_ISSUE } from "./issue-button";

export type DocumentRowActionsProps = {
  slug: string;
  id: string;
  kind: InvoiceDocumentKind;
  status: DocumentStatus;
  numberText: string | null;
  currency: string;
  baseCurrency: string;
  /** What's still owed, as typed ("120.50"). */
  balance: string;
  today: string;
  hasSent: boolean;
  /** Owed and past its due date: emailing it again is a reminder. */
  overdue: boolean;
  /** The customer's link to the document's page (issued documents). */
  hostedUrl: string | null;
  moneyAccounts: { id: string; name: string; currency: string | null }[];
  /** A marketplace order's invoice: managed from its order, so only View and the PDF. */
  marketplace: boolean;
  /** False while Invoicing is read-only for the company: only View and the PDF. */
  canManage: boolean;
  /** Put away (a void document on the Archived tab): offers Restore. */
  archived?: boolean;
};

/**
 * The "⋯" menu on a row of a document list: what can be done with that document now, the same
 * actions (and dialogs) as its own page. Sits beside the row's link, never inside it.
 */
export function DocumentRowActions(props: DocumentRowActionsProps) {
  const { slug, id, kind, status } = props;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [dialog, setDialog] = useState<"pay" | "void" | "delete" | null>(null);
  const info = INVOICE_DOCUMENT_KIND_INFO[kind];
  const label = props.numberText ?? `Draft ${info.label.toLowerCase()}`;
  const base = `/o/${slug}/invoicing`;
  const page = `${base}/documents/${id}`;
  const actions = props.canManage && !props.marketplace ? allowedActions(kind, status) : [];
  const can = (a: (typeof actions)[number]) => actions.includes(a);
  const write = props.canManage && !props.marketplace;

  const run = (
    work: () => Promise<{ ok: boolean; message?: string; id?: string }>,
    done: string,
    go?: (result: { id?: string }) => string | null,
  ) =>
    start(async () => {
      const result = await work();
      if (!result.ok) {
        toast.error(result.message ?? "That didn't work. Try again.");
        return;
      }
      toast.success(done);
      const to = go?.(result);
      if (to) router.push(to);
      else router.refresh();
    });

  const toEdit = (r: { id?: string }) => (r.id ? `${base}/documents/${r.id}/edit` : null);
  const emailLabel = props.overdue
    ? "Send a reminder…"
    : props.hasSent
      ? "Email it again…"
      : "Email to the customer…";

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Actions for ${label}`}
            disabled={pending}
            className="text-muted-foreground hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          collisionPadding={8}
          // A quote's menu is long: on a short phone screen it scrolls rather than run off.
          className="max-h-(--radix-dropdown-menu-content-available-height) w-60 overflow-y-auto"
        >
          <DropdownMenuItem asChild>
            <Link href={page}>
              <Eye /> View
            </Link>
          </DropdownMenuItem>
          {can("edit") ? (
            <DropdownMenuItem asChild>
              <Link href={`${page}/edit`}>
                <PencilLine /> Edit
              </Link>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem asChild>
            <a href={`/api/o/${slug}/invoicing/documents/${id}/pdf?download=1`}>
              <Download /> Download PDF
            </a>
          </DropdownMenuItem>
          {props.hostedUrl && !props.marketplace ? (
            <DropdownMenuItem
              onSelect={(event) => shareCustomerLink(props.hostedUrl ?? "", label, event)}
            >
              <Link2 /> {isTouchDevice() ? "Share the customer's link" : "Copy the customer's link"}
            </DropdownMenuItem>
          ) : null}

          {write && status !== "draft" && status !== "void" ? (
            <>
              <DropdownMenuSeparator />
              {/* The document's page opens its email form on arrival. */}
              <DropdownMenuItem asChild>
                <Link href={`${page}?${SEND_AFTER_ISSUE}=1`}>
                  <Mail /> {emailLabel}
                </Link>
              </DropdownMenuItem>
              {can("send") && !props.hasSent ? (
                <DropdownMenuItem
                  onSelect={() =>
                    run(() => markDocumentSentAction(slug, id), `${label} marked as sent`)
                  }
                >
                  <Send /> Mark as sent
                </DropdownMenuItem>
              ) : null}
            </>
          ) : null}
          {can("record_payment") ? (
            <DropdownMenuItem onSelect={() => setDialog("pay")}>
              <Check /> Record a payment…
            </DropdownMenuItem>
          ) : null}
          {can("accept") ? (
            <>
              <DropdownMenuItem
                onSelect={() =>
                  run(() => answerQuoteAction(slug, id, "accepted"), "Quote accepted")
                }
              >
                <Check /> Mark accepted
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  run(() => answerQuoteAction(slug, id, "declined"), "Quote declined")
                }
              >
                <X /> Mark declined
              </DropdownMenuItem>
            </>
          ) : null}

          {write ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() =>
                  run(() => duplicateDocumentAction(slug, id), "Copy made as a draft", toEdit)
                }
              >
                <Copy /> Duplicate
              </DropdownMenuItem>
            </>
          ) : null}
          {can("convert")
            ? info.convertsTo.map((to) => (
                <DropdownMenuItem
                  key={to}
                  onSelect={() =>
                    run(
                      () => convertDocumentAction(slug, id, to),
                      `${INVOICE_DOCUMENT_KIND_INFO[to].label} drafted`,
                      toEdit,
                    )
                  }
                >
                  <Repeat /> Turn into {INVOICE_DOCUMENT_KIND_INFO[to].label.toLowerCase()}
                </DropdownMenuItem>
              ))
            : null}

          {can("void") || can("delete") ? (
            <>
              <DropdownMenuSeparator />
              {can("void") ? (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive [&_svg]:text-destructive"
                  onSelect={() => setDialog("void")}
                >
                  <X /> Void…
                </DropdownMenuItem>
              ) : null}
              {can("delete") ? (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive [&_svg]:text-destructive"
                  onSelect={() => setDialog("delete")}
                >
                  <Trash2 /> Delete draft…
                </DropdownMenuItem>
              ) : null}
            </>
          ) : null}
          {props.canManage && status === "void" ? (
            <>
              <DropdownMenuSeparator />
              {props.archived ? (
                <DropdownMenuItem
                  onSelect={() =>
                    run(() => archiveDocumentAction(slug, id, false), `${label} restored`)
                  }
                >
                  <ArchiveRestore /> Restore to the lists
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  onSelect={() =>
                    run(() => archiveDocumentAction(slug, id, true), `${label} archived`)
                  }
                >
                  <Archive /> Archive
                </DropdownMenuItem>
              )}
            </>
          ) : null}
          {!props.canManage && !props.marketplace ? (
            <DropdownMenuLabel className="font-normal">
              Invoicing is read-only on your plan, so only viewing works.
            </DropdownMenuLabel>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Mounted only while open, so each opening starts from the row's current balance. */}
      {dialog === "pay" ? (
        <PaymentDialog
          slug={slug}
          id={id}
          kind={kind}
          numberText={props.numberText}
          currency={props.currency}
          baseCurrency={props.baseCurrency}
          balance={props.balance}
          today={props.today}
          moneyAccounts={props.moneyAccounts}
          open
          onOpenChange={(o) => setDialog(o ? "pay" : null)}
        />
      ) : null}

      <Dialog open={dialog === "void"} onOpenChange={(o) => setDialog(o ? "void" : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Void {label}?</DialogTitle>
            <DialogDescription>
              It stays on file marked void, and everything it put in your books (and any payments
              recorded on it) is reversed. To refund or correct part of it instead, turn it into a
              credit note.
            </DialogDescription>
          </DialogHeader>
          <VoidForm
            onCancel={() => setDialog(null)}
            pending={pending}
            onSubmit={(reason) =>
              run(async () => {
                const r = await voidDocumentAction(slug, id, { reason });
                if (r.ok) setDialog(null);
                return r;
              }, `${label} voided`)
            }
          />
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "delete"} onOpenChange={(o) => setDialog(o ? "delete" : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this draft?</DialogTitle>
            <DialogDescription>
              It was never issued, so nothing is in your books. This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Keep it
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  const r = await deleteDocumentAction(slug, id);
                  if (r.ok) setDialog(null);
                  return r;
                }, "Draft deleted")
              }
            >
              Delete draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

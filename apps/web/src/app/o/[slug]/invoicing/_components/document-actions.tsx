"use client";

import {
  type DocumentAction,
  INVOICE_DOCUMENT_KIND_INFO,
  type InvoiceDocumentKind,
} from "@bookalyze/core";
import {
  Archive,
  ArchiveRestore,
  BellRing,
  CalendarClock,
  Check,
  Copy,
  Download,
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
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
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
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { isTouchDevice, shareOrCopy } from "@/lib/clipboard";
import {
  answerQuoteAction,
  archiveDocumentAction,
  convertDocumentAction,
  deleteDocumentAction,
  duplicateDocumentAction,
  issueDocumentAction,
  markDocumentSentAction,
  recordInvoicePaymentAction,
  suggestInvoiceRateAction,
  voidDocumentAction,
} from "../actions";
import { IssueButton, SEND_AFTER_ISSUE } from "./issue-button";
import { type SendDefaults, SendDialog } from "./send-dialog";

export type DocumentActionsProps = {
  slug: string;
  id: string;
  kind: InvoiceDocumentKind;
  status: string;
  numberText: string | null;
  currency: string;
  baseCurrency: string;
  balance: string;
  today: string;
  issueDate: string;
  actions: DocumentAction[];
  moneyAccounts: { id: string; name: string; currency: string | null }[];
  hasSent: boolean;
  /** Present once issued: what the Send dialog starts with. */
  sendDefaults: SendDefaults | null;
  /** Present while the customer still owes something: what the reminder dialog starts with. */
  reminderDefaults?: SendDefaults | null;
  /** The customer's link to the document's page. */
  hostedUrl: string | null;
  myEmail: string | null;
  /** A marketplace order's invoice: only its PDF here; everything else happens on the order. */
  marketplace?: { orderHref: string | null } | null;
  /** Opens the email form on arrival (after "Issue and email…"). */
  openSend?: boolean;
  /**
   * Already repeating (part of a schedule or subscription), or a draft set to start one when
   * issued: the menu opens it instead of offering to make another.
   */
  schedule?: { subscription: boolean; cadence: string; startsOnIssue: boolean } | null;
  /** A void document put away: out of the lists, offered back. */
  archived?: boolean;
};

const METHODS = [
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "card", label: "Card" },
  { value: "cash", label: "Cash" },
  { value: "cheque", label: "Cheque" },
  { value: "other", label: "Other" },
];

/**
 * Shares or copies the customer's link from a menu item. Call it straight from `onSelect`:
 * phones open the share sheet (with Copy), others copy.
 */
export function shareCustomerLink(url: string, title: string, event: Event) {
  void shareOrCopy(
    { url, title },
    (event.currentTarget as Element | null)?.closest("[role=menu]"),
  ).then((result) => {
    if (result === "copied") {
      toast.success("Link copied. Anyone with it can view this document.");
    } else if (result === "failed") {
      toast.error("Couldn't copy the link. Open the document's page and copy it from there.");
    }
  });
}

/**
 * What can be done with the document now (`allowedActions`): the next step as the main button,
 * the rest in a menu, each confirmed with a toast.
 */
export function DocumentActions(props: DocumentActionsProps) {
  const { slug, id, kind, actions } = props;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [dialog, setDialog] = useState<
    "pay" | "void" | "delete" | "issue" | "send" | "remind" | null
  >(null);
  // "Issue and email…" from a dialog that needs one more answer first (rate, paid into).
  const [emailAfterIssue, setEmailAfterIssue] = useState(false);
  const info = INVOICE_DOCUMENT_KIND_INFO[kind];
  const label = props.numberText ?? `Draft ${info.label.toLowerCase()}`;
  const base = `/o/${slug}/invoicing`;
  const can = (a: DocumentAction) => actions.includes(a);

  // Arriving from "Issue and email…": open the email form once, then drop `?send=1` so a reload
  // doesn't open it again.
  const sendReady = Boolean(props.openSend && props.sendDefaults && props.status !== "draft");
  useEffect(() => {
    if (!sendReady) return;
    setDialog("send");
    router.replace(`${base}/documents/${id}`, { scroll: false });
  }, [sendReady, router, base, id]);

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

  if (props.marketplace) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline">
          <a href={`/api/o/${slug}/invoicing/documents/${id}/pdf?download=1`}>
            <Download />
            PDF
          </a>
        </Button>
        {props.marketplace.orderHref ? (
          <Button asChild>
            <Link href={props.marketplace.orderHref}>Open the order</Link>
          </Button>
        ) : null}
      </div>
    );
  }

  const foreign = props.currency !== props.baseCurrency;
  const canEmail =
    Boolean(props.sendDefaults) && props.status !== "draft" && props.status !== "void";
  const sendFirst = canEmail && !props.hasSent && (can("record_payment") || can("accept"));
  const sendButton = (
    <Button onClick={() => setDialog("send")} disabled={pending}>
      <Mail />
      Send
    </Button>
  );
  const afterIssue = (thenEmail: boolean) =>
    thenEmail ? `${base}/documents/${id}?${SEND_AFTER_ISSUE}=1` : null;
  const primary = can("issue") ? (
    <IssueButton
      label={info.label.toLowerCase()}
      disabled={pending}
      onIssue={(thenEmail) => {
        if (foreign || kind === "sales_receipt") {
          setEmailAfterIssue(thenEmail);
          setDialog("issue");
          return;
        }
        run(
          async () => {
            const r = await issueDocumentAction(slug, id);
            return r.ok ? { ok: true } : r;
          },
          `${info.label} issued`,
          () => afterIssue(thenEmail),
        );
      }}
    />
  ) : sendFirst ? (
    sendButton
  ) : can("record_payment") ? (
    <Button onClick={() => setDialog("pay")} disabled={pending}>
      Record a payment
    </Button>
  ) : can("accept") ? (
    <Button
      disabled={pending}
      onClick={() =>
        run(
          () => convertDocumentAction(slug, id, "invoice"),
          "Invoice drafted from the quote",
          (r) => (r.id ? `${base}/documents/${r.id}/edit` : null),
        )
      }
    >
      Turn into an invoice
    </Button>
  ) : null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {can("edit") ? (
        <Button asChild variant="outline">
          <Link href={`${base}/documents/${id}/edit`}>
            <PencilLine />
            Edit
          </Link>
        </Button>
      ) : null}
      <Button asChild variant="outline">
        <a href={`/api/o/${slug}/invoicing/documents/${id}/pdf?download=1`}>
          <Download />
          PDF
        </a>
      </Button>
      {primary}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="More actions" disabled={pending}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          {canEmail && !sendFirst ? (
            <DropdownMenuItem onSelect={() => setDialog("send")}>
              <Mail /> {props.hasSent ? "Email it again" : "Email to the customer"}
            </DropdownMenuItem>
          ) : null}
          {props.reminderDefaults && props.hasSent ? (
            <DropdownMenuItem onSelect={() => setDialog("remind")}>
              <BellRing /> Send a payment reminder
            </DropdownMenuItem>
          ) : null}
          {sendFirst && can("record_payment") ? (
            <DropdownMenuItem onSelect={() => setDialog("pay")}>
              <Check /> Record a payment
            </DropdownMenuItem>
          ) : null}
          {sendFirst && can("accept") ? (
            <DropdownMenuItem
              onSelect={() =>
                run(
                  () => convertDocumentAction(slug, id, "invoice"),
                  "Invoice drafted from the quote",
                  (r) => (r.id ? `${base}/documents/${r.id}/edit` : null),
                )
              }
            >
              <Repeat /> Turn into an invoice
            </DropdownMenuItem>
          ) : null}
          {props.hostedUrl ? (
            <DropdownMenuItem
              onSelect={(event) => shareCustomerLink(props.hostedUrl ?? "", label, event)}
            >
              <Link2 /> {isTouchDevice() ? "Share the customer's link" : "Copy the customer's link"}
            </DropdownMenuItem>
          ) : null}
          {can("send") ? (
            <DropdownMenuItem
              onSelect={() =>
                run(() => markDocumentSentAction(slug, id), `${label} marked as sent`)
              }
            >
              <Send /> {props.hasSent ? "Mark as sent again" : "Mark as sent"}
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
          <DropdownMenuItem
            onSelect={() =>
              run(
                () => duplicateDocumentAction(slug, id),
                "Copy made as a draft",
                (r) => (r.id ? `${base}/documents/${r.id}/edit` : null),
              )
            }
          >
            <Copy /> Duplicate
          </DropdownMenuItem>
          {kind === "invoice" && props.schedule ? (
            <DropdownMenuItem asChild>
              <Link
                href={
                  props.schedule.startsOnIssue
                    ? `${base}/documents/${id}/edit`
                    : `${base}/recurring`
                }
              >
                <Repeat />{" "}
                {props.schedule.startsOnIssue
                  ? `Change the ${props.schedule.subscription ? "subscription" : "schedule"}…`
                  : `Open the ${props.schedule.subscription ? "subscription" : "schedule"}`}
              </Link>
            </DropdownMenuItem>
          ) : null}
          {kind === "invoice" && props.status !== "void" && !props.schedule ? (
            <DropdownMenuItem asChild>
              <Link href={`${base}/recurring?from=${id}`}>
                <CalendarClock /> Repeat on a schedule…
              </Link>
            </DropdownMenuItem>
          ) : null}
          {kind === "invoice" && props.status !== "void" && !props.schedule ? (
            <DropdownMenuItem asChild>
              <Link href={`${base}/recurring?from=${id}&as=subscription`}>
                <Repeat /> Make it a subscription…
              </Link>
            </DropdownMenuItem>
          ) : null}
          {can("convert") ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-muted-foreground text-xs">
                Turn into
              </DropdownMenuLabel>
              {info.convertsTo.map((to) => (
                <DropdownMenuItem
                  key={to}
                  onSelect={() =>
                    run(
                      () => convertDocumentAction(slug, id, to),
                      `${INVOICE_DOCUMENT_KIND_INFO[to].label} drafted`,
                      (r) => (r.id ? `${base}/documents/${r.id}/edit` : null),
                    )
                  }
                >
                  <Repeat /> {INVOICE_DOCUMENT_KIND_INFO[to].label}
                </DropdownMenuItem>
              ))}
            </>
          ) : null}
          {props.status === "void" ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() =>
                  run(
                    () => archiveDocumentAction(slug, id, !props.archived),
                    props.archived ? `${label} restored to the lists` : `${label} archived`,
                  )
                }
              >
                {props.archived ? (
                  <>
                    <ArchiveRestore /> Restore to the lists
                  </>
                ) : (
                  <>
                    <Archive /> Archive
                  </>
                )}
              </DropdownMenuItem>
            </>
          ) : null}
          {can("void") || can("delete") ? <DropdownMenuSeparator /> : null}
          {can("void") ? (
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => setDialog("void")}
            >
              <X /> Void…
            </DropdownMenuItem>
          ) : null}
          {can("delete") ? (
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => setDialog("delete")}
            >
              <Trash2 /> Delete draft…
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <PaymentDialog
        {...props}
        open={dialog === "pay"}
        onOpenChange={(o) => setDialog(o ? "pay" : null)}
      />
      {props.sendDefaults ? (
        <SendDialog
          key={dialog === "send" ? "open" : "closed"}
          slug={slug}
          id={id}
          label={label}
          defaults={props.sendDefaults}
          myEmail={props.myEmail}
          open={dialog === "send"}
          onOpenChange={(o) => setDialog(o ? "send" : null)}
        />
      ) : null}
      {props.reminderDefaults ? (
        <SendDialog
          key={dialog === "remind" ? "remind-open" : "remind-closed"}
          reminder
          slug={slug}
          id={id}
          label={label}
          defaults={props.reminderDefaults}
          myEmail={props.myEmail}
          open={dialog === "remind"}
          onOpenChange={(o) => setDialog(o ? "remind" : null)}
        />
      ) : null}
      <IssueDialog
        {...props}
        thenEmail={emailAfterIssue}
        open={dialog === "issue"}
        onOpenChange={(o) => setDialog(o ? "issue" : null)}
      />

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
                run(
                  () => deleteDocumentAction(slug, id),
                  "Draft deleted",
                  () =>
                    `${base}/${kind === "quote" ? "quotes" : kind === "invoice" ? "invoices" : "documents"}`,
                )
              }
            >
              Delete draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function VoidForm({
  onCancel,
  onSubmit,
  pending,
}: {
  onCancel: () => void;
  onSubmit: (reason: string) => void;
  pending: boolean;
}) {
  const [reason, setReason] = useState("");
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(reason);
      }}
    >
      <Field
        label="Why?"
        htmlFor="void-reason"
        hint="Kept on the timeline, e.g. Issued to the wrong customer."
      >
        <Textarea
          id="void-reason"
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
          minLength={3}
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="destructive" disabled={pending || reason.trim().length < 3}>
          Void it
        </Button>
      </DialogFooter>
    </form>
  );
}

/** The day's published rate for the rate field's hint. */
function useRate(slug: string, currency: string, baseCurrency: string, date: string) {
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => {
    if (currency === baseCurrency || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setHint(null);
      return;
    }
    let live = true;
    suggestInvoiceRateAction(slug, currency, date)
      .then((r) => live && setHint(r?.rate ?? null))
      .catch(() => live && setHint(null));
    return () => {
      live = false;
    };
  }, [slug, currency, baseCurrency, date]);
  return hint;
}

export type PaymentDialogProps = Pick<
  DocumentActionsProps,
  | "slug"
  | "id"
  | "kind"
  | "numberText"
  | "currency"
  | "baseCurrency"
  | "balance"
  | "today"
  | "moneyAccounts"
> & { open: boolean; onOpenChange: (open: boolean) => void };

/** Money received: how much, when, how, and the account it went into. */
export function PaymentDialog(props: PaymentDialogProps) {
  const router = useRouter();
  const [values, setValues] = useState({
    amount: props.balance,
    paidOn: props.today,
    method: "bank_transfer",
    accountId: "",
    fxRate: "",
    reference: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const foreign = props.currency !== props.baseCurrency;
  const hint = useRate(props.slug, props.currency, props.baseCurrency, values.paidOn);
  const accounts = props.moneyAccounts.filter(
    (a) => !a.currency || a.currency === props.currency || a.currency === props.baseCurrency,
  );
  const set = (key: keyof typeof values, value: string) =>
    setValues((v) => ({ ...v, [key]: value }));
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record a payment</DialogTitle>
          <DialogDescription>
            For {props.numberText}. It goes into your books as money received, and the{" "}
            {INVOICE_DOCUMENT_KIND_INFO[props.kind].label.toLowerCase()} shows as paid once the
            balance reaches zero.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const result = await recordInvoicePaymentAction(props.slug, props.id, values);
              if (!result.ok) {
                setErrors(result.errors ?? {});
                if (!result.errors) toast.error(result.message);
                return;
              }
              setErrors({});
              toast.success(
                result.status === "paid" ? `${props.numberText} is paid` : "Payment recorded",
              );
              props.onOpenChange(false);
              router.refresh();
            });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={`Amount (${props.currency})`}
              htmlFor="pay-amount"
              error={errors.amount}
              hint={`${props.balance} is still owed.`}
            >
              <Input
                id="pay-amount"
                inputMode="decimal"
                value={values.amount}
                onChange={(e) => set("amount", e.target.value)}
                className="tabular"
              />
            </Field>
            <Field label="Date received" htmlFor="pay-date" error={errors.paidOn}>
              <Input
                id="pay-date"
                type="date"
                value={values.paidOn}
                onChange={(e) => set("paidOn", e.target.value)}
              />
            </Field>
            <Field
              label="Into"
              htmlFor="pay-account"
              error={errors.accountId}
              hint={
                accounts.length ? undefined : "Add a bank or cash account under Accounting first."
              }
            >
              <Combobox
                id="pay-account"
                options={accounts.map((a) => ({
                  value: a.id,
                  label: a.name,
                  description: a.currency ?? undefined,
                }))}
                value={values.accountId}
                onChange={(v) => set("accountId", v)}
                placeholder="Bank or cash account"
                invalid={Boolean(errors.accountId)}
              />
            </Field>
            <Field label="Paid by" htmlFor="pay-method" error={errors.method}>
              <Combobox
                id="pay-method"
                options={METHODS}
                value={values.method}
                onChange={(v) => set("method", v)}
                searchable={false}
              />
            </Field>
            {foreign ? (
              <Field
                label={`Rate on that day (${props.baseCurrency} per ${props.currency})`}
                htmlFor="pay-rate"
                error={errors.fxRate}
                hint={
                  hint
                    ? `Leave blank to use ${hint}. Any difference from the invoice's rate is booked as an exchange gain or loss.`
                    : "Any difference from the invoice's rate is booked as an exchange gain or loss."
                }
                className="sm:col-span-2"
              >
                <Input
                  id="pay-rate"
                  inputMode="decimal"
                  placeholder={hint ?? ""}
                  value={values.fxRate}
                  onChange={(e) => set("fxRate", e.target.value)}
                />
              </Field>
            ) : null}
            <Field
              label="Reference"
              htmlFor="pay-ref"
              hint="Optional: a cheque or transfer number."
              className="sm:col-span-2"
            >
              <Input
                id="pay-ref"
                value={values.reference}
                onChange={(e) => set("reference", e.target.value)}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => props.onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Recording…" : "Record payment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Issuing what needs one more answer: the rate for another currency, or where a receipt was paid. */
function IssueDialog(
  props: DocumentActionsProps & {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Go on to the email form once issued. */
    thenEmail: boolean;
  },
) {
  const router = useRouter();
  const [fxRate, setFxRate] = useState("");
  const [accountId, setAccountId] = useState("");
  const [method, setMethod] = useState("card");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const foreign = props.currency !== props.baseCurrency;
  const hint = useRate(props.slug, props.currency, props.baseCurrency, props.issueDate);
  const receipt = props.kind === "sales_receipt";
  const info = INVOICE_DOCUMENT_KIND_INFO[props.kind];
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Issue this {info.label.toLowerCase()}</DialogTitle>
          <DialogDescription>
            It gets its number and goes into your books. After this it can&apos;t be edited, only
            voided or corrected with a credit note.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const result = await issueDocumentAction(props.slug, props.id, {
                fxRate: fxRate || null,
                paidInto: receipt && accountId ? { accountId, method } : null,
              });
              if (!result.ok) {
                setErrors(result.errors ?? {});
                if (!result.errors) toast.error(result.message);
                return;
              }
              toast.success(`${result.numberText} issued`);
              props.onOpenChange(false);
              if (props.thenEmail) {
                router.push(
                  `/o/${props.slug}/invoicing/documents/${props.id}?${SEND_AFTER_ISSUE}=1`,
                );
              } else router.refresh();
            });
          }}
        >
          {foreign ? (
            <Field
              label={`Rate (${props.baseCurrency} per ${props.currency})`}
              htmlFor="issue-rate"
              error={errors.fxRate}
              hint={hint ? `Leave blank to use ${hint}, the published rate.` : undefined}
            >
              <Input
                id="issue-rate"
                inputMode="decimal"
                placeholder={hint ?? ""}
                value={fxRate}
                onChange={(e) => setFxRate(e.target.value)}
              />
            </Field>
          ) : null}
          {receipt ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Paid into"
                htmlFor="issue-account"
                error={errors.paidInto ?? errors.accountId}
              >
                <Combobox
                  id="issue-account"
                  options={props.moneyAccounts.map((a) => ({
                    value: a.id,
                    label: a.name,
                    description: a.currency ?? undefined,
                  }))}
                  value={accountId}
                  onChange={setAccountId}
                  placeholder="Bank or cash account"
                />
              </Field>
              <Field label="Paid by" htmlFor="issue-method">
                <Combobox
                  id="issue-method"
                  options={METHODS}
                  value={method}
                  onChange={setMethod}
                  searchable={false}
                />
              </Field>
            </div>
          ) : null}
          {errors.issueDate ? <p className="text-destructive text-sm">{errors.issueDate}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => props.onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Issuing…" : props.thenEmail ? "Issue and email…" : "Issue"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

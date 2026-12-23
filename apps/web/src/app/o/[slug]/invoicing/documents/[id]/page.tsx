import {
  allowedActions,
  canSettleBankFees,
  type DocumentStatus,
  daysOverdue,
  documentKindInfo,
  formatDecimal,
  guessBankFeeAccount,
  type InvoiceDocumentKind,
  isMarketplaceSource,
  isOpen,
  parseDecimal,
  type RecurringFrequency,
  readDocumentRepeat,
  readOrderInvoiceSnapshot,
  recurringLabel,
} from "@bookalyze/core";
import {
  getDocument,
  getDocumentRow,
  getRecurringProfile,
  invoicingAccountOptions,
  relatedDocuments,
} from "@bookalyze/db";
import { ArrowLeft, BookOpen, Repeat } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Amount } from "@/components/accounting/amount";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate, nowIn } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext } from "@/server/invoicing";
import { loadAttachments } from "@/server/invoicing-money";
import { renderDocument } from "@/server/invoicing-render";
import { hostedUrl, reminderDefaults, sendDefaults } from "@/server/invoicing-send";
import { DocumentActions } from "../../_components/document-actions";
import { DocumentFiles } from "../../_components/document-files";
import { DocumentMoney } from "../../_components/document-money";
import { eventLabel } from "../../_components/events";
import { PaymentList } from "../../_components/payment-list";
import { PreviewFrame } from "../../_components/preview-frame";
import { DocumentStatusBadge } from "../../_components/status-badge";
import { trimAmount } from "../../_components/trim-amount";

export const metadata: Metadata = { title: "Document" };

/** One document: as it prints, where it stands, what was paid and what happened to it. */
export default async function DocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ send?: string }>;
}) {
  const { slug, id } = await params;
  // `?send=1`: arrived from "Issue and email…", so the email form opens.
  const openSend = (await searchParams).send === "1";
  if (!z.uuid().safeParse(id).success) notFound();
  const ctx = await getInvoicingContext(slug);
  const { locale, timezone, baseCurrency } = ctx.profile;
  const today = nowIn(timezone).date;
  const loaded = await inOrg(ctx, async (tx) => {
    const doc = await getDocument(tx, id);
    if (!doc) return null;
    const [related, parent, accounts, profile] = await Promise.all([
      relatedDocuments(tx, id),
      doc.relatedDocumentId ? getDocumentRow(tx, doc.relatedDocumentId) : Promise.resolve(null),
      invoicingAccountOptions(tx),
      doc.recurringProfileId ? getRecurringProfile(tx, doc.recurringProfileId) : null,
    ]);
    return { doc, related, parent, accounts, profile };
  });
  if (!loaded) notFound();
  const { doc, related, parent, accounts, profile } = loaded;
  const [rendered, defaults, remindWith, files] = await Promise.all([
    renderDocument(ctx, id, "screen"),
    doc.status === "draft" ? Promise.resolve(null) : sendDefaults(ctx, id),
    doc.status === "draft" ? Promise.resolve(null) : reminderDefaults(ctx, id),
    loadAttachments(ctx, id),
  ]);

  const kind = doc.kind as InvoiceDocumentKind;
  const status = doc.status as DocumentStatus;
  const info = documentKindInfo(kind);
  const actions = allowedActions(kind, status);
  const balance = formatDecimal(parseDecimal(doc.total) - parseDecimal(doc.amountPaid));
  const late = isOpen(status) && info.payable ? daysOverdue(doc.dueDate, today) : 0;
  const payments = doc.payments.filter((p) => !p.voidedAt);
  const base = `/o/${slug}/invoicing`;
  const listHref = `${base}/${kind === "quote" ? "quotes" : ["invoice", "deposit_invoice", "commercial_invoice"].includes(kind) ? "invoices" : "documents"}`;
  const title = doc.numberText ?? `Draft ${info.label.toLowerCase()}`;
  // Part of a schedule (or a subscription), or a draft set to start one when it's issued.
  const draftRepeat =
    doc.status === "draft" && kind === "invoice" ? readDocumentRepeat(doc.data) : null;
  const schedule = profile
    ? {
        subscription: profile.collection === "subscription",
        cadence: recurringLabel(profile.frequency as RecurringFrequency, profile.every),
        startsOnIssue: false,
        ended: profile.status === "ended",
      }
    : draftRepeat
      ? {
          subscription: draftRepeat.collection === "subscription",
          cadence: recurringLabel(draftRepeat.frequency, draftRepeat.every),
          startsOnIssue: true,
          ended: false,
        }
      : null;
  // A marketplace order's invoice: paid there, in the books through settlements, managed from
  // the order.
  const order = isMarketplaceSource(doc.source) ? readOrderInvoiceSnapshot(doc.data) : null;
  const orderId = order && typeof doc.data.orderId === "string" ? doc.data.orderId : null;
  const orderHref = orderId ? `/o/${slug}/commerce/orders/${orderId}` : null;
  const buyer = order ? order.buyer.name || order.buyer.company : null;
  // Money beside the document: a bank deposit as its payment, refunds paid outside Stripe.
  const canMatchDeposit = !order && info.payable && isOpen(status) && status !== "draft";
  const canRefund =
    !order &&
    status !== "draft" &&
    status !== "void" &&
    (kind === "credit_note" ||
      payments.some(
        (p) =>
          parseDecimal(String(p.amount)) > 0n &&
          p.method !== "discount" &&
          p.method !== "bank_fee" &&
          !p.creditDocumentId,
      ));
  // Paid in full but less arrived (banks took a fee on the way): settle the rest as bank fees.
  const received = payments.filter(
    (p) =>
      parseDecimal(String(p.amount)) > 0n &&
      p.method !== "discount" &&
      p.method !== "bank_fee" &&
      !p.creditDocumentId,
  );
  const feeAccount = guessBankFeeAccount(accounts.expense);
  const bankFees = {
    balance,
    canSettle:
      !order &&
      status !== "draft" &&
      canSettleBankFees({
        open: isOpen(status),
        payable: info.payable,
        received: received.reduce((sum, p) => sum + parseDecimal(String(p.amount)), 0n),
        balance: parseDecimal(balance),
      }),
    expenseAccounts: accounts.expense,
    defaultAccountId: feeAccount?.id ?? "",
    lastPaidOn:
      received
        .map((p) => p.paidOn)
        .sort()
        .at(-1) ?? null,
  };

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-2">
          <Button
            asChild
            variant="ghost"
            size="icon"
            aria-label="Back to the list"
            className="mt-0.5"
          >
            <Link href={listHref}>
              <ArrowLeft className="rtl:rotate-180" />
            </Link>
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-semibold text-[26px] leading-tight tracking-tight">{title}</h1>
              <DocumentStatusBadge
                doc={{ ...doc, marketplace: order?.marketplace ?? null }}
                today={today}
              />
              {doc.archivedAt ? (
                <Badge variant="secondary" title="Out of the document lists; still in your books">
                  Archived
                </Badge>
              ) : null}
              {schedule ? (
                <Link
                  href={
                    schedule.startsOnIssue
                      ? `${base}/documents/${doc.id}/edit`
                      : `${base}/recurring`
                  }
                  title={
                    schedule.startsOnIssue
                      ? "Starts when you issue this invoice"
                      : "Open it in Invoicing → Recurring"
                  }
                >
                  <Badge variant={schedule.ended ? "secondary" : "primary"}>
                    <Repeat />
                    {schedule.subscription ? "Subscription" : "Recurring"} ·{" "}
                    {schedule.cadence.toLowerCase()}
                  </Badge>
                </Link>
              ) : null}
            </div>
            <p className="mt-1 text-muted-foreground text-sm">
              {info.label}
              {order ? (
                <>
                  {buyer ? ` for ${buyer}` : ""}
                  {" · "}
                  {orderHref ? (
                    <Link href={orderHref} className="text-foreground hover:underline">
                      order {order.orderNumber}
                    </Link>
                  ) : (
                    `order ${order.orderNumber}`
                  )}
                </>
              ) : doc.contact ? (
                <>
                  {" for "}
                  <Link
                    href={`${base}/customers/${doc.contact.id}`}
                    className="text-foreground hover:underline"
                  >
                    {doc.contact.name}
                  </Link>
                </>
              ) : (
                " · no customer yet"
              )}
            </p>
          </div>
        </div>
        <DocumentActions
          slug={slug}
          id={doc.id}
          kind={kind}
          status={status}
          numberText={doc.numberText}
          currency={doc.currency}
          baseCurrency={baseCurrency}
          balance={trimAmount(balance)}
          today={today}
          issueDate={doc.issueDate}
          actions={actions}
          moneyAccounts={accounts.money}
          hasSent={Boolean(doc.sentAt)}
          sendDefaults={
            defaults ? { ...defaults, files: files.map((f) => ({ id: f.id, name: f.name })) } : null
          }
          reminderDefaults={
            remindWith
              ? { ...remindWith, files: files.map((f) => ({ id: f.id, name: f.name })) }
              : null
          }
          hostedUrl={doc.shareToken && doc.status !== "draft" ? hostedUrl(doc.shareToken) : null}
          myEmail={ctx.session.user.email ?? null}
          marketplace={order ? { orderHref } : null}
          openSend={openSend}
          schedule={schedule}
          archived={Boolean(doc.archivedAt)}
        />
      </div>

      {/* Where it stands, as figures. */}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y py-5 sm:grid-cols-4">
        <Figure label="Total">
          <Amount
            value={doc.total}
            currency={doc.currency}
            locale={locale}
            className="font-semibold text-xl"
          />
        </Figure>
        {info.payable || info.posting === "paid" ? (
          <>
            <Figure label="Paid">
              <Amount
                value={doc.amountPaid}
                currency={doc.currency}
                locale={locale}
                className="text-xl"
                muteZero
              />
            </Figure>
            <Figure label="Balance due">
              <Amount
                value={status === "void" ? "0" : balance}
                currency={doc.currency}
                locale={locale}
                className={cn("text-xl", late > 0 && "text-destructive")}
                muteZero
              />
            </Figure>
          </>
        ) : null}
        <Figure label={info.hasExpiry ? "Valid until" : info.hasDueDate ? "Due" : "Date"}>
          <span className={cn("tabular text-xl", late > 0 && "text-destructive")}>
            {formatDate(
              (info.hasExpiry ? doc.expiryDate : info.hasDueDate ? doc.dueDate : doc.issueDate) ??
                doc.issueDate,
              locale,
            )}
          </span>
          {late > 0 ? (
            <span className="block text-destructive text-xs">
              {late} {late === 1 ? "day" : "days"} late
            </span>
          ) : null}
        </Figure>
      </dl>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid content-start gap-2">
          {rendered ? (
            <PreviewFrame html={rendered.html} title={title} pages={1.4} interactive />
          ) : null}
          {status === "draft" ? (
            <p className="text-muted-foreground text-xs">
              A draft isn&apos;t in your books yet. Issue it to number it and post it.
            </p>
          ) : null}
          {order ? (
            <p className="text-muted-foreground text-xs">
              Paid on {order.marketplace}. The sale is in your books through the marketplace&apos;s
              settlements, so this invoice doesn&apos;t post again. Correct the buyer&apos;s details
              or the template from the order.
            </p>
          ) : null}
        </div>

        {/* One column no wider than the panel: long payment references wrap instead of widening it. */}
        <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-8">
          {payments.length > 0 ? (
            <section className="grid gap-3">
              <h2 className="font-semibold text-sm">Payments</h2>
              <PaymentList
                slug={slug}
                documentId={doc.id}
                currency={doc.currency}
                locale={locale}
                canRemove={status !== "void"}
                payments={payments.map((p) => ({
                  id: p.id,
                  amount: String(p.amount),
                  paidOn: p.paidOn,
                  paidOnLabel: formatDate(p.paidOn, locale),
                  method: p.method,
                  reference: p.reference,
                  fromCredit: Boolean(p.creditDocumentId),
                  isRefund: parseDecimal(String(p.amount)) < 0n,
                  fromDeposit: Boolean(p.depositOriginalEntryId),
                }))}
              />
            </section>
          ) : null}

          <DocumentMoney
            slug={slug}
            documentId={doc.id}
            numberText={title}
            currency={doc.currency}
            locale={locale}
            today={today}
            moneyAccounts={accounts.money}
            canMatchDeposit={canMatchDeposit}
            canRefund={canRefund}
            isCreditNote={kind === "credit_note"}
            bankFees={bankFees}
          />

          {!order ? (
            <DocumentFiles
              slug={slug}
              documentId={doc.id}
              files={files}
              canAdd={status !== "void"}
            />
          ) : null}

          {parent || related.length > 0 ? (
            <section className="grid gap-3">
              <h2 className="font-semibold text-sm">Related</h2>
              <ul className="grid gap-1">
                {parent ? (
                  <li>
                    <Link
                      href={`${base}/documents/${parent.id}`}
                      className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-accent/40"
                    >
                      <span>
                        Made from{" "}
                        {documentKindInfo(parent.kind as InvoiceDocumentKind).label.toLowerCase()}{" "}
                        <span className="font-medium">{parent.numberText ?? "draft"}</span>
                      </span>
                    </Link>
                  </li>
                ) : null}
                {related.map((r) => (
                  <li key={r.id}>
                    <Link
                      href={`${base}/documents/${r.id}`}
                      className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-accent/40"
                    >
                      <span className="min-w-0 truncate">
                        {documentKindInfo(r.kind as InvoiceDocumentKind).label}{" "}
                        <span className="font-medium">{r.numberText ?? "draft"}</span>
                      </span>
                      <DocumentStatusBadge doc={r} today={today} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="grid gap-3">
            <h2 className="font-semibold text-sm">History</h2>
            <ol className="relative grid gap-4 border-s ps-4">
              {[...doc.events].reverse().map((e) => (
                <li key={e.id} className="relative">
                  <span className="absolute -start-[21px] top-1.5 size-2 rounded-full bg-border ring-4 ring-background" />
                  <p className="text-sm">{eventLabel(e, doc, locale)}</p>
                  <p className="text-muted-foreground text-xs">
                    {new Intl.DateTimeFormat(locale, {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: timezone,
                    }).format(e.at)}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          {doc.journalEntryId ? (
            <Link
              href={`/o/${slug}/accounting/journal/${doc.journalEntryId}`}
              className="flex items-center gap-2 text-muted-foreground text-sm hover:text-foreground"
            >
              <BookOpen className="size-4" />
              See the entry in your books
            </Link>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-1">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

import {
  Ban,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Globe,
  Info,
  Lock,
  Mail,
  Paperclip,
  Phone,
  XCircle,
} from "lucide-react";
import { PreviewFrame } from "@/app/o/[slug]/invoicing/_components/preview-frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { HostedView } from "@/server/invoicing-hosted";
import { PayNow } from "./pay-now";
import { QuoteAnswer } from "./quote-answer";
import { SubscriptionPanel } from "./subscription-panel";
import { ViewBeacon } from "./view-beacon";

const STATE: Record<
  HostedView["state"],
  { label: string; variant: "success" | "warning" | "destructive" | "secondary" | "primary" } | null
> = {
  open: null,
  overdue: { label: "Overdue", variant: "destructive" },
  paid: { label: "Paid", variant: "success" },
  partly_paid: { label: "Partly paid", variant: "primary" },
  void: { label: "Cancelled", variant: "secondary" },
  expired: { label: "Expired", variant: "warning" },
  accepted: { label: "Accepted", variant: "success" },
  declined: { label: "Declined", variant: "secondary" },
  converted: { label: "Accepted", variant: "success" },
  done: null,
};

/**
 * The customer's page for a document: who it's from, what's owed and by when, how to pay or
 * answer, and the document itself. No app chrome: the company's brand, and nothing of ours
 * beyond a small badge on free invoicing. `preview` turns the view beacon and actions off (the
 * development preview has no database).
 */
/** Back from Checkout (or the Pay now link stopped): what the customer is told on return. */
export type PayReturn = "paid" | "cancelled" | "unavailable" | "busy" | "open" | null;

export function HostedDocumentView({
  view,
  preview = false,
  payReturn = null,
}: {
  view: HostedView;
  preview?: boolean;
  payReturn?: PayReturn;
}) {
  const state = STATE[view.state];
  const accent = view.company.accentColor;
  // Just paid: Stripe tells us within seconds, but the page may load first. Don't offer to pay
  // again while it catches up.
  const justPaid = payReturn === "paid" && view.state !== "paid";
  const notice = justPaid ? null : noticeFor(view);
  const payNotice = payNoticeFor(payReturn, view);
  return (
    <div className="min-h-dvh bg-muted/40 dark:bg-background">
      {preview ? null : <ViewBeacon token={view.token} />}
      {/* The company's colour, as a thin band: the only place it's used as a colour. */}
      <div
        aria-hidden
        className="h-1 bg-primary"
        style={accent ? { backgroundColor: accent } : undefined}
      />
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 pt-6 sm:px-6 sm:pt-10">
        <div className="flex min-w-0 items-center gap-3">
          {view.company.logoUrl ? (
            // biome-ignore lint/performance/noImgElement: an inline data: URL, nothing to optimise
            <img
              src={view.company.logoUrl}
              alt={view.company.name}
              className="h-10 w-auto max-w-[180px] rounded-sm object-contain dark:bg-white dark:p-1"
            />
          ) : (
            <span className="truncate font-semibold text-lg tracking-tight">
              {view.company.name}
            </span>
          )}
        </div>
        <Button asChild variant="outline" size="sm" className="shrink-0">
          <a href={`${view.pdfUrl}?download=1`}>
            <Download />
            <span className="max-sm:sr-only">Download PDF</span>
          </a>
        </Button>
      </header>

      <main className="mx-auto grid max-w-5xl gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start lg:gap-8">
        <section
          aria-labelledby="hosted-title"
          className="fade-in-0 slide-in-from-bottom-2 grid animate-in gap-6 rounded-2xl border bg-card p-5 shadow-sm sm:p-6 lg:sticky lg:top-8"
        >
          <div className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-muted-foreground text-sm">
                {view.kindLabel} from {view.company.name}
              </p>
              {state ? <Badge variant={state.variant}>{state.label}</Badge> : null}
            </div>
            <h1 id="hosted-title" className="font-semibold text-xl tracking-tight">
              {view.title}
            </h1>
            {view.customerName ? (
              <p className="text-muted-foreground text-sm">For {view.customerName}</p>
            ) : null}
          </div>

          <div className="grid gap-1">
            <p className="text-muted-foreground text-sm">{view.amountLabel}</p>
            <p
              className={cn(
                "tabular font-semibold text-[34px] leading-none tracking-tight",
                view.state === "overdue" && "text-destructive",
                view.state === "void" && "text-muted-foreground line-through",
              )}
            >
              {view.amount}
              {view.subscription?.per &&
              !view.subscription.nextAmount &&
              (view.subscription.status === "pending" || view.subscription.status === "active") ? (
                <span className="ms-1 font-normal text-lg text-muted-foreground tracking-normal">
                  / {view.subscription.per}
                </span>
              ) : null}
            </p>
            {view.subscription?.nextAmount &&
            (view.subscription.status === "pending" || view.subscription.status === "active") ? (
              <p className="tabular text-muted-foreground text-sm">
                Then {view.subscription.nextAmount} / {view.subscription.per}
              </p>
            ) : null}
            {view.paid ? (
              <p className="text-muted-foreground text-sm">
                {view.paid} paid of {view.total}
              </p>
            ) : null}
          </div>

          <dl className="grid gap-2 border-y py-4 text-sm">
            {view.dateLines.map((d) => (
              <div key={d.label} className="flex items-baseline justify-between gap-4">
                <dt className="text-muted-foreground">{d.label}</dt>
                <dd className={cn("tabular text-end", d.tone === "warning" && "text-destructive")}>
                  {d.value}
                </dd>
              </div>
            ))}
          </dl>

          {notice ? (
            <div
              className={cn(
                "flex gap-3 rounded-xl p-3 text-sm",
                notice.tone === "good" && "bg-success/10 text-success",
                notice.tone === "muted" && "bg-muted text-muted-foreground",
                notice.tone === "warning" && "bg-destructive/10 text-destructive",
              )}
            >
              <notice.icon className="mt-0.5 size-4 shrink-0" />
              <p>{notice.text}</p>
            </div>
          ) : null}

          {payNotice ? (
            <div
              role="status"
              className={cn(
                "flex gap-3 rounded-xl p-3 text-sm",
                payNotice.tone === "good" && "bg-success/10 text-success",
                payNotice.tone === "muted" && "bg-muted text-muted-foreground",
              )}
            >
              <payNotice.icon className="mt-0.5 size-4 shrink-0" />
              <p>{payNotice.text}</p>
            </div>
          ) : null}

          {view.subscription ? (
            <SubscriptionPanel
              token={view.token}
              subscription={view.subscription}
              companyName={view.company.name}
              preview={preview}
            />
          ) : null}

          {view.payNow && !justPaid ? (
            <PayNow
              token={view.token}
              amount={view.payAmount ?? view.amount}
              open={payReturn === "open"}
              preview={preview}
              subscribe={
                view.subscription?.consentText
                  ? {
                      consentText: view.subscription.consentText,
                      first: view.subscription.status === "pending",
                    }
                  : null
              }
            />
          ) : null}

          {view.quote?.canAnswer ? <QuoteAnswer token={view.token} disabled={preview} /> : null}

          {view.paymentInstructions ? (
            <div className="grid gap-1.5">
              <h2 className="font-medium text-sm">How to pay</h2>
              <p className="whitespace-pre-line text-muted-foreground text-sm leading-relaxed">
                {view.paymentInstructions}
              </p>
            </div>
          ) : null}

          <Button asChild variant="secondary" className="w-full">
            <a href={`${view.pdfUrl}?download=1`}>
              <Download />
              Download PDF
            </a>
          </Button>

          {view.files?.length ? (
            <div className="grid gap-2">
              <h2 className="font-medium text-sm">Attached files</h2>
              <ul className="grid gap-1.5">
                {view.files.map((f) => (
                  <li key={f.id}>
                    <a
                      href={`${f.url}?download=1`}
                      className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors hover:bg-muted/50"
                    >
                      <Paperclip className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">{f.name}</span>
                      <span className="shrink-0 text-muted-foreground text-xs">{f.size}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <Contact company={view.company} />
        </section>

        <section
          aria-label="The document"
          className="fade-in-0 grid animate-in gap-3 [animation-delay:80ms]"
        >
          <PreviewFrame
            html={view.html}
            title={view.title}
            pages={1.3}
            interactive
            className="shadow-sm"
          />
          <a
            href={view.pdfUrl}
            target="_blank"
            rel="noreferrer"
            className="justify-self-center text-muted-foreground text-xs hover:text-foreground"
          >
            Open the PDF in a new tab
          </a>
        </section>
      </main>

      <footer className="mx-auto max-w-5xl px-4 pb-10 text-center text-muted-foreground text-xs sm:px-6">
        {view.badge ? (
          <a
            href="https://bookalyze.com/invoicing?ref=hosted"
            className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 hover:text-foreground"
          >
            Made with <span className="font-medium text-foreground">Bookalyze</span>
          </a>
        ) : null}
      </footer>
    </div>
  );
}

type Notice = { tone: "good" | "muted" | "warning"; text: string; icon: typeof CheckCircle2 };

function payNoticeFor(payReturn: PayReturn, view: HostedView): Notice | null {
  switch (payReturn) {
    case "paid":
      return view.state === "paid"
        ? null
        : {
            tone: "good",
            icon: CheckCircle2,
            text: view.subscription?.consentText
              ? "Thank you, your payment went through and your card is saved for this subscription. It can take a minute to show here, and a receipt is on its way."
              : "Thank you, your payment went through. It can take a minute to show here, and a receipt is on its way.",
          };
    case "cancelled":
      return view.payNow
        ? { tone: "muted", icon: Info, text: "Payment cancelled. Nothing was charged." }
        : null;
    case "unavailable":
      return {
        tone: "muted",
        icon: Info,
        text: `Card payment isn't available for this right now. Use the payment details below, or contact ${view.company.name}.`,
      };
    case "busy":
      return { tone: "muted", icon: Info, text: "Too many tries. Wait a minute and try again." };
    default:
      return null;
  }
}

function noticeFor(view: HostedView): Notice | null {
  const answered = view.quote?.answer;
  switch (view.state) {
    case "paid":
      return {
        tone: "good",
        icon: CheckCircle2,
        text:
          view.kind === "sales_receipt"
            ? "Paid in full. Thank you."
            : "Paid in full. Thank you, nothing more to do.",
      };
    case "void":
      return {
        tone: "muted",
        icon: Ban,
        text: `This ${view.kindLabel.toLowerCase()} was cancelled. There's nothing to pay.`,
      };
    case "expired":
      return {
        tone: "muted",
        icon: Clock,
        text: `This quote has expired. Ask ${view.company.name} for a new one.`,
      };
    case "accepted":
    case "converted":
      return {
        tone: "good",
        icon: CheckCircle2,
        text: answered
          ? `Accepted${answered.name ? ` by ${answered.name}` : ""} on ${answered.on}. ${view.company.name} will be in touch.`
          : "Accepted.",
      };
    case "declined":
      return {
        tone: "muted",
        icon: XCircle,
        text: answered
          ? `Declined${answered.name ? ` by ${answered.name}` : ""} on ${answered.on}.`
          : "Declined.",
      };
    case "overdue":
      return {
        tone: "warning",
        icon: Clock,
        text: `This is ${view.daysLate} ${view.daysLate === 1 ? "day" : "days"} past its due date. Please pay as soon as you can.`,
      };
    default:
      return null;
  }
}

function Contact({ company }: { company: HostedView["company"] }) {
  if (!company.email && !company.phone && !company.website) return null;
  const site = company.website
    ? company.website.startsWith("http")
      ? company.website
      : `https://${company.website}`
    : null;
  return (
    <div className="grid gap-2 text-sm">
      <h2 className="font-medium">Questions?</h2>
      <ul className="grid gap-1.5 text-muted-foreground">
        {company.email ? (
          <li>
            <a
              href={`mailto:${company.email}`}
              className="inline-flex items-center gap-2 hover:text-foreground"
            >
              <Mail className="size-4" />
              {company.email}
            </a>
          </li>
        ) : null}
        {company.phone ? (
          <li>
            <a
              href={`tel:${company.phone.replace(/[^\d+]/g, "")}`}
              className="inline-flex items-center gap-2 hover:text-foreground"
            >
              <Phone className="size-4" />
              {company.phone}
            </a>
          </li>
        ) : null}
        {site && /^https?:\/\//.test(site) ? (
          <li>
            <a
              href={site}
              rel="noreferrer noopener"
              target="_blank"
              className="inline-flex items-center gap-2 hover:text-foreground"
            >
              <Globe className="size-4" />
              {company.website}
            </a>
          </li>
        ) : null}
      </ul>
    </div>
  );
}

import { FREE_INVOICING_INFO, PLAN_PART_INFO, planSummary } from "@bookalyze/core";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/button";
import { ClosingCta } from "@/components/cta";
import { Faq, type Question } from "@/components/faq";
import { JsonLd } from "@/components/json-ld";
import { TransactionsPreview } from "@/components/previews";
import { Checklist, Section, SectionHeading } from "@/components/section";
import { SIGN_UP_URL, signUpUrl } from "@/lib/site";
import { breadcrumbs } from "@/lib/structured-data";

export const metadata: Metadata = {
  title: "Free bookkeeping software, no card required",
  description:
    "Free bookkeeping for good, no card required, for one person: transactions, bank statement uploads from any bank, reconciliation, sales tax, profit and loss, balance sheet and free invoicing. No time limit. Books Pro adds Wise sync, rules, receipts and your team for $9 a month.",
  alternates: { canonical: "/free-bookkeeping" },
};

const dollars = (amount: string) => `$${amount.replace(/\.00$/, "")}`;
const BOOKS_PRO = PLAN_PART_INFO.books;
const BOOKS_PRO_PRICE = dollars(planSummary(["books"], "month").total);

/** What the free books do, in the order someone meets them. */
const FREE_GROUPS = [
  {
    title: "Money in and out",
    points: [
      "A Transactions screen to categorise and tick reviewed in seconds",
      "Split a payment across categories, or copy one that repeats",
      "Customers and vendors, with what you've received from or paid to each",
      "Journal entries for depreciation, accruals and corrections",
    ],
  },
  {
    title: "Your bank, from its statement",
    points: [
      "Upload the statement file from any bank: match its columns once, reused every time",
      "The same file twice adds nothing twice, and possible duplicates are flagged",
      "Transfers between your own accounts matched",
      "Reconcile each account until the difference is zero",
    ],
  },
  {
    title: "Ready for your accountant",
    points: [
      "Profit and loss, balance sheet, trial balance and general ledger",
      "Sales tax: Canada's GST/HST, QST and PST, or UAE VAT",
      "Any currency, at each day's rate",
      "Every report downloads as a spreadsheet, any time",
    ],
  },
  {
    title: "Invoicing on the same books",
    points: [
      "Invoices, quotes, credit notes and every other document, free",
      "Every invoice and payment posted for you",
      "Ask ChatGPT, Claude or Gemini about your books, or have it do the work",
      "Bring your history in from Wave, QuickBooks, Xero, Zoho Books or Sage",
    ],
  },
] as const;

const FAQ: Question[] = [
  {
    q: "Is it really free?",
    a: "Yes. The books are free for good, for one person, no card required, and no time limit. There's no cap on transactions, bank accounts or reports. We make money from Books Pro and the plans for marketplace sellers, not from the free plan.",
  },
  {
    q: "What's the difference between free and Books Pro?",
    a: `The free books are complete: you bring your bank in by uploading its statement and categorise each line. Books Pro (${BOOKS_PRO_PRICE} a month per company) does the routine for you: Wise synced every day, rules that sort transactions as they arrive, receipts and bills attached to their transactions (uploaded or emailed in), and your team and accountant with their own logins.`,
  },
  {
    q: "Is it real double-entry accounting?",
    a: "Yes. Every transaction is a balanced journal entry behind a simple screen, with your own chart of accounts, and the reports an accountant expects. You never have to think in debits and credits unless you want to.",
  },
  {
    q: "Which banks work on the free plan?",
    a: "Any bank that gives you a statement file (CSV), in any currency. Download it from your bank, upload it, and match its columns once. The live Wise sync is part of Books Pro.",
  },
  {
    q: "Can my accountant see my books?",
    a: "On the free plan, download any report as a spreadsheet and send it. With Books Pro, invite your accountant to that one company: they see only that company.",
  },
  {
    q: "What happens to my data if I stop Books Pro?",
    a: "Nothing is deleted. Your books, rules and files stay, and you carry on with the free books. Add Books Pro again and everything works as before.",
  },
  {
    q: "I'm moving from Wave. Is that free too?",
    a: (
      <>
        Yes. Import your history from Wave, or from QuickBooks, Xero, Zoho Books or Sage, on any
        plan.{" "}
        <Link href="/guides/move-from-wave" className="font-medium text-primary hover:underline">
          How to move from Wave
        </Link>
      </>
    ),
  },
];

/** A bank account being reconciled: statement, books, and the difference at zero. Made-up numbers. */
function ReconcilePreview() {
  const rows = [
    ["Statement ending balance, Oct 31", "8,412.60"],
    ["Cleared in Bookalyze", "8,412.60"],
  ] as const;
  return (
    <div className="grid gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="grid gap-0.5">
        <p className="text-muted-foreground text-xs">Banking · Reconcile</p>
        <p className="font-semibold">Business chequing</p>
      </div>
      <dl className="grid gap-2 text-sm">
        {rows.map(([label, amount]) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-3 rounded-xl border px-4 py-3"
          >
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{amount}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-3 rounded-xl bg-success/10 px-4 py-3">
          <dt className="flex items-center gap-2 font-medium text-success">
            <Check className="size-4" />
            Difference
          </dt>
          <dd className="font-semibold text-success tabular-nums">0.00</dd>
        </div>
      </dl>
      <p className="text-muted-foreground text-xs">42 transactions ticked · Finish locks them</p>
    </div>
  );
}

export default function FreeBookkeepingPage() {
  return (
    <>
      <JsonLd data={[breadcrumbs([["Free bookkeeping", "/free-bookkeeping"]])]} />

      {/* Hero: what's free, beside the Transactions screen */}
      <section className="mx-auto grid max-w-6xl gap-12 px-4 pt-14 pb-24 sm:px-6 sm:pt-20 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center lg:gap-14">
        <div className="fade-in-0 slide-in-from-bottom-3 grid animate-in content-center gap-7 duration-700">
          <p className="font-medium text-primary text-sm">Free bookkeeping software</p>
          <h1 className="text-balance font-semibold text-5xl tracking-[-0.035em] sm:text-6xl lg:leading-[0.98]">
            Bookkeeping, free for good.
          </h1>
          <p className="max-w-md text-pretty text-lg leading-relaxed sm:text-xl">
            Real double-entry books for your business: your transactions, your bank statements,
            reconciled, and the reports your accountant asks for. With free invoicing on the same
            books.
          </p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={SIGN_UP_URL} size="lg">
              Start free, no card required
              <ArrowRight className="rtl:rotate-180" />
            </ButtonLink>
            <ButtonLink href="#books-pro" variant="outline" size="lg">
              What Books Pro adds
            </ButtonLink>
          </div>
          <p className="text-muted-foreground text-sm">
            No card required. No time limit. For one person.
          </p>
        </div>
        <div className="fade-in-0 slide-in-from-bottom-6 animate-in fill-mode-both delay-150 duration-700">
          <TransactionsPreview />
        </div>
      </section>

      {/* Everything that's free */}
      <Section tint className="grid gap-12">
        <SectionHeading
          eyebrow="On the free plan"
          title="Not a trial. The whole set of books."
          lead="No cap on transactions, bank accounts or reports, and nothing locked behind a time limit."
        />
        <div className="grid gap-6 sm:grid-cols-2">
          {FREE_GROUPS.map((g) => (
            <article
              key={g.title}
              className="grid content-start gap-4 rounded-2xl border bg-card p-6 shadow-xs"
            >
              <h3 className="font-semibold text-lg tracking-tight">{g.title}</h3>
              <Checklist items={g.points} />
            </article>
          ))}
        </div>
      </Section>

      {/* Reconcile */}
      <Section className="grid gap-12 lg:grid-cols-2 lg:items-center">
        <div className="grid gap-6">
          <SectionHeading
            align="start"
            eyebrow="Banking"
            title="Books that agree with your bank"
            lead="Upload a statement from any bank, sort its lines, and reconcile until the difference is zero. Reconciled lines lock, so nothing changes behind you."
          />
          <ButtonLink
            href="/guides/upload-bank-statements"
            variant="outline"
            className="justify-self-start"
          >
            How statement uploads work
            <ArrowRight className="rtl:rotate-180" />
          </ButtonLink>
        </div>
        <ReconcilePreview />
      </Section>

      {/* Books Pro */}
      <Section id="books-pro" tint className="grid gap-12">
        <SectionHeading
          eyebrow={`${BOOKS_PRO.name}, ${BOOKS_PRO_PRICE} a month`}
          title="When you'd rather it did itself"
          lead="The same books, with the routine done for you. Per company, with 30 days free on your first; stop any time and everything stays."
        />
        <div className="mx-auto grid w-full max-w-4xl gap-6 md:grid-cols-2">
          <article className="grid content-start gap-4 rounded-2xl border bg-card p-6 shadow-xs">
            <p className="flex items-baseline justify-between gap-3">
              <span className="font-semibold text-lg">{FREE_INVOICING_INFO.name}</span>
              <span className="font-semibold">Free</span>
            </p>
            <ul className="grid gap-2.5 text-sm">
              {[
                "Statements uploaded from any bank",
                "You categorise each line",
                "One person",
                "Reports downloaded for your accountant",
              ].map((p) => (
                <li key={p} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  {p}
                </li>
              ))}
            </ul>
            <ButtonLink href={SIGN_UP_URL} variant="outline" className="mt-2">
              Start free
            </ButtonLink>
          </article>
          <article className="grid content-start gap-4 rounded-2xl border border-primary/40 bg-card p-6 shadow-sm">
            <p className="flex items-baseline justify-between gap-3">
              <span className="flex items-center gap-2 font-semibold text-lg">
                <Sparkles className="size-4 text-primary" />
                {BOOKS_PRO.name}
              </span>
              <span className="tabular-nums">
                <span className="font-semibold">{BOOKS_PRO_PRICE}</span>
                <span className="text-muted-foreground text-xs"> a month</span>
              </span>
            </p>
            <ul className="grid gap-2.5 text-sm">
              {BOOKS_PRO.includes.map((p) => (
                <li key={p} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" />
                  {p}
                </li>
              ))}
            </ul>
            <ButtonLink href={signUpUrl(["books"])} className="mt-2">
              Start 30 days free
              <ArrowRight className="rtl:rotate-180" />
            </ButtonLink>
          </article>
        </div>
        <p className="text-center text-muted-foreground text-sm">
          Selling on Amazon, Walmart, Noon or eBay?{" "}
          <Link href="/pricing" className="font-medium text-primary hover:underline">
            See the plans for sellers
          </Link>
        </p>
      </Section>

      <Section className="grid gap-12">
        <SectionHeading eyebrow="Questions" title="About the free books" />
        <Faq items={FAQ} />
      </Section>

      <ClosingCta
        title="Start your books today"
        lead="Free for good, no card required. Add Books Pro whenever you want it to do the routine for you."
        href={SIGN_UP_URL}
      />
    </>
  );
}

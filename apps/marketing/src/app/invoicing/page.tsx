import { BILLING_PACKAGES, FREE_PLATFORM_FEE_PERCENT } from "@bookalyze/core";
import { ArrowRight, Check, CreditCard, Eye, Mail, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/button";
import { ClosingCta } from "@/components/cta";
import { Faq, type Question } from "@/components/faq";
import { InView } from "@/components/in-view";
import { InvoiceLive } from "@/components/invoice-live";
import { InvoicePaper } from "@/components/invoice-paper";
import { timing } from "@/components/previews";
import { Checklist, Section, SectionHeading } from "@/components/section";
import {
  DOCUMENT_KINDS,
  FREE_POINTS,
  PRO_POINTS,
  REMINDERS,
  SAMPLES,
  TEMPLATES,
} from "@/content/invoicing";
import { formatMoney, paperTotals, sampleDocument } from "@/lib/invoice";
import { INVOICING_SIGN_UP_URL, PRO_SIGN_UP_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Free invoicing software: invoices, quotes and every document",
  description:
    "Free invoicing, for good: invoices and tax invoices, quotes, credit notes, receipts, export and recurring invoices, six templates with your brand, reminders, Pay now by card and real books behind every document. Invoicing Pro from $9 a month.",
  alternates: { canonical: "/invoicing" },
};

const dollars = (amount: string) => `$${amount.replace(/\.00$/, "")}`;
const PRO = BILLING_PACKAGES.invoicing_pro;
const BOOKS_PRO = BILLING_PACKAGES.books_invoicing_pro;

const UAE = SAMPLES.find((s) => s.id === "uae") ?? SAMPLES[0];

const FAQ: Question[] = [
  {
    q: "Is it really free?",
    a: "Yes. Basic invoicing is free for good, no card required, and no trial clock: every kind of document, the six built-in templates, email, reminders, recurring invoices and the books behind them, which are free too. Invoicing Pro is for making your documents your own.",
  },
  {
    q: "What's the catch with Pay now?",
    a: `Card payments go through your own Stripe account, so Stripe's usual processing fees apply. On free invoicing, Bookalyze adds a ${FREE_PLATFORM_FEE_PERCENT}% platform fee to each card payment. Invoicing Pro adds nothing. Bank transfers and payments you record yourself never carry a fee.`,
  },
  {
    q: "Which countries' tax invoices does it make?",
    a: "Any country's: you set your tax rates, and the document says “Tax invoice” with your registration number when you're registered. The site's own examples cover the UAE, Canada, the United States and the United Kingdom, and the bilingual template prints English and Arabic on one page.",
  },
  {
    q: "Do I need the accounting too?",
    a: "No. Invoicing works on its own. Every document still posts to real double-entry books in the background, and those books are free too: switch them on when you want the accounting, and your receivables, sales and tax are already there.",
  },
  {
    q: "Can I use my own invoice design?",
    a: "With Invoicing Pro: design a template block by block, or upload your own HTML and CSS. Set a default for each document type and for each customer. If you stop paying, your templates and every document you issued stay; new documents use a built-in template.",
  },
  {
    q: "Can ChatGPT or Claude send invoices for me?",
    a: (
      <>
        Yes, on the free plan. Connect your assistant to Bookalyze, then ask in plain words: it
        creates the customer if they're new, adds the lines and your tax, shows you the draft and
        sends it when you say so. Every change it makes is in your audit log.{" "}
        <Link href="/ai-invoicing" className="font-medium text-primary hover:underline">
          How AI invoicing works
        </Link>
      </>
    ),
  },
  {
    q: "I sell on Amazon. Is this the same as buyer invoices?",
    a: "Buyer invoices are moving into Invoicing: the same numbering, the same templates (there's one for Amazon orders), and the same place to see what you've sent.",
  },
];

export default function InvoicingPage() {
  const uaeDoc = UAE ? sampleDocument(UAE, "Paid") : null;
  const uaeTotals = uaeDoc ? paperTotals(uaeDoc) : null;
  const aed = (amount: string) => formatMoney(amount, "AED");

  return (
    <>
      {/* Hero: what it is and what it costs, beside the invoice itself */}
      <section className="mx-auto grid max-w-6xl gap-12 px-4 pt-14 pb-24 sm:px-6 sm:pt-20 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-center lg:gap-14">
        <div className="fade-in-0 slide-in-from-bottom-3 grid animate-in content-center gap-7 duration-700">
          <h1 className="text-balance font-semibold text-5xl tracking-[-0.035em] sm:text-6xl lg:text-7xl lg:leading-[0.98]">
            Invoicing, free for good.
          </h1>
          <p className="max-w-md text-pretty text-lg leading-relaxed sm:text-xl">
            Invoices, quotes and every other document, in your brand and your customer's currency,
            with the tax right and the books done for you.
          </p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={INVOICING_SIGN_UP_URL} size="lg">
              Start invoicing free
              <ArrowRight className="rtl:rotate-180" />
            </ButtonLink>
            <ButtonLink href="/tools/invoice-generator" variant="outline" size="lg">
              Make one now, no sign-up
            </ButtonLink>
          </div>
          <p className="text-muted-foreground text-sm">
            No card required, no time limit. Invoicing Pro is {dollars(PRO.monthly)} a month when
            you want your own designs.
          </p>
        </div>
        <div className="fade-in-0 slide-in-from-bottom-6 animate-in fill-mode-both delay-150 duration-700">
          <InvoiceLive />
        </div>
      </section>

      {/* Every document */}
      <section id="documents" className="bg-sidebar py-24 sm:py-32">
        <div className="mx-auto grid max-w-6xl gap-14 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
          <div className="grid content-start gap-5 lg:sticky lg:top-24">
            <h2 className="text-balance font-semibold text-4xl tracking-tight sm:text-5xl">
              Every document a business sends
            </h2>
            <p className="text-pretty text-lg leading-relaxed">
              Nine kinds, one place, one numbering for each. Each knows what it does in your books,
              and turns into the next in a click: a quote into an invoice, an invoice into a credit
              note.
            </p>
            <p className="text-muted-foreground">
              And any of them on a schedule: recurring invoices run weekly, monthly or yearly, stop
              when you say, and send themselves. Or make one a{" "}
              <Link
                href="/features/subscriptions"
                className="text-foreground underline underline-offset-4"
              >
                subscription
              </Link>
              : the customer subscribes once by card, on terms you choose, and every invoice after
              that pays itself.
            </p>
          </div>
          <InView>
            <ul className="grid gap-px overflow-hidden rounded-2xl bg-border sm:grid-cols-2">
              {DOCUMENT_KINDS.map((k, i) => (
                <li
                  key={k.kind}
                  className="on-view-rise grid content-start gap-2 bg-card p-6"
                  style={timing(i * 0.05)}
                >
                  <p className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold text-lg tracking-tight">{k.name}</span>
                    <span className="text-muted-foreground text-sm" dir="rtl" lang="ar">
                      {k.arabic}
                    </span>
                  </p>
                  <p className="text-sm leading-6">{k.body}</p>
                  <p className="text-muted-foreground text-xs">In the books: {k.books}</p>
                </li>
              ))}
            </ul>
          </InView>
        </div>
      </section>

      {/* Templates */}
      <Section id="templates" className="grid gap-14">
        <div className="grid gap-5 lg:grid-cols-2 lg:items-end">
          <h2 className="text-balance font-semibold text-4xl tracking-tight sm:text-5xl">
            Six templates. Your brand on every one.
          </h2>
          <p className="text-pretty text-lg leading-relaxed lg:pb-1">
            Your logo, accent colour, letterhead and footer, set once on your Brand page. Pick a
            template per document; the preview is the PDF your customer gets.
          </p>
        </div>
        {uaeDoc ? (
          <InView className="grid grid-cols-2 gap-x-5 gap-y-10 lg:grid-cols-3">
            {TEMPLATES.map((t, i) => (
              <figure key={t.id} className="on-view-rise grid gap-4" style={timing(i * 0.07)}>
                <div
                  aria-hidden="true"
                  className="group relative aspect-[3/3.6] select-none overflow-hidden rounded-xl bg-muted p-3 sm:p-5"
                >
                  <InvoicePaper
                    doc={{ ...uaeDoc, status: undefined }}
                    template={t.id}
                    accent={ACCENTS[i]}
                    order={
                      t.id === "amazon"
                        ? { id: "406-2281943-7710326", marketplace: "Amazon.ae" }
                        : undefined
                    }
                    className="h-full rounded-md shadow-sm transition-transform duration-500 group-hover:-translate-y-1"
                    style={{ fontSize: "clamp(3.6px, 1.05vw, 6.2px)" }}
                  />
                </div>
                <figcaption className="grid gap-1">
                  <span className="font-semibold">{t.name}</span>
                  <span className="text-muted-foreground text-sm leading-6">{t.body}</span>
                </figcaption>
              </figure>
            ))}
          </InView>
        ) : null}
        <div className="flex flex-col gap-5 rounded-2xl bg-sidebar p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <p className="max-w-2xl text-pretty">
            <span className="font-semibold">Want your own?</span> Invoicing Pro adds a designer to
            build a template block by block, or upload your own HTML and CSS, with custom fields and
            labels you can rename or translate.
          </p>
          <ButtonLink href="/features/invoice-templates" variant="outline">
            About templates
            <ArrowRight className="rtl:rotate-180" />
          </ButtonLink>
        </div>
      </Section>

      {/* Tax per country */}
      <section id="tax" className="bg-foreground py-24 text-background sm:py-32">
        <div className="mx-auto grid max-w-6xl gap-14 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start">
          <div className="grid content-start gap-5">
            <h2 className="text-balance font-semibold text-4xl tracking-tight sm:text-5xl">
              The right invoice for your country
            </h2>
            <p className="text-pretty text-background/80 text-lg leading-relaxed">
              Your tax rates, your registration number, your currency. “Tax invoice” when you're
              registered, with tax shown the way your tax office wants it.
            </p>
            <ul className="grid gap-3 text-background/85 text-sm leading-6">
              <li>
                Totals are exact: tax is worked out once per rate, not line by line, so a long
                invoice never gathers rounding cents.
              </li>
              <li>
                Any currency, rounded to its own decimals: three for Kuwaiti dinars, none for yen,
                with the exchange rate on the day you issue it.
              </li>
              <li>
                Prices with or without tax, several rates on one line, discounts and shipping.
              </li>
            </ul>
          </div>
          <dl className="grid gap-px overflow-hidden rounded-2xl bg-background/15">
            {SAMPLES.map((s) => (
              <div
                key={s.id}
                className="grid gap-1 bg-foreground p-5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-5 sm:p-6"
              >
                <dt className="font-semibold">{s.label}</dt>
                <dd className="grid gap-1">
                  <span>
                    {s.title}
                    {s.arabicTitle ? (
                      <span className="mx-2 text-background/70" dir="rtl" lang="ar">
                        {s.arabicTitle}
                      </span>
                    ) : null}{" "}
                    · {s.tax.name} {s.tax.rate}% · {s.currency}
                  </span>
                  <span className="text-background/70 text-sm">{s.rule}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Sending and getting paid */}
      <Section id="paid" className="grid gap-14">
        <div className="grid max-w-3xl gap-5">
          <h2 className="text-balance font-semibold text-4xl tracking-tight sm:text-5xl">
            Send it. See it opened. Get paid.
          </h2>
          <p className="text-pretty text-lg leading-relaxed">
            Every document goes by email with its PDF and a link to its own page, where your
            customer can download it, accept a quote, or pay by card.
          </p>
        </div>
        <InView className="grid gap-5 md:grid-cols-3">
          {[
            {
              icon: Mail,
              title: "Emailed with the PDF",
              body: "From Bookalyze, in your name, with a link to the document's own page.",
            },
            {
              icon: Eye,
              title: "Viewed, and you know",
              body: "The document shows when your customer opened it, so you never wonder whether it arrived.",
            },
            {
              icon: CreditCard,
              title: "Paid by card",
              body: `Pay now through your own Stripe account, once or as a subscription. The payment is recorded and posted on its own. ${FREE_PLATFORM_FEE_PERCENT}% platform fee on free; none on Pro.`,
            },
          ].map((s, i) => (
            <div
              key={s.title}
              className="on-view-rise grid content-start gap-3 rounded-2xl bg-sidebar p-6"
              style={timing(i * 0.08)}
            >
              <s.icon className="size-5 text-primary" />
              <h3 className="font-semibold text-lg">{s.title}</h3>
              <p className="text-sm leading-6">{s.body}</p>
            </div>
          ))}
        </InView>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-center">
          <div className="grid gap-2">
            <h3 className="font-semibold text-2xl tracking-tight">
              Reminders, without the awkward email
            </h3>
            <p className="text-muted-foreground leading-relaxed">
              A polite nudge on a schedule, and it stops the moment the invoice is paid. With Pro,
              write your own, set your own days, and add late fees or early-payment discounts.
            </p>
          </div>
          <InView>
            <ol className="relative grid grid-cols-4 gap-2">
              <span
                aria-hidden="true"
                className="on-view-grow-x absolute inset-x-[12.5%] top-5 h-0.5 bg-primary/25"
              />
              {REMINDERS.map((r, i) => (
                <li
                  key={r.day}
                  className="on-view-rise relative grid justify-items-center gap-2 text-center"
                  style={timing(0.2 + i * 0.12)}
                >
                  <span className="flex size-10 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground text-sm tabular-nums">
                    {r.day}
                  </span>
                  <span className="text-xs leading-5 sm:text-sm">{r.label}</span>
                </li>
              ))}
            </ol>
          </InView>
        </div>
      </Section>

      {/* In the books */}
      {uaeTotals ? (
        <section id="books" className="bg-sidebar py-24 sm:py-32">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:items-center lg:gap-16">
            <div className="grid content-start gap-5">
              <h2 className="text-balance font-semibold text-4xl tracking-tight sm:text-5xl">
                Already in your books
              </h2>
              <p className="text-pretty text-lg leading-relaxed">
                Issue an invoice and it posts to real double-entry books: what you're owed, your
                sales, the tax you collected. A payment clears it. A credit note reverses it.
              </p>
              <Checklist
                items={[
                  "Quotes, proformas and delivery notes never post; they're only documents",
                  "Bank deposits matched to the invoices they pay",
                  "Who owes you what, sales by customer and by item, and a tax summary",
                  "Add the accounting any time; your history is already there",
                ]}
              />
            </div>
            <div
              aria-hidden="true"
              className="grid gap-4 rounded-2xl bg-card p-5 text-sm shadow-primary/10 shadow-xl ring-1 ring-border sm:p-7"
            >
              <p className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">INV-2026-0142 issued</span>
                <span className="text-muted-foreground text-xs">Journal entry · made up</span>
              </p>
              <table className="w-full tabular-nums">
                <thead className="text-muted-foreground text-xs">
                  <tr>
                    <th className="pb-2 text-start font-normal">Account</th>
                    <th className="pb-2 text-end font-normal">Debit</th>
                    <th className="pb-2 text-end font-normal">Credit</th>
                  </tr>
                </thead>
                <tbody className="[&_td]:py-2">
                  <tr>
                    <td>Accounts receivable</td>
                    <td className="text-end">{aed(uaeTotals.total)}</td>
                    <td />
                  </tr>
                  <tr>
                    <td className="ps-4">Sales</td>
                    <td />
                    <td className="text-end">{aed(uaeTotals.net)}</td>
                  </tr>
                  <tr>
                    <td className="ps-4">VAT payable</td>
                    <td />
                    <td className="text-end">{aed(uaeTotals.taxTotal)}</td>
                  </tr>
                </tbody>
              </table>
              <p className="flex items-center gap-2 rounded-lg bg-success/12 px-3 py-2 text-success">
                <Check className="size-4" />
                Paid by card: Stripe clearing {aed(uaeTotals.total)}, receivable cleared
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {/* AI agents */}
      <Section id="ai" className="grid gap-12 lg:grid-cols-2 lg:items-center lg:gap-16">
        <div
          aria-hidden="true"
          className="grid gap-3 rounded-2xl bg-sidebar p-5 text-sm sm:p-7 lg:order-last"
        >
          <p className="ms-auto max-w-[88%] rounded-2xl rounded-ee-md bg-primary px-4 py-2.5 text-primary-foreground">
            Invoice Al Noor Trading for yesterday's half-day shoot, 24 retouched images and a
            12-month licence. Due in 30 days. Email it to them.
          </p>
          <p className="flex flex-wrap gap-1.5">
            {["create_invoice", "send_document"].map((t) => (
              <span
                key={t}
                className="rounded-md bg-card px-2 py-1 text-muted-foreground text-xs ring-1 ring-border"
              >
                {t}
              </span>
            ))}
          </p>
          <p className="max-w-[92%] rounded-2xl rounded-es-md bg-card px-4 py-3 leading-6 ring-1 ring-border">
            Here's the draft: tax invoice INV-2026-0142, three lines,{" "}
            {uaeTotals ? aed(uaeTotals.total) : ""} with 5% VAT, due 29 December. Shall I send it to
            accounts@alnoor.example?
          </p>
          <p className="ms-auto rounded-2xl rounded-ee-md bg-primary px-4 py-2.5 text-primary-foreground">
            Yes, send it.
          </p>
          <p className="flex items-center gap-2 text-success text-xs">
            <Check className="size-3.5" />
            Sent with the PDF and a Pay now link
          </p>
        </div>
        <div className="grid content-start gap-6">
          <h2 className="text-balance font-semibold text-4xl tracking-tight sm:text-5xl">
            Or just ask ChatGPT or Claude
          </h2>
          <p className="text-pretty text-lg leading-relaxed">
            Connect your assistant once and invoice in a sentence. It finds the customer or adds a
            new one, uses your saved items and tax rates, shows you the draft, and sends it when you
            say so.
          </p>
          <Checklist
            items={[
              "Every document kind, from quotes to credit notes, and recurring invoices",
              "Record a payment, send a statement, ask who owes you",
              "Under the same rules as the app, and every change in your audit log",
              "For developers: the same tools on MCP and the REST API",
            ]}
          />
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/ai-invoicing" variant="outline">
              <Sparkles />
              About AI invoicing
            </ButtonLink>
            <ButtonLink href="/guides/invoice-from-claude" variant="ghost">
              Set it up in Claude
            </ButtonLink>
          </div>
        </div>
      </Section>

      {/* Free and Pro */}
      <section id="pricing" className="bg-sidebar py-24 sm:py-32">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6">
          <div className="grid max-w-3xl gap-5">
            <h2 className="text-balance font-semibold text-4xl tracking-tight sm:text-5xl">
              Free does the job. Pro makes it yours.
            </h2>
            <p className="text-pretty text-lg leading-relaxed">
              The difference is mostly the design: free invoicing has the six templates; Pro adds
              your own, and the extras that come with sending a lot of invoices.
            </p>
          </div>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <article
              aria-label="Invoicing"
              className="grid content-start gap-6 rounded-3xl bg-card p-7 ring-1 ring-border sm:p-9"
            >
              <div className="grid gap-1">
                <h3 className="font-semibold text-2xl tracking-tight">Invoicing</h3>
                <p className="flex items-baseline gap-2">
                  <span className="font-semibold text-5xl tracking-tight">$0</span>
                  <span className="text-muted-foreground">for good, no card required</span>
                </p>
              </div>
              <Checklist items={FREE_POINTS} />
              <ButtonLink href={INVOICING_SIGN_UP_URL} size="lg" className="sm:w-fit">
                Start invoicing free
                <ArrowRight className="rtl:rotate-180" />
              </ButtonLink>
            </article>
            <article
              aria-label="Invoicing Pro"
              className="grid content-start gap-6 rounded-3xl bg-primary p-7 text-primary-foreground sm:p-9"
            >
              <div className="grid gap-1">
                <h3 className="font-semibold text-2xl tracking-tight">Invoicing Pro</h3>
                <p className="flex items-baseline gap-2">
                  <span className="font-semibold text-5xl tracking-tight">
                    {dollars(PRO.monthly)}
                  </span>
                  <span className="text-primary-foreground/80">
                    a month, or {dollars(PRO.yearly)} a year
                  </span>
                </p>
              </div>
              <p className="font-medium">Everything in Invoicing, plus</p>
              <ul className="grid gap-2.5 text-sm leading-6">
                {PRO_POINTS.map((p) => (
                  <li key={p} className="flex gap-2.5">
                    <Check className="mt-1 size-4 shrink-0" />
                    {p}
                  </li>
                ))}
              </ul>
              <ButtonLink href={PRO_SIGN_UP_URL} variant="inverse" size="lg" className="sm:w-fit">
                Start with Invoicing Pro
                <ArrowRight className="rtl:rotate-180" />
              </ButtonLink>
              <p className="text-primary-foreground/85 text-sm leading-6">
                With Books Pro (bank sync, rules, receipts and a team): both for{" "}
                {dollars(BOOKS_PRO.monthly)} a month. Included when you take everything.{" "}
                <Link href="/pricing" className="font-medium underline underline-offset-4">
                  Compare plans
                </Link>
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* Questions */}
      <Section className="grid gap-12">
        <SectionHeading title="Questions about invoicing" />
        <Faq items={FAQ} />
        <p className="text-center text-muted-foreground text-sm">
          More in the{" "}
          <Link href="/guides#invoicing" className="font-medium text-primary hover:underline">
            invoicing guides
          </Link>{" "}
          and on the{" "}
          <Link href="/blog" className="font-medium text-primary hover:underline">
            blog
          </Link>
          .
        </p>
      </Section>

      <ClosingCta
        title="Send your first invoice today"
        lead="Free for good, no card required. Set up your company, add your logo, and your first invoice is a minute away."
        href={INVOICING_SIGN_UP_URL}
        action="Start invoicing free"
      />
    </>
  );
}

/** Sample accent colours for the gallery: a company's Brand colour, made up. */
const ACCENTS = [
  "oklch(0.51 0.18 275)",
  "oklch(0.45 0.09 200)",
  "oklch(0.3 0.02 280)",
  "oklch(0.55 0.17 30)",
  "oklch(0.45 0.1 160)",
  "oklch(0.35 0.08 250)",
];

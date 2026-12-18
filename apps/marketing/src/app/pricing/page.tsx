import type { Metadata } from "next";
import Link from "next/link";
import { ClosingCta } from "@/components/cta";
import { CustomerReviews } from "@/components/customer-reviews";
import { Faq, type Question } from "@/components/faq";
import { JsonLd } from "@/components/json-ld";
import { Checklist, Section, SectionHeading } from "@/components/section";
import { publishedReviews } from "@/lib/reviews";
import { CONTACT_EMAIL, SELLER_SIGN_UP_URL } from "@/lib/site";
import { breadcrumbs, softwareApplication } from "@/lib/structured-data";
import { PricingTable } from "./pricing-table";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Bookkeeping and invoicing free for good for one person, no card required. Then tick what each company uses: Books Pro $9, Marketplaces +$10, Stock +$8, Review requests +$5 ($9 on their own) and Invoicing Pro +$6. Everything for $29. Unlimited orders and marketplaces. Paid plans: 30 days free, cancel any time.",
  alternates: { canonical: "/pricing" },
};

const EVERY_PLAN = [
  "Invoicing: every document, templates, reminders and Pay now",
  "Your books: transactions, statement uploads, reconciliation and reports",
  "ChatGPT, Claude and Gemini connected, and the API + MCP server for agents",
  "As many teammates as you need, on any paid plan",
  "No limits on orders, marketplaces or bank accounts",
  "No order-volume tiers: the price doesn't grow with your sales",
  "Every report downloads as a spreadsheet, any time",
] as const;

const FAQ: Question[] = [
  {
    q: "What's free, and what does Books Pro add?",
    a: "Your books and invoicing are free for good, for one person, no card required: every kind of document, your transactions, bank statement uploads from any bank, reconciliation, profit and loss, balance sheet and sales tax reports, export, and your AI assistant. Books Pro ($9 a month per company) does the routine for you: Wise synced every day, rules that sort transactions as they arrive, receipts and bills on their transactions (uploaded or emailed in), and your team and accountant. Stop Books Pro and your books, rules and files stay.",
  },
  {
    q: "How does the free trial work?",
    a: "On a paid plan, your first company gets 30 days of everything, with nothing held back. You choose what to tick and give a card when you sign up; it's charged on day 31, then every month or year. Change plan any time before then. The free plan needs no trial, and no card required is required.",
  },
  {
    q: "Can I cancel before I'm charged?",
    a: "Yes, any time, in Plan and billing. Cancel before day 31 and nothing is charged. After that, a plan stops at the end of the month or year you've paid for, and nothing in your books is deleted.",
  },
  {
    q: "Is the trial per company?",
    a: "The 30 days are for your first company. Companies you add after that start on their plan straight away.",
  },
  {
    q: "Is invoicing really free?",
    a: "Yes. Invoicing is $0 for good, no card required, and so are your books: every kind of document, six templates, email, reminders, recurring invoices, subscriptions and Pay now (with a 1% platform fee on card payments). Every paid plan includes it too. Invoicing Pro ($9 a month on its own, $6 more with Books Pro, and included when you tick Marketplaces, Stock and Review requests) adds your own templates, no badge, no platform fee and the extras for sending a lot of invoices.",
  },
  {
    q: "Can I invoice from ChatGPT or Claude on the free plan?",
    a: (
      <>
        Yes. The MCP server and the API come with free invoicing: connect your assistant and it can
        create, send and record payments on invoices. Bulk invoicing (50 in one request) is part of
        Invoicing Pro.{" "}
        <Link href="/ai-invoicing" className="font-medium text-primary hover:underline">
          About AI invoicing
        </Link>
      </>
    ),
  },
  {
    q: "Can I buy only review requests?",
    a: "Yes. Review requests only is $9 a month per company: connect your Amazon store, its orders come in, and you send Amazon's own review requests by hand, in bulk or automatically. It includes the free books, but not Books Pro or settlements. If you want those later, tick Books Pro and Marketplaces, and your requests carry on (review requests then cost $5).",
  },
  {
    q: "What happens if I untick something later?",
    a: "Only what you untick stops: the rest keeps working exactly as before. You can change what's ticked any time in Plan and billing, and Stripe charges or credits the difference. What you drop becomes read-only, never deleted: its numbers stay in your reports and exports, and everything comes back as it was if you add it again.",
  },
  {
    q: "Is the price per company?",
    a: "Yes. Each company you run has its own plan, so a Canadian corporation can have everything ticked while a side business stays on the free plan.",
  },
  {
    q: "Which currency am I charged in?",
    a: "US dollars. The UAE dirham and Saudi riyal are pegged to the dollar, so their prices shown are exact; for other currencies, your card's bank converts at its own rate.",
  },
  {
    q: "Can I take my data with me?",
    a: "Yes. Every report, including every transaction, downloads as a spreadsheet (CSV) at any time.",
  },
  {
    q: "I have a question that isn't here.",
    a: (
      <>
        Write to us from the{" "}
        <a href="/contact" className="text-primary underline underline-offset-4">
          contact page
        </a>{" "}
        or at{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline underline-offset-4">
          {CONTACT_EMAIL}
        </a>
        . A person reads every message.
      </>
    ),
  },
];

// Published reviews come from the app; the page is rebuilt with them at most once an hour.
export const revalidate = 3600;

export default async function PricingPage() {
  const reviews = await publishedReviews();
  return (
    <>
      <JsonLd
        data={[softwareApplication(undefined, reviews), breadcrumbs([["Pricing", "/pricing"]])]}
      />
      <Section className="grid max-w-7xl gap-14">
        <div className="fade-in-0 slide-in-from-bottom-3 animate-in duration-700">
          <SectionHeading
            as="h1"
            eyebrow="Pricing"
            title="Free to start. No card required."
            lead="Your books and invoicing are free for good. Add Books Pro, your marketplaces, stock and review requests as each business needs them, with 30 days free, and untick any time: the rest keeps working."
          />
        </div>
        <div className="fade-in-0 slide-in-from-bottom-6 animate-in fill-mode-both delay-150 duration-700">
          <PricingTable />
        </div>
        <div className="mx-auto grid w-full max-w-3xl gap-4">
          <h2 className="text-center font-semibold">With every plan</h2>
          <Checklist items={EVERY_PLAN} className="mx-auto sm:grid-cols-2" />
        </div>
      </Section>

      <CustomerReviews reviews={reviews} tint />

      <Section tint={!reviews.length} className="grid gap-12">
        <SectionHeading eyebrow="Questions" title="About pricing" />
        <Faq items={FAQ} />
      </Section>

      <div className="pt-20 sm:pt-28">
        <ClosingCta title="Start with your first company" href={SELLER_SIGN_UP_URL} />
      </div>
    </>
  );
}

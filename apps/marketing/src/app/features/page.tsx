import {
  ArrowRight,
  BookOpenCheck,
  Boxes,
  Building2,
  ChartNoAxesCombined,
  FileText,
  Landmark,
  type LucideIcon,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ClosingCta } from "@/components/cta";
import { InvoiceLivePreview } from "@/components/invoicing-previews";
import {
  AssistantChatPreview,
  BankMatchPreview,
  CompaniesPreview,
  LotsPreview,
  ReorderChart,
  ReviewsPreview,
  SettlementPreview,
  StoreOrdersPreview,
  TransactionsPreview,
} from "@/components/previews";
import { Checklist, Section, SectionHeading } from "@/components/section";
import { FEATURES, type FeatureSlug, feature } from "@/content/features";
import { MARKETPLACES } from "@/content/marketplaces";
import { cn } from "@/lib/site";

export const metadata: Metadata = {
  title: "Features",
  description:
    "Free invoicing and books: every document kind, templates, Pay now, statement uploads, reconciliation and reports. Use your books from ChatGPT, Claude and Gemini. Amazon, Walmart, Noon and eBay connections, Shopify and WooCommerce orders, double-entry bookkeeping, Wise sync and bank reconciliation, buyer invoices, stock and cost of goods sold, reorder planning, automatic review requests and multi-company accounting.",
  alternates: { canonical: "/features" },
};

type Group = {
  id: string;
  icon: LucideIcon;
  title: string;
  lead: string;
  points: readonly string[];
  /** A moving picture of this part of the app. */
  picture: () => React.ReactNode;
  /** Its feature pages (/features/<slug>). */
  pages: readonly FeatureSlug[];
  /** Another page about it, beside the feature pages. */
  more?: { href: string; label: string };
};

const GROUPS: Group[] = [
  {
    id: "online-stores",
    pages: ["online-stores"],
    picture: StoreOrdersPreview,
    icon: ShoppingBag,
    title: "Online stores",
    lead: "Your own Shopify or WooCommerce store, beside your marketplaces.",
    points: [
      "Shopify and WooCommerce orders and refunds, a few times a day",
      "Connected with a read-only key you make yourself: no plugin, nothing to approve",
      "Store SKUs linked to the same products and stock as your marketplace listings",
      "One Orders list and one cost of goods sold for everything you sell",
      "A custom-built site added as a channel today; its orders come next",
    ],
    more: { href: "/online-stores", label: "Shopify, WooCommerce and custom sites" },
  },
  {
    id: "ai",
    pages: ["ai-assistants"],
    picture: AssistantChatPreview,
    icon: Sparkles,
    title: "AI assistants",
    lead: "Your books inside ChatGPT, Claude and Gemini. Ask, and let it do the bookkeeping.",
    points: [
      "Connect ChatGPT, Claude or Gemini in a minute, from Settings → AI assistants",
      "Ask in plain words: profit, payouts, what's uncategorised, any report",
      "Let it categorise, reconcile, upload statements and post entries",
      "Invoice a client in one sentence: it drafts, shows you, then sends",
      "Read-only or read and write, for the companies you choose, every change audited",
    ],
    more: { href: "/ai-invoicing", label: "AI invoicing" },
  },
  {
    id: "invoicing",
    pages: ["invoicing", "invoice-templates", "online-payments", "subscriptions"],
    picture: InvoiceLivePreview,
    icon: FileText,
    title: "Invoicing",
    lead: "Invoices, quotes and every other document, free for good, with the books done for you.",
    points: [
      "Invoices and tax invoices, quotes accepted online, proformas, credit and debit notes",
      "Sales receipts, delivery notes, export and deposit invoices, and recurring invoices",
      "Six templates with your brand; your own designs with Invoicing Pro",
      "Email with the PDF, a page per document with view tracking, and reminders",
      "Pay now by card through your own Stripe account",
      "Subscriptions: customers subscribe once and every invoice pays itself",
      "Any currency, exact totals and the right tax for your country, posted to your books",
      "Create and send invoices from Claude, ChatGPT or Cursor",
    ],
    more: { href: "/ai-invoicing", label: "Invoicing from AI assistants" },
  },
  {
    id: "accounting",
    pages: ["bookkeeping"],
    picture: TransactionsPreview,
    icon: BookOpenCheck,
    title: "Accounting",
    lead: "Real double-entry books, without having to think in debits and credits.",
    points: [
      "A Transactions screen to review, categorise and approve in seconds",
      "Your own chart of accounts, started from a sensible template",
      "Receipts and files on every transaction",
      "Customers and vendors",
      "Buyer tax invoices from the order in seconds, sent to the buyer through Amazon",
      "Sales tax: rates, what you collected and what you can claim back",
      "Profit and loss, balance sheet, trial balance and general ledger",
      "Any currency, with each day's exchange rate",
      "Close a period so nothing changes behind you",
      "Import your history from Wave, or any spreadsheet",
    ],
  },
  {
    id: "banking",
    pages: ["bank-reconciliation"],
    picture: BankMatchPreview,
    icon: Landmark,
    title: "Banking",
    lead: "Every account in one place, agreeing with the bank.",
    points: [
      "Wise syncs on its own, in every currency you hold",
      "Upload statements from any other bank",
      "Duplicates spotted before they reach your books",
      "Rules that categorise the routine, and suggest new rules",
      "Transfers between your own accounts matched for you",
      "Reconcile each account against its statement",
    ],
  },
  {
    id: "inventory",
    pages: ["stock-and-cost-of-goods"],
    picture: LotsPreview,
    icon: Boxes,
    title: "Stock and cost of goods sold",
    lead: "Know what each sale really cost, down to freight and duties.",
    points: [
      "Products, with each marketplace SKU linked to them",
      "Bundles and multi-packs",
      "Purchase orders to suppliers, delivered in parts, paid in instalments",
      "Fill in a purchase order from an Alibaba.com receipt",
      "Freight, duties and prep added to each delivery's cost",
      "Stock costed first-in first-out, with cost of goods sold posted monthly",
      "Amazon's FBA and Noon's FBN stock movements: returns and losses",
      "What Amazon (FBA), Noon (FBN) and Walmart (WFS) hold, beside your own stock",
    ],
  },
  {
    id: "reorder",
    pages: ["reorder", "channel-profit"],
    picture: ReorderChart,
    icon: ChartNoAxesCombined,
    title: "Profit and reorder",
    lead: "See what's earning, and order before you run out.",
    points: [
      "Channel profit: sales, fees, cost of goods and your own costs, per marketplace",
      "Each listing's price next to its cost, fees and profit",
      "When each product runs out at the pace it's selling",
      "How many to order, and by when, with lead times, minimums and cartons",
      "One click from a reorder line to a purchase order",
    ],
  },
  {
    id: "reviews",
    pages: ["review-requests", "listing-watch"],
    picture: ReviewsPreview,
    icon: Star,
    title: "Reviews and listings",
    lead: "Small jobs that used to take an afternoon.",
    points: [
      "Amazon's own review request, sent at the right time",
      "Hundreds of orders at once, or automatically every day",
      "Eligibility checked for you, with Amazon's answer on each order",
      "Listing watch: an email when an Amazon listing's price, featured offer or rank changes",
    ],
  },
  {
    id: "companies",
    pages: ["multi-company"],
    picture: CompaniesPreview,
    icon: Building2,
    title: "Every company you run",
    lead: "One login for all of your businesses, each completely separate.",
    points: [
      "Each company with its own country, currency, tax and financial year",
      "Invite people to one company, with the role they need",
      "Turn on only the parts each business uses",
      "Company profile, documents and a compliance calendar with reminders",
      "A record of every change: who, what and when",
    ],
  },
];

export default function FeaturesPage() {
  return (
    <>
      <section className="mx-auto grid max-w-6xl gap-10 px-4 pt-16 sm:px-6 sm:pt-24">
        <div className="fade-in-0 slide-in-from-bottom-3 animate-in duration-700">
          <SectionHeading
            as="h1"
            eyebrow="Features"
            title="Everything from the marketplace payout to the balance sheet"
            lead="Bookalyze connects your marketplaces and banks, keeps proper books, and tracks the stock in between."
          />
        </div>
        <nav aria-label="On this page" className="flex flex-wrap justify-center gap-2">
          {[{ id: "marketplaces", title: "Marketplaces" }, ...GROUPS].map((g) => (
            <a
              key={g.id}
              href={`#${g.id}`}
              className="rounded-full border bg-card px-3.5 py-1.5 text-sm shadow-xs hover:bg-accent hover:text-accent-foreground"
            >
              {g.title}
            </a>
          ))}
        </nav>
      </section>

      <Section id="marketplaces" className="grid gap-12 lg:grid-cols-2 lg:items-start">
        <div className="grid gap-8">
          <GroupHeading
            icon={Store}
            title="Marketplaces"
            lead="The heart of Bookalyze: each marketplace's money, in your books and matched to your bank."
          />
          <FeatureLinks slugs={["settlements-and-payouts", "amazon-invoices"]} />
          {MARKETPLACES.map((m) => (
            <div key={m.slug} className="grid gap-3">
              <h3 className="font-semibold text-lg">
                <Link
                  href={`/marketplaces/${m.slug}`}
                  className="underline-offset-4 hover:text-primary hover:underline"
                >
                  {m.name}
                </Link>
                <span className="ms-2 font-normal text-muted-foreground text-sm">{m.where}</span>
              </h3>
              <Checklist items={m.brings} />
              <p className="text-muted-foreground text-sm">{m.connect}</p>
            </div>
          ))}
        </div>
        <div className="lg:sticky lg:top-24">
          <SettlementPreview />
        </div>
      </Section>

      {GROUPS.map((g, i) => (
        <Section
          key={g.id}
          id={g.id}
          tint={i % 2 === 0}
          className="grid gap-12 lg:grid-cols-2 lg:items-center"
        >
          <div className={cn("grid gap-8", i % 2 === 1 && "lg:order-last")}>
            <GroupHeading icon={g.icon} title={g.title} lead={g.lead} />
            <Checklist items={g.points} />
            <FeatureLinks slugs={g.pages} more={g.more} />
          </div>
          <g.picture />
        </Section>
      ))}

      <Section tint className="grid gap-12">
        <SectionHeading eyebrow="In detail" title="Each feature, on its own page" />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <li
              key={f.slug}
              className="group relative grid content-start gap-2 rounded-2xl border bg-card p-5 shadow-xs transition-shadow hover:shadow-md"
            >
              <p className="flex items-center justify-between gap-2 font-semibold">
                <Link href={`/features/${f.slug}`} className="after:absolute after:inset-0">
                  {f.name}
                </Link>
                <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary rtl:rotate-180" />
              </p>
              <p className="text-muted-foreground text-sm leading-6">{f.tagline}</p>
            </li>
          ))}
        </ul>
      </Section>

      <div className="pt-20 sm:pt-28">
        <ClosingCta />
      </div>
    </>
  );
}

/** Links from a group to its feature pages. */
function FeatureLinks({
  slugs,
  more,
}: {
  slugs: readonly FeatureSlug[];
  more?: { href: string; label: string };
}) {
  const links = [
    ...slugs.map((slug) => ({ href: `/features/${slug}`, label: feature(slug)?.name ?? slug })),
    ...(more ? [more] : []),
  ];
  return (
    <p className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline"
        >
          {l.label}
          <ArrowRight className="size-3.5 rtl:rotate-180" />
        </Link>
      ))}
    </p>
  );
}

function GroupHeading({
  icon: Icon,
  title,
  lead,
}: {
  icon: LucideIcon;
  title: string;
  lead: string;
}) {
  return (
    <div className="grid gap-3">
      <span className="flex size-11 items-center justify-center rounded-xl bg-linear-to-br from-primary to-primary/70 text-primary-foreground shadow-md shadow-primary/20">
        <Icon className="size-5" />
      </span>
      <h2 className="font-semibold text-2xl tracking-tight sm:text-3xl">{title}</h2>
      <p className="max-w-xl text-muted-foreground leading-relaxed">{lead}</p>
    </div>
  );
}

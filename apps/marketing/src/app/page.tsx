import {
  ArrowRight,
  BookOpenCheck,
  Boxes,
  ChartNoAxesCombined,
  FileText,
  Landmark,
  LockKeyhole,
  ReceiptText,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { ButtonLink } from "@/components/button";
import { CountryCards } from "@/components/countries";
import { ClosingCta } from "@/components/cta";
import { CustomerReviews } from "@/components/customer-reviews";
import { Faq, type Question } from "@/components/faq";
import { MoneyFlow } from "@/components/flow";
import { InView } from "@/components/in-view";
import { InvoiceLivePreview } from "@/components/invoicing-previews";
import { JsonLd } from "@/components/json-ld";
import { MarketplaceCards } from "@/components/marketplaces";
import { PainsGrid } from "@/components/pains";
import {
  AssistantChatPreview,
  CompaniesPreview,
  DropshipPreview,
  InvoicePreview,
  PayoutsPreview,
  ProductProfitPreview,
  ProfitWaterfall,
  ReviewsPreview,
  timing,
  WisePreview,
} from "@/components/previews";
import { Checklist, Section, SectionHeading } from "@/components/section";
import { WebsiteCards } from "@/components/websites";
import { publishedReviews } from "@/lib/reviews";
import { cn, SIGN_UP_URL } from "@/lib/site";
import { softwareApplication } from "@/lib/structured-data";

const CONNECTS = [
  "ChatGPT",
  "Claude",
  "Gemini",
  "Amazon",
  "Walmart",
  "Noon",
  "eBay",
  "Wise",
  "Any bank by statement",
  "Wave (import)",
];

/** The things the owner wants every visitor to see, in the hero and in their own sections. */
const HIGHLIGHTS = [
  { icon: Sparkles, label: "In ChatGPT, Claude and Gemini", href: "#ai" },
  { icon: ReceiptText, label: "Free books and invoicing", href: "#invoicing" },
  { icon: Star, label: "Automatic reviews", href: "#reviews" },
  { icon: Truck, label: "Dropshipping on eBay", href: "#dropshipping" },
  { icon: Landmark, label: "Wise bank sync", href: "#wise" },
  { icon: FileText, label: "Buyer invoices", href: "#invoices" },
] as const;

/** What an assistant can do once it's connected: the home page's AI section. */
const AI_CAN = [
  "Ask in plain words: profit last month, what each marketplace really paid, what's still uncategorised",
  "Let it do the work: categorise transactions, reconcile a bank account, upload a statement, post a journal entry",
  "Invoice a client in one sentence: it finds the customer, adds your tax, shows you the draft and sends it",
  "Every report on request: profit and loss, balance sheet, trial balance, sales tax",
  "Never more than you allow: read-only or read and write, all companies or just some, disconnect any time",
] as const;

const ASSISTANT_NAMES = [
  "ChatGPT",
  "Claude",
  "Gemini",
  "Claude Code",
  "Cursor",
  "VS Code",
] as const;

const FEATURES = [
  {
    icon: ReceiptText,
    title: "Free invoicing and books",
    body: "Invoices, quotes, credit notes and every other document, with your brand, Pay now and reminders, and the books behind them. Free for good, for one person.",
  },
  {
    icon: Sparkles,
    title: "Works in your AI assistant",
    body: "Connect ChatGPT, Claude or Gemini in a minute and ask about your books, or have it categorise and reconcile for you, under the same rules as the app.",
  },
  {
    icon: BookOpenCheck,
    title: "Proper bookkeeping",
    body: "Double-entry books behind a simple Transactions screen, with profit and loss, balance sheet and sales tax reports. Free to start; Books Pro adds receipts on every line.",
  },
  {
    icon: Landmark,
    title: "Banks that reconcile",
    body: "Upload any bank's statement free and reconcile it. Books Pro syncs Wise on its own and lets rules sort the routine; transfers between your own accounts are matched.",
  },
  {
    icon: Boxes,
    title: "Stock and cost of goods",
    body: "Purchase orders with freight and duties, stock costed first-in first-out, cost of goods sold every month, and when to reorder each product.",
  },
  {
    icon: ChartNoAxesCombined,
    title: "Profit after ads",
    body: "Every product's profit after fees, landed cost and its own Amazon ads, with its break-even ACOS. The ones losing money first.",
  },
  {
    icon: Star,
    title: "Reviews and listings",
    body: "Amazon's own review requests sent at the right time, in bulk or automatically, and an email when a listing you watch changes.",
  },
  {
    icon: ScrollText,
    title: "Company paperwork",
    body: "Each company's profile, documents and filing dates in one place, with email reminders before anything is due.",
  },
] as const;

const FAQ: Question[] = [
  {
    q: "Can I use Bookalyze from ChatGPT, Claude or Gemini?",
    a: "Yes. Open Settings → AI assistants in Bookalyze and connect your assistant in a minute: it signs in to Bookalyze and you choose what it may do, read-only or read and write, for all your companies or just some. Then ask in plain words, or have it categorise and reconcile for you. Every change is checked like one you'd make yourself and recorded in the audit log. Claude Code, Cursor, VS Code and Gemini CLI work too.",
  },
  {
    q: "What does it cost?",
    a: "Bookkeeping and invoicing are free for good, for one person, no card required. Books Pro, with Wise sync, rules, receipts and your team, is $9 a month per company, and the marketplace plans build on it; see Pricing. On a paid plan your first company gets 30 days free with every feature included: we take a card when you sign up and charge it on day 31, and if you cancel before then nothing is charged.",
  },
  {
    q: "Which marketplaces can I connect?",
    a: "Amazon (North America, Europe, the Middle East and the Far East), Walmart (the US, Canada and Mexico), Noon (the UAE, Saudi Arabia and Egypt) and eBay (US, Canada, UK, Australia, Germany, France, Italy and Spain).",
  },
  {
    q: "I dropship. Does Bookalyze work without stock?",
    a: "Yes. Mark the listings your supplier ships (or a whole channel) as dropship: they stay out of stock and cost of goods, and your supplier payments become the cost, counted against that channel in Channel profit. Listings you ship from your own stock keep working as usual, even on the same eBay site.",
  },
  {
    q: "Do I still need a separate bookkeeping app?",
    a: "No. Bookalyze is full double-entry accounting: chart of accounts, bank reconciliation, receipts, sales tax and financial reports. If you use Wave, you can bring your history with you.",
  },
  {
    q: "Can I run several companies in different countries?",
    a: "Yes, that's what it's built for. Each company has its own currency, tax settings, financial year, team and connections, and you switch between them in a click.",
  },
  {
    q: "Are the review requests allowed by Amazon?",
    a: "Yes. Bookalyze sends Amazon's own Request a Review, once per order, inside Amazon's window. It writes no custom emails to buyers.",
  },
  {
    q: "Is my data safe?",
    a: "Each company's data is kept apart by the database itself, access keys are encrypted before they're saved, and every change is recorded. We ask marketplaces for read-only access wherever they offer it.",
  },
];

// Published reviews come from the app; the page is rebuilt with them at most once an hour.
export const revalidate = 3600;

export default async function HomePage() {
  const reviews = await publishedReviews();
  return (
    <>
      <JsonLd data={[softwareApplication(undefined, reviews)]} />
      {/* Hero: the message centred, the product below it */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -top-40 mx-auto h-[36rem] max-w-5xl rounded-full bg-primary/15 blur-3xl"
        />
        <div className="relative mx-auto grid max-w-6xl gap-14 px-4 pt-16 pb-24 sm:px-6 sm:pt-24 sm:pb-28">
          <div className="fade-in-0 slide-in-from-bottom-3 mx-auto grid max-w-3xl animate-in justify-items-center gap-6 text-center duration-700">
            <Link
              href="/free-bookkeeping"
              className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 font-medium text-sm shadow-xs transition-colors hover:border-primary/40"
            >
              <span className="relative flex size-2">
                <span className="anim-ping absolute inline-flex size-full rounded-full bg-primary/60" />
                <span className="relative inline-flex size-2 rounded-full bg-primary" />
              </span>
              Free bookkeeping, no card required
              <ArrowRight className="size-3.5 text-muted-foreground rtl:rotate-180" />
            </Link>
            <h1 className="text-balance font-semibold text-4xl tracking-tight sm:text-5xl lg:text-6xl">
              Accounting built for Amazon, Walmart, Noon and eBay sellers.
            </h1>
            <p className="max-w-2xl text-pretty text-lg text-muted-foreground leading-relaxed">
              Every payout posted and matched to your bank, and what each channel really earned.
              From your own stock or dropshipped.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <ButtonLink href={SIGN_UP_URL} size="lg">
                Start free
                <ArrowRight className="rtl:rotate-180" />
              </ButtonLink>
              <ButtonLink href="#losing-money" variant="outline" size="lg">
                Am I making money?
              </ButtonLink>
            </div>
            <p className="text-muted-foreground text-sm">
              Free for good, no card required. Paid plans from $9 a month.
            </p>
          </div>
          <div className="fade-in-0 slide-in-from-bottom-6 mx-auto grid w-full max-w-5xl animate-in gap-6 fill-mode-both delay-150 duration-700 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start">
            <PayoutsPreview />
            <div className="hidden lg:mt-16 lg:block">
              <ProductProfitPreview />
            </div>
          </div>
          <ul className="mx-auto mt-8 flex w-full flex-wrap justify-center gap-3">
            {HIGHLIGHTS.map((h) => (
              <li key={h.href}>
                <a
                  href={h.href}
                  className="group flex items-center gap-2.5 rounded-xl border bg-card py-2 ps-2 pe-4 font-medium text-sm shadow-xs transition-colors hover:border-primary/40"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                    <h.icon className="size-4" />
                  </span>
                  {h.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Connects to */}
      <div className="border-y bg-sidebar">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 py-8 sm:flex-row sm:justify-center sm:gap-8 sm:px-6">
          <p className="shrink-0 text-muted-foreground text-sm">Connects to</p>
          <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2">
            {CONNECTS.map((name) => (
              <li key={name} className="font-semibold text-foreground/80 tracking-tight">
                {name}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* AI assistants: the headline feature */}
      <Section
        id="ai"
        className="grid gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center"
      >
        <div className="grid gap-8">
          <SectionHeading
            align="start"
            eyebrow="Bookalyze in your AI assistant"
            title="Ask ChatGPT, Claude or Gemini. Bookalyze does the bookkeeping."
            lead="Connect your assistant once and talk to your books in plain words. It reads your real numbers and can do the work, from categorising to reconciling, under the same rules as the app. You decide what it may touch."
          />
          <Checklist items={AI_CAN} />
          <ul className="flex flex-wrap gap-2" aria-label="Works with">
            {ASSISTANT_NAMES.map((name) => (
              <li
                key={name}
                className="rounded-full border bg-card px-3 py-1 font-medium text-sm shadow-xs"
              >
                {name}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={SIGN_UP_URL} size="lg">
              Start free and connect
              <ArrowRight className="rtl:rotate-180" />
            </ButtonLink>
            <ButtonLink href="/features/ai-assistants" variant="outline" size="lg">
              How it works
            </ButtonLink>
            <ButtonLink href="/ai-invoicing" variant="ghost" size="lg">
              Invoicing from AI
            </ButtonLink>
          </div>
        </div>
        <AssistantChatPreview />
      </Section>

      {/* Highlight: free invoicing */}
      <Highlight
        id="invoicing"
        tint
        reverse
        eyebrow="Free, no card required"
        title="Bookkeeping and invoicing, free for good"
        lead="Invoices, quotes and every other document your business sends, in your brand and your customer's currency, with the tax right for your country, and real books behind them. No card required, no time limit."
        points={[
          "Invoices and tax invoices, quotes accepted online, credit notes, receipts, export and recurring invoices",
          "Subscriptions: customers subscribe once, and every invoice pays itself",
          "Six templates with your logo and colours, English and Arabic included",
          "Email with the PDF, a page your customer can pay from, and reminders that chase for you",
          "Your books free too: every invoice posted, bank statements uploaded and reconciled, profit and loss and sales tax reports",
        ]}
        guide="invoicing-first-invoice"
        picture={<InvoiceLivePreview />}
        more={{ href: "/free-bookkeeping", label: "About the free books" }}
      />

      {/* The losing-money message */}
      <Section id="losing-money" className="grid gap-14 lg:grid-cols-2 lg:items-center">
        <div className="grid gap-8">
          <SectionHeading
            align="start"
            eyebrow="Are you really making money?"
            title="Many sellers find out too late"
            lead="The payout looks healthy, so the business must be too. Then every fee, refund, ad, storage charge and unit cost is set against each sale, and a channel or a product turns out to have been losing money for months."
          />
          <Checklist
            items={[
              "Channel profit for each marketplace: net from the marketplace, cost of goods sold, your own costs, profit and margin",
              "Each listing's price beside what it costs you and Amazon's fees",
              "Cost of goods from your real landed costs, not a guess",
            ]}
          />
          <ButtonLink
            href="/guides/are-you-losing-money"
            variant="outline"
            className="justify-self-start"
          >
            Find the channel that loses money
            <ArrowRight className="rtl:rotate-180" />
          </ButtonLink>
        </div>
        <ProfitWaterfall />
      </Section>

      {/* Pains → answers */}
      <Section tint className="grid gap-12">
        <SectionHeading
          eyebrow="The pains of selling online"
          title="The usual problems, answered"
          lead="Each one is a real headache for marketplace sellers. Here's what Bookalyze does about it."
        />
        <PainsGrid />
      </Section>

      {/* How the money flows */}
      <Section className="grid gap-12">
        <SectionHeading
          eyebrow="How it works"
          title="Connect once. Then it runs itself."
          lead="Every day, Bookalyze collects each marketplace's sales, fees and payouts, posts them to your books, finds each payout in your bank, and works out what you made."
        />
        <MoneyFlow />
      </Section>

      {/* Marketplaces */}
      <Section id="marketplaces" tint className="grid gap-12">
        <SectionHeading
          eyebrow="Marketplaces"
          title="Amazon, Walmart, Noon and eBay, each one fully connected"
          lead="Stop downloading reports and typing totals. Each connection keeps bringing in what your books need, and checks it adds up."
        />
        <MarketplaceCards />
      </Section>

      {/* Your own online store */}
      <Section id="online-stores" className="grid gap-12">
        <SectionHeading
          eyebrow="New: online stores"
          title="And your own Shopify or WooCommerce store"
          lead="Connect your store with a read-only key and its orders and refunds join your marketplaces': one Orders list, one stock, one cost of goods sold."
        />
        <WebsiteCards />
      </Section>

      {/* Highlight: eBay and dropshipping */}
      <Highlight
        id="dropshipping"
        reverse
        eyebrow="eBay and dropshipping"
        title="Dropshipping on eBay? Your books finally make sense"
        lead="Your supplier ships the order, so there's no stock to count, just a sale on eBay and a payment to the supplier. Bookalyze keeps those listings out of stock and cost of goods, and shows what each one really leaves you."
        points={[
          "Every eBay site you sell on: orders, fees, ads, refunds and payouts brought in each day",
          "Mark a listing as shipped by your supplier, one at a time or the whole channel; mix it with your own stock",
          "Supplier payments counted against eBay, so its profit is the real one",
          "Each month posted as one entry, and every eBay payout matched to your bank",
        ]}
        guide="dropshipping-on-ebay"
        picture={<DropshipPreview />}
      />

      {/* Highlight: review requests */}
      <Highlight
        id="reviews"
        eyebrow="Automatic review requests"
        title="Ask every Amazon buyer for a review, without lifting a finger"
        lead="Switch it on once. Bookalyze sends Amazon's own Request a Review to every eligible buyer, on the day you choose after delivery, every hour, on every marketplace."
        points={[
          "Amazon's own request: within Amazon's rules, never twice for the same order",
          "Refunded orders, A-to-z claims and chargebacks checked just before sending, and skipped",
          "Leave out replacements, business orders, promotions or any SKU",
          "Or ask hundreds of orders at once, by hand",
        ]}
        guide="automatic-review-requests"
        picture={<ReviewsPreview />}
      />

      {/* Highlight: Wise */}
      <Highlight
        id="wise"
        tint
        reverse
        eyebrow="Wise bank sync"
        title="Your Wise account, in your books every morning"
        lead="Connect Wise with a read-only token and every balance, in every currency, syncs on its own each day. Marketplace payouts find their settlement; rules sort the routine."
        points={[
          "Each Wise currency balance becomes its own bank account in your books",
          "New lines every day, no exports or typing, and possible duplicates flagged",
          "Marketplace payouts matched to their settlements; supplier payments linked to purchase orders",
          "Any other bank by statement upload, with the columns remembered",
          "Not yet: Wise profiles that need Wise's strong customer authentication (for example in the UAE); upload statements meanwhile",
        ]}
        guide="connect-wise"
        picture={<WisePreview />}
      />

      {/* Highlight: buyer invoices */}
      <Highlight
        id="invoices"
        eyebrow="Buyer invoices"
        title="Create and send a buyer's invoice in seconds"
        lead="A buyer asks for a VAT invoice? Open the order, choose Create invoice, and send it through Amazon. Arabic and English on one PDF, with your letterhead and tax number."
        points={[
          "Lines, shipping, discounts and totals come straight from the order",
          '"Tax invoice" when you\'re registered, "Invoice" when you\'re not',
          "Buyers' invoice requests collected from a forwarding address, so none are missed",
          "Your own numbering, logo and letterhead",
        ]}
        guide="buyer-invoices"
        picture={<InvoicePreview />}
      />

      {/* Countries */}
      <Section tint className="grid gap-12">
        <SectionHeading
          eyebrow="Where we work"
          title="Made for the countries where these marketplaces are"
          lead="Where Amazon meets Walmart, and where Amazon meets Noon: each country's marketplaces, currency and tax."
        />
        <CountryCards />
      </Section>

      {/* Everything else */}
      <Section className="grid gap-12">
        <SectionHeading
          eyebrow="Everything in one place"
          title="And everything else your business runs on"
          lead="Accounting, banking and stock in the same place as your sales, so the numbers agree."
        />
        <InView className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <article
              key={f.title}
              className="on-view-rise group grid content-start gap-3 rounded-2xl border bg-card p-6 shadow-xs transition-shadow hover:shadow-md"
              style={timing(i * 0.08)}
            >
              <span className="flex size-11 items-center justify-center rounded-xl bg-linear-to-br from-primary to-primary/70 text-primary-foreground shadow-md shadow-primary/20 transition-transform group-hover:-translate-y-0.5">
                <f.icon className="size-5" />
              </span>
              <h3 className="font-semibold">{f.title}</h3>
              <p className="text-muted-foreground text-sm leading-6">{f.body}</p>
            </article>
          ))}
        </InView>
        <div className="flex justify-center">
          <ButtonLink href="/features" variant="outline">
            See every feature
            <ArrowRight className="rtl:rotate-180" />
          </ButtonLink>
        </div>
      </Section>

      {/* Multi-company */}
      <Section tint className="grid gap-14 lg:grid-cols-2 lg:items-center">
        <div className="grid gap-8">
          <SectionHeading
            align="start"
            eyebrow="More than one business?"
            title="Every company, one login"
            lead="A corporation in Canada, a trading licence in Dubai, a side business: switch between them in a click. Each keeps its own books, currency, tax, financial year, team and connections."
          />
          <Checklist
            items={[
              "Any country, any currency, any financial year",
              "Invite your accountant to one company only",
              "Turn on just the parts each business needs",
              "Moving from Wave? Bring your history and receipts",
            ]}
          />
        </div>
        <CompaniesPreview />
      </Section>

      {/* Trust */}
      <Section className="grid gap-12">
        <SectionHeading eyebrow="Safe by design" title="Your books stay yours" />
        <div className="grid gap-5 md:grid-cols-3">
          {[
            {
              icon: ShieldCheck,
              title: "Kept apart",
              body: "Each company's data is separated by the database itself, so one company can never see another's.",
            },
            {
              icon: LockKeyhole,
              title: "Keys encrypted",
              body: "Marketplace and bank access keys are encrypted before they're saved, and never shown again.",
            },
            {
              icon: UsersRound,
              title: "Every change recorded",
              body: "Invite people with the role they need, and see who changed what, and when.",
            },
          ].map((t) => (
            <div key={t.title} className="grid content-start gap-2 text-center">
              <t.icon className="mx-auto size-6 text-primary" />
              <h3 className="mt-1 font-semibold">{t.title}</h3>
              <p className="text-muted-foreground text-sm leading-6">{t.body}</p>
            </div>
          ))}
        </div>
      </Section>

      <CustomerReviews reviews={reviews} tint />

      {/* FAQ */}
      <Section tint={!reviews.length} className="grid gap-12">
        <SectionHeading eyebrow="Questions" title="Frequently asked" />
        <Faq items={FAQ} />
      </Section>

      <div className="pt-20 sm:pt-28">
        <ClosingCta />
      </div>
    </>
  );
}

/** A highlighted feature: copy and points on one side, its picture on the other. */
function Highlight({
  id,
  eyebrow,
  title,
  lead,
  points,
  guide,
  picture,
  tint,
  reverse,
  more,
}: {
  more?: { href: string; label: string };
  id: string;
  eyebrow: string;
  title: string;
  lead: string;
  points: readonly string[];
  guide: string;
  picture: React.ReactNode;
  tint?: boolean;
  reverse?: boolean;
}) {
  return (
    <Section id={id} tint={tint} className="grid gap-14 lg:grid-cols-2 lg:items-center">
      <div className={cn("grid gap-8", reverse && "lg:order-last")}>
        <SectionHeading align="start" eyebrow={eyebrow} title={title} lead={lead} />
        <Checklist items={points} />
        <div className="flex flex-wrap gap-3">
          {more ? (
            <ButtonLink href={more.href}>
              {more.label}
              <ArrowRight className="rtl:rotate-180" />
            </ButtonLink>
          ) : null}
          <ButtonLink href={`/guides/${guide}`} variant="outline">
            Read the guide
            {more ? null : <ArrowRight className="rtl:rotate-180" />}
          </ButtonLink>
        </div>
      </div>
      {picture}
    </Section>
  );
}

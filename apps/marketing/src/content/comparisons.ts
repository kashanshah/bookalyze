/**
 * Side-by-side comparisons with other tools, at /compare/<slug>. Keep them fair and checkable:
 * every claim about the other tool comes from its own website on the `checked` date, and every
 * claim about Bookalyze must be true of the app today (docs/STATUS.md). Recheck both sides when
 * either changes its prices or features.
 */

/** One cell of the table: yes, no, or a few words. */
export type Cell = boolean | string;

export type Comparison = {
  slug: string;
  /** The other tool's name. */
  name: string;
  /** The page's <title>. */
  title: string;
  /** Meta description, and the line under its card on /compare. */
  description: string;
  heading: string;
  lead: string;
  intro: string;
  /** When the facts about the other tool were last checked, and where. */
  checked: string;
  /** Who should pick which: one card each. */
  pick: readonly { who: string; when: readonly string[] }[];
  table: readonly {
    title: string;
    rows: readonly { feature: string; us: Cell; them: Cell }[];
  }[];
  sections: readonly { title: string; body: string; points: readonly string[] }[];
  faq: readonly { q: string; a: string }[];
  /** Guides to read next (slugs in content/guides). */
  guides: readonly string[];
  cta: string;
};

export const COMPARISONS: readonly Comparison[] = [
  {
    slug: "a2x",
    name: "A2X",
    title: "Bookalyze vs A2X: marketplace accounting compared",
    description:
      "A2X posts marketplace payouts into QuickBooks or Xero, priced per channel by order volume. Bookalyze is the accounting software too, with every marketplace in one flat price.",
    heading: "Bookalyze vs A2X",
    lead: "A2X sends your marketplace payouts to QuickBooks or Xero. Bookalyze is the books themselves, with the marketplaces built in.",
    intro:
      "Both read each marketplace payout, split it into sales, fees, refunds and tax, post it as a summary entry and match it to the bank deposit. The difference is what sits around that. A2X is a connector: it needs QuickBooks Online, Xero, NetSuite or Sage to hold your books, and each sales channel is its own subscription priced by orders a month. Bookalyze is the accounting software, banking and reports included, at one price per company however many orders and marketplaces you have.",
    checked:
      "A2X's details come from its own website and help centre, checked on 9 December 2026. Prices are in US dollars, per month.",
    pick: [
      {
        who: "Bookalyze suits you if",
        when: [
          "You sell on Amazon, Walmart, Noon or eBay, or several of them",
          "You'd rather have one tool than a connector plus accounting software",
          "Your order volume grows and you don't want the price to grow with it",
          "You sell in the UAE, Saudi Arabia or Egypt, including on Noon",
          "You want stock, cost of goods and profit per channel in the same place as the books",
        ],
      },
      {
        who: "A2X suits you if",
        when: [
          "You need Shopify payouts posted to your books (Bookalyze reads Shopify orders and refunds, not payouts yet), or you sell on Etsy or TikTok Shop",
          "Your accountant runs your books in QuickBooks Online or Xero and wants to keep them there",
          "You need NetSuite",
          "You want a tool with years of reviews and a large accountant network",
        ],
      },
    ],
    table: [
      {
        title: "Price",
        rows: [
          {
            feature: "How it's priced",
            us: "Per company, unlimited orders and marketplaces",
            them: "Per sales channel, by orders a month",
          },
          {
            feature: "Amazon, up to 1,000 orders a month",
            us: "$19 (Seller), $29 with stock and cost of goods",
            them: "$65 (Starter), plus your accounting software",
          },
          {
            feature: "Amazon, 5,000 orders a month",
            us: "$19, or $29 with stock",
            them: "$85 (Standard), plus your accounting software",
          },
          {
            feature: "Amazon and Walmart, 2,000 orders each",
            us: "$19, or $29 with stock",
            them: "$85 + $85 = $170, plus your accounting software",
          },
          {
            feature: "Accounting software",
            us: "Included",
            them: "Bought separately",
          },
          {
            feature: "Free plan or trial",
            us: "Invoicing and books free for good, no card required; paid plans 30 days free on the first company",
            them: "No time limit, but only 3 summaries can be posted",
          },
        ],
      },
      {
        title: "Sales channels",
        rows: [
          { feature: "Amazon", us: true, them: true },
          {
            feature: "Amazon in the UAE and Saudi Arabia",
            us: true,
            them: true,
          },
          { feature: "Walmart", us: "US, Canada and Mexico", them: true },
          { feature: "eBay", us: true, them: true },
          { feature: "Noon (UAE, Saudi Arabia, Egypt)", us: true, them: false },
          {
            feature: "Shopify",
            us: "Orders and refunds, for stock and cost of goods. Payouts not yet",
            them: true,
          },
          { feature: "Etsy, TikTok Shop, PayPal", us: false, them: true },
          {
            feature: "Amazon regions",
            us: "All in one company, one price",
            them: "A separate account for each region",
          },
        ],
      },
      {
        title: "Payouts",
        rows: [
          { feature: "Payout split into sales, fees, refunds and tax", us: true, them: true },
          { feature: "Payout matched to the bank deposit", us: true, them: true },
          {
            feature: "Payout in another currency",
            us: "Converted, with the exchange difference posted for you",
            them: "Left to your accounting software (Xero needs its top plan)",
          },
          {
            feature: "History you can bring in",
            us: "All of it, from settlement files or Amazon's date range report",
            them: "3 to 24 months by plan, more on Premium",
          },
        ],
      },
      {
        title: "Books and stock",
        rows: [
          { feature: "Double-entry books, chart of accounts", us: true, them: false },
          { feature: "Profit and loss, balance sheet, trial balance", us: true, them: false },
          { feature: "Bank accounts and reconciliation", us: true, them: false },
          { feature: "Sales tax and VAT", us: true, them: true },
          { feature: "Invoicing", us: true, them: false },
          {
            feature: "Cost of goods sold",
            us: "FIFO lots with freight and duties (Stock and cost of goods)",
            them: "From your product costs (not on Mini)",
          },
          { feature: "Purchase orders and reorder", us: true, them: false },
          { feature: "Profit per channel and per product", us: true, them: "With A2X Clarity" },
          {
            feature: "Works with QuickBooks Online or Xero",
            us: "Imports your history from them",
            them: "Posts into them",
          },
        ],
      },
    ],
    sections: [
      {
        title: "One tool, or a connector and a ledger",
        body: "A2X is built to sit between your marketplaces and the accounting software you already use. That's useful when the books live elsewhere. Bookalyze keeps the books itself, so the payout, the bank deposit and the report are on the same screen.",
        points: [
          "No second subscription for the accounting software",
          "Nothing to keep in step between two apps: the entry, the bank match and the reports are one system",
          "Your accountant can join the company as a team member, at no extra cost",
          "Moving over: bring your history in from QuickBooks, Xero, Wave, Zoho Books or Sage with one file",
        ],
      },
      {
        title: "A price that doesn't grow with your orders",
        body: "A2X's plans go up with orders a month and with each extra channel. Bookalyze charges per company, with unlimited orders and marketplaces, so a busy month costs the same as a quiet one.",
        points: [
          "Invoicing and books free for one person; Books Pro $9 a month adds Wise sync, rules, receipts and a team",
          "Seller: $19 a month for Amazon, Walmart, Noon and eBay",
          "Everything for $29 a month: books, marketplaces, stock, cost of goods and review requests",
          "Yearly billing gives two months free",
        ],
      },
      {
        title: "Where A2X is the better fit",
        body: "We'd rather you pick the right tool. A2X connects channels Bookalyze doesn't, and works inside the accounting software many accountants already use.",
        points: [
          "Shopify payouts in the books, and Etsy, TikTok Shop and PayPal",
          "Books that must stay in QuickBooks Online, Xero or NetSuite",
          "Thousands of reviews and a large network of accountants who know it",
          "Connecting Amazon is quicker: A2X signs in through Amazon, while Bookalyze has you create your own Selling Partner app, a few guided steps",
        ],
      },
    ],
    faq: [
      {
        q: "Is Bookalyze an A2X alternative?",
        a: "For Amazon, Walmart, Noon and eBay sellers, yes: it posts each payout and matches it to the bank like A2X does, and it also keeps the books, so you don't need QuickBooks or Xero beside it. Bookalyze also reads Shopify and WooCommerce orders and refunds for stock and cost of goods sold, but doesn't post their payouts yet; A2X does that for Shopify, and connects Etsy.",
      },
      {
        q: "Can I use Bookalyze with QuickBooks or Xero, like A2X?",
        a: "No. Bookalyze is the accounting software itself, not a connector into another one. You can bring your history in from QuickBooks, Xero, Wave, Zoho Books or Sage with one CSV file of journal lines.",
      },
      {
        q: "How much does A2X cost compared with Bookalyze?",
        a: "A2X for Amazon is $29 a month up to 200 orders, $65 up to 1,000 and $85 up to 5,000, for each channel and each Amazon region, plus your accounting software. Bookalyze is $19 a month per company for all four marketplaces with unlimited orders, or $29 with stock and cost of goods, and the accounting software is included.",
      },
      {
        q: "Does Bookalyze connect Shopify?",
        a: "Partly. Bookalyze reads your Shopify orders and refunds (and WooCommerce's) into the same Orders list, stock and cost of goods sold as your marketplaces. It doesn't yet post Shopify sales or match Shopify Payments payouts to your bank. If Shopify is your main channel and you need its payouts in the books, A2X is the better fit today.",
      },
      {
        q: "Can I move from A2X and QuickBooks or Xero to Bookalyze?",
        a: "Yes. Export your journal lines from QuickBooks or Xero and import them in one step, then connect your marketplaces. You can upload older Amazon settlements, or Amazon's date range report, to rebuild your marketplace history.",
      },
      {
        q: "Where do these A2X prices come from?",
        a: "From A2X's own pricing pages and help centre, checked on 9 December 2026, in US dollars per month. Prices change, so check a2xaccounting.com before you decide.",
      },
    ],
    guides: ["how-bookalyze-works", "move-from-wave", "how-payouts-post", "connect-amazon"],
    cta: "Try Bookalyze free for 30 days",
  },
];

export function comparison(slug: string): Comparison | undefined {
  return COMPARISONS.find((c) => c.slug === slug);
}

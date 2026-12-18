/**
 * One page per feature (/features/<slug>): what it does, how it works, which plans include it
 * (worked out from the app's billing catalogue in packages/core), questions and guides. Keep it
 * true to the app: the guides in content/guides are the detail; docs/STATUS.md says what's done.
 */

import type { ModuleKey, PackageKey, PlanPart } from "@bookalyze/core";

export type FeatureSlug =
  | "ai-assistants"
  | "invoicing"
  | "invoice-templates"
  | "online-payments"
  | "subscriptions"
  | "review-requests"
  | "amazon-invoices"
  | "settlements-and-payouts"
  | "online-stores"
  | "bank-reconciliation"
  | "stock-and-cost-of-goods"
  | "reorder"
  | "channel-profit"
  | "profit-after-ads"
  | "listing-watch"
  | "bookkeeping"
  | "multi-company";

/** Moving pictures of the app (components/previews.tsx) a page can show. */
export type FeaturePicture =
  | "assistant"
  | "reviews"
  | "invoice"
  | "invoice-live"
  | "templates"
  | "pay-now"
  | "settlement"
  | "store-orders"
  | "bank"
  | "lots"
  | "reorder"
  | "profit"
  | "products"
  | "transactions"
  | "companies";

export type Feature = {
  slug: FeatureSlug;
  /** The feature's name, as in the app. */
  name: string;
  /** One line for cards, the Features page and search results. */
  tagline: string;
  /** The page's opening paragraph. */
  intro: string;
  /** The app module it belongs to: the plans that include it come from the billing catalogue. */
  module: ModuleKey;
  /**
   * The plans to show under "Included in", when not every plan with the module should be listed
   * (Invoicing is in every plan; its pages show the invoicing packages).
   */
  plans?: readonly PackageKey[];
  /** Free for good on the $0 plan: says so instead of the 30-day trial. */
  free?: boolean;
  /** For a free feature, the paid part that adds to it (Books Pro for the books), shown beside it. */
  pro?: PlanPart;
  picture?: FeaturePicture;
  /** What it does, in a few groups. */
  sections: readonly { title: string; body: string; points: readonly string[] }[];
  /** How it works, in three steps. */
  steps: readonly { title: string; body: string }[];
  faq: readonly { q: string; a: string }[];
  /** Guides to read next (slugs in content/guides); the first is the "How it works" button. */
  guides: readonly string[];
};

export const FEATURES: readonly Feature[] = [
  {
    slug: "ai-assistants",
    name: "AI assistants",
    tagline: "Use your books from ChatGPT, Claude and Gemini: ask, and let it do the bookkeeping.",
    intro:
      "Connect ChatGPT, Claude or Gemini to Bookalyze in a minute and talk to your books in plain words. Ask what you really made last month, what's still uncategorised or what each marketplace paid, or have the assistant categorise, reconcile and upload statements for you. It works as you, under the same rules as the app, and only does what you allow.",
    module: "entity",
    picture: "assistant",
    sections: [
      {
        title: "Ask anything about your books",
        body: "Live answers from your real numbers, never a copy.",
        points: [
          "Profit and loss, balance sheet, trial balance and sales tax, for any period",
          "What each marketplace paid, and where the money went",
          "Bank balances, and when each account was last reconciled",
          "Search transactions in plain words: “every Amazon storage fee over $50 this year”",
        ],
      },
      {
        title: "Let it do the work",
        body: "Everything you can do in the app, in conversation, with you approving.",
        points: [
          "Categorise and split transactions, and mark them reviewed",
          "Reconcile a bank account to its statement",
          "Sync a bank, upload a statement (with a dry run first), attach receipts",
          "Post journal entries, owner contributions and drawings, and reverse mistakes",
          "Create and send any invoice, quote or credit note in one message, or a buyer's invoice from an Amazon order number",
        ],
      },
      {
        title: "Safe by design",
        body: "You stay in charge of what an assistant can touch.",
        points: [
          "It signs in to Bookalyze (OAuth). No key or password to copy",
          "Read-only or read and write, all your companies or just some",
          "Closed periods, reconciled lines and balanced entries are checked for every change",
          "Every change in the audit log, marked with the assistant. Disconnect at any time",
        ],
      },
      {
        title: "Works where you work",
        body: "Every major assistant, and the coding tools developers use.",
        points: [
          "ChatGPT, Claude (web, desktop and mobile) and Gemini (web and mobile)",
          "Claude Code, Cursor, VS Code and Gemini CLI",
          "Any other assistant that supports MCP, the open standard for connectors",
          "A REST API too, for your own scripts",
        ],
      },
    ],
    steps: [
      {
        title: "Open Settings → AI assistants",
        body: "Choose ChatGPT, Claude or Gemini. One click copies your link and opens it.",
      },
      {
        title: "Paste, and sign in to Bookalyze",
        body: "Choose what the assistant may do, for which companies, and for how long.",
      },
      {
        title: "Ask in plain words",
        body: "“Categorise last week's Wise transactions.” “What was our profit in Q3?”",
      },
    ],
    faq: [
      {
        q: "Which assistants work with Bookalyze?",
        a: "ChatGPT, Claude and Gemini, plus Claude Code, Cursor, VS Code and Gemini CLI. Any assistant that supports MCP custom connectors with sign-in works too. Some assistants limit custom connectors by plan or country; Bookalyze's settings page says so next to each one.",
      },
      {
        q: "Does the assistant see all my data?",
        a: "Only what you allow when you connect: read-only or read and write, all your companies or just some. It acts as you, so it can never do more than your own role allows.",
      },
      {
        q: "Can it make a mistake in my books?",
        a: "It goes through the same checks as you: closed periods stay closed, reconciled lines stay put and entries must balance. Every change is in the audit log with the assistant's name, and journal entries can be reversed.",
      },
      {
        q: "Does it cost extra?",
        a: "No. AI assistants are included in every plan. You use your own ChatGPT, Claude or Gemini account.",
      },
    ],
    guides: [
      "connect-ai-assistant",
      "connect-chatgpt",
      "connect-claude",
      "connect-gemini",
      "ai-assistant-month-end",
      "ai-invoice-in-one-prompt",
      "invoicing-from-chatgpt-or-claude",
      "invoice-from-claude",
      "invoice-from-chatgpt",
      "set-up-mcp-server",
      "ai-assistant-safety",
    ],
  },
  {
    slug: "invoicing",
    name: "Invoicing",
    tagline:
      "Invoices, quotes and every other document, free for good, with the books done for you.",
    intro:
      "Send invoices, tax invoices, quotes, credit notes, receipts and export invoices from one place, in any currency, with the tax right for your country. Each one goes by email with its PDF and a page your customer can pay from, reminders follow up for you, and every document posts to real double-entry books. Basic invoicing is free for good, no card required.",
    module: "invoicing",
    plans: ["invoicing_free", "invoicing_pro", "books_invoicing_pro", "seller_plus"],
    free: true,
    picture: "invoice-live",
    sections: [
      {
        title: "Every document, one place",
        body: "Nine kinds, each with its own numbering, each knowing what it does in your books.",
        points: [
          "Invoices and tax invoices, with your registration number when you're registered",
          "Quotes your customer accepts online, then an invoice in one click",
          "Proformas, credit and debit notes, sales receipts and delivery notes",
          "Commercial invoices for exports, with HS codes, origin and Incoterms",
          "Deposit invoices, and recurring invoices on any schedule",
        ],
      },
      {
        title: "Exact, in any currency",
        body: "The totals are worked out the way tax law expects, with no stray cents.",
        points: [
          "Any currency, rounded to its own decimals, with the day's exchange rate",
          "Several tax rates on a line; tax worked out once per rate, not line by line",
          "Prices with or without tax, discounts per line or on the whole document, shipping",
          "Hours × rate, section headings, notes, and running subtotals",
        ],
      },
      {
        title: "Sent, seen and chased",
        body: "Everything after you press Send happens on its own.",
        points: [
          "Email with the PDF attached, and a page for each document",
          "See when your customer opened it",
          "Reminders 3 days before the due date, then 1, 7 and 14 days after",
          "Customer statements, and who owes you what",
        ],
      },
      {
        title: "Books behind every document",
        body: "Invoicing works on its own, with real accounting underneath.",
        points: [
          "Issued invoices post to accounts receivable, sales and tax",
          "Payments clear them; credit notes reverse them",
          "Quotes, proformas and delivery notes never post",
          "Stripe payouts matched to their bank deposits",
        ],
      },
    ],
    steps: [
      {
        title: "Sign up free",
        body: "No card required. Add your company's name, address, tax number and logo.",
      },
      {
        title: "Create the invoice",
        body: "Invoicing → Invoices → New invoice. Choose the customer, add lines, and watch the PDF as you type.",
      },
      {
        title: "Send it",
        body: "By email with the PDF and a link to its page, where the customer can pay. Reminders take it from there.",
      },
    ],
    faq: [
      {
        q: "Is it really free?",
        a: "Yes: every document kind, the six built-in templates, email, reminders, recurring invoices and the books behind them, no card required, and no time limit. Invoicing Pro ($9 a month) adds your own designs and extras for sending a lot of invoices.",
      },
      {
        q: "Do I need the accounting?",
        a: "No. Invoicing is its own plan. Every document still posts to double-entry books in the background, so if you add the accounting later, your sales, tax and receivables are already there.",
      },
      {
        q: "Can I invoice in another currency?",
        a: "Yes, any currency, with the exchange rate on the day you issue it. The totals round to that currency's own decimals.",
      },
      {
        q: "Can my AI assistant send invoices?",
        a: "Yes. Connect ChatGPT or Claude with read and write access and ask in plain words. It shows you the draft and sends it when you say so.",
      },
    ],
    guides: [
      "invoicing-first-invoice",
      "invoicing-quotes",
      "invoicing-recurring",
      "invoicing-reminders",
      "invoicing-credit-notes",
      "invoicing-statements",
      "invoice-from-claude",
    ],
  },
  {
    slug: "invoice-templates",
    name: "Invoice templates",
    tagline: "Six built-in invoice designs with your brand, or your own with Invoicing Pro.",
    intro:
      "Your invoice is often the only document a customer keeps. Bookalyze has six built-in templates, each carrying your logo, accent colour, letterhead and footer, and the live preview is exactly the PDF your customer gets. With Invoicing Pro, design your own block by block, or bring your own HTML and CSS.",
    module: "invoicing",
    plans: ["invoicing_free", "invoicing_pro", "books_invoicing_pro", "seller_plus"],
    free: true,
    picture: "templates",
    sections: [
      {
        title: "Six templates, free",
        body: "Each uses your Brand page: logo, accent colour, letterhead and footer.",
        points: [
          "Classic, Modern, Minimal and Bold",
          "Bilingual: English and Arabic side by side, right to left where it should be",
          "Amazon order: the order number, marketplace and a note that Amazon collected the payment",
          "Choose one per document; the preview is the PDF",
        ],
      },
      {
        title: "Your own designs, with Pro",
        body: "Invoicing Pro is mostly about making documents yours.",
        points: [
          "A designer: header, parties, details, lines (choose the columns), totals, notes, payment details, your own text and footer",
          "Or write HTML and CSS with placeholders like {{invoice.number}}",
          "A default template per document kind and per customer",
          "Custom fields on documents, lines and customers; labels renamed or translated",
          "No “Made with Bookalyze” badge on PDFs, emails or the payment page",
        ],
      },
      {
        title: "Safe by design",
        body: "Uploaded templates can't reach outside the document.",
        points: [
          "Values are escaped by default",
          "Scripts, event handlers, frames and outside addresses are removed",
          "Stop paying for Pro and your templates stay; new documents use a built-in one",
        ],
      },
    ],
    steps: [
      {
        title: "Set your brand",
        body: "Logo, accent colour, letterhead and footer, once, on the Brand page.",
      },
      {
        title: "Pick a template",
        body: "Invoicing → Templates. Choose the default for each document kind.",
      },
      {
        title: "Or make your own",
        body: "With Pro: design it block by block, or write it in HTML. The preview uses your company's details.",
      },
    ],
    faq: [
      {
        q: "Are the built-in templates really free?",
        a: "Yes, all six, with your logo and colours. Free documents carry a small “Made with Bookalyze” line in the footer; Invoicing Pro removes it, or keeps it if you like.",
      },
      {
        q: "Can I use Arabic?",
        a: "Yes. The bilingual template prints English and Arabic together, and Arabic names and addresses read correctly inside English lines.",
      },
      {
        q: "What can an HTML template do?",
        a: "Lay out the page however you like with HTML and CSS, using placeholders for the document's details and a loop for its lines. Scripts and outside links are removed, so a template can't do anything but draw the document.",
      },
    ],
    guides: [
      "invoicing-templates",
      "invoicing-template-designer",
      "invoicing-html-templates",
      "brand-and-invoice-numbers",
    ],
  },
  {
    slug: "online-payments",
    name: "Online payments",
    tagline: "A Pay now button on every invoice, paid by card into your own Stripe account.",
    intro:
      "Customers pay sooner when paying is one click. Connect your own Stripe account and every open invoice's page gets a Pay button. The payment is recorded against the invoice, posted to your books and matched when Stripe pays you out. Free invoicing adds a 1% platform fee to card payments; Invoicing Pro adds none.",
    module: "invoicing",
    plans: ["invoicing_free", "invoicing_pro", "books_invoicing_pro", "seller_plus"],
    free: true,
    picture: "pay-now",
    sections: [
      {
        title: "Paid in one click",
        body: "Every document you send has its own page, with your brand and a Pay now button.",
        points: [
          "Card payments through Stripe, on your own Stripe account",
          "What's still owed, or the next milestone of a payment schedule (Pro)",
          "The invoice turns Paid on its own, and reminders stop",
          "Your customer gets a receipt; you get an email",
        ],
      },
      {
        title: "Into the books on its own",
        body: "No typing payments in by hand.",
        points: [
          "Each payment recorded against its invoice",
          "Posted through a Stripe clearing account, then matched to the payout",
          "Payments in another currency, with the exchange difference posted",
          "Refunds made in Stripe come back as negative payments; bank transfers and cash are recorded by hand",
        ],
      },
      {
        title: "What it costs",
        body: "Stripe's own fees always apply. Bookalyze's share depends on your plan.",
        points: [
          "Free invoicing: a 1% platform fee on each card payment",
          "With Invoicing Pro: no platform fee",
          "Recorded payments and bank transfers: never a fee",
        ],
      },
    ],
    steps: [
      {
        title: "Connect Stripe",
        body: "In Invoicing → Settings → Card payments: sign in to your Stripe account, or create one.",
      },
      {
        title: "Send an invoice",
        body: "The email links to its page, which carries a Pay button.",
      },
      {
        title: "Get paid",
        body: "The payment lands in Stripe, the invoice shows Paid, and your books are up to date.",
      },
    ],
    faq: [
      {
        q: "Whose Stripe account is it?",
        a: "Yours. Payments go to your own Stripe account and Stripe pays you out as usual. Bookalyze never holds your money.",
      },
      {
        q: "Is there a fee?",
        a: "Stripe charges its usual processing fees. On free invoicing, Bookalyze adds a 1% platform fee per card payment; with Invoicing Pro it's 0%.",
      },
      {
        q: "Can customers pay part of an invoice?",
        a: "Pay now charges what's still owed. You can record a partial payment yourself (a bank transfer, say), and the rest stays owing, with reminders for the balance. With Pro, split an invoice into a deposit and milestones, and Pay now charges the next one.",
      },
    ],
    guides: ["invoicing-get-paid-online", "invoicing-reminders", "invoicing-statements"],
  },
  {
    slug: "subscriptions",
    name: "Subscriptions",
    tagline:
      "Bill a customer every week, month or year, paid automatically by card, on terms you both can read.",
    intro:
      "Retainers, memberships, maintenance plans, rent: anything you bill the same customer again and again. Turn a recurring invoice into a subscription and your customer subscribes once, on the first invoice, by card. Every invoice after that is made, paid with their saved card and put in your books on its own, and they get a receipt. You choose whether they can cancel any time or not before a fixed term ends, and the terms they agree to say exactly that.",
    module: "invoicing",
    plans: ["invoicing_free", "invoicing_pro", "books_invoicing_pro", "seller_plus"],
    free: true,
    picture: "pay-now",
    sections: [
      {
        title: "A subscription, not a surprise charge",
        body: "Your customer agrees once, in plain words, before anything is saved.",
        points: [
          "They tick the terms on the first invoice: the amount, how often, until when, and whether they can cancel",
          "Then pay it by card, Apple Pay or Google Pay; the card is kept on your own Stripe account",
          "Every invoice page shows the subscription: the card, the next payment and how to cancel",
          "What they agreed to, and when, is kept with the subscription",
        ],
      },
      {
        title: "Your terms",
        body: "Decide how a customer can leave, and they see it before they say yes.",
        points: [
          "Cancel any time: a Cancel subscription button on every invoice page",
          "Or a fixed term that can't be cancelled early, ending after a number of payments or on a date",
          "Weekly, monthly, quarterly, yearly or every few of them",
          "You can always end a subscription yourself",
        ],
      },
      {
        title: "Paid and booked on its own",
        body: "Nothing to chase, nothing to type in.",
        points: [
          "Each invoice made, paid with the saved card and posted to your books the same morning",
          "A receipt to your customer for every payment",
          "A card that doesn't go through: the invoice is emailed to pay by hand, and you're told why",
          "Payouts matched to your bank, like every Pay now payment",
        ],
      },
    ],
    steps: [
      {
        title: "Connect Stripe",
        body: "In Invoicing → Settings → Card payments, so customers can pay by card.",
      },
      {
        title: "Make it a subscription",
        body: "Invoicing → Recurring → New schedule: choose Subscription, and whether the customer can cancel.",
      },
      {
        title: "Your customer subscribes",
        body: "They agree and pay the first invoice. Every invoice after that pays itself.",
      },
    ],
    faq: [
      {
        q: "Is this a subscription or an automatic charge?",
        a: "A subscription. Nothing is charged until your customer has read the terms, ticked to agree and paid the first invoice themselves. After that, each invoice is paid with the card they chose, and they get a receipt every time.",
      },
      {
        q: "Can my customer cancel?",
        a: "That's your choice, made when you set it up. With cancel any time, every invoice page has a Cancel subscription button. With a fixed term, the terms and every invoice page say it can't be cancelled before its end date and to contact you. A subscription that can't be cancelled must have an end.",
      },
      {
        q: "What happens if a card is declined?",
        a: "The invoice is emailed to your customer with a link to pay it (and save a new card), you get an email with Stripe's reason, and reminders follow as usual. The subscription carries on.",
      },
      {
        q: "Does it cost extra?",
        a: "No. Subscriptions are part of free invoicing. Card payments have Stripe's usual fees, plus Bookalyze's 1% platform fee on free invoicing; with Invoicing Pro there's no platform fee.",
      },
      {
        q: "Where is the card kept?",
        a: "On your own Stripe account, never in Bookalyze. Bookalyze keeps only the card's name, like Visa ending 4242, to show you and your customer.",
      },
    ],
    guides: ["invoicing-subscriptions", "invoicing-recurring", "invoicing-get-paid-online"],
  },
  {
    slug: "review-requests",
    name: "Amazon review requests",
    tagline: "Ask every Amazon buyer for a review at the right time, automatically.",
    intro:
      "Most happy buyers never leave a review unless they're asked. Amazon's own Request a Review asks them in their own language, but Seller Central only lets you do it one order at a time, between 5 and 30 days after delivery. Bookalyze asks every eligible buyer for you, by hand, hundreds at once or automatically every day, and never the ones who asked for a refund.",
    module: "reviews",
    picture: "reviews",
    sections: [
      {
        title: "Within Amazon's rules",
        body: "Bookalyze sends Amazon's own standard request, one per order. No custom emails, nothing Amazon could object to.",
        points: [
          "Amazon's Request a Review, in the buyer's language",
          "Never twice: an order already asked, here or in Seller Central, isn't asked again",
          "Refunds, A-to-z claims and chargebacks checked with Amazon just before sending, and skipped",
          "Inside Amazon's window only: from 5 days after delivery to 30 days after",
        ],
      },
      {
        title: "Automatic, on your schedule",
        body: "Switch it on once. Every hour, the requests that are due go out, for every Amazon marketplace you sell on.",
        points: [
          "Choose how many days after delivery to ask, from 5 to 25",
          "Choose the time of day and the days of the week, in your time zone",
          "Choose marketplaces, and orders Amazon shipped (FBA), you shipped, or both",
          "Leave out refunds, replacements, Amazon Business orders, promotions and any SKUs you list",
          "Start with new deliveries only, or every recent order still inside Amazon's window",
        ],
      },
      {
        title: "By hand or in bulk",
        body: "One list of every order you can ask, with what's scheduled, what's been asked and what's left out, and why.",
        points: [
          "Ask one order, a selection, or every ready order at once",
          "Leave an order out, with Undo, and put it back later",
          "Check with Amazon whether an order is eligible",
          "Each order shows its review request and when it went",
        ],
      },
    ],
    steps: [
      {
        title: "Connect Amazon",
        body: "Your Selling Partner app with the Buyer Solicitation role (and Finance and Accounting, to check refunds). The Connect Amazon guide walks you through it.",
      },
      {
        title: "Choose when to ask",
        body: "In Review requests → Automatic requests: the days after delivery, the time and days, marketplaces, and what to leave out.",
      },
      {
        title: "Let it run",
        body: "Requests go out every hour as they fall due. See what's scheduled and what was asked on the Requests page.",
      },
    ],
    faq: [
      {
        q: "Is it allowed by Amazon?",
        a: "Yes. It's Amazon's own Request a Review, the same button as in Seller Central, sent through Amazon's API. Bookalyze doesn't write to buyers itself.",
      },
      {
        q: "Can I use it without the accounting?",
        a: "Yes. Tick only Review requests ($9 a month): connect your Amazon store, its orders come in, and you ask for reviews. The books and settlements aren't included until you tick them.",
      },
      {
        q: "Will a buyer who got a refund be asked?",
        a: "No, if you leave refunds out (the default). Bookalyze checks each order with Amazon just before sending and skips refunds, A-to-z claims and chargebacks.",
      },
      {
        q: "What about orders Amazon shipped (FBA)?",
        a: "They're asked too. Amazon doesn't give delivery dates for them, so Bookalyze estimates the window from the purchase date and lets Amazon's own answer decide.",
      },
    ],
    guides: ["automatic-review-requests", "review-requests", "connect-amazon"],
  },
  {
    slug: "amazon-invoices",
    name: "Amazon invoices",
    tagline: "Tax invoices from the order in seconds, in English and Arabic, sent through Amazon.",
    intro:
      "Buyers ask for invoices, and in many countries you have to give one. Bookalyze draws a tax invoice (or a plain invoice when you're not registered) from the Amazon order in seconds, with your brand and numbering, in English and Arabic, and sends it to the buyer through Amazon without leaving the order. Buyer invoices are part of Invoicing: one invoice numbering for everything you send, and an Amazon order template beside the other five.",
    module: "commerce",
    picture: "invoice",
    sections: [
      {
        title: "From the order, in seconds",
        body: "The items, shipping, discounts and total come from the order. Bookalyze asks Amazon for the buyer's name, company and tax number, and never keeps their email.",
        points: [
          "A tax invoice with your TRN or GST number when you're registered, a plain invoice when you're not",
          "English and Arabic on the same page, with Arabic names and addresses that read correctly",
          "Notes that Amazon already collected the payment, and any refund on the order",
          "Sent to the buyer through Amazon's messaging, or downloaded for Seller Central or email",
          "Correct the details later; the invoice keeps its number",
        ],
      },
      {
        title: "Buyers' requests, never missed",
        body: "Amazon emails you when a buyer asks for an invoice. Forward those emails to your company's own address and each request appears on its order, waiting for you.",
        points: [
          "Home says how many buyers are waiting for an invoice",
          "Each request shows on its order, beside Create invoice",
          "Sending the invoice to Amazon closes the request",
        ],
      },
      {
        title: "One prompt, from your AI assistant",
        body: "Tell ChatGPT, Claude or Gemini the Amazon order number and the buyer's name. It drafts the invoice, shows it to you and sends it through Amazon when you say so.",
        points: [
          "“Generate and send the invoice for Amazon order 402-1234567-7654321”",
          "Finds the order by its number, in the right company",
          "Shows you the draft first; nothing goes to the buyer until you say send",
          "Same invoice, number and brand as on the order page, and on the audit log",
        ],
      },
      {
        title: "Part of Invoicing",
        body: "The same place as every other invoice, quote and credit note you send, and free invoicing comes with every plan.",
        points: [
          "One invoice numbering for buyer invoices and your own invoices",
          "The Amazon order template: the order number, marketplace and a note that Amazon collected the payment",
          "Invoice your wholesale and business customers too, with Pay now and reminders",
        ],
      },
      {
        title: "Your brand and numbering",
        body: "Your logo, accent colour, Arabic name, footer and letterhead on every invoice, with a live preview.",
        points: [
          "Invoice numbers in your format, with the year or month in them if you like",
          "One running number per company, so a number is never used twice",
          "Invoices already issued keep the brand they were drawn with",
        ],
      },
    ],
    steps: [
      {
        title: "Add your company's details",
        body: "Its registered address, your sales-tax registration if you have one, and your logo and letterhead if you'd like them.",
      },
      {
        title: "Create the invoice",
        body: "On an Amazon order: Create invoice. Check the buyer's details and save; the first is INV-0001 unless you choose a format.",
      },
      {
        title: "Send to Amazon",
        body: "The PDF goes to the buyer through Amazon's messaging, and the order shows when it was sent and by whom.",
      },
    ],
    faq: [
      {
        q: "Does the invoice post to my books?",
        a: "No. The settlement already records the sale, so the invoice is a document for the buyer, not a second sale.",
      },
      {
        q: "Which Amazon roles does it need?",
        a: "Buyer Communication to send through Amazon, and Tax Invoicing to fill in the buyer's details for you. Without Tax Invoicing you type them yourself.",
      },
      {
        q: "Can my AI assistant send invoices for me?",
        a: "Yes. Connect ChatGPT, Claude or Gemini with read and write, then give it the Amazon order number and the buyer's details in one message. It shows you the draft and sends it through Amazon when you say so.",
      },
      {
        q: "What about Walmart, Noon or eBay orders?",
        a: "Create and download the invoice the same way, and send it through the marketplace yourself; sending from Bookalyze is Amazon only for now.",
      },
    ],
    guides: [
      "buyer-invoices",
      "ai-invoice-in-one-prompt",
      "invoice-requests",
      "brand-and-invoice-numbers",
      "invoicing-templates",
    ],
  },
  {
    slug: "settlements-and-payouts",
    name: "Settlements and payouts",
    tagline: "Every marketplace payout posted line by line and matched to your bank.",
    intro:
      "A marketplace payout is never just sales: it's sales less fees, refunds, promotions, advertising, tax and amounts held back. Bookalyze reads every Amazon settlement, Walmart report, Noon and eBay month line by line, posts each as one clean entry split the way your accountant wants, and finds the deposit in your bank, in any currency.",
    module: "commerce",
    picture: "settlement",
    sections: [
      {
        title: "Posted, not typed",
        body: "Choose an account for each kind of money once. Then post by hand, or let new settlements post themselves every day.",
        points: [
          "Sales, refunds, fees, advertising, tax, reimbursements and amounts held back, each to its account",
          "One entry per settlement or month, in the marketplace's own currency",
          "Amazon's older settlements uploaded, or years rebuilt from one date range report",
          "Walmart posted only when its rows add up to Walmart's payout",
        ],
      },
      {
        title: "Matched to the bank",
        body: "Each payout is paired with its deposit, so your sales are counted once and the clearing account comes back to zero.",
        points: [
          "Matches in any bank account, even in another currency",
          "The exchange difference posted for you",
          "Exact matches made automatically every day",
          "Checks that your books agree with each marketplace's balance",
        ],
      },
    ],
    steps: [
      {
        title: "Connect a marketplace",
        body: "Amazon, Walmart, Noon or eBay. Settlements start coming in on their own.",
      },
      {
        title: "Choose the accounts",
        body: "Where sales, fees, refunds, ads, tax and held-back amounts go, and the day posting starts.",
      },
      {
        title: "Post and match",
        body: "By hand, or automatically every day. Each payout finds its bank deposit.",
      },
    ],
    faq: [
      {
        q: "Which marketplaces?",
        a: "Amazon (North America, Europe, the Middle East and the Far East), Walmart (US, Canada, Mexico), Noon (UAE, Saudi Arabia, Egypt) and eBay.",
      },
      {
        q: "Do orders post to my books too?",
        a: "No: orders are for running the business. What you were paid comes from the settlements, so nothing is counted twice.",
      },
    ],
    guides: ["how-payouts-post", "amazon-settlements", "match-payouts", "how-bookalyze-works"],
  },
  {
    slug: "online-stores",
    name: "Online stores",
    tagline: "Shopify and WooCommerce orders and refunds, in the same place as your marketplaces.",
    intro:
      "Your own store is a channel like any marketplace. Connect Shopify or WooCommerce with a read-only key you make yourself, and its orders and refunds come in a few times a day, linked to the same products and the same stock as Amazon, Walmart, Noon and eBay. A custom-built site sends its orders through the Orders API, or you upload them as a spreadsheet.",
    module: "commerce",
    picture: "store-orders",
    sections: [
      {
        title: "Every order, one list",
        body: "Your store's orders beside your marketplaces', read the same way.",
        points: [
          "Items with SKU, quantity, price before tax, discounts, shipping and tax",
          "To ship, Partly shipped, Shipped and Cancelled, from the store's own status",
          "Refunds kept against their orders, item by item",
          "Search by order number, SKU or title, and filter to one store",
          "Shopify test orders left out",
        ],
      },
      {
        title: "Shopify and WooCommerce, connected in minutes",
        body: "No public app to approve and no plugin to install.",
        points: [
          "Shopify: an app you make for your own store, with read scopes only",
          "WooCommerce: a REST API key with Read permission, from your WordPress admin",
          "Bookalyze checks the key with your store and says what's missing",
          "Each store its own channel, in its own currency, known by its address",
          "Test the connection, replace the key or disconnect at any time",
        ],
      },
      {
        title: "One stock, one cost of goods sold",
        body: "Link the store's SKUs to the products your marketplace listings already use.",
        points: [
          "A unit sold on your store and a unit sold on Amazon come out of the same stock",
          "Cost of goods sold first-in first-out, with freight and duties in each unit's cost",
          "A WooCommerce product without a SKU still links, by its product number",
          "A store your supplier ships for you kept out of stock",
        ],
      },
      {
        title: "Not yet",
        body: "A website isn't its own bank, so its money comes through payment processors. That half is being built next.",
        points: [
          "Not yet: store sales posted to your books month by month",
          "Not yet: Shopify Payments, Stripe and PayPal payouts matched to your bank",
          "Not yet: your store as a column in Channel profit",
        ],
      },
    ],
    steps: [
      {
        title: "Add your store as a channel",
        body: "Commerce → Channels → Add a channel → Website: its address, what runs it and its currency.",
      },
      {
        title: "Make a read-only key and paste it",
        body: "An app in Shopify's Dev Dashboard, or a REST API key in WooCommerce. The channel's page shows each step.",
      },
      {
        title: "Pick a start date",
        body: "Orders from that day come in, then new and changed orders a few times a day.",
      },
    ],
    faq: [
      {
        q: "Which stores can I connect?",
        a: "Shopify and WooCommerce (WordPress). A custom-built site, or one on another platform, sends its orders through the Orders API, with a key you make on its channel page; your developer adds one request per order.",
      },
      {
        q: "Can Bookalyze change anything on my store?",
        a: "No. Both connections are read-only, and no buyer names, emails or addresses are kept on orders.",
      },
      {
        q: "Does it post my store's sales to the books?",
        a: "Not yet. Orders and refunds come in for the Orders list, stock and cost of goods sold. Posting sales and matching payment processors' payouts to your bank comes next.",
      },
      {
        q: "Do stock and cost of goods sold need a bigger plan?",
        a: "Orders come in on every plan with Commerce. Stock and cost of goods sold are in the plans with Stock, as they are for marketplaces.",
      },
    ],
    guides: [
      "add-your-website",
      "connect-shopify",
      "connect-woocommerce",
      "website-orders",
      "website-connection-problems",
    ],
  },
  {
    slug: "bank-reconciliation",
    name: "Banking and reconciliation",
    tagline: "Every bank account in one place, agreeing with its statement.",
    intro:
      "Any bank comes in from its statement file, duplicates are flagged before they reach your books, transfers between your own accounts are matched, and each account is reconciled against its statement, free. With Books Pro, Wise syncs on its own in every currency you hold, and rules sort the routine.",
    module: "banking",
    free: true,
    pro: "books",
    picture: "bank",
    sections: [
      {
        title: "Bank lines in, sorted",
        body: "Every line that moves money in or out, in one list, ready to categorise and tick reviewed.",
        points: [
          "Wise synced daily with a read-only token, fees split out (Books Pro)",
          "Statement uploads from any bank: match the columns once, reused every time",
          "The same file twice adds nothing twice",
          "Rules that categorise the routine, and suggest new rules (Books Pro)",
          "Possible duplicates flagged, never merged on their own",
          "Transfers between your own accounts suggested",
        ],
      },
      {
        title: "Reconciled and locked",
        body: "Enter the statement's date and ending balance, tick what's on it, and finish when the difference is zero.",
        points: [
          "Reconciled transactions locked until you undo",
          "Close a period so nothing changes behind you",
        ],
      },
    ],
    steps: [
      {
        title: "Add your accounts",
        body: "Connect Wise, or add any bank and upload its statement.",
      },
      {
        title: "Sort the lines",
        body: "Categorise on the list, or let rules do it as lines arrive.",
      },
      { title: "Reconcile", body: "Against each statement, until the difference is zero." },
    ],
    faq: [
      {
        q: "Which banks connect live?",
        a: "Wise, today, with Books Pro. Any other bank comes in from the statement file you download from it, on every plan including the free one.",
      },
      {
        q: "Is banking free?",
        a: "Yes. Statement uploads from any bank, duplicate checks, transfers and reconciliation are free for good, no card required. Books Pro ($9 a month per company) adds the daily Wise sync and rules that sort transactions as they arrive.",
      },
    ],
    guides: ["connect-wise", "upload-bank-statements", "bank-rules", "reconcile"],
  },
  {
    slug: "stock-and-cost-of-goods",
    name: "Stock and cost of goods sold",
    tagline: "What each sale really cost, down to freight and duties.",
    intro:
      "Bookalyze follows your stock from the supplier's purchase order to the marketplace's warehouse: each delivery's landed cost with its share of freight, duty and prep, FIFO stock lots, and each month's cost of goods sold per marketplace, with Amazon's and Noon's returns and losses counted.",
    module: "inventory",
    picture: "lots",
    sections: [
      {
        title: "From the supplier",
        body: "Purchase orders to your suppliers, delivered in parts and paid in instalments.",
        points: [
          "Fill in a purchase order from an Alibaba.com receipt",
          "Freight, duties, brokerage and prep added to each delivery's cost",
          "Each delivery becomes stock lots, and sales use the oldest first",
        ],
      },
      {
        title: "To the books",
        body: "Each month's cost of goods sold posted per marketplace at FIFO cost.",
        points: [
          "Every marketplace SKU linked to a product, with 2-packs and bundles counted right",
          "Amazon's FBA and Noon's FBN ledgers: returns back into stock, losses written off",
          "What Amazon, Noon and Walmart hold, beside your own stock and your own count",
        ],
      },
    ],
    steps: [
      { title: "Add your products", body: "Link each marketplace SKU to the product it holds." },
      {
        title: "Record what you buy",
        body: "Purchase orders and deliveries, with their landed cost.",
      },
      { title: "Post each month", body: "Cost of goods sold per marketplace, at FIFO cost." },
    ],
    faq: [
      {
        q: "Do I have to count my stock?",
        a: "Only once, for your opening stock. After that, deliveries, sales and the marketplaces' own ledgers keep it up to date, and you can compare it with a count any time.",
      },
    ],
    guides: ["products-and-skus", "landed-cost-and-lots", "cost-of-goods-sold", "alibaba-to-fba"],
  },
  {
    slug: "reorder",
    name: "Reorder planning",
    tagline: "When each product runs out, and how many to order.",
    intro:
      "For each product, Bookalyze works out how many it sells a day, when it runs out, the last day to order with your supplier's lead time, and how many to order, with minimums and cartons. One click turns a reorder line into a purchase order.",
    module: "inventory",
    picture: "reorder",
    sections: [
      {
        title: "Before you run out",
        body: "Order now and Order soon, worked out from how fast each product is really selling.",
        points: [
          "Days of stock left at the pace it's selling",
          "The last day to order, with each product's lead time",
          "How many to order, rounded to minimums and cartons",
          "One click from a reorder line to a purchase order",
        ],
      },
    ],
    steps: [
      {
        title: "Add lead times",
        body: "How long each supplier takes, and their minimum and carton size.",
      },
      { title: "Check Reorder", body: "Order now and Order soon, product by product." },
      { title: "Order", body: "Turn the line into a purchase order to the supplier." },
    ],
    faq: [
      {
        q: "Does it count stock at Amazon?",
        a: "Yes: your own stock and what Amazon, Noon and Walmart hold, together.",
      },
    ],
    guides: ["reorder", "purchase-orders", "stock-overview"],
  },
  {
    slug: "channel-profit",
    name: "Channel profit",
    tagline: "What each marketplace really makes, after every fee and cost.",
    intro:
      "A marketplace can look busy and still lose money once fees, ads, refunds and the real cost of each unit are counted. Channel profit shows a column per marketplace, in its own currency, from sales down to profit, and every listing's price beside its cost, fees and margin.",
    module: "commerce",
    picture: "profit",
    sections: [
      {
        title: "Per marketplace",
        body: "From sales down to profit after fees, ads, cost of goods and your own costs.",
        points: [
          "A column per marketplace, in its own currency",
          "All channels together in your main currency",
          "Your own costs per channel, such as software or agency fees",
          "Ad spend from Amazon Ads and TACOS beside each marketplace",
        ],
      },
      {
        title: "Per product, after ads",
        body: "By product: each product's profit after fees, cost and its own ads, the ones losing money first.",
        points: [
          "Break-even ACOS and break-even cost per click for every advertised product",
          "See Profit after ads",
        ],
      },
      {
        title: "Per listing",
        body: "Each linked SKU's Amazon price next to what a unit costs you.",
        points: [
          "See Amazon's fees, your profit and margin before you change a price",
          "Then see whether Amazon applied it",
        ],
      },
    ],
    steps: [
      { title: "Connect and post", body: "Marketplaces connected and settlements posted." },
      {
        title: "Add cost of goods",
        body: "Stock and cost of goods sold, for profit after the product's cost.",
      },
      { title: "Read the columns", body: "Channel profit, for any period." },
    ],
    faq: [
      {
        q: "Does it need stock to work?",
        a: "No, but without cost of goods it shows profit before the product's cost. Stock adds the real cost of each unit sold.",
      },
    ],
    guides: ["channel-profit", "profit-after-ads", "amazon-prices", "are-you-losing-money"],
  },
  {
    slug: "profit-after-ads",
    name: "Profit after ads",
    tagline: "Every product's real profit after fees, cost and ads. Find the ones losing money.",
    intro:
      "Plenty of Amazon sellers grow sales and lose money doing it. A product's price has to cover the marketplace's fees, refunds, the landed cost of the unit and the ads that sold it, and no one screen shows all four. Bookalyze brings your Amazon Ads spend in every day, per product, and sets it against what each product really earned, so you see which products make money, which lose it, and exactly how far each one's ads can go before they stop paying.",
    module: "commerce",
    picture: "products",
    sections: [
      {
        title: "The real profit of every product",
        body: "Per marketplace, from sales down to profit after ads, in the marketplace's own currency, for any period.",
        points: [
          "Sales and units from your orders, cancelled orders left out",
          "What the marketplace left you after its fees, refunds and promotions, from its settlements",
          "The landed cost of each unit, bundles and multipacks included",
          "Each product's own ad spend, day by day, from Amazon Ads",
          "Profit before and after ads, per product and per unit, with the margin",
        ],
      },
      {
        title: "The products losing money, first",
        body: "Each product gets a plain verdict, and the worst come to the top.",
        points: [
          "Losing money: the price doesn't cover the fees and the cost, ads or not",
          "Ads eat the profit: profitable on its own, not after its ads",
          "Ads with no sales: spend that sold nothing",
          "Ads cost more than they earn: ACOS above the product's break-even",
          "How many products lost money in the period, and how much",
        ],
      },
      {
        title: "How far each product's ads can go",
        body: "The numbers your ads console can't give you, because it doesn't know your costs.",
        points: [
          "Break-even ACOS: the most ACOS can be before each ad sale loses money",
          "Break-even cost per click: the highest bid that still pays",
          "ACOS, TACOS and ROAS next to it, per product and per marketplace",
          "The share of sales that came without ads",
        ],
      },
      {
        title: "Ads counted once, and your books kept right",
        body: "Amazon charges ads from payouts or a card; the ads reports say what each day cost. Bookalyze uses each where it belongs.",
        points: [
          "Channel profit keeps counting the advertising in your books",
          "Profit by product uses each day's spend from the ads reports instead, never both",
          "The two side by side, with the difference and why",
          "Sponsored Brands kept as its own line, not spread over products it wasn't about",
          "Every column as a CSV, for your accountant or your own sheet",
        ],
      },
    ],
    steps: [
      {
        title: "Connect Amazon Ads",
        body: "On your Amazon marketplace's page, agree on Amazon's own page. Read-only; one sign-in per region.",
      },
      {
        title: "Link products and costs",
        body: "Your SKUs linked to products, and each product's landed cost from a delivery or opening stock.",
      },
      {
        title: "Read By product",
        body: "Commerce → Channel profit → By product: the losing products first, every month.",
      },
    ],
    faq: [
      {
        q: "How is this different from ACOS in Seller Central?",
        a: "ACOS says what ads cost against the sales they brought. It doesn't know your landed cost or what Amazon's fees left you, so it can't say whether those sales made money. Bookalyze compares each product's ACOS with its own break-even ACOS, and shows its profit after ads.",
      },
      {
        q: "Can Bookalyze change my campaigns or bids?",
        a: "No. It only reads the ads reports: spend, clicks, and the sales Amazon attributes to the ads. Keywords, search terms, bids and budgets stay in your ads tools.",
      },
      {
        q: "Will ad costs be counted twice with my settlements?",
        a: "No. Channel profit counts the advertising in your books. Profit by product takes that out of what the marketplace left you, then takes each product's own spend from the ads reports. The two totals show side by side, with the difference.",
      },
      {
        q: "What about Sponsored Brands?",
        a: "Amazon reports Sponsored Brands' cost per campaign, not per product, so it's its own line under each marketplace: in the marketplace's profit and TACOS, not spread over products.",
      },
      {
        q: "Which marketplaces?",
        a: "Amazon, every marketplace, through the Amazon Ads API. Noon (an upload of Ad Manager's export), eBay Promoted Listings and Walmart Connect are next. Until then their advertising shows per marketplace, from your books.",
      },
      {
        q: "How far back, and how fresh?",
        a: "60 days back when you connect, then every day. The last 15 days are fetched again daily, because Amazon keeps moving sales between days for 14 days after a click.",
      },
      {
        q: "What if a product has no cost yet?",
        a: "It still shows its sales and ads, marked Cost missing, with how to fix it: link its SKU to a product and add a delivery or opening stock with the cost.",
      },
      {
        q: "Does it work in several currencies?",
        a: "Yes. Each marketplace is in its own currency, and the summary is in your main currency at each day's exchange rate.",
      },
    ],
    guides: [
      "profit-after-ads",
      "connect-amazon-ads",
      "acos-tacos-break-even",
      "fix-products-losing-money",
      "ads-in-your-books",
      "ads-data-and-limits",
    ],
  },
  {
    slug: "listing-watch",
    name: "Listing watch",
    tagline: "An email when an Amazon listing's price, featured offer or rank changes.",
    intro:
      "Watch any ASIN on a connected Amazon marketplace, yours or a competitor's. Bookalyze checks it on a schedule and sends one email digest when something changes: price, featured offer, sellers, best seller rank, title, description, photos or what reviewers mention.",
    module: "commerce",
    sections: [
      {
        title: "What it watches",
        body: "Choose what matters for each listing, and who gets the email.",
        points: [
          "Price and the featured offer (Buy Box)",
          "The sellers on the listing",
          "Best seller rank",
          "Title, description and photos",
          "What reviewers mention",
        ],
      },
    ],
    steps: [
      { title: "Connect Amazon", body: "Any marketplace your account sells on." },
      { title: "Add an ASIN", body: "Choose what to watch, and daily, weekly or hourly." },
      { title: "Get the digest", body: "One email when something changes." },
    ],
    faq: [
      {
        q: "Can I watch a competitor's listing?",
        a: "Yes, any ASIN on a marketplace your Amazon account is connected to.",
      },
      {
        q: "How many listings can I watch?",
        a: "Up to 200 per company, 25 of them hourly (hourly checks the price, featured offer and sellers).",
      },
    ],
    guides: ["listing-watch", "connect-amazon"],
  },
  {
    slug: "bookkeeping",
    name: "Bookkeeping",
    tagline: "Real double-entry books, without having to think in debits and credits.",
    intro:
      "A Transactions screen to review and categorise in seconds, your own chart of accounts, sales tax, any currency at each day's rate, and the standard reports ready for your accountant, free for good. Books Pro adds receipts on every transaction and your team. Move your history in from Wave, QuickBooks, Xero, Zoho Books or Sage.",
    module: "accounting",
    free: true,
    pro: "books",
    picture: "transactions",
    sections: [
      {
        title: "Day to day",
        body: "Everything that moves money, in one list.",
        points: [
          "Categorise on the list, split across categories, copy one that repeats",
          "Receipts uploaded or emailed in, attached to their transactions (Books Pro)",
          "Customers and vendors, with what you've received from or paid to each",
          "Journal entries for depreciation, accruals and corrections",
        ],
      },
      {
        title: "Tax, currencies and reports",
        body: "The parts an accountant checks first.",
        points: [
          "Sales tax: Canada's GST/HST, QST and PST, or UAE VAT, started in one click",
          "Any currency, converted at each day's rate",
          "Profit and loss, balance sheet, trial balance and general ledger",
          "Close a period so nothing changes behind you",
        ],
      },
    ],
    steps: [
      { title: "Create your company", body: "Country, main currency and financial year." },
      { title: "Bring your history", body: "From Wave or any spreadsheet, if you have one." },
      {
        title: "Keep it up",
        body: "Bank lines, receipts and marketplace entries arrive on their own.",
      },
    ],
    faq: [
      {
        q: "Is the bookkeeping free?",
        a: "Yes, for one person, no card required, and no time limit: transactions, journal entries, sales tax, reconciliation and every report. Books Pro ($9 a month per company) adds Wise sync, rules, receipts and your team.",
      },
      {
        q: "Can my accountant use it?",
        a: "Yes, with Books Pro. Invite them to one company; they see only that company. On the free plan, every report downloads as a spreadsheet to send them.",
      },
    ],
    guides: ["transactions", "sales-tax", "financial-reports", "move-from-wave"],
  },
  {
    slug: "multi-company",
    name: "Every company you run",
    tagline: "One login for all of your businesses, each completely separate.",
    intro:
      "Run a Canadian corporation and a UAE free-zone company from one login. Each company has its own country, currency, tax, financial year, team and connections, its own plan, and nothing is ever shared between them.",
    module: "entity",
    picture: "companies",
    sections: [
      {
        title: "Separate by design",
        body: "Each company is its own set of books, people and connections.",
        points: [
          "Its own country, currency, tax and financial year",
          "Invite people to one company, as owner, admin or member",
          "Turn on only the parts each business uses",
          "A record of every change: who, what and when",
        ],
      },
      {
        title: "The company itself",
        body: "Everything about the company in one place.",
        points: [
          "Registration numbers, licences, people and owners",
          "A document vault with expiry dates",
          "A compliance calendar with email reminders before each filing date",
        ],
      },
    ],
    steps: [
      { title: "Create a company", body: "Name, country, currency and financial year." },
      { title: "Invite your team", body: "And your accountant, to just that company." },
      { title: "Add another", body: "Switch between companies from the sidebar." },
    ],
    faq: [
      {
        q: "Is the price per company?",
        a: "Yes. Each company has its own plan, so a side business can stay on the free plan while the main one has everything.",
      },
    ],
    guides: ["create-your-company", "invite-your-team", "compliance-calendar"],
  },
];

export function feature(slug: string): Feature | undefined {
  return FEATURES.find((f) => f.slug === slug);
}

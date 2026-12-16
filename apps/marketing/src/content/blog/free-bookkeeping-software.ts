import type { Post } from "./types";

export const FREE_BOOKKEEPING_SOFTWARE: Post = {
  slug: "free-bookkeeping-software",
  title: "Free bookkeeping software, no card required: what's free and what Books Pro adds",
  summary:
    "Bookalyze's books are now free for good for one person, no card required: transactions, bank statement uploads, reconciliation, sales tax, every report and invoicing. Here's exactly what's free, what Books Pro adds for $9 a month, and how to tell which you need.",
  date: "2026-12-16",
  topic: "Product",
  sections: [
    {
      heading: "What changed",
      blocks: [
        {
          p: "Invoicing was already free. Now the books behind it are too. One person can keep a company's complete books on Bookalyze without paying and without entering a card, with no time limit and no trial clock running out.",
        },
        {
          p: "Books Pro is the paid step up, at $9 a month per company. It doesn't unlock reports or remove a cap. It does the routine work for you: your bank synced every day, rules that sort transactions, receipts on their transactions, and your team and accountant with their own logins.",
        },
      ],
    },
    {
      heading: "What's free",
      blocks: [
        {
          list: [
            "**Transactions:** categorise money in and out, split a payment across categories, tick lines reviewed.",
            "**Your bank, from its statement:** upload the statement file (CSV) from any bank in any currency. Match its columns once and it's reused next time. The same file twice adds nothing twice, and possible duplicates are flagged.",
            "**Reconciliation:** tick each account against its statement until the difference is zero. Finishing locks the lines you ticked.",
            "**Double-entry underneath:** a chart of accounts, journal entries, customers and vendors. Every screen posts a balanced entry, so the reports add up.",
            "**Reports:** profit and loss, balance sheet, trial balance, general ledger and sales tax (Canada's GST/HST, QST and PST, or UAE VAT). Every report downloads as a spreadsheet.",
            "**Any currency,** at each day's exchange rate.",
            "**Invoicing on the same books:** invoices, quotes, credit notes and the rest, each one posted for you.",
            "**Your AI assistant:** connect ChatGPT, Claude or Gemini to ask about your books or have it do the work.",
            "**Moving in:** import your history from Wave, QuickBooks, Xero, Zoho Books or Sage.",
          ],
        },
        {
          note: "There's no cap on transactions, bank accounts or reports. The free plan is for one person, and each owner gets one free company.",
          tone: "tip",
        },
      ],
    },
    {
      heading: "What Books Pro adds",
      blocks: [
        {
          table: {
            head: ["", "Free", "Books Pro ($9/month)"],
            rows: [
              [
                "Bringing your bank in",
                "Upload the statement file from any bank",
                "Same, plus Wise synced every day, in every currency",
              ],
              [
                "Sorting transactions",
                "You pick each category (copy a repeat in one click)",
                "Rules sort them as they arrive",
              ],
              [
                "Receipts and bills",
                "Keep them where you keep them now",
                "Attached to their transactions, uploaded or emailed in",
              ],
              [
                "People",
                "Just you; send reports to your accountant as spreadsheets",
                "Your team and your accountant, each with their own login",
              ],
              [
                "Company records",
                "Not included",
                "Company profile, documents and a compliance calendar",
              ],
              ["Reports, tax and invoicing", "All of them", "Same"],
            ],
          },
        },
        {
          p: "If you stop Books Pro, nothing is deleted. Your rules and files stay where they are and you carry on with the free books. Add it again and everything works as before.",
        },
      ],
    },
    {
      heading: "Which one do you need?",
      blocks: [
        {
          p: "Stay on the free books if you run the company on your own, have a few dozen transactions a month and don't mind downloading a statement at month end. That's a lot of small businesses, and it's a complete set of books.",
        },
        {
          p: "Books Pro starts to pay for itself when:",
        },
        {
          list: [
            "You bank with Wise and would rather not download statements.",
            "The same transactions come up every month and you'd like them sorted without you.",
            "Someone asks for the receipt behind a payment and you want it one click away.",
            "A bookkeeper, partner or accountant should work in the books themselves.",
          ],
        },
        {
          note: "Wise is the only bank Books Pro syncs live today, and some Wise profiles (such as UAE ones) can't connect yet. Every other bank works by statement upload, on both plans.",
          tone: "caution",
        },
      ],
    },
    {
      heading: "Why it's free",
      blocks: [
        {
          p: "Keeping a company's books costs us little to run. We earn from Books Pro and from the plans for marketplace sellers: Amazon, Walmart, Noon and eBay payouts posted to the books, stock and channel profit. The free books are the same books those plans run on, not a cut-down copy.",
        },
        {
          p: "Free here means no card at sign-up, no time limit, and no fee for keeping books or sending invoices. The one charge on the free plan is a 1% platform fee on card payments customers make through an invoice's Pay now button, on top of Stripe's own fees. Bank transfers and cash you record carry no fee.",
        },
      ],
    },
    {
      heading: "Getting started",
      blocks: [
        {
          steps: [
            {
              title: "Sign up",
              body: "Start free at bookalyze.com. No card.",
            },
            {
              title: "Create your company",
              body: "Its currency, where it's based and when its financial year ends.",
            },
            {
              title: "Bring your bank in",
              body: "Upload a statement from each account, or import your history from your old software.",
            },
            {
              title: "Categorise and reconcile",
              body: "Sort the month's transactions, then reconcile each account to its statement.",
            },
          ],
        },
      ],
    },
  ],
  guides: ["your-first-week", "upload-bank-statements", "reconcile", "move-from-wave"],
  related: ["free-vs-paid-invoicing-software", "introducing-invoicing"],
};

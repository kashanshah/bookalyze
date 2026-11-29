import type { Post } from "./types";

export const FREE_VS_PAID_INVOICING_SOFTWARE: Post = {
  slug: "free-vs-paid-invoicing-software",
  title: "Free vs paid invoicing software: what actually differs",
  summary:
    "Free invoicing tools are often good enough. The differences hide in limits, branding, payment fees and what happens to your data. Here's what to check before you pick one.",
  date: "2026-11-28",
  topic: "Comparisons",
  sections: [
    {
      heading: "Free is usually paid for somewhere",
      blocks: [
        {
          p: "A free invoicing tool still has to make money. Most do it in one of three ways: a fee on each online payment, a paid plan that removes limits or branding, or a bigger product they hope you'll move into later. None of these is a trick. They just decide what a free plan feels like after six months.",
        },
        {
          p: "So the useful question isn't whether a tool is free. It's what you'll pay, and in what form, once you send twenty invoices a month and a few customers pay by card.",
        },
      ],
    },
    {
      heading: "What to compare",
      blocks: [
        {
          table: {
            head: ["Check", "Why it matters"],
            rows: [
              [
                "Limits on invoices, customers or users",
                "A cap you don't notice at the start can force an upgrade in a busy month.",
              ],
              [
                "Branding on your documents",
                "Some free plans put the tool's name or logo on your invoices and emails.",
              ],
              [
                "Payment fees",
                "The card processor's fee plus any platform fee on top. On a $2,000 invoice, 1% is $20.",
              ],
              [
                "Recurring invoices and reminders",
                "These do most of the work of getting paid. Check they're on the free plan, not just listed.",
              ],
              [
                "Quotes and deposits",
                "If you quote before you work, you want the quote to become the invoice in one step.",
              ],
              [
                "Multi-currency",
                "Can you invoice in the customer's currency, and does the tool record the exchange rate?",
              ],
              [
                "Tax compliance",
                'A VAT or GST invoice has required fields. "Add a tax line" is not the same thing.',
              ],
              [
                "Data export",
                "Can you download your invoices and customers (CSV and PDF) if you leave?",
              ],
              [
                "Accounting behind it",
                "Does an invoice post to real books, or is it a list you'll re-type into accounting software?",
              ],
            ],
          },
        },
      ],
    },
    {
      heading: "How some well-known tools handle it",
      blocks: [
        {
          p: "A short, factual snapshot from each company's own pricing page, **at the time of writing (November 2026)**. Prices and plans change, so check their pricing pages before you decide.",
        },
        {
          list: [
            "**Wave:** the free Starter plan includes unlimited invoices and estimates. Card payments are 2.9% + $0.60 (3.4% + $0.60 for Amex). The Pro plan, $19 a month in the US, adds automatic late-payment reminders, your logo and colours on templates and removes Wave branding from footers.",
            "**Zoho Invoice:** described as forever free, with up to 500 invoices a year and two users. Recurring invoices, automatic reminders and a customer portal are listed on the free plan.",
            "**Square Invoices:** a free plan with invoices, recurring invoices and estimates. Online card payments are 3.3% + 30¢ on Free and 2.9% + 30¢ on Plus, which is $49 a month per location. Custom invoice templates and payment schedules are listed as Plus features.",
            "**Stripe Invoicing:** no monthly fee, but 0.4% per paid invoice on Starter and 0.5% on Plus, on top of Stripe's payment fees. Quotes are a Plus feature.",
          ],
        },
        {
          p: "Two patterns stand out. Tools that are free to use tend to charge through payments or a branding upgrade. Tools priced per paid invoice cost nothing until you get paid, then take a small share each time. Neither is wrong; it depends on how many invoices you send and how your customers pay.",
        },
      ],
    },
    {
      heading: "The hidden costs",
      blocks: [
        {
          p: "Beyond the price list, three things cost real money later:",
        },
        {
          list: [
            "**Re-keying.** If invoices don't flow into your books, someone types them in again at month end. That's time, and a place for mistakes.",
            "**Switching.** If you can't export cleanly, leaving means rebuilding your customer list and invoice history by hand.",
            "**Tax fixes.** An invoice missing a required field can cost your customer their tax credit. They'll ask you to reissue it, or pay slower.",
          ],
        },
      ],
    },
    {
      heading: "Where Bookalyze stands",
      blocks: [
        {
          p: "Here's the same checklist for Bookalyze Invoicing, including the parts that aren't free:",
        },
        {
          table: {
            head: ["Check", "Free", "Invoicing Pro ($9/month)"],
            rows: [
              ["Limits", "3 saved presets", "Unlimited presets"],
              ["Branding", 'Your brand, with a small "Made with Bookalyze" badge', "No badge"],
              [
                "Platform fee on Pay now",
                "1%, plus Stripe's own fees",
                "0%, plus Stripe's own fees",
              ],
              [
                "Recurring invoices and reminders",
                "Yes, on a default schedule",
                "Your own schedule, emails and late fees",
              ],
              [
                "Quotes and deposits",
                "Quotes accepted online; deposit invoices",
                "Plus payment schedules on one invoice",
              ],
              ["Multi-currency", "Any currency, rate on the issue date", "Same"],
              ["Tax compliance", "Tax invoices per country, bilingual EN/AR", "Same"],
              [
                "Data export",
                "A PDF of every document; CSV of each invoicing report",
                "Same, plus bulk invoicing from CSV",
              ],
              ["Accounting behind it", "Posts to double-entry books", "Same"],
              ["Templates", "6 built-in", "Your own: visual designer or HTML"],
            ],
          },
        },
        {
          note: "The 1% platform fee only applies to card payments customers make through Pay now on a free plan. Bank transfers and cash you record yourself carry no fee.",
          tone: "caution",
        },
      ],
    },
    {
      heading: "A simple way to choose",
      blocks: [
        {
          steps: [
            {
              title: "Count a normal month",
              body: "How many invoices, how many paid by card, in which currencies.",
            },
            {
              title: "Price it on each tool",
              body: "Add the plan, the processor's fee and any platform fee for that month.",
            },
            {
              title: "Check the tax fields",
              body: "Make a test invoice for your country and compare it against the tax authority's list.",
            },
            {
              title: "Try leaving",
              body: "Export your data on day one. If it's painful now, it'll be worse later.",
            },
          ],
        },
        {
          p: "If you just need one invoice today, Bookalyze's free invoice generator (bookalyze.com/tools/invoice-generator) makes a PDF without an account.",
        },
      ],
    },
  ],
  guides: ["invoicing-first-invoice", "invoicing-get-paid-online", "invoicing-templates"],
  related: ["introducing-invoicing", "get-paid-faster"],
};

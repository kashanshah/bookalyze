import type { Post } from "./types";

export const CANADA_GST_HST_INVOICE_REQUIREMENTS: Post = {
  slug: "canada-gst-hst-invoice-requirements",
  title: "Canada GST/HST invoice requirements: what to show at each amount",
  summary:
    "What a Canadian invoice needs so your customer can claim input tax credits: the three thresholds (under $100, $100 to $499.99, $500 and over), your GST/HST number, and the rates by province. Checked against CRA sources in November 2026.",
  date: "2026-11-27",
  topic: "Tax",
  sections: [
    {
      heading: "Why the details matter",
      blocks: [
        {
          p: "Canada doesn't prescribe a single invoice layout. What it does prescribe is the information a GST/HST registrant needs on its supporting documents to claim **input tax credits (ITCs)**. If your invoice is missing something, your business customer can lose the credit on an audit, so they'll want it right.",
        },
        {
          p: "The rules are in the **Input Tax Credit Information (GST/HST) Regulations** under the Excise Tax Act, explained in the CRA's GST/HST Memorandum 8.4. What's required depends on the total amount paid or payable on the invoice.",
        },
        {
          note: "Many older guides still quote thresholds of $30 and $150. The CRA replaced those with **$100 and $500, effective April 20, 2021** (Excise and GST/HST News No. 118). This post uses the current thresholds.",
          tone: "caution",
        },
      ],
    },
    {
      heading: "The three thresholds",
      blocks: [
        {
          table: {
            head: ["Invoice total", "What it must show"],
            rows: [
              [
                "Under $100",
                "Your business name (or trading name); the invoice date; the total amount paid or payable.",
              ],
              [
                "$100 to $499.99",
                "All of the above, plus your **GST/HST registration number**, and the GST/HST charged: either the tax amount, or a statement that the price includes tax with the total rate. If some items are taxable and some aren't, show which.",
              ],
              [
                "$500 and over",
                "All of the above, plus the **customer's name** (or trading name, or their authorized agent); the **terms of payment**; and a **description of each supply** clear enough to identify it.",
              ],
            ],
          },
        },
        {
          p: "Those are minimums for the customer's ITC claim. Most businesses put everything on every invoice, whatever the amount: an invoice number, your address, the customer's address, line items and the tax by rate. It costs nothing and avoids reissuing.",
        },
      ],
    },
    {
      heading: "Your GST/HST registration number",
      blocks: [
        {
          p: "Your GST/HST number is your nine-digit **business number** followed by **RT** and a four-digit account reference, for example 123456789 RT0001. Show it in full.",
        },
        {
          p: "If you aren't registered (for example, as a small supplier under the $30,000 threshold), don't charge GST/HST and don't show a number. An invoice that charges tax without a valid number causes problems for both sides.",
        },
      ],
    },
    {
      heading: "Rates by province",
      blocks: [
        {
          p: "Which rate you charge depends on where the supply is made, usually where the goods are delivered or the customer is located, not where your business is. Current rates, from the CRA's GST/HST rates page:",
        },
        {
          table: {
            head: ["Province or territory", "Tax", "Rate"],
            rows: [
              ["Alberta, Northwest Territories, Nunavut, Yukon", "GST", "5%"],
              [
                "British Columbia, Manitoba, Saskatchewan",
                "GST (provincial sales tax is separate)",
                "5%",
              ],
              ["Quebec", "GST (plus QST, below)", "5%"],
              ["Ontario", "HST", "13%"],
              ["Nova Scotia", "HST", "14% (15% before April 1, 2025)"],
              ["New Brunswick, Newfoundland and Labrador, Prince Edward Island", "HST", "15%"],
            ],
          },
        },
        {
          note: "Nova Scotia's HST dropped from 15% to 14% on April 1, 2025. If you sell into Nova Scotia, check that your templates and saved tax rates were updated.",
          tone: "tip",
        },
      ],
    },
    {
      heading: "Quebec and the QST",
      blocks: [
        {
          p: "Quebec charges the **Quebec sales tax (QST)** at 9.975% on top of the 5% GST. QST is administered by Revenu Québec, not the CRA, and has its own registration number. If you're registered for QST, show that number too and list GST and QST as separate amounts.",
        },
        {
          p: "The provincial sales taxes in British Columbia, Manitoba and Saskatchewan are separate regimes again, with their own registration and rules. Check each province's guidance if you sell there.",
        },
      ],
    },
    {
      heading: "A sample layout",
      blocks: [
        {
          p: "An invoice that covers every threshold at once:",
        },
        {
          list: [
            "**Invoice** title, number and date",
            "Your business name, address and GST/HST number (and QST number if registered)",
            "Customer name and address",
            "Each item or service described, with quantity and price",
            "Subtotal, then each tax by name and rate (HST 13%, or GST 5% and QST 9.975%), then the total",
            "Payment terms, such as Net 30, and how to pay",
          ],
        },
        {
          note: "This summary was written in November 2026 from CRA sources. It isn't tax advice; check the CRA's current guidance or a tax adviser for your situation, especially for place-of-supply rules.",
          tone: "caution",
        },
      ],
    },
    {
      heading: "How Bookalyze handles it",
      blocks: [
        {
          p: "Bookalyze Invoicing, free for every company, shows your GST/HST number when your company has an active registration, and lists each tax rate separately, so GST and QST, or HST, appear as their own lines. Totals are worked out once per rate and rounded to the cent, so the tax on the invoice matches the tax in your books and on your return. Payment terms and the customer's details are on every invoice by default.",
        },
        {
          p: "For a one-off, Bookalyze's free invoice generator (bookalyze.com/tools/invoice-generator) makes a PDF without an account.",
        },
      ],
    },
  ],
  guides: ["invoicing-first-invoice", "sales-tax", "invoicing-credit-notes"],
  related: ["uae-tax-invoice-requirements", "free-vs-paid-invoicing-software"],
};

import type { Post } from "./types";

export const AMAZON_BUYER_INVOICES: Post = {
  slug: "amazon-buyer-invoices",
  title: "Amazon buyer invoices: answering invoice requests without the busywork",
  summary:
    "Business buyers on Amazon often need a tax invoice from you, the seller. What they need, why the requests are easy to miss, and how to answer each one in under a minute.",
  date: "2026-11-28",
  topic: "Marketplaces",
  sections: [
    {
      heading: "Why buyers ask",
      blocks: [
        {
          p: "When someone buys from your Amazon store for their business, the order confirmation isn't enough for their accounts. To claim back the VAT or GST they paid, they usually need a **tax invoice issued by the seller**: your registered name and tax number, theirs, the items and the tax.",
        },
        {
          p: "Amazon collects the payment, but you are the seller of record, so the invoice has to come from you. A buyer who waits days for an invoice may simply buy elsewhere next time.",
        },
      ],
    },
    {
      heading: "How requests arrive",
      blocks: [
        {
          p: "When a buyer asks for an invoice, Amazon sends you an email with the subject **\"Invoice request from Amazon customer\"** and the order number. These requests come by email, not through Seller Central's APIs, which is why they're easy to lose in a busy inbox.",
        },
        {
          p: "Answering one by hand usually means: find the order, copy the items and prices, look up the buyer's company and tax number, build a PDF in a template that has your tax details, then upload it through Amazon's buyer messaging. Every request repeats those steps, and it's easy to get a field wrong.",
        },
      ],
    },
    {
      heading: "What the invoice should show",
      blocks: [
        {
          p: "The exact rules depend on your country (see our posts on the UAE and Canada), but a buyer's invoice for an Amazon order generally needs:",
        },
        {
          list: [
            '**"Tax Invoice"** as the title if you\'re registered for VAT or GST, or **"Invoice"** if you\'re not.',
            "Your company's registered name, address and tax number.",
            "The buyer's name and company, and their tax number if they gave one.",
            "An invoice number from your own sequence, and the date.",
            "The items, quantities, prices, shipping and any discount from the order.",
            "The tax by rate, and the total.",
            "A note that the payment was collected by Amazon, so nobody pays twice.",
          ],
        },
        {
          note: "If you're not registered for VAT or GST, don't title it a tax invoice or show tax as yours. Say you're not registered. A plain invoice is still useful to the buyer as proof of purchase.",
          tone: "caution",
        },
      ],
    },
    {
      heading: "What Bookalyze does today",
      blocks: [
        {
          p: "Bookalyze connects to your Amazon account and draws the invoice from the order itself:",
        },
        {
          steps: [
            {
              title: "Create from the order",
              body: "Open the order and choose Create invoice. Items, shipping, discounts and the total come from the order. With Amazon's Tax Invoicing role, Bookalyze asks Amazon for the buyer's name, company and tax number, and never keeps their email.",
            },
            {
              title: "Check and save",
              body: "A tax invoice with your TRN or GST number if your company is registered, a plain invoice if not. English and Arabic sit on the same page, and Arabic names and addresses read correctly.",
            },
            {
              title: "Send through Amazon",
              body: "One click uploads the PDF and sends it to the buyer through Amazon's messaging (this needs the Buyer Communication role). The order records when it was sent and by whom.",
            },
          ],
        },
        {
          p: "Need to fix a detail later? Correct it and the invoice keeps its number. Download the PDF for Seller Central or email whenever you need it.",
        },
      ],
    },
    {
      heading: "Never miss a request",
      blocks: [
        {
          p: "Each company in Bookalyze has its own forwarding address. Set a filter in your email to forward Amazon's invoice-request emails there, and each request appears on its order:",
        },
        {
          list: [
            "Home tells you how many buyers are waiting for an invoice.",
            "The request is listed under Invoicing → Amazon requests, and shows on the order beside Create invoice.",
            "Sending the invoice through Amazon closes the request. One you handled elsewhere can be marked answered or dismissed.",
          ],
        },
        {
          p: 'Or skip the clicks: ask ChatGPT, Claude or Gemini, connected to Bookalyze, to "generate and send the invoice for Amazon order 402-1234567-7654321". It drafts the invoice, shows it to you, and sends it only when you say so.',
        },
      ],
    },
    {
      heading: "One invoice series for everything",
      blocks: [
        {
          p: "Amazon order invoices already share one numbering series with the rest of your invoices, so a number is never used twice whether the sale came from Amazon, a wholesale customer or an export order. That matters for audits: a tax authority expects one unbroken sequence.",
        },
        {
          p: "Order invoices and invoice requests are part of Bookalyze Invoicing. The order dialog prints with the same templates (the **Amazon order** template by default, **Bilingual EN/AR** or any built-in, and your own if you're on Pro), and every buyer's invoice sits in Invoicing → Invoices with the rest of your documents, marked as paid on Amazon. They never post to your books twice: the sale is already there through your settlements.",
        },
      ],
    },
    {
      heading: "Getting started",
      blocks: [
        {
          p: "Connect Amazon, add your company's registered address and tax registration, and optionally your logo and letterhead. The first invoice takes a minute; after that, each request takes seconds. For sales outside Amazon, Bookalyze Invoicing is free, and the free invoice generator (bookalyze.com/tools/invoice-generator) handles one-offs without an account.",
        },
      ],
    },
  ],
  guides: ["buyer-invoices", "invoice-requests", "ai-invoice-in-one-prompt"],
  related: [
    "uae-tax-invoice-requirements",
    "canada-gst-hst-invoice-requirements",
    "introducing-invoicing",
  ],
};

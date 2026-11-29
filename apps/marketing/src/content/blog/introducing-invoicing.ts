import type { Post } from "./types";

export const INTRODUCING_INVOICING: Post = {
  slug: "introducing-invoicing",
  title: "Introducing Bookalyze Invoicing, free forever",
  summary:
    "Every document you send a customer, from quotes to export invoices, with your brand, online payment and real books behind it. Basic invoicing is free for good, with no card at sign-up.",
  date: "2026-11-29",
  topic: "Product",
  sections: [
    {
      heading: "Why we built it",
      blocks: [
        {
          p: "Bookalyze started as accounting for online sellers. Sellers kept asking for the same thing: a proper way to invoice the customers who don't buy through a marketplace. Wholesale buyers, export orders, a consulting job on the side. Most ended up with a second tool, or a spreadsheet, and the books never quite matched.",
        },
        {
          p: "So we built invoicing into Bookalyze, and made the basic version **free forever**. You can sign up for invoicing alone, without a card, and never pay. If you want more control over how your documents look and behave, there is **Invoicing Pro**.",
        },
      ],
    },
    {
      heading: "What's free",
      blocks: [
        {
          p: "Free is not a trial and not a cut-down demo. It covers every kind of document a business sends its customers:",
        },
        {
          table: {
            head: ["Document", "What it's for"],
            rows: [
              [
                "Invoice and tax invoice",
                "The everyday bill, with the right tax wording for your country",
              ],
              [
                "Quote",
                "A price for approval; the customer accepts online and it becomes an invoice",
              ],
              [
                "Proforma invoice",
                "A preview of an invoice, often for customs or an advance payment",
              ],
              ["Credit note and debit note", "Correct an invoice down or up, in full or in part"],
              ["Sales receipt", "A sale that's already paid"],
              ["Delivery note", "What was shipped, with no prices"],
              ["Commercial (export) invoice", "With HS codes, country of origin and Incoterms"],
              ["Deposit or retainer invoice", "Money up front before the work starts"],
            ],
          },
        },
        {
          p: "Any invoice can also be **recurring**: weekly, monthly or on your own schedule, stopping after a number of invoices or on a date, and sending itself if you want.",
        },
        {
          list: [
            "**Six built-in templates:** Classic, Modern, Minimal, Bold, Bilingual (English and Arabic) and Amazon order, all with your logo, colour, letterhead and footer.",
            "**Sending:** email with the PDF attached, plus a hosted page for each document that shows when it was viewed and lets the customer download it, pay it or accept a quote.",
            "**Reminders** on a sensible default schedule: 3 days before the due date, then 1, 7 and 14 days after.",
            "**Pay now** through Stripe, on your own Stripe account.",
            "**Any currency**, with the exchange rate on the issue date and totals that add up to the cent, and the right tax for each country.",
            "**Statements, partial payments** and reports: who owes what, and sales by customer and by item.",
          ],
        },
      ],
    },
    {
      heading: "What Pro adds, and why",
      blocks: [
        {
          p: "The main difference between free and paid is the **template**. Free gives you six good ones. Pro lets you make your own: design one block by block in a visual designer, or upload your own HTML and CSS. Set a default per document kind and per customer.",
        },
        {
          table: {
            head: ["", "Free", "Invoicing Pro"],
            rows: [
              ["Every document kind, recurring, reminders", "Yes", "Yes"],
              [
                "Templates",
                "6 built-in, with your brand",
                "Plus your own: visual designer or HTML",
              ],
              ["Custom fields and renamed labels", "No", "Yes"],
              ['"Made with Bookalyze" badge', "Shown", "Removed"],
              ["Platform fee on Pay now", "1%", "0%"],
              ["Emails, reminder schedule, late fees", "Default", "Your own"],
              ["Presets", "3", "Unlimited, plus bulk invoicing from a CSV"],
              ["Customer portal", "No", "Every document for a customer on one link"],
              ["Deposits and payment schedules", "Deposit invoices", "Milestones on one invoice"],
            ],
          },
        },
        {
          p: "Invoicing Pro is **$9 a month** or $90 a year. With Bookalyze's bookkeeping it's **$15 a month** or $150 a year, and it's included in Seller Plus at $29 a month.",
        },
        {
          note: "About the 1% on free Pay now: it's our platform fee on card payments taken through the invoice. Stripe's own processing fees apply on every plan. Recording a bank transfer or a cash payment costs nothing.",
          tone: "caution",
        },
        {
          p: "If you stop paying for Pro, you keep your templates and every document you issued. New documents use a built-in template until you come back.",
        },
      ],
    },
    {
      heading: "Real books behind every document",
      blocks: [
        {
          p: "Most invoicing tools keep a list of invoices. Bookalyze posts them into **double-entry books**, the same ledger an accountant works from:",
        },
        {
          list: [
            "Issuing an invoice records what the customer owes and the income, with the tax in its own account.",
            "A payment clears what's owed. A payment in another currency books the exchange difference.",
            "A credit note reverses the invoice in full or in part. Quotes, proformas and delivery notes never touch the books.",
          ],
        },
        {
          p: "That's what makes the accounts receivable report, the tax summary and your profit match each other without a monthly clean-up. If you later turn on Bookalyze's bookkeeping, your books are already started.",
        },
      ],
    },
    {
      heading: "Invoices from your AI assistant",
      blocks: [
        {
          p: "Invoicing works from ChatGPT and Claude through Bookalyze's MCP connection. Say who the customer is and what you sold, and the assistant creates the invoice from your saved items, with your tax rates and template, then sends it when you say so.",
        },
        {
          code: "Invoice Acme Trading for 40 hours of setup work at $85, net 30, and send it to their accounts email.",
        },
        {
          p: "It can also record payments, convert an accepted quote, set up a recurring invoice or tell you who owes you money. It works as you, with the same free and Pro rules as the app, and every write is on the audit log.",
        },
      ],
    },
    {
      heading: "Start",
      blocks: [
        {
          p: "Sign up for free invoicing at bookalyze.com, no card needed. If you only need a quick one-off PDF, Bookalyze's free invoice generator (bookalyze.com/tools/invoice-generator) makes one without an account.",
        },
        {
          p: "We're launching now, and some of what's above is still rolling out. The guides below walk through your first invoice, templates and online payments.",
        },
      ],
    },
  ],
  guides: ["invoicing-first-invoice", "invoicing-templates", "invoicing-get-paid-online"],
  related: ["free-vs-paid-invoicing-software", "get-paid-faster", "amazon-buyer-invoices"],
};

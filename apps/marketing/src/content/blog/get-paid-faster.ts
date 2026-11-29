import type { Post } from "./types";

export const GET_PAID_FASTER: Post = {
  slug: "get-paid-faster",
  title: "How to get invoices paid faster: eight habits that work",
  summary:
    "Most late payments aren't about money. They're about an invoice that was unclear, sent late, hard to pay or easy to forget. Here's what to fix, in order.",
  date: "2026-11-28",
  topic: "Getting paid",
  sections: [
    {
      heading: "Start before the invoice",
      blocks: [
        {
          p: "The fastest invoices to get paid are the ones the customer expected. Agree the price, the payment terms and who approves the invoice before you start the work. A quote the customer accepted in writing settles most arguments before they happen.",
        },
        {
          list: [
            "**Agree terms up front.** Net 14 or Net 30, said out loud, then written on the quote.",
            "**Ask who pays.** In larger companies, the person you work with isn't the person who pays. Get the accounts email.",
            "**Ask for a PO number.** If the customer uses purchase orders, an invoice without one often sits in a queue until someone notices.",
          ],
        },
      ],
    },
    {
      heading: "Make the invoice easy to approve",
      blocks: [
        {
          p: "Someone has to look at your invoice and say yes. Make that a ten-second job:",
        },
        {
          list: [
            'A clear **due date**, not just "Net 30". People act on dates.',
            "The customer's **PO number or reference** near the top.",
            '**Line items** they\'ll recognise: "Website redesign, phase 2 (as quoted 3 Nov)" rather than "Services".',
            "**How to pay**, in full: a payment link, bank details, or both.",
            "The **right tax details** for your country, so their accounts team doesn't send it back.",
          ],
        },
        {
          note: "An invoice that's sent back for a missing PO or tax number restarts the clock. Getting it right the first time is often worth a week.",
          tone: "tip",
        },
      ],
    },
    {
      heading: "Send it the same day",
      blocks: [
        {
          p: "The day you finish is the day the customer is happiest with the work. Invoices sent in a batch at month end land when everyone is busy, and the payment term starts later. If you deliver on the 3rd and invoice on the 30th with Net 30, you've given yourself almost two months of credit.",
        },
        {
          p: "For regular work, a **recurring invoice** removes the decision entirely: it goes out on the same day every month, whether you remember or not.",
        },
      ],
    },
    {
      heading: "Let them pay online",
      blocks: [
        {
          p: 'Every extra step between "I should pay this" and "paid" loses people. A **Pay now** button on the invoice lets a customer pay by card the moment they read it, often from a phone. Keep bank transfer available for customers who prefer it, and for large amounts where card fees add up.',
        },
        {
          p: "Card payments have a cost: the processor's fee, and on some tools a platform fee on top. Decide whether to absorb it, build it into your prices, or offer card only below a certain amount. Check the rules where you are before adding a card surcharge; some places restrict them.",
        },
      ],
    },
    {
      heading: "Remind on a schedule, not on a mood",
      blocks: [
        {
          p: "Most overdue invoices are forgotten, not disputed. A polite, automatic reminder does the job without you having to feel awkward about it. A schedule that works for most businesses:",
        },
        {
          table: {
            head: ["When", "Tone"],
            rows: [
              ["3 days before due", "Friendly heads-up, with the payment link"],
              ["1 day after due", '"Just a reminder, this was due yesterday"'],
              ["7 days after due", "Firmer; ask whether anything is holding it up"],
              ["14 days after due", "Direct; mention next steps and any late fee in your terms"],
            ],
          },
        },
        {
          p: "After that, pick up the phone. A short call usually finds the real reason: a wrong address, an approval stuck with someone on holiday, or a cash-flow problem you'd rather know about now.",
        },
      ],
    },
    {
      heading: "Deposits, late fees and early discounts",
      blocks: [
        {
          p: "For large or long jobs, don't carry all the risk until the end:",
        },
        {
          list: [
            "**Deposits.** Ask for a part up front (a deposit or retainer invoice) before you start. It confirms the customer is serious and funds your early costs.",
            "**Payment schedules.** Split a big job into milestones, each with its own due date.",
            "**Late fees.** A fee or interest on overdue amounts, stated in your terms before the work starts. Rules on what you may charge vary by country and sometimes by state or province, so check yours.",
            "**Early-payment discounts.** For example, 2% off if paid within 10 days. It costs you margin, so use it when cash today is worth more than the discount.",
          ],
        },
      ],
    },
    {
      heading: "Send statements",
      blocks: [
        {
          p: "A customer with several open invoices loses track. A **statement** lists everything they owe, what's overdue and what they've paid, on one page. Sending one at month end to every customer with a balance catches invoices that slipped through, on both sides.",
        },
      ],
    },
    {
      heading: "How Bookalyze helps",
      blocks: [
        {
          p: "Bookalyze Invoicing does most of this on the free plan: quotes the customer accepts online and that become invoices, PO numbers and payment terms on every document, recurring invoices, a hosted page with **Pay now** through your own Stripe account (a 1% platform fee on free, none on Pro, plus Stripe's own fees), reminders on the schedule above, deposit invoices and customer statements. The hosted page shows when the customer viewed the invoice, so you know whether it was seen before you chase.",
        },
        {
          p: "Invoicing Pro adds your own reminder schedule and emails, late fees, payment schedules on one invoice and a customer portal with every document on one link. Early-payment discounts aren't built in; put them in your payment terms or notes.",
        },
        {
          p: "Just need one invoice now? Bookalyze's free invoice generator (bookalyze.com/tools/invoice-generator) makes a PDF without an account.",
        },
      ],
    },
  ],
  guides: [
    "invoicing-reminders",
    "invoicing-get-paid-online",
    "invoicing-recurring",
    "invoicing-quotes",
    "invoicing-statements",
  ],
  related: ["introducing-invoicing", "free-vs-paid-invoicing-software"],
};

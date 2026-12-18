import type { Block, Guide } from "./types";

/** Invoicing: every document a company sends its customers (docs/INVOICING.md). */

/** How to get Invoicing Pro, said the same way on every guide that mentions it. */
const PRO: Block = {
  note: "**Invoicing Pro** is $9 a month ($90 a year) on its own, or $6 more with Books Pro ($15 a month for both). It's included when you take everything. Free invoicing and books stay free on every plan, no card required.",
  tone: "tip",
};

/** What each kind of document does in the books. */
const IN_THE_BOOKS: Block = {
  table: {
    head: ["Document", "In the books"],
    rows: [
      ["Invoice and tax invoice", "Posts to accounts receivable"],
      ["Quote", "Nothing. Accepted online, then becomes an invoice"],
      ["Proforma invoice", "Nothing"],
      ["Credit note", "Reverses the invoice in full or in part"],
      ["Debit note", "Posts to accounts receivable"],
      ["Sales receipt", "Posts as already paid"],
      ["Delivery note", "Nothing. It has no prices"],
      ["Commercial (export) invoice", "Posts to accounts receivable"],
      ["Deposit or retainer invoice", "Posts to accounts receivable"],
    ],
  },
};

const HTML_EXAMPLE = [
  "<style>",
  '  body { font-family: "Source Serif 4", serif; color: #1a1a1a; }',
  "  .total { font-weight: 600; text-align: right; }",
  "</style>",
  "",
  "<h1>Invoice {{invoice.number}}</h1>",
  "<p>For {{customer.name}}, due {{invoice.dueDate}}</p>",
  "",
  "<table>",
  "  {{#lines}}",
  "  <tr><td>{{description}}</td><td>{{quantity}}</td><td>{{amount}}</td></tr>",
  "  {{/lines}}",
  "</table>",
  "",
  '<p class="total">Total {{totals.total}}</p>',
  "{{#if invoice.notes}}<p>{{invoice.notes}}</p>{{/if}}",
].join("\n");

export const INVOICING_GUIDES: readonly Guide[] = [
  {
    slug: "invoicing-first-invoice",
    category: "invoicing",
    title: "Create and send your first invoice",
    summary:
      "Add your company's details, pick a customer, add the lines and send. The customer gets the PDF by email and a link to view and pay it, and the invoice posts to your books on its own. Free, no card required.",
    sections: [
      {
        heading: "Before you start",
        blocks: [
          {
            list: [
              "Your company's **registered address** (Entity & compliance → Profile). It prints on every document.",
              "Your sales-tax registration, if you have one (Accounting → Sales tax). With it, invoices print as **Tax invoice** with your number.",
              "Optional: your logo, accent colour, letterhead and footer (Entity & compliance → Brand).",
            ],
          },
          {
            p: "Invoicing is free on every plan, including the $0 one. You don't need a card to sign up or to send.",
          },
        ],
      },
      {
        heading: "Write the invoice",
        blocks: [
          { where: "Invoicing → Invoices → New invoice" },
          {
            steps: [
              {
                title: "Choose the customer",
                body: "Pick a saved customer, or type a new name and choose **Add a new customer**. It's saved for next time.",
              },
              {
                title: "Add the lines",
                body: "Items or services from your saved list, or free text. Lines can be hours × rate, a discount, a section heading or a running subtotal. Add shipping if you charge it.",
              },
              {
                title: "Set the tax",
                body: "Choose a tax rate on each line (a line can carry more than one). Tick **Prices already include tax** if they do; the total then stays exactly as you typed it.",
              },
              {
                title: "Check the details",
                body: "Currency, date, payment terms (due on receipt, within 7 to 90 days, end of the month or of next month, or pick a date), your reference, the customer's PO number and notes. The preview beside the form updates as you type.",
              },
              {
                title: "Issue it",
                body: "**Issue invoice** gives it its number (INV-0001, or your own format) and posts it to the books. Until then it's a draft you can change freely.",
              },
              {
                title: "Send it",
                body: "**Send** opens the email: to, cc, subject and message, with the PDF attached. The customer gets a link to the invoice's own page, where they can view it, download it and pay.",
              },
            ],
          },
          {
            note: "Totals are worked out exactly, to the currency's smallest unit: 3 decimals for Kuwaiti dinars, none for yen. Tax is calculated once per rate, not rounded line by line.",
            tone: "tip",
          },
        ],
      },
      {
        heading: "What posts to your books",
        blocks: [
          {
            p: "Issuing an invoice records it for you: **accounts receivable** goes up, and the income and tax go to their accounts (the line's account, the item's, or the default in Invoicing → Settings). A payment later moves the amount from receivable to your bank.",
          },
          {
            p: "An example, made up: Harbour Studio invoices 1,000.00 plus 5% VAT. Accounts receivable 1,050.00; income 1,000.00; VAT payable 50.00.",
          },
          IN_THE_BOOKS,
          {
            note: "Every invoice posts to the company's books, and the books are free too: switch them on from Home or Settings → Features to add your other income and spending, upload bank statements and reconcile. Books Pro adds Wise sync, rules, receipts and a team.",
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "The invoice in Invoicing → Invoices with its number and the status **Sent**",
              "The customer's email with the PDF attached and a link to the invoice",
              "The status changes to **Viewed** when they open the link",
              "Accounts receivable up by the invoice total in your reports",
            ],
          },
        ],
      },
    ],
    related: [
      "invoicing-get-paid-online",
      "invoicing-reminders",
      "invoicing-templates",
      "brand-and-invoice-numbers",
      "invoicing-from-chatgpt-or-claude",
    ],
  },
  {
    slug: "invoicing-quotes",
    category: "invoicing",
    title: "Quotes customers accept online",
    summary:
      "Send a price offer with a link the customer can accept or decline. When they accept, turn it into an invoice in one click. Quotes and proformas never touch your books.",
    sections: [
      {
        heading: "Send a quote",
        blocks: [
          { where: "Invoicing → Quotes → New quote" },
          {
            steps: [
              {
                title: "Write it like an invoice",
                body: "Customer, lines, tax and notes, just as on an invoice. Set a **valid until** date.",
              },
              {
                title: "Issue and send",
                body: "**Issue quote** gives it the next quote number (QUO-0001, or your format). **Send** emails it to the customer with the PDF and a link.",
              },
              {
                title: "The customer answers online",
                body: "On the quote's page they choose **Accept** or **Decline** and type their name, with a note if they like. You get an email, and the quote shows their answer. A customer who answers by phone? Use **Mark accepted** or **Mark declined** in the quote's ··· menu.",
              },
            ],
          },
        ],
      },
      {
        heading: "Turn it into an invoice",
        blocks: [
          {
            p: "On the quote, **Turn into an invoice**, or in its ··· menu **Turn into** → Invoice, Proforma invoice or Deposit invoice. You get a draft with the same customer and lines; check the dates and issue it. The quote keeps a link to what it became.",
          },
          {
            note: "Asking for money before you start? Convert the quote to a **deposit invoice** for the deposit, then invoice the rest when the work is done.",
            tone: "tip",
          },
        ],
      },
      {
        heading: "Proforma invoices",
        blocks: [
          {
            where:
              "Invoicing → Other documents → the arrow beside New sales receipt → Proforma invoice",
          },
          {
            p: "A preliminary invoice before the sale, for customs or a prepayment. It looks like an invoice but **doesn't post** and can't be paid against. When the sale happens, **Turn into** → Invoice.",
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "The quote marked **Accepted** or **Declined** after the customer answers",
              "No entry in your books for the quote or proforma",
              "The converted invoice with its own number, linked from the quote",
            ],
          },
        ],
      },
    ],
    related: ["invoicing-first-invoice", "invoicing-credit-notes", "invoicing-presets-and-items"],
  },
  {
    slug: "invoicing-recurring",
    category: "invoicing",
    title: "Recurring invoices",
    summary:
      "Invoice the same customer on a schedule: every so many weeks, months, quarters or years. Stop after a number of invoices or on a date, and let each one email itself.",
    sections: [
      {
        heading: "Set up a schedule",
        blocks: [
          { where: "Invoicing → Recurring → Repeat on a schedule" },
          {
            p: "Or, on an invoice, ··· → **Repeat on a schedule…** opens it filled in.",
          },
          {
            steps: [
              {
                title: "Choose the customer and what to bill",
                body: "**Bill the same as** an invoice you've made, or a preset. Each invoice in the series is made from it.",
              },
              {
                title: "Choose how often",
                body: "**Every** so many weeks, months, quarters or years, from the **first invoice on** date. Later ones fall on the same day of the month, or the last day in shorter months.",
              },
              {
                title: "Choose when it ends",
                body: "When you stop it, after a number of invoices, or on a date.",
              },
              {
                title: "Choose whether it's emailed",
                body: "With **Email each invoice to the customer** on, each one is issued and emailed. Off, it's issued and waits for you to send it.",
              },
            ],
          },
          {
            note: 'Writing a new invoice? Turn on **Repeat this invoice, or make it a subscription** in the editor, choose **Subscription**, how often and whether they can cancel, then issue it. The subscription starts with that invoice, and its price shows per period, like "CA$50.00 / year".',
            tone: "tip",
          },
          {
            note: "Already sent the first invoice? Open it, choose ··· → **Make it a subscription…** and leave **Start with** that invoice on. It becomes the subscription's first invoice: its page asks the customer to subscribe and pay it, and the schedule carries on from its date. Send it again so they see it.",
            tone: "tip",
          },
          {
            p: "An example, made up: Cedar Bookkeeping bills a client 450.00 on the 1st of each month for 12 months, emailed each time.",
          },
        ],
      },
      {
        heading: "How it works",
        blocks: [
          {
            list: [
              "Each invoice is made in the morning of its day (after 8, your company's time).",
              "Each one is an ordinary invoice: its own number, PDF, link, reminders and posting to the books.",
              "One that can't be issued (the books are closed for that day, say) waits as a draft, with a note on its history.",
              "Pause and resume a schedule at any time; what it would have made while paused is skipped.",
              "Changing the schedule changes future invoices only. Ones already issued stay as they are.",
            ],
          },
          {
            note: "Want each invoice paid automatically? Make the schedule a **subscription**: the customer subscribes once by card and every invoice after that pays itself. See [Subscriptions](https://bookalyze.com/guides/invoicing-subscriptions).",
            tone: "tip",
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "The schedule in Invoicing → Recurring, **Running**, with its next dates",
              "A new invoice in Invoicing → Invoices on each date",
              "The schedule marked **Finished** after the last invoice",
            ],
          },
        ],
      },
    ],
    related: ["invoicing-subscriptions", "invoicing-reminders", "invoicing-get-paid-online"],
  },
  {
    slug: "invoicing-subscriptions",
    category: "invoicing",
    title: "Subscriptions: invoices paid automatically",
    summary:
      "Turn a recurring schedule into a subscription. Your customer subscribes once on the first invoice, by card, and every invoice after that is paid automatically with a receipt. You decide whether they can cancel any time or not before a fixed term ends, and both of you see the same, plain terms.",
    sections: [
      {
        heading: "Before you start",
        blocks: [
          {
            p: "Subscriptions are paid by card through **your own Stripe account**, so connect Stripe first (see [Get paid online with Pay now](https://bookalyze.com/guides/invoicing-get-paid-online)). Until Stripe is connected and taking payments, the Subscription choice says so and can't be picked.",
          },
          {
            table: {
              head: ["", "Recurring invoices", "Subscription"],
              rows: [
                ["Who pays", "The customer, each time", "Their saved card, automatically"],
                [
                  "What they receive",
                  "Each invoice by email",
                  "The first invoice, then a receipt for each payment",
                ],
                [
                  "Getting started",
                  "Nothing to do",
                  "They subscribe once, on the first invoice's page",
                ],
                [
                  "Cancelling",
                  "You stop the schedule",
                  "Your choice: they can cancel any time, or not before it ends",
                ],
              ],
            },
          },
        ],
      },
      {
        heading: "Set up a subscription",
        blocks: [
          { where: "Invoicing → Recurring → New schedule" },
          {
            steps: [
              {
                title: "Set up the schedule as usual",
                body: "The customer, the invoice or preset to bill, how often, the first date and when it ends. Each invoice copies it, as with any recurring invoice.",
              },
              {
                title: "Choose Subscription",
                body: "Under **How does the customer pay?**, choose **Subscription** instead of **They pay each invoice**.",
              },
              {
                title: "Choose whether they can cancel",
                body: "**Yes, any time**: every invoice page has a **Cancel subscription** button. **No, not before it ends**: a fixed term, so choose an end above (a number of invoices or a date). You can't make a subscription that can't be cancelled and never ends.",
              },
              {
                title: "Read what your customer agrees to",
                body: "The box at the bottom shows, word for word, the terms your customer will tick: the amount, how often, until when, and whether they can cancel. Then **Start schedule**.",
              },
            ],
          },
          {
            p: "An example, made up: Cedar Bookkeeping bills a client 120.00 every month for 12 months, which the client can't cancel early. The client sees: \"I agree that Cedar Bookkeeping will charge 120.00 to this card today, then 120.00 every month until 1 Dec 2027 (11 more payments). I understand this subscription can't be cancelled before it ends.\"",
          },
        ],
      },
      {
        heading: "What your customer sees",
        blocks: [
          {
            steps: [
              {
                title: "The first invoice",
                body: "It's emailed as usual, with a **Subscribe and pay** button. Its page shows a **Subscription** box: the amount and how often, the next date, and whether they can cancel.",
              },
              {
                title: "They subscribe",
                body: 'They tick the terms, then pay the first invoice by card (or Apple Pay or Google Pay). Stripe keeps the card on **your** Stripe account; Bookalyze only keeps its name, such as "Visa ending 4242".',
              },
              {
                title: "Every invoice after",
                body: "Made on its date, paid with the saved card the same morning, and posted to your books. The customer gets a receipt instead of an invoice to pay.",
              },
            ],
          },
          {
            p: "Every invoice of the subscription shows the same box afterwards: **Active**, the card it's paid with, the next payment, and either a **Cancel subscription** button or the line saying it can't be cancelled before its end date (and to contact you).",
          },
        ],
      },
      {
        heading: "When a payment doesn't go through",
        blocks: [
          {
            list: [
              "The invoice is emailed to the customer like any other, with a link to pay it. Paying it there saves the new card for next time.",
              "You get an email with the reason Stripe gave (a declined card, say, or a bank asking the customer to confirm).",
              "Reminders follow as usual, and the subscription carries on: the next invoice is tried with the saved card again.",
              "The invoice's history shows each step: subscribed, payment taken, or payment didn't go through.",
            ],
          },
        ],
      },
      {
        heading: "Cancelling",
        blocks: [
          {
            list: [
              "**The customer**, when you allow it: **Cancel subscription** on any of its invoice pages, then **Yes, cancel it**. You get an email.",
              "**You**, always: Invoicing → Recurring → ··· → **Cancel subscription…**. Their invoice pages then say you ended it; let them know too.",
              "Either way no more invoices are made or charged. Invoices already made stay as they are (an open one still needs paying), and nothing already paid is refunded.",
              "Once a customer has subscribed on terms that let them cancel any time, you can't change them to a fixed term: start a new schedule they can agree to.",
            ],
          },
          {
            note: "Changing the amount or the lines of a running subscription changes what the customer's card is charged from the next invoice. Tell them first.",
            tone: "caution",
          },
        ],
      },
      {
        heading: "Fees and your books",
        blocks: [
          {
            p: "Subscription payments are Pay now payments: Stripe's usual fees, plus Bookalyze's 1% platform fee on free invoicing and none with Invoicing Pro. Each one is recorded against its invoice, posts through Stripe clearing, and is matched to Stripe's payout like any other.",
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              'The schedule in Invoicing → Recurring with a **Subscription** badge and "The customer subscribes on the first invoice\'s page"',
              'After they subscribe: "Subscribed, paying with Visa ending …" and an email to you',
              "Each later invoice **Paid** on its own date, with a receipt sent to the customer",
            ],
          },
        ],
      },
    ],
    related: ["invoicing-recurring", "invoicing-get-paid-online", "invoicing-reminders"],
  },
  {
    slug: "invoicing-reminders",
    category: "invoicing",
    title: "Payment reminders",
    summary:
      "Bookalyze reminds customers before and after an invoice is due, so you don't have to chase. With Invoicing Pro, choose your own days and emails, and add late fees.",
    sections: [
      {
        heading: "The default schedule",
        blocks: [
          { where: "Invoicing → Settings → Sending and reminders" },
          {
            table: {
              head: ["When", "Reminder"],
              rows: [
                ["3 days before the due date", "The reminder before the due date"],
                ["1 day after", "The reminder after the due date"],
                ["7 days after", "The reminder after the due date, again"],
                ["14 days after", "The reminder after the due date, once more"],
              ],
            },
          },
          {
            p: "Reminders are on for every company. They go by email, at most once a day per invoice, after 8 in the morning in your company's time zone, to customers with an email address. Each links to the invoice's page, where the customer can pay. Paid and void invoices are never chased, so reminders stop once it's paid (a credit note that clears it counts).",
          },
        ],
      },
      {
        heading: "Your own schedule and emails (Pro)",
        blocks: [
          {
            list: [
              "**Your own days:** up to 8, from 7 days before the due date to 90 days after.",
              "**Your own emails:** saved words for each kind of document, and for the reminders before and after the due date.",
              "**Late fees:** a percentage of what's owed or a fixed amount, a number of days after the due date, once or every 30 days while unpaid (at most 12). Each fee is its own debit note, emailed when the customer has an email, so the invoice never changes. Waive one by voiding its debit note.",
              "**Payment schedules:** on an invoice split into a deposit and milestones, reminders follow the next unpaid milestone.",
            ],
          },
          PRO,
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "The invoice's history lists each reminder sent, with the date",
              "No more reminders after the invoice is paid",
            ],
          },
        ],
      },
    ],
    related: ["invoicing-get-paid-online", "invoicing-statements", "invoicing-recurring"],
  },
  {
    slug: "invoicing-get-paid-online",
    category: "invoicing",
    title: "Get paid online with Pay now",
    summary:
      "Connect your own Stripe account and every open invoice's page gets a **Pay** button. Card payments land in your Stripe account, mark the invoice paid and post to your books. You can also record payments yourself.",
    sections: [
      {
        heading: "Connect Stripe",
        blocks: [
          { where: "Invoicing → Settings → Card payments → Connect Stripe (owners and admins)" },
          {
            steps: [
              {
                title: "Connect",
                body: "Sign in to your Stripe account, or create one, and approve the connection. Payments go to **your** Stripe account through Stripe Connect; Bookalyze never holds your money.",
              },
              {
                title: "Send an invoice",
                body: "Its page now shows **Pay** with the amount. The customer pays by card on Stripe's checkout. Pay now charges what's still owed, or, on an invoice with a payment schedule (Pro), the next milestone.",
              },
              {
                title: "It's marked paid",
                body: "The payment is recorded against the invoice and posts to your books: Stripe clearing up, accounts receivable down. Stripe's fee posts to Stripe fees. The customer gets a receipt and you get an email.",
              },
            ],
          },
        ],
      },
      {
        heading: "Fees",
        blocks: [
          {
            table: {
              head: ["Plan", "Bookalyze's platform fee per card payment"],
              rows: [
                ["Free invoicing", "1%"],
                ["Invoicing Pro", "0%"],
              ],
            },
          },
          {
            p: "Stripe's own processing fees apply either way, as set by Stripe for your account. An example, made up: on a 500.00 card payment, free invoicing adds a 5.00 platform fee; Pro adds nothing.",
          },
          PRO,
        ],
      },
      {
        heading: "Record payments yourself",
        blocks: [
          {
            p: "Paid by bank transfer, cash or cheque? On the invoice, **Record a payment** with the amount, the date received, the bank or cash account it went into and how it was paid. A **partial payment** leaves the rest open, and the invoice shows **Partly paid**.",
          },
          {
            p: "Paid in another currency than your books? The difference in exchange rate between the invoice and the payment goes to foreign-exchange gain or loss on its own.",
          },
        ],
      },
      {
        heading: "Stripe payouts and refunds",
        blocks: [
          {
            p: "When Stripe pays you out, Bookalyze finds the bank deposit of the same amount and moves it to Stripe clearing, when exactly one fits. Otherwise, use **Match deposits** under Card payments once your bank has synced; **Undo** puts a deposit back as it was.",
          },
          {
            p: "Refund a card payment in your Stripe dashboard. The refund comes back to the invoice by itself, as a negative payment, and posts to your books. Payments and refunds that came through Stripe can't be removed by hand.",
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "Invoicing → Settings → Card payments shows **Taking payments**",
              "The invoice's page shows **Pay** with the amount",
              "After paying, the invoice says **Paid** with the date",
              "A partly paid invoice shows the amount still due",
            ],
          },
        ],
      },
    ],
    related: [
      "invoicing-subscriptions",
      "invoicing-reminders",
      "invoicing-statements",
      "reconcile",
      "currencies",
    ],
  },
  {
    slug: "invoicing-credit-notes",
    category: "invoicing",
    title: "Credit notes, debit notes and refunds",
    summary:
      "A credit note takes back all or part of an invoice: a refund, a return or a correction. A debit note charges a customer more on an earlier invoice. Both post to your books.",
    sections: [
      {
        heading: "Issue a credit note",
        blocks: [
          { where: "Invoicing → Invoices → an invoice → ··· → Turn into → Credit note" },
          {
            steps: [
              {
                title: "Choose what to take back",
                body: "The draft credit note has every line of the invoice. Keep them all for a full credit, or lower the quantities and amounts for part of it.",
              },
              {
                title: "Issue it",
                body: "**Issue credit note** gives it the next credit note number (CN-0001, or your format) and reverses that part of the invoice in your books: accounts receivable, income and tax all go down. It comes off what the invoice still owes.",
              },
              {
                title: "Send it",
                body: "The customer gets the credit note by email with its PDF and link, like any document.",
              },
            ],
          },
          {
            p: "An example, made up: Northwind Prints invoiced 1,200.00 and the customer returned a quarter of the order. A 300.00 credit note leaves 900.00 due.",
          },
        ],
      },
      {
        heading: "Void or credit note?",
        blocks: [
          {
            table: {
              head: ["", "Use it when"],
              rows: [
                [
                  "**Void**",
                  "The invoice should never have been issued, such as a duplicate or the wrong customer. ··· → **Void…** asks why, reverses its posting, and it can't be paid.",
                ],
                [
                  "**Credit note**",
                  "The invoice was right when issued but you're taking back some or all of it: a return, a refund or a discount after the fact.",
                ],
              ],
            },
          },
          {
            note: "A number is never reused. A voided invoice keeps its number, marked void, so your series has no gaps.",
          },
        ],
      },
      {
        heading: "Refunds",
        blocks: [
          {
            p: "Paid by card through Pay now? Refund it in your Stripe dashboard: the refund comes back to the invoice as a negative payment and posts by itself. Issue a credit note too if the sale itself is being taken back.",
          },
          {
            p: "Paid another way? Issue the credit note. Once the invoice is paid, the credit note shows as credit the customer has with you (in AR aging, as a negative amount). A refund sent back by bank transfer or cash can't be recorded in Invoicing yet.",
          },
        ],
      },
      {
        heading: "Debit notes",
        blocks: [
          {
            where: "Invoicing → Other documents → the arrow beside New sales receipt → Debit note",
          },
          {
            p: "Charge more for an earlier sale, such as extra hours or goods sent later. A debit note posts to accounts receivable like an invoice, has a due date and can be paid online. Late fees (Pro) are debit notes too.",
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "The credit note linked from the invoice, with the amount still due lowered",
              "A voided invoice marked **Void**, with no amount due",
              "Accounts receivable and income lowered by the credit in your reports",
            ],
          },
        ],
      },
    ],
    related: ["invoicing-first-invoice", "invoicing-get-paid-online", "invoicing-statements"],
  },
  {
    slug: "invoicing-templates",
    category: "invoicing",
    title: "The built-in invoice templates",
    summary:
      "Six templates come free: Classic, Modern, Minimal, Bold, Bilingual EN/AR and Amazon order. Each one uses your logo, colour, letterhead and footer, and you can pick a different one for any document.",
    sections: [
      {
        heading: "The six templates",
        blocks: [
          { where: "Invoicing → Templates" },
          {
            table: {
              head: ["Template", "Looks like"],
              rows: [
                ["Classic", "A traditional layout with clear columns"],
                ["Modern", "Clean lines with your accent colour"],
                ["Minimal", "Plenty of white space, very little ink"],
                ["Bold", "A strong header and large totals"],
                [
                  "Bilingual EN/AR",
                  "English and Arabic side by side, Arabic reading right to left",
                ],
                ["Amazon order", "For invoices drawn from marketplace orders"],
              ],
            },
          },
        ],
      },
      {
        heading: "Your brand on every template",
        blocks: [
          { where: "Entity & compliance → Brand" },
          {
            p: "Every template uses your **logo**, **accent colour**, **letterhead** and **footer** from the Brand page. Change them once and every new document picks them up. Documents already issued keep the look they were issued with.",
          },
        ],
      },
      {
        heading: "Choose a template",
        blocks: [
          {
            steps: [
              {
                title: "Set your default",
                body: "In Invoicing → Templates, **Use this one** on a template, or set one for each kind of document under **Which template each document uses** (owners and admins).",
              },
              {
                title: "Change it on one document",
                body: "In the editor, pick another under **Template**. The preview updates at once and matches the PDF.",
              },
            ],
          },
        ],
      },
      {
        heading: "Tax invoice titles",
        blocks: [
          {
            p: "The title follows your company's country and registration. With an active sales-tax registration and a number, an invoice prints as **Tax invoice** with your TRN, VAT or GST number. Without one it prints as **Invoice**. Bilingual documents carry the Arabic title too, such as فاتورة ضريبية.",
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "Your logo and colour in the preview of each template",
              "The title **Tax invoice** with your number when you're registered",
              "The PDF looking exactly like the preview",
            ],
          },
          {
            note: "Want your own layout? With Invoicing Pro, design a template block by block or write your own HTML.",
            tone: "tip",
          },
        ],
      },
    ],
    related: [
      "brand-and-invoice-numbers",
      "invoicing-template-designer",
      "invoicing-html-templates",
      "sales-tax",
    ],
  },
  {
    slug: "invoicing-template-designer",
    category: "invoicing",
    title: "Design your own invoice template (Pro)",
    summary:
      "Build a template block by block: move the sections, choose the columns, add your own text, then pick the font and colours. Set it as the default for a kind of document or for one customer. Part of Invoicing Pro.",
    sections: [
      {
        heading: "Start a design",
        blocks: [
          { where: "Invoicing → Templates → New template, or Customise on a built-in one" },
          {
            steps: [
              {
                title: "Start from a built-in template",
                body: "Choose it under **Start from**. Under **Style**, pick the page (A4 or US Letter), the font and the colours.",
              },
              {
                title: "Arrange the blocks",
                body: "Under **Blocks**, add, remove and reorder the blocks below: drag them, or use the arrows. Every document needs its lines and totals. The live preview shows what the PDF will look like.",
              },
              {
                title: "Save it",
                body: "Give it a name and **Save template**. Save as many as you like.",
              },
            ],
          },
        ],
      },
      {
        heading: "The blocks",
        blocks: [
          {
            table: {
              head: ["Block", "What it holds"],
              rows: [
                ["Header", "Your logo, company details and the document's title"],
                ["Bill to and ship to", "The customer, and where the goods go"],
                ["Document details", "Number, dates, terms, PO number and reference"],
                ["Lines", "The items, with the columns you choose"],
                ["Totals", "Subtotal, discount, shipping, tax and total"],
                ["Notes and terms", "The document's notes and your terms"],
                ["How to pay", "Your payment instructions, such as bank details"],
                ["Your own text", "Any text of your own"],
                ["Footer", "Your footer line"],
              ],
            },
          },
        ],
      },
      {
        heading: "Make it the default",
        blocks: [
          {
            list: [
              "**Per kind of document:** Invoicing → Templates → Which template each document uses. For example one design for invoices and another for quotes.",
              "**Per customer:** Invoicing → Customers → a customer → Template. A customer who needs a particular layout always gets it.",
              "On any one document, you can still pick another template in the editor.",
            ],
          },
          PRO,
        ],
      },
      {
        heading: "If you stop paying for Pro",
        blocks: [
          {
            p: "You keep your templates and every document already issued with them. New documents fall back to a built-in template until Pro is back.",
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "Your template listed in Invoicing → Templates",
              "New invoices for the chosen kind or customer starting with it",
              "The PDF matching the preview",
            ],
          },
        ],
      },
    ],
    related: ["invoicing-templates", "invoicing-html-templates", "brand-and-invoice-numbers"],
  },
  {
    slug: "invoicing-html-templates",
    category: "invoicing",
    title: "Write your own HTML and CSS template (Pro)",
    summary:
      "Already have an invoice design? Bring it in as HTML and CSS with placeholders such as {{invoice.number}}, and Bookalyze fills it in for every document. Part of Invoicing Pro.",
    sections: [
      {
        heading: "How it works",
        blocks: [
          { where: "Invoicing → Templates → Write it in HTML" },
          {
            p: "Your template is plain HTML and CSS with **logic-less placeholders**. Bookalyze fills them in from the document and prints the PDF from the same HTML, so the preview and the PDF match. Arabic and right-to-left text work. Fonts from other websites don't load; use the ones that come with Bookalyze: Geist, Geist Mono, Source Serif 4 and Noto Sans Arabic.",
          },
          {
            list: [
              "**{{invoice.number}}** prints a value. Others: {{invoice.dueDate}}, {{customer.name}}, {{totals.total}}, {{totals.balance}}.",
              "**{{#lines}}…{{/lines}}** repeats for each line, with {{description}}, {{quantity}}, {{unitPrice}} and {{amount}} inside.",
              "**{{#if …}}…{{else}}…{{/if}}** shows a part only when there's something to show.",
              "Custom fields (Pro): {{invoice.fields.key}}, {{customer.fields.key}}, and {{fields.key}} inside the lines.",
            ],
          },
        ],
      },
      {
        heading: "A short example",
        blocks: [
          { code: HTML_EXAMPLE },
          {
            note: "The editor's **Placeholders** tab lists every one, with a search. The editor starts with a full template you can change.",
          },
        ],
      },
      {
        heading: "What's kept out, for safety",
        blocks: [
          {
            list: [
              "Every value is **escaped**, so a customer's name can't break your layout or add code.",
              "**Scripts**, event handlers (such as onclick), **iframes** and embedded objects are removed.",
              "**External URLs** are removed: nothing loads from other sites.",
            ],
          },
          {
            note: "Add images with the editor's **Image** button (PNG, JPEG, GIF or WebP, up to 1 MB), or as **data: URIs**. An image linked from another website won't show.",
            tone: "caution",
          },
        ],
      },
      {
        heading: "Use it",
        blocks: [
          {
            steps: [
              {
                title: "Write and preview",
                body: "Paste your HTML and CSS into the **HTML** and **CSS** tabs. **Preview** fills it in with a sample document, and **Left out when printing** lists anything the safety rules removed.",
              },
              {
                title: "Set it as a default",
                body: "Per kind of document or per customer, as with designed templates.",
              },
            ],
          },
          PRO,
          {
            p: "If Pro ends, you keep the template and every document issued with it. New documents use a built-in template.",
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "The preview with your layout and the sample's values filled in",
              "No placeholders left showing as {{…}} in the PDF",
              "Your images showing, uploaded with the Image button or as data: URIs",
            ],
          },
        ],
      },
    ],
    related: ["invoicing-template-designer", "invoicing-templates", "brand-and-invoice-numbers"],
  },
  {
    slug: "invoicing-presets-and-items",
    category: "invoicing",
    title: "Saved items, customers and presets",
    summary:
      "Save what you sell, who you sell to and the invoices you send most, so each new one takes seconds. Free invoicing keeps 3 presets; Invoicing Pro keeps as many as you need and adds bulk invoicing from a CSV.",
    sections: [
      {
        heading: "Items",
        blocks: [
          { where: "Invoicing → Items" },
          {
            p: "Products and services with a name, price, tax rate and income account. Pick one on a line and it fills in. When you track stock, an item can be linked to its product in Inventory.",
          },
        ],
      },
      {
        heading: "Customers",
        blocks: [
          { where: "Invoicing → Customers" },
          {
            p: "Name, email, billing address and their tax number. A customer you add on a new invoice is saved here. Each customer's page shows what they owe, this year's sales, their documents and a **Statement**. With Pro it also holds the customer's own template, labels, custom fields and portal link.",
          },
        ],
      },
      {
        heading: "Presets",
        blocks: [
          {
            p: "A preset is a starting point for a document you send often: the customer, currency, terms and lines, with the notes, footer and template. In the editor, **Presets → Save these details as a preset…**, then pick it from **Presets** on a new one.",
          },
          {
            table: {
              head: ["Plan", "Presets"],
              rows: [
                ["Free invoicing", "3"],
                ["Invoicing Pro", "Unlimited"],
              ],
            },
          },
        ],
      },
      {
        heading: "Bulk invoicing (Pro)",
        blocks: [
          {
            p: "Invoicing → Overview → **Bulk invoicing**. Upload a CSV with one row per line (rows that share an **Invoice** value become one invoice; leave it blank for one invoice per row), match the columns, check every row, then save them as drafts, issue them, or issue and email them. Useful for monthly members, tenants or wholesale customers.",
          },
          PRO,
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "A saved item filling in its price and tax on a new line",
              "Your presets listed when you start a new document",
              "A new customer from an invoice listed in Invoicing → Customers",
            ],
          },
        ],
      },
    ],
    related: ["invoicing-first-invoice", "invoicing-recurring", "products-and-skus"],
  },
  {
    slug: "invoicing-statements",
    category: "invoicing",
    title: "Customer statements and who owes you",
    summary:
      "Send a customer a statement of everything they owe, see who's overdue in AR aging, and report sales by customer, by item and by tax rate.",
    sections: [
      {
        heading: "Customer statements",
        blocks: [
          { where: "Invoicing → Customers → a customer → Statement" },
          {
            p: "What the customer owed at the start of a period, every document and payment in it with a running balance, what they owe at the end, and how late it is. One currency at a time. Download it as a PDF, or email it to the customer.",
          },
        ],
      },
      {
        heading: "Who owes you",
        blocks: [
          { where: "Invoicing → Reports → AR aging" },
          {
            p: "**AR aging** splits what's unpaid by how late it is, for each customer, as of any day. Open a customer to see their documents. An example, made up:",
          },
          {
            table: {
              head: ["Customer", "Current", "1–30", "31–60", "61–90", "Over 90"],
              rows: [
                ["Harbour Studio", "1,050.00", "", "", "", ""],
                ["Cedar Bookkeeping", "450.00", "450.00", "", "", ""],
                ["Northwind Prints", "", "", "900.00", "", ""],
              ],
            },
          },
          {
            p: "The Overview shows what's owed and overdue at a glance, and each customer's page has a **How late** strip.",
          },
        ],
      },
      {
        heading: "Sales reports",
        blocks: [
          {
            list: [
              "**Sales by customer** and **sales by item** for any period.",
              "**Tax summary:** tax charged on your documents, by rate.",
              "A **CSV download** and a print layout for each report, for your spreadsheet or accountant.",
            ],
          },
        ],
      },
      {
        heading: "Customer portal (Pro)",
        blocks: [
          {
            p: "One link where a customer sees what they owe, every document you've sent them, quotes waiting for an answer and a statement, with no sign-in. Each document opens its own page, where they can pay. Make the link on the customer's page (**Portal link**); make a new one or turn it off at any time.",
          },
          PRO,
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "The statement's balance matching what the customer's page says they owe",
              "Overdue invoices in the aging's later columns",
              "The tax summary matching the tax on your issued documents",
            ],
          },
        ],
      },
    ],
    related: ["invoicing-reminders", "invoicing-get-paid-online", "financial-reports"],
  },
  {
    slug: "invoicing-from-chatgpt-or-claude",
    category: "invoicing",
    title: "Invoice a client from ChatGPT or Claude",
    summary:
      "Tell your AI assistant who to invoice and for what. It drafts the invoice in Bookalyze, shows it to you, and issues and sends it when you say so.",
    sections: [
      {
        heading: "Before you start",
        blocks: [
          { where: "Settings → AI assistants" },
          {
            list: [
              "Your assistant connected to Bookalyze with **read and write** for the company that's invoicing (see Use Bookalyze from ChatGPT, Claude or Gemini).",
              "Your company's registered address in Entity & compliance → Profile.",
            ],
          },
        ],
      },
      {
        heading: "The prompt",
        blocks: [
          { p: "One message is enough. The names and amounts here are made up:" },
          {
            code: "Invoice Harbour Studio (accounts@harbourstudio.example) from Cedar Design for 12 hours of design work at 85.00 an hour, plus 5% VAT, due in 14 days. Show me the draft first.",
          },
          {
            p: "If Harbour Studio isn't a customer yet, it's created from the name and email. Lines can use your saved items by name, or free text.",
          },
        ],
      },
      {
        heading: "What the assistant does",
        blocks: [
          {
            steps: [
              {
                title: "Drafts it",
                body: "With **create_invoice**, as a draft. The same tool makes every kind of document, such as a quote or a credit note, by its kind.",
              },
              {
                title: "Shows you the draft",
                body: "The customer, each line, tax and the total. Change anything in plain words: “Make it 10 hours.”",
              },
              {
                title: "Issues it",
                body: "With **issue_document**: it takes your next number and posts to the books.",
              },
              {
                title: "Sends it, when you say so",
                body: "With **send_document**: the customer gets the PDF by email and a link to view and pay.",
              },
            ],
          },
          {
            note: "Assistants ask before sending anything on your behalf. Nothing goes to the customer until you say “send”.",
            tone: "tip",
          },
        ],
      },
      {
        heading: "More you can ask",
        blocks: [
          {
            list: [
              "“Send Harbour Studio a quote for the same work, valid for 30 days.”",
              "“Northwind Prints paid 900.00 into the bank today. Record it against their invoice.” (record_invoice_payment)",
              "“Credit 300.00 on invoice INV-0042 for the returned goods.”",
              "“Invoice Cedar Bookkeeping 450.00 on the 1st of every month for a year.” (create_recurring_invoice)",
              "“Who owes me money, and how late is it?” (ar_aging)",
              "“Send Harbour Studio a statement for this year.” (customer_statement, send_customer_statement)",
            ],
          },
          {
            p: "Free and Pro apply exactly as in the app: a Pro template or a fourth preset needs Invoicing Pro there too.",
          },
          {
            p: "No tax rates yet? A company that only uses Invoicing starts without them: ask “Add HST at 13%” first (add_tax_rate).",
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "The draft in Invoicing → Invoices before you say send",
              "After sending, the invoice marked **Sent** with its number",
              "The company's audit log records the invoice and the send, marked with the assistant",
            ],
          },
        ],
      },
    ],
    related: [
      "invoice-from-claude",
      "invoice-from-chatgpt",
      "set-up-mcp-server",
      "ai-assistant-safety",
    ],
  },
];

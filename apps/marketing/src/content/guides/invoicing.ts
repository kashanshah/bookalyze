import type { Block, Guide } from "./types";

/** Invoicing: every document a company sends its customers (docs/INVOICING.md). */

/** How to get Invoicing Pro, said the same way on every guide that mentions it. */
const PRO: Block = {
  note: "**Invoicing Pro** is $9 a month ($90 a year) on its own, or $15 a month with Books ($150 a year). It's included in Seller Plus. Free invoicing stays free on every plan, with no card.",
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
  "  body { font-family: Inter, sans-serif; color: #1a1a1a; }",
  "  .total { font-weight: 600; text-align: right; }",
  "</style>",
  "",
  "<h1>Invoice {{invoice.number}}</h1>",
  "<p>For {{customer.name}}, due {{invoice.due_date}}</p>",
  "",
  "<table>",
  "  {{#lines}}",
  "  <tr><td>{{description}}</td><td>{{quantity}}</td><td>{{amount}}</td></tr>",
  "  {{/lines}}",
  "</table>",
  "",
  '<p class="total">Total {{invoice.total}}</p>',
  "{{#if invoice.notes}}<p>{{invoice.notes}}</p>{{/if}}",
].join("\n");

export const INVOICING_GUIDES: readonly Guide[] = [
  {
    slug: "invoicing-first-invoice",
    category: "invoicing",
    title: "Create and send your first invoice",
    summary:
      "Add your company's details, pick a customer, add the lines and send. The customer gets the PDF by email and a link to view and pay it, and the invoice posts to your books on its own. Free, with no card.",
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
                body: "Pick a saved customer, or type a new name and email and it's saved for next time.",
              },
              {
                title: "Add the lines",
                body: "Items or services from your saved list, or free text. Lines can be hours × rate, a discount, a section heading or a running subtotal. Add shipping if you charge it.",
              },
              {
                title: "Set the tax",
                body: "Choose a tax rate on each line (a line can carry more than one). Say whether your prices include tax; the total stays exactly as you typed it.",
              },
              {
                title: "Check the details",
                body: "Currency, issue date, payment terms (Net 7 to Net 90, end of month or your own), PO number, notes and attachments. The preview beside the form updates as you type.",
              },
              {
                title: "Issue it",
                body: "Issuing gives the invoice its number (INV-0001, or your own format) and posts it to the books. Until then it's a draft you can change freely.",
              },
              {
                title: "Send it",
                body: "**Send** emails the customer the PDF and a link to the invoice's own page, where they can view it, download it and pay.",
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
            note: "A company on free invoicing still posts, so its books are ready when it wants them. Accounting stays read-only until the company moves to a plan with Books.",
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
                body: "It takes the next quote number (QUO-0001, or your format) and goes to the customer by email with the PDF and a link.",
              },
              {
                title: "The customer answers online",
                body: "On the quote's page they select **Accept** or **Decline**. The quote shows their answer and when they gave it.",
              },
            ],
          },
        ],
      },
      {
        heading: "Turn it into an invoice",
        blocks: [
          {
            p: "On an accepted quote, **Convert** makes an invoice, a proforma invoice or a deposit invoice with the same customer and lines. Check the dates and issue it. The quote keeps a link to what it became.",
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
          { where: "Invoicing → Other documents → New → Proforma invoice" },
          {
            p: "A preliminary invoice before the sale, for customs or a prepayment. It looks like an invoice but **doesn't post** and can't be paid against. When the sale happens, convert it to an invoice.",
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
      "Invoice the same customer on a schedule: weekly, monthly, yearly or anything between. Stop after a number of invoices or on a date, and let each one send itself.",
    sections: [
      {
        heading: "Set up a schedule",
        blocks: [
          { where: "Invoicing → Recurring → New recurring invoice" },
          {
            steps: [
              {
                title: "Write the invoice once",
                body: "Customer, lines, tax and payment terms. Each invoice in the series is made from this.",
              },
              {
                title: "Choose how often",
                body: "Any frequency, such as every week, every month on the 1st, or every quarter.",
              },
              {
                title: "Choose when it ends",
                body: "Never, after a number of invoices, or on a date.",
              },
              {
                title: "Choose send or draft",
                body: "**Send automatically** issues and emails each invoice when it's due. Otherwise each one waits as a draft for you to check and send.",
              },
            ],
          },
          {
            p: "An example, made up: Cedar Bookkeeping bills a client 450.00 on the 1st of each month for 12 months, sent automatically.",
          },
        ],
      },
      {
        heading: "How it works",
        blocks: [
          {
            list: [
              "Each invoice is an ordinary invoice: its own number, PDF, link, reminders and posting to the books.",
              "Changing the schedule changes future invoices only. Ones already issued stay as they are.",
            ],
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "The schedule in Invoicing → Recurring with its next date",
              "A new invoice in Invoicing → Invoices on each date",
              "The schedule marked ended after the last invoice",
            ],
          },
        ],
      },
    ],
    related: ["invoicing-first-invoice", "invoicing-reminders", "invoicing-get-paid-online"],
  },
  {
    slug: "invoicing-reminders",
    category: "invoicing",
    title: "Payment reminders",
    summary:
      "Bookalyze reminds customers before and after an invoice is due, so you don't have to chase. With Invoicing Pro, set your own schedule and emails, and add late fees or early-payment discounts.",
    sections: [
      {
        heading: "The default schedule",
        blocks: [
          { where: "Invoicing → Settings → Reminders" },
          {
            table: {
              head: ["When", "Reminder"],
              rows: [
                ["3 days before the due date", "A friendly heads-up"],
                ["1 day after", "The invoice is overdue"],
                ["7 days after", "A second reminder"],
                ["14 days after", "A final reminder"],
              ],
            },
          },
          {
            p: "Each reminder links to the invoice's page, where the customer can pay. Reminders stop as soon as the invoice is paid, voided or credited in full.",
          },
        ],
      },
      {
        heading: "Your own schedule and emails (Pro)",
        blocks: [
          {
            list: [
              "**Your own schedule:** choose when reminders go and how many.",
              "**Your own emails:** write the email for each reminder and for each kind of document.",
              "**Late fees:** add a fee when an invoice is late.",
              "**Early-payment discounts:** offer a discount when it's paid early.",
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
      "Connect your own Stripe account and every invoice gets a **Pay now** button. Card payments land in your Stripe account and mark the invoice paid. You can also record payments yourself and match bank deposits.",
    sections: [
      {
        heading: "Connect Stripe",
        blocks: [
          { where: "Invoicing → Settings → Payments → Connect Stripe" },
          {
            steps: [
              {
                title: "Connect",
                body: "Sign in to your Stripe account, or create one, and approve the connection. Payments go to **your** Stripe account through Stripe Connect; Bookalyze never holds your money.",
              },
              {
                title: "Send an invoice",
                body: "Its page now shows **Pay now**. The customer pays by card on Stripe's checkout.",
              },
              {
                title: "It's marked paid",
                body: "The payment is recorded against the invoice and posts to your books: Stripe clearing up, accounts receivable down.",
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
            p: "Paid by bank transfer, cash or cheque? On the invoice, **Record payment** with the amount, date and account. A **partial payment** leaves the rest open, and the invoice shows what's still due.",
          },
          {
            p: "Paid in another currency than your books? The difference in exchange rate between the invoice and the payment goes to foreign-exchange gain or loss on its own.",
          },
        ],
      },
      {
        heading: "Match bank deposits",
        blocks: [
          {
            p: "When the money shows up in a connected bank account, match the deposit to the invoice instead of entering it twice. The invoice is marked paid and the bank line is accounted for.",
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "Invoicing → Settings shows Stripe as **Connected**",
              "The invoice's page shows **Pay now**",
              "After paying, the invoice says **Paid** with the date",
              "A partly paid invoice shows the amount still due",
            ],
          },
        ],
      },
    ],
    related: ["invoicing-reminders", "invoicing-statements", "reconcile", "currencies"],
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
          { where: "Invoicing → Invoices → an invoice → Convert → Credit note" },
          {
            steps: [
              {
                title: "Choose what to take back",
                body: "Keep every line for a full credit, or lower the quantities and amounts for part of it.",
              },
              {
                title: "Issue it",
                body: "It takes the next credit note number (CN-0001, or your format) and reverses that part of the invoice in your books: accounts receivable, income and tax all go down.",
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
                  "The invoice should never have been issued, such as a duplicate or the wrong customer. Its posting is reversed and it can't be paid.",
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
            p: "If the customer had already paid, issue the credit note, then record the money you sent back. The credit note and the refund together bring the customer's balance back to what it should be.",
          },
        ],
      },
      {
        heading: "Debit notes",
        blocks: [
          { where: "Invoicing → Other documents → New → Debit note" },
          {
            p: "Charge more on an earlier invoice, such as extra hours or goods sent later. A debit note posts to accounts receivable like an invoice, has a due date and can be paid online.",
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
                body: "In Invoicing → Templates, choose the template new documents start with.",
              },
              {
                title: "Change it on one document",
                body: "In the editor, pick another template. The preview updates at once and matches the PDF exactly.",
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
            note: "Want your own layout? With Invoicing Pro, design a template block by block or upload your own HTML.",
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
      "Build a template block by block: move the sections, choose the columns, add your own text. Set it as the default for a kind of document or for one customer. Part of Invoicing Pro.",
    sections: [
      {
        heading: "Start a design",
        blocks: [
          { where: "Invoicing → Templates → New template → Design" },
          {
            steps: [
              {
                title: "Start from a built-in template",
                body: "Or from a blank page. Choose the page size, font and colours.",
              },
              {
                title: "Arrange the blocks",
                body: "Add, remove and reorder the blocks below. The live preview shows exactly what the PDF will look like.",
              },
              {
                title: "Save it",
                body: "Save as many templates as you like.",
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
                ["Header", "Your logo, name and the document's title"],
                ["Parties", "Your company and the customer"],
                ["Meta", "Number, dates, terms, PO number and reference"],
                ["Lines", "The items, with the columns you choose"],
                ["Totals", "Net, discount, shipping, tax and total"],
                ["Notes and terms", "The document's notes and your terms"],
                ["Payment details", "How to pay, such as bank details"],
                ["Custom text", "Any text of your own"],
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
              "**Per kind of document:** for example one design for invoices and another for quotes.",
              "**Per customer:** a customer who needs a particular layout always gets it.",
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
    title: "Upload your own HTML and CSS template (Pro)",
    summary:
      "Already have an invoice design? Upload it as HTML and CSS with placeholders such as {{invoice.number}}, and Bookalyze fills it in for every document. Part of Invoicing Pro.",
    sections: [
      {
        heading: "How it works",
        blocks: [
          { where: "Invoicing → Templates → New template → Upload HTML" },
          {
            p: "Your template is plain HTML and CSS with **logic-less placeholders**. Bookalyze fills them in from the document and prints the PDF from the same HTML, so the preview and the PDF match. Right-to-left text and web fonts work.",
          },
          {
            list: [
              "**{{invoice.number}}** prints a value.",
              "**{{#lines}}…{{/lines}}** repeats for each line.",
              "**{{#if …}}…{{/if}}** shows a part only when there's something to show.",
            ],
          },
        ],
      },
      {
        heading: "A short example",
        blocks: [
          { code: HTML_EXAMPLE },
          {
            note: "This example shows the shape of a template. Check the placeholder names against the list in the app before you upload.",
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
            note: "Put images in as **data: URIs** or as assets you upload with the template. An image linked from another website won't show.",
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
                title: "Upload and preview",
                body: "Paste or upload the HTML and CSS. The preview fills it in with a sample document.",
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
              "Your images showing, from data: URIs or uploaded assets",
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
            p: "Name, email, address, tax number, currency and payment terms. A customer you type on a new invoice is saved here. Each customer's page lists their documents and what they owe.",
          },
        ],
      },
      {
        heading: "Presets",
        blocks: [
          {
            p: "A preset is a starting point for an invoice you send often: the lines, tax, terms, notes and template. Save one from any document, then choose it on a new one.",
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
            p: "Make many invoices at once from a CSV, one row per line or per invoice, then send them in one batch. Useful for monthly members, tenants or wholesale customers.",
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
      "Send a customer a statement of everything they owe, see who's overdue at a glance, and report sales by customer, by item and by tax rate.",
    sections: [
      {
        heading: "Customer statements",
        blocks: [
          { where: "Invoicing → Customers → a customer → Statement" },
          {
            p: "Every invoice, credit note and payment for the customer over a period, with the balance. Download it as a PDF to send or keep.",
          },
        ],
      },
      {
        heading: "Who owes you",
        blocks: [
          { where: "Invoicing → Overview" },
          {
            p: "**AR aging** splits what's unpaid by how late it is, for each customer. An example, made up:",
          },
          {
            table: {
              head: ["Customer", "Current", "1–30 days", "31–60 days", "Over 60"],
              rows: [
                ["Harbour Studio", "1,050.00", "", "", ""],
                ["Cedar Bookkeeping", "450.00", "450.00", "", ""],
                ["Northwind Prints", "", "", "900.00", ""],
              ],
            },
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
              "**CSV export** of any list or report, for your spreadsheet or accountant.",
            ],
          },
        ],
      },
      {
        heading: "Customer portal (Pro)",
        blocks: [
          {
            p: "One link where a customer sees every document you've sent them and pays what's open.",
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
              "“Send Harbour Studio a statement for this year.” (customer_statement)",
            ],
          },
          {
            p: "Free and Pro apply exactly as in the app: a Pro template or a fourth preset needs Invoicing Pro there too.",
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
      "connect-ai-assistant",
      "ai-invoice-in-one-prompt",
      "invoicing-first-invoice",
      "ai-assistant-safety",
    ],
  },
];

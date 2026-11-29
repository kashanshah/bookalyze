# Invoicing

Status: **in progress.** The owner approved the plan on 2026-11-29. It supersedes the October 2026
sketch. Progress is tracked in §8 and in `docs/STATUS.md`.

Invoicing makes Bookalyze a free invoicing product of its own. It covers every kind of document a
company sends its customers, sending them, getting paid, and posting to the books. It's also
usable from AI agents through MCP and the public API.

## 1. Decisions (owner, 2026-11-29)

1. **Basic invoicing is always free.** A $0 package, `invoicing_free` ("Invoicing"), needs no card
   at sign-up. Every paid package includes free invoicing too.
2. **Invoicing Pro** is sold three ways:
   - on its own, as `invoicing_pro` at $9 a month or $90 a year;
   - with Books, as `books_invoicing_pro` at $15 a month or $150 a year;
   - included in Seller Plus.

   There are no add-ons, so Stripe's customer portal keeps working (the October 2026 rule).
3. **Pay now** runs through Stripe Connect, on each company's own Stripe account. Free companies
   pay a **1% platform fee** per card payment; Pro companies pay none.
4. **The main difference between free and paid is the template.** Free has the built-in templates.
   Pro adds custom templates: a visual designer, or your own HTML. Pro's other extras (§3) exist to
   convert more users.
5. **AI agents are first-class.** Every invoicing task can be done from MCP and `/api/v1` with
   dedicated tools, not only `call_app_action`.
6. **Amazon order invoices and invoice requests move into Invoicing** (§8, PR 8). The invoice
   numbers are already one series (PR 1).

**Benchmarks:**
- **Square:** Free vs Plus at $20 a month. Reusable templates and custom fields are Plus only.
- **Stripe Invoicing:** Starter vs Plus. Quotes and auto-reconciliation are Plus only.
- **Wave and Zoho:** free invoicing with recurring invoices, reminders, a portal and estimates.

What Bookalyze adds:
- Tax-correct documents for each country.
- Bilingual English/Arabic documents.
- Any currency.
- Real books behind every document.

## 2. Free (every plan, including $0)

**Documents** (core `invoicing/kinds.ts`). What each one does in the books:

| Document | In the books |
| --- | --- |
| Invoice and tax invoice | Posts to accounts receivable |
| Quote | Nothing. Accepted online, then becomes an invoice. |
| Proforma invoice | Nothing |
| Credit note | Reverses the invoice in full or in part |
| Debit note | Posts to accounts receivable |
| Sales receipt | Posts as already paid |
| Delivery note | Nothing. It has no prices. |
| Commercial (export) invoice | Posts to accounts receivable. Carries HS codes, origin and Incoterms. |
| Deposit or retainer invoice | Posts to accounts receivable |

**Recurring invoices** are a schedule, not a document kind. They run on any frequency, can stop
after a number of invoices or on a date, and can send themselves automatically.

**Lines:**
- Line types: item, service, hours × rate, discount, section heading, text, and running subtotal.
- Several tax rates per line.
- A discount per line and per document.
- Shipping.
- Prices entered with or without tax.

**Money:** any currency, with the exchange rate on the issue date. Totals are exact (§5).

**Numbering:** a series per document kind, with a prefix and suffix and the tokens {YYYY}, {YY}
and {MM}. A number is never used twice.

**Details on a document:** PO number, reference, payment terms (Net 7 to 90, end of month,
custom), notes, footer and attachments.

**Saved items** (products and services, linked to Inventory products when stock is tracked),
customers, and **presets**. Free invoicing keeps 3 presets.

**Built-in templates:** Classic, Modern, Minimal, Bold, Bilingual EN/AR and Amazon order. They use
the Brand page's logo, accent colour, letterhead and footer.

**Sending:**
- Email with the PDF attached.
- A hosted page for each document: view tracking, PDF download, Pay now, and accept or decline a
  quote.
- Reminders on the default schedule: 3 days before the due date, then 1, 7 and 14 days after.

**Getting paid:** recorded payments, partial payments, Pay now (1% platform fee), customer
statements, and matching bank deposits to invoices.

**In the books:** posted automatically (§6).

**Reports:** AR aging, sales by customer and by item, and a tax summary.

**Other:** API and MCP tools, CSV export, duplicating documents and bulk download.

## 3. Invoicing Pro

Pro features are on the `invoicing_pro` module (core `invoicing/plans.ts`,
`INVOICING_PRO_FEATURES`). Each action checks `can(…, feature)`.

1. **Custom templates.** Design one block by block, or upload HTML and CSS with `{{placeholders}}`.
   Save as many as you like, and set a default per document kind and per customer.
2. **Custom fields** on documents, lines and customers. **Labels** you can rename or translate.
3. **No "Made with Bookalyze" badge** on PDFs, emails or the hosted page.
4. **0% platform fee** on Pay now.
5. **Your own emails** for each document kind and each reminder, your own reminder schedule,
   **late fees** and early-payment discounts.
6. **Unlimited presets**, and **bulk invoicing** from a CSV with batch send.
7. **Customer portal:** every document for a customer on one link.
8. **Deposits and payment schedules:** milestones on one invoice.

**Losing Pro** (the independence rule): the company keeps its templates and issued documents. New
documents fall back to a built-in template, and Pro settings stop applying.

## 4. Rendering

**One HTML engine; Chromium for the PDF.**
- Core's `renderDocumentHtml(document, template, brand)` builds an HTML string.
- The editor shows it live in a sandboxed `<iframe srcDoc>`, with no server round trip.
- The PDF is the same HTML printed by headless Chromium: `@sparticuz/chromium` with
  `puppeteer-core` in production (`server/pdf-render.ts`), and the local Chrome in development
  (`CHROME_PATH`).
- Requests are intercepted: only `data:` URIs and our own asset URLs load, and JavaScript is off.
- Arabic, right-to-left text and any web font work natively, and the preview matches the PDF.
- The pdf-lib order invoice stays until PR 8.

**Templates:**
- Built-in and designer templates are a JSON **design**: page, font, colours, and blocks in order.
  The blocks are header, parties, meta, lines (choose the columns), totals, notes and terms,
  payment details, custom text and footer.
- Uploaded templates are HTML and CSS run through a small logic-less engine: `{{invoice.number}}`,
  `{{#lines}}…{{/lines}}`, `{{#if}}`.
  - Values are escaped by default.
  - A sanitizer drops scripts, event handlers, `iframe`, `object` and external URLs.
  - Chromium's request interception is the second line of defence.

## 5. Totals (core `invoicing/totals.ts`, `computeTotals`)

All maths is exact: BigInt units, rounded to the currency's minor units, so 3 decimals for KWD and
none for JPY.

1. **A line's amount** is quantity × price, less its own discount.
2. **A document discount** is shared across the lines in proportion to their amounts, using the
   largest remainder so the shares add up exactly. It lowers the tax too.
3. **Tax** is worked out once per rate, on everything that rate applies to. It isn't rounded line
   by line.
4. **Prices that include tax** keep the total exactly as typed; the tax is taken out of it.
5. **Line nets** are rounded so they add up to the net exactly. Posting needs this.

A property test checks that lines + shipping = net, net + tax = total, and every figure is a whole
cent.

## 6. In the books

Kinds that post (`postsToBooks`), using `prepareJournalEntry`, `postJournalEntry` and
`reverseJournalEntry`:

| Event | Posting |
| --- | --- |
| Issue an invoice, debit note, commercial or deposit invoice | Dr Accounts receivable (`system_key accounts_receivable`); Cr each line's income account (or the item's, or Settings' default); Cr each tax rate's account |
| Issue a credit note | The same, reversed |
| Sales receipt | Dr the bank or cash account; Cr income and tax |
| Payment | Dr bank (or Stripe clearing), Cr Accounts receivable. An exchange difference goes to `fx_gain` / `fx_loss`. |
| Void | `reverseJournalEntry` |
| Pay now payment (PR 7) | Dr Stripe clearing (`stripe_clearing`, 1060), Cr Accounts receivable |
| Stripe fee | Dr Stripe fees (`stripe_fees`, the processing-fee account), Cr Stripe clearing |
| Stripe refund | A negative payment: Dr Accounts receivable, Cr Stripe clearing, at the payment's rate |
| Stripe payout | The bank deposit is moved from income to Stripe clearing when matched |

- Journal sources `invoice` and `invoice_payment` (migration 0104).
- Quotes, proformas and delivery notes never post.
- A free-plan company still posts, so its books are started; Accounting shows read-only until it
  upgrades.

## 7. AI agents

Dedicated tools are registered with `defineOperation` in `server/api/ops/` and served on MCP and
REST (`/api/v1/invoicing/*`):

- `list_invoice_documents`, `get_invoice_document` (returns the PDF and hosted links)
- `create_invoice`, which takes `kind` for every document kind:
  - customer by name or email, created when it's new;
  - lines from saved items by name, or free text;
  - tax rates, presets and templates by name;
  - saved as a draft or issued at once.
- `issue_document`, `send_document`, `record_invoice_payment`, `void_document`, `convert_document`
- `list_invoice_items`, `save_invoice_item`, `list_invoice_presets`, `list_invoice_templates`,
  `create_recurring_invoice`, `customer_statement`, `ar_aging`, `sales_by_customer`,
  `sales_by_item`, `invoice_tax_summary`

Rules:
- Every screen action is also in `call_app_action` (`gen-action-catalog`, area `invoicing`).
- Writes need the key's write scope and are audited as the person.
- Free and Pro apply exactly as in the app.

## 8. Order of work (one PR each)

1. **Foundations.**
   - Core `invoicing/` (kinds, statuses, terms, numbering, totals, Pro features).
   - Migration `0104_invoicing`: settings, series, templates, items, presets, recurring profiles,
     documents, lines, payments and events, plus `document_by_token()` and `invoicing_due_orgs()`.
   - Modules `invoicing` (on for everyone since PR 3) and `invoicing_pro`.
   - The three packages (not sold until PR 6, `SOLD_PACKAGE_KEYS`), with invoicing added to every
     package.
   - Order invoices take their numbers from the shared invoice series.
2. **Rendering.** The design schema, 6 built-in templates, the HTML renderer, the mustache engine
   and sanitizer, the Chromium PDF and the preview. **Done (PR 2).**
3. **The Invoicing app.**
   - Overview, lists, and an editor with live preview.
   - Issue, PDF, duplicate, convert, record a payment, void.
   - Items, presets and Settings.
   - Posting to the books, and the MCP and API tools.
   - Invoicing switched on for every company.
   - **Done (PR 3).** Recurring is a placeholder until PR 4; the designer waits for PR 5.
4. **Sending.** Email with attachments, the hosted page, reminders, recurring invoices, late fees
   and statements. The job runs on the shared :00/:30 slot.
   - **Done (PR 4).** Migration `0106_invoicing_sending` (documents may come from `late_fee`).
   - The job is `/api/cron/invoicing`, hourly at :00. It does nothing before 8 in the morning in
     the company's time zone, and claims every reminder and recurring run in the database first.
   - **Late fees are debit notes.** Each fee (a percent of what's still owed, or a fixed amount
     in the invoice's currency) is its own issued debit note, `source = late_fee`, related to the
     invoice, emailed when the customer has an email, with a `late_fee` event on the invoice.
     The invoice itself never changes, so its total, tax and PDF stay as sent. Waiving a fee is
     voiding its debit note. Once, or every 30 days while unpaid, at most 12.
5. **Invoicing Pro.** The template designer, HTML upload, custom fields and labels, custom emails,
   bulk CSV, the portal, payment schedules, and the upgrade prompts.
   - **Done (PR 5).** Migration `0108_invoicing_pro` (`invoicing_customers`,
     `customer_portal_by_token()`, milestones in `invoicing_due_orgs()`).
   - Custom field values are stored by key; issued documents freeze what they print.
   - Labels are keyed by English text, or `<kind>:<English>` for one kind; customers override.
   - Schedules live in `documents.data.schedule`; payments apply in order; reminders follow the
     next unpaid milestone. Late fees still count from the invoice's own due date.
   - The upgrade link `?upgrade=invoicing_pro` suggests the Pro package; it can be bought once
     PR 6 adds the invoicing packages to `SOLD_PACKAGE_KEYS`.
6. **Billing.** The $0 plan without a card (Checkout with `payment_method_collection:
   if_required`), the invoicing packages in the picker, and an invoicing-only sign-up
   (`?plan=invoicing`). **Built** (2026-11-29): moving up from free runs through Checkout and
   cancels the free subscription; details in `docs/STATUS.md`. Waits on the Stripe prices (§9).
7. **Stripe Connect Pay now.** OAuth for Standard accounts, Checkout on the connected account with
   `application_fee_amount`, Connect webhooks, Stripe clearing, and payout matching.
   - **Done (PR 7).** Migration `0109_invoicing_connect`. Off until the Connect env vars are set.
   - Settings → Card payments: connect, status (card payments, payouts, what Stripe still
     needs), refresh, disconnect, and the latest payouts with Match deposits and Undo.
   - Direct charges with the 1% fee (0% with Invoicing Pro). Amounts Stripe can't charge exactly
     (KWD not in tens of fils) get no Pay button.
   - The webhook records payments, fees, refunds (negative payments), disputes (event and email),
     account changes and payouts, each event once. Payouts are matched automatically when exactly
     one deposit fits; otherwise in Banking, or Match deposits.
8. **Amazon in Invoicing.** Order invoices become documents (`source = marketplace_order`), with a
   data migration. The order dialog uses templates. Invoice requests move under Invoicing. The old
   renderer is retired. **Done (PR 8).** Marketplace documents are issued paid and never post
   (`documentPostsToBooks`, `documents_marketplace_never_posts`); migration `0107` moves
   `order_invoices` (kept, deprecated) with ids, numbers and files; Amazon requests show in
   Invoicing when Commerce is on.
9. **Reports.** AR aging, sales by customer and item, tax summary, documents on the customer page,
   and CSV. **Done (PR 9):** Invoicing → Reports, worked out from documents (core
   `invoicing/reports.ts`, db `invoicing-reports.ts`), CSV and print, an aging strip and this
   year's sales on the customer page, and the `ar_aging`, `sales_by_customer`, `sales_by_item` and
   `invoice_tax_summary` tools. Marketplace documents are left out unless asked for.
10. **Marketing.** Sections on the public site:
    - an `/invoicing` landing page;
    - feature pages: invoicing, invoice templates, online payments;
    - Home, Features and Pricing (a free card and Pro);
    - a new Invoicing guides category with about 10 guides;
    - a new blog;
    - a free invoice generator (`/tools/invoice-generator`) with SEO template pages.

**Progress:** PR 1 done. PR 10 (marketing) done in code; its copy describes PRs 2–7, so it
launches with them. The generator switches to core `renderDocumentHtml` after PR 2.

## 9. Owner actions

- **Stripe products and prices** for these lookup keys: `invoicing_free_month` / `_year` ($0),
  `invoicing_pro_month` / `_year`, and `books_invoicing_pro_month` / `_year`. Test mode first, then
  live, before PR 6 ships.
- **Stripe Connect** (PR 7), test mode first, then live (steps in `docs/SETUP.md`):
  - Enable Connect on the platform account; under OAuth, turn on OAuth for Standard accounts and
    add the redirect URI `https://app.bookalyze.com/api/stripe/connect/callback` (and
    `http://localhost:3000/api/stripe/connect/callback` in test mode).
  - Set `STRIPE_CONNECT_CLIENT_ID` (`ca_…`, from Connect → Settings → OAuth).
  - Add a webhook endpoint `https://app.bookalyze.com/api/stripe/connect/webhook` listening to
    **Events on Connected accounts**: `checkout.session.completed`,
    `checkout.session.async_payment_succeeded`, `payment_intent.succeeded`, `charge.updated`,
    `charge.refunded`, `charge.dispute.created`, `account.updated`,
    `account.application.deauthorized`, `payout.paid`, `payout.failed`. Its signing secret →
    `STRIPE_CONNECT_WEBHOOK_SECRET`.
  - Fill in the platform profile and branding Stripe shows on its consent page.
- **Vercel:** check the Chromium function's size and cold start on a preview (PR 2 is in). The
  PDF and preview routes set `maxDuration = 60`; raise their memory in Vercel if printing is
  slow.
  `invoicing_pro_month` / `_year` ($9 / $90), and `books_invoicing_pro_month` / `_year` ($15 /
  $150). One product per package, recurring USD prices, the lookup key on each price. Test mode
  first, then live, before PR 6 ships.
- **Customer portal:** add the three products to the portal's plan switching (Settings → Billing
  → Customer portal → Subscriptions). It allows at most 10 products, and there are now 9. Check in
  test mode that switching from free to a paid plan there asks for a card.
- **Stripe Connect:** enable it on the platform account, then set `STRIPE_CONNECT_CLIENT_ID` and
  the Connect webhook secret (PR 7).
- **Vercel:** check the Chromium function's size and cold start on a preview (PR 2).

## 10. Later

- E-invoicing: UAE Peppol (PINT AE), Saudi ZATCA and India IRN.
- Razorpay and Tap as payment providers.
- A custom domain for the hosted page.
- Sending from the company's own email domain.

# Invoicing

Status: **built, not yet launched.** The owner approved the plan on 2026-11-29. It supersedes the
October 2026 sketch. All ten PRs in §8 are built and merged together on `claude/invoicing-all`;
they aren't merged to `main` or deployed yet. The owner actions in §9 come first. Details of each
PR are in `docs/STATUS.md` §2.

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
6. **Amazon order invoices and invoice requests are part of Invoicing** (§8, PR 8). Order
   invoices and invoices share one number series (PR 1).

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
custom), notes and footer.

**Files on a document** (`document_attachments`, migration `0111_invoicing_gaps`): PDF, PNG,
JPEG, GIF or WebP, up to 4 MB each and 10 per document. The type is checked from the file's first
bytes. Each file can go with the email and show on the hosted page (`/d/{token}/files/{id}`).

**Saved items** (products and services, linked to Inventory products when stock is tracked),
customers, and **presets**. Free invoicing keeps 3 presets.

**Built-in templates:** Classic, Modern, Minimal, Bold, Bilingual EN/AR and Amazon order. They use
the Brand page's logo, accent colour, letterhead and footer.

**Sending:**
- Email with the PDF attached.
- A hosted page for each document: view tracking, PDF download, Pay now, and accept or decline a
  quote.
- Reminders on the default schedule: 3 days before the due date, then 1, 7 and 14 days after.
- "Send a payment reminder" on any open invoice, any time (the before or after the due date words,
  editable). The daily reminders count it, so the customer never gets two in a day.

**Getting paid:** recorded payments, partial payments, Pay now (1% platform fee), customer
statements, and Stripe payouts matched to their bank deposits.
- **Bank deposits:** Banking suggests the open invoice a deposit pays ("Looks like payment for
  INV-…") and offers "Record as invoice payment…"; the invoice page offers "Match a bank deposit".
  Nothing new is posted for the money: what the deposit was categorized as moves to Accounts
  receivable (the payout-matching path), so it's never counted twice. Same currency only.
- **Refunds outside Stripe:** on a paid invoice, or from a credit note's unused credit. A negative
  payment: Dr Accounts receivable, Cr the bank or cash account. The invoice owes again (a credit
  note's refund uses up its credit). Statements and reports include it.

**In the books:** posted automatically (§6).

**Reports:** AR aging, sales by customer and by item, and a tax summary.

**Other:** API and MCP tools, CSV of each report, duplicating documents, and from each document
list (with its filters) a CSV export (up to 5,000 rows) or a zip of the PDFs (the first 50).

## 3. Invoicing Pro

Pro features are on the `invoicing_pro` module (core `invoicing/plans.ts`,
`INVOICING_PRO_FEATURES`). Each action checks `can(…, feature)`.

1. **Custom templates.** Design one block by block, or upload HTML and CSS with `{{placeholders}}`.
   Save as many as you like, and set a default per document kind and per customer.
2. **Custom fields** on documents, lines and customers. **Labels** you can rename or translate.
3. **No "Made with Bookalyze" badge** on PDFs, emails or the hosted page.
4. **0% platform fee** on Pay now.
5. **Your own emails** for each document kind and each reminder, your own reminder schedule
   (and **reminders until it's paid**: every 3, 7, 14 or 30 days after the last step, for up to a
   year after the due date), and **late fees** (as debit notes).
6. **Unlimited presets**, and **bulk invoicing** from a CSV with batch send.
7. **Customer portal:** every document for a customer on one link.
8. **Deposits and payment schedules:** milestones on one invoice.
9. **Early-payment discounts:** a company default ("2% off if paid within 10 days") in Settings,
   and per document the default, none, or its own. The terms are frozen on the document when it's
   issued. The PDF and hosted page say "Pay by … and save …", and Pay now charges the discounted
   amount inside the window. When the rest is paid in time, a `discount` payment books Dr Sales
   discounts (`sales_discounts`, 4050) / Cr Accounts receivable, and the invoice is paid in full.
   Free shows the setting with an upgrade prompt.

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
- Amazon order invoices print through the same engine (PR 8). pdf-lib only draws the letterhead
  under the pages.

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
| Pay now payment | Dr Stripe clearing (`stripe_clearing`, 1060), Cr Accounts receivable |
| Stripe fee | Dr Stripe fees (`stripe_fees`, the processing-fee account), Cr Stripe clearing |
| Stripe refund | A negative payment: Dr Accounts receivable, Cr Stripe clearing, at the payment's rate |
| Stripe payout | The bank deposit is moved from income to Stripe clearing when matched |
| Bank deposit matched to an invoice | The deposit's category line moves to Accounts receivable (nothing new for the cash) |
| Early-payment discount | Dr Sales discounts (`sales_discounts`), Cr Accounts receivable |
| Refund outside Stripe | Dr Accounts receivable, Cr the bank or cash account |

- Journal sources `invoice` and `invoice_payment` (migration 0104).
- Amazon order invoices never post: the sale is already in the books through settlements (PR 8).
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
- `issue_document`, `send_document`, `send_reminder`, `record_invoice_payment`, `void_document`, `archive_document`,
  `convert_document`
- `list_invoice_items`, `save_invoice_item`, `list_invoice_presets`, `list_invoice_templates`,
  `save_invoice_template`, `bulk_create_invoices`
- `create_recurring_invoice`, `customer_statement`, `send_customer_statement`
- `ar_aging`, `sales_by_customer`, `sales_by_item`, `invoice_tax_summary`
- `record_invoice_refund`, `list_refund_options`, `bank_deposit_suggestions`,
  `match_bank_deposit`, `list_document_attachments`

Rules:
- Every screen action is also in `call_app_action` (`gen-action-catalog`, area `invoicing`).
- Writes need the key's write scope and are audited as the person.
- Free and Pro apply exactly as in the app.

## 8. Order of work (one PR each)

All ten are built (2026-11-29), plus a follow-up (branch `claude/invoicing-gaps`) for what they
left out: attachments, bank-deposit matching, refunds outside Stripe, list exports and
early-payment discounts. `docs/STATUS.md` §2 has the details of each.

**Migrations** run in this order: `0104_invoicing`, `0105_invoicing_app`,
`0106_invoicing_sending`, `0107_amazon_invoicing`, `0108_invoicing_pro`, `0109_invoicing_connect`,
then `0111_invoicing_gaps` (attachments, the `sales_discounts` account, refund and deposit columns).
The integration branch reordered the journal so they do.

1. **Foundations.**
   - Core `invoicing/` (kinds, statuses, terms, numbering, totals, Pro features).
   - Migration `0104_invoicing`: settings, series, templates, items, presets, recurring profiles,
     documents, lines, payments and events, plus `document_by_token()` and `invoicing_due_orgs()`.
   - Modules `invoicing` and `invoicing_pro`.
   - The three packages, with invoicing added to every package.
   - Order invoices take their numbers from the shared invoice series.
2. **Rendering.** The design schema, 6 built-in templates, the HTML renderer, the mustache engine
   and sanitizer, the Chromium PDF and the preview.
3. **The Invoicing app.** Migration `0105_invoicing_app`.
   - Overview, lists, and an editor with live preview.
   - Issue, PDF, duplicate, convert, record a payment, void, and archive void documents out of
     the lists (Archived tab; restore any time).
   - Items, presets, templates and Settings.
   - Posting to the books, and the MCP and API tools.
   - Invoicing switched on for every company.
4. **Sending.** Migration `0106_invoicing_sending` (documents may come from `late_fee`).
   - Email with the PDF, the hosted page `/d/[token]`, reminders, recurring invoices, late fees
     and statements.
   - The job is `/api/cron/invoicing`, hourly at :00. It sends nothing before 8 in the morning in
     the company's time zone, and claims every reminder and recurring run in the database first.
   - **Late fees are debit notes** (Pro). Each fee (a percent of what's still owed, or a fixed
     amount in the invoice's currency) is its own issued debit note, `source = late_fee`, related
     to the invoice, emailed when the customer has an email, with a `late_fee` event on the
     invoice. The invoice itself never changes, so its total, tax and PDF stay as sent. Waiving a
     fee is voiding its debit note. Once, or every 30 days while unpaid, at most 12.
5. **Invoicing Pro.** Migration `0108_invoicing_pro` (`invoicing_customers`,
   `customer_portal_by_token()`, milestones in `invoicing_due_orgs()`).
   - The template designer, HTML templates, custom fields and labels, custom emails, bulk CSV,
     the customer portal `/p/[token]`, payment schedules and the upgrade prompts.
   - Custom field values are stored by key; issued documents freeze what they print.
   - Labels are keyed by English text, or `<kind>:<English>` for one kind; customers override.
   - Schedules live in `documents.data.schedule`; payments apply in order; reminders and Pay now
     follow the next unpaid milestone. Late fees still count from the invoice's own due date.
   - The upgrade link `/settings/billing?upgrade=invoicing_pro` suggests the Pro package.
6. **Billing.** The $0 plan without a card (Checkout with `payment_method_collection:
   if_required`), the invoicing packages in the plan picker (`SOLD_PACKAGE_KEYS`), and an
   invoicing-only sign-up (`?plan=invoicing`). Moving up from free runs through Checkout and
   cancels the free subscription. Needs the Stripe prices (§9).
7. **Stripe Connect Pay now.** Migration `0109_invoicing_connect`. Off until the Connect env vars
   are set (§9).
   - OAuth for Standard accounts; Checkout on the connected account (a direct charge) with
     `application_fee_amount`.
   - Invoicing → Settings → Card payments: connect, status (card payments, payouts, what Stripe
     still needs), refresh, disconnect, and the latest payouts with Match deposits and Undo.
   - The 1% fee on free (0% with Invoicing Pro). Amounts Stripe can't charge exactly (KWD not in
     tens of fils) get no Pay button.
   - The Connect webhook records payments, fees, refunds (negative payments), disputes (event and
     email), account changes and payouts, each event once. Payouts are matched automatically when
     exactly one deposit fits; otherwise in Banking, or with Match deposits.
8. **Amazon in Invoicing.** Migration `0107_amazon_invoicing` copies `order_invoices` into
   documents (`source = marketplace_order`) with their ids, numbers and files. `order_invoices` is
   kept, deprecated, for a rollback.
   - Marketplace documents are issued paid and never post (`documentPostsToBooks`,
     `documents_marketplace_never_posts`).
   - The order dialog prints with templates (default Amazon order). The old pdf-lib renderer is
     retired.
   - Amazon requests show under Invoicing when Commerce is on.
9. **Reports.** Invoicing → Reports: AR aging, sales by customer and by item, and a tax summary,
   worked out from documents (core `invoicing/reports.ts`, db `invoicing-reports.ts`), with CSV
   and print. An aging strip and this year's sales on the customer page. The `ar_aging`,
   `sales_by_customer`, `sales_by_item` and `invoice_tax_summary` tools. Marketplace documents
   are left out unless asked for.
10. **Marketing.** Sections on the public site:
    - an `/invoicing` landing page;
    - feature pages: invoicing, invoice templates, online payments;
    - Home, Features and Pricing (a free card and Pro);
    - an Invoicing guides category with 12 guides;
    - a blog with six posts;
    - a free invoice generator (`/tools/invoice-generator`) with SEO template pages. It draws with
      the app's renderer (core `buildRenderModel` + `renderDocumentHtml`, built-in designs) in a
      sandboxed iframe, as does the `/invoicing` hero's live invoice.

## 9. Owner actions

Before launch, test mode first, then live (steps in `docs/SETUP.md`):

- [ ] **Stripe prices** for the six invoicing lookup keys: `invoicing_free_month` / `_year` ($0),
  `invoicing_pro_month` / `_year` ($9 / $90) and `books_invoicing_pro_month` / `_year` ($15 /
  $150). One product per package, recurring USD prices, the lookup key on each price.
- [ ] **Customer portal:** add the three products to plan switching (Settings → Billing →
  Customer portal → Subscriptions). It allows at most 10 products, and there are now 9. Check in
  test mode that switching from free to a paid plan there asks for a card.
- [ ] **Stripe Connect:**
  - Enable Connect on the platform account. Under Connect → Settings → OAuth, turn on OAuth for
    Standard accounts and add the redirect URI
    `https://app.bookalyze.com/api/stripe/connect/callback` (and
    `http://localhost:3000/api/stripe/connect/callback` in test mode).
  - Set `STRIPE_CONNECT_CLIENT_ID` (`ca_…`, from the same OAuth page).
  - Add a webhook endpoint `https://app.bookalyze.com/api/stripe/connect/webhook` listening to
    **Events on Connected accounts**: `checkout.session.completed`,
    `checkout.session.async_payment_succeeded`, `payment_intent.succeeded`, `charge.updated`,
    `charge.refunded`, `charge.dispute.created`, `account.updated`,
    `account.application.deauthorized`, `payout.paid`, `payout.failed`. Its signing secret →
    `STRIPE_CONNECT_WEBHOOK_SECRET`.
  - Fill in the platform profile and branding Stripe shows on its consent page.
- [ ] **`CRON_SECRET`** set in Vercel, so `/api/cron/invoicing` (hourly at :00) runs: recurring
  invoices, late fees, reminders and payout matching.
- [ ] **Resend:** the `EMAIL_FROM` domain verified, since customer emails go out from it.
- [ ] **Vercel:** on a preview, check the Chromium function's size and cold start. The PDF and
  preview routes set `maxDuration = 60`; raise their memory if printing is slow.
- [ ] **Migrations:** run 0104 to 0109, then 0111, in order (above).
- [ ] **Deploy the app before the public site.** The site's copy describes the app.
- [ ] **Later release:** drop `order_invoices` once PR 8 has run in production.

## 10. Later

Left out of the follow-up:
- Matching a deposit in another currency (record it as a payment by hand).
- Picking rows for the PDF zip (it takes the list's filters, first 50).
- `{{earlyDiscount}}` placeholders for uploaded HTML templates.

After that:
- E-invoicing: UAE Peppol (PINT AE), Saudi ZATCA and India IRN.
- Razorpay and Tap as payment providers.
- A custom domain for the hosted page.
- Sending from the company's own email domain.

# Bookalyze: project status and handoff

**Read this first.** It is the single source of truth for what's done, what's in progress, what's
next and how we work. It's written for anyone picking the project up, human or AI (Claude Code,
Cursor, Copilot…).

- **Keep it current.** Every PR that changes what's done or next updates this file in the same PR:
  tick the checklist, move items between sections, add new gotchas. If it's out of date, fix it
  before starting new work.
- **The other docs:**
  - Rules and conventions: [`CLAUDE.md`](../CLAUDE.md), the "how". Read it next.
  - Product plan, roadmap and decision log: [`docs/PLAN.md`](PLAN.md), the "why" and long-term "what".
  - Environments, Neon, Vercel, Google and Resend: [`docs/SETUP.md`](SETUP.md).
  - Colours and logo: [`docs/BRAND.md`](BRAND.md).
  - Public API and MCP server for your apps, scripts and AI agents (keys, routes, tools, security): [`docs/API.md`](API.md).
  - Security: access, passwords, credentials and the incident response plan (incl. reporting to
    security@amazon.com within 24 hours): [`docs/SECURITY.md`](SECURITY.md).
  - The public site, pricing, billing and support tickets (in progress): [`docs/GROWTH-PLAN.md`](GROWTH-PLAN.md).

_Last updated: 2026-12-18, subscriptions on recurring schedules (branch
`claude/recurring-subscriptions`): a schedule can be a subscription, which the customer starts on the
first invoice's page by agreeing to clear terms and paying by card; later invoices are paid with the
saved card, and the company chooses whether the customer can cancel (see "Invoicing: subscriptions
on recurring schedules" below). Before that, 2026-12-16, free books (branch `claude/free-books`, plan in
[`docs/FREE-BOOKS.md`](FREE-BOOKS.md)): the free plan is now invoicing **and** books for one
person, no card (Accounting and Banking: transactions, statement uploads, reconciliation, reports,
export, MCP). The $9 `books` part is now "Books Pro": the new plan-only module `books_pro`
(features `books.bank_sync`, `books.rules`, `books.files`, `books.team`) gates Wise connect/sync
(and the daily sync), saving and applying rules (statement uploads skip rules without it:
`applyRules` on `importBankLines`), receipt uploads and forwarded receipts, and inviting people.
Gates live in `booksProRefusal`/`hasBooksPro` (`server/accounting.ts`); prompts use
`BooksProUpgrade` and link `?upgrade=books_pro`. One free company per owner (Checkout refuses a
second). Companies that started with invoicing only get a "Your books are free too" card on Home
and in Plan and billing (`turnOnFreeBooksAction`). Nothing paid lost a module. Before that,
2026-12-15, the plan checklist (branch `plan-checklist`): the plan picker, `/start`
and the site's Pricing page are one checklist (free invoicing always in; Books, Marketplaces, Stock
and cost of goods, Review requests, Invoicing Pro) with a sticky "Your plan" summary, built on
core `billing/plan.ts` (see "Plan checklist" below); plans change in the app, links tick parts with
`?plan=`/`?billing=`, and the site's buttons use them. Before that, 2026-12-13, Transactions' Status filter gained "Has a receipt" / "No receipt"
(branch `claude/transaction-receipt-filters`; a receipt is any ready file attached to the entry),
and its choices are now grouped (`TRANSACTION_STATUS_GROUPS` in `packages/db/src/transactions.ts`:
Review, Receipts, To sort out): any choice within a group, and every group with a choice, so
"Not reviewed" with "No receipt" is the transactions that are both. "Needs review" is now
"Not reviewed"; the API's `list_transactions` takes `has_receipt` / `no_receipt` too.
Before that, 2026-12-13, opening Bookalyze starts in the company last open in that browser
(branch `claude/open-last-company`: `RememberCompany` sets the `bk_last_company` cookie on every
company page, `defaultUserOrg` in `server/org.ts` reads it for `/` and `/help`; before, the
session's active organization was only set when a company was created, so you got the first by
name). Before that, 2026-12-09, switching companies keeps you on the same kind of page (branch
`claude/switch-keep-page`). Before that, 2026-11-30, AI invoicing (branch `claude/ai-invoicing`, not merged): one-sentence
invoicing over MCP (email-first customer matching, tax by name, `add_tax_rate`, `list_tax_rates`,
`list_payment_accounts`, `send` on `create_invoice`, links in answers) and the public site's
`/ai-invoicing` page, guides and blog posts. Before that, 2026-11-29, Invoicing follow-up (branch `claude/invoicing-gaps`, not merged):
attachments on documents, bank deposits matched to invoices, refunds outside Stripe, CSV and PDF
zip exports of the lists, and early-payment discounts (Pro). Before that, Invoicing (PRs 1–10 of docs/INVOICING.md, built on the
`claude/invoicing-all` branch, not yet merged or deployed): a free invoicing product with every
document kind, the editor with live preview, Chromium PDFs, posting to the books, email, the
hosted page, reminders, recurring invoices, late fees and statements; Invoicing Pro (designer,
HTML templates, custom fields and labels, bulk CSV, the customer portal, payment schedules); the
$0 plan without a card and the invoicing packages; Stripe Connect Pay now; Amazon order invoices
as documents; invoicing reports; and the public site's Invoicing pages, guides, blog and free
generator. Before that, 2026-11-22, Amazon Ads for many stores: each Amazon channel takes its ads from one
chosen store, and a company can connect several Amazon logins per Ads region. Before that,
2026-11-20, transaction notes (a Notes box kept beside each transaction). Before that, 2026-11-19, the public API (`/api/v1`) and MCP server (`/api/mcp`) with per-person
API keys and "Sign in with Bookalyze" (OAuth), and Settings → AI assistants to connect ChatGPT,
Claude and Gemini in one click._

---

## 1. Where we are

| Phase | State |
|---|---|
| 0. Foundations | **Done**, except the items listed under "Phase 0 leftovers" below |
| 1. Ledger & accounting core | **In progress.** Slices 1 (ledger, chart of accounts, journal entries, reports), 2 (closed periods), 3 (transactions), 4 (receipts), 5 (customers and vendors), 6 (exchange rates) and 7 (sales tax) are done |
| 1b. Migration from other software | **Importer done**: transactions (generic CSV, Wave first), customer and vendor lists, and receipt files. Being tried on a real Wave export |
| 2. Banking, plus Entity & compliance | **Done in code.** Wise connection (API sync), bank statement upload (CSV) for any bank, duplicates, rules and rule suggestions, transfer matching, reconciliation, and Entity & compliance (profile, people, document vault, compliance calendar with email reminders). Next: a month of real use for Teknoffice (then it can leave Wave). Wise strong customer authentication for the UAE company moves to phase 4b; OFX import only if a bank lacks CSV |
| 3. Commerce connections, orders & review requests | **Done in code.** Slice 1 (connect Amazon Seller Central, channels), slice 2 (order sync, Orders screen, customer invoice PDFs), slice 3 (review requests: manual, bulk, automatic), refunds on orders (red badge, Refunded tab) and listing watch (selected ASINs, daily/weekly/hourly, email) done. Next: running them for Kazomo (the Amazon app needs the Buyer Solicitation, Finance and Accounting, Product Listing, Pricing, and Tax Invoicing roles) |
| 4+. Settlements, UAE, inventory, analytics | **Phase 4 in progress.** Slices 1 (bring in Amazon settlements, Settlements screen), 2 (accounts for each kind of line, posting each settlement as one entry), 3 (matching each payout to its bank deposit) 4 (any currency, automatic posting) and 5 (profit by channel) done. Phase 4b (UAE) in progress: tax on Amazon's fees as its own line (recoverable or a cost, by the account chosen). Next: Amazon.ae under the Dubai company, then phase 5 (inventory and cost of goods sold); Noon is phase 4c, after 5 |
| 5. Inventory & COGS | **Done.** Slice 1 (products, marketplace SKUs linked to them with units per listing, SKUs from orders not linked yet), slice 2 (purchase orders to suppliers, deliveries received in parts), slice 3 (landed costs, FIFO stock lots) slice 4 (opening stock, monthly cost of goods sold) slice 5 (FBA inventory ledger: returns back into stock, losses written off), slice 6 (bundles), slice 7 (a purchase order filled in from an Alibaba.com receipt) and slice 8 (paying for purchase orders: a payment plan, payments to the supplier and to others) and slice 9 (purchases in the books: payments on Supplier deposits, deliveries into Inventory, settling the difference) slice 10 (a freight payment is its delivery's cost) and slice 11 (Amazon prices: each listing's price next to its cost, a change with Amazon's fees and the profit first) done. Next: Noon (phase 4c), with bundles from day one |
| 4c. Noon | **In progress.** Built as a product: UAE, KSA and Egypt, FBN and FBP. Slices 1 (Noon channels, added by hand, with who ships the orders), 2 (connect Noon's API with the service-account key file) 3a (Noon's reports by API, with a check of the payouts report's columns) 3b (Noon transactions: the transaction view kept row by row, a year back by API or by upload, with monthly totals) 4 (Noon in the books: each country's month as one entry to a Noon balance, payouts matched to their bank deposits, a balance check) 5 (Noon in the daily job, with automatic posting, and in Channel profit) 6 (Noon orders, made from the transaction view; they feed cost of goods sold once their SKUs are linked) 7 (every report the key can download, each with a check of its columns) and 8 (FBN stock: Noon's FBN inventory ledger, returns back into stock and losses written off; what Noon holds beside your lots, and Noon's summary checking its ledger day by day) done. Kazomo's Noon months from March are posted and its payouts matched; the books agree with Noon. Next: Kazomo's FBN transaction types checked against what Stock movements lists as not counted, then FBP stock (the seller's own warehouses). Kazomo isn't VAT-registered, so VAT inside Noon's fees is a cost, as posted. See §3 "Phase 4c" |
| 4d. eBay | **In progress.** Built as a product: any eBay site (US, Canada, UK, Australia, Germany, France, Italy, Spain), the seller ships. Slices 1 (eBay sites added by hand as channels, SKUs linkable), 2 (Connect eBay: consent through Bookalyze's one eBay app, tokens in the vault, account-deletion notices), 3 (eBay orders from the Fulfillment API, in cost of goods sold), 4 (eBay money: the Finances API's rows by month, in Channel profit) 5 (payouts and posting: each site's month as one entry to an eBay balance account, payouts matched to bank deposits, in the daily job) and 6 (Seller Hub's transaction report upload, with the API's rows winning on days it has) done. Next: eBay's digital signatures for EU and UK sellers. See §3 "Phase 4d" |
| 4e. Walmart | **In progress.** Built as a product: the US, Canada and Mexico, shipped by the seller, by WFS or both. Slices 1 (Walmart channels, added by hand, with who ships the orders) 2 (connect Walmart: each country's seller account with its own API key) 3 (orders from the Orders API, the seller's and WFS's) 4a (settlement reports listed, one checked without keeping anything) 4b-1 (settlements brought in and kept row by row) 4b-2 (each settlement read into the books, its payout matched to the bank deposit, the daily job) 4c (in Channel profit), 4d (Seller Center's report uploaded), 5 (WFS stock) and 6 (WFS returns and losses) done, and Walmart Connect's ad spend per item (advertising slice 3). Next: confirm the reading on a live account's reports and WFS log. See §3 "Phase 4e" |
| 4f. Websites | **In progress.** The company's own online store as a channel, whatever runs it: Shopify, WooCommerce (WordPress) or a custom-built site, each site its own channel in its currency, shipped by the company. Slice 1 (website channels) and slice 2 (WooCommerce and Shopify connected with the owner's own key; orders and refunds come in) done. Orders API for custom-built sites: PRs 1 (order rules, site keys, storage) and 2 (the endpoints, site-key sign-in, OpenAPI) merged; PRs 3 (the channel page's screens) and 5 (the guide on bookalyze.com) merged; PR 6 (uploading an orders file) built, not merged. Next: a co-worker connects Kazomo's site from the public docs alone (PR 4; `docs/ORDERS-API-PLAN.md`). Then the money (payment processors as balance accounts). See §3 "Phase 4f" |

**Live:** https://app.bookalyze.com (Vercel, `main` branch) on Neon Postgres. Public pages: sign-in and sign-up,
`/privacy-policy` (`apps/web/src/app/privacy-policy`; contact info@bookalyze.com; linked from the
sign-in pages and given to eBay), and `/terms` (Terms of service, a draft for the owner's legal
review; linked from sign-up). Every environment variable is listed in `apps/web/.env.example` (the app) or
`apps/marketing/.env.example` (the public site). The public site
(`apps/marketing`, Next.js) is built and waiting for its own Vercel project and the bookalyze.com
domain (`docs/SETUP.md` → Public site); until then the static landing page with a Resend waitlist
(`apps/landing/`) stays on Hostinger at bookalyze.com. A preview deploy is built
for every PR.

**Companies using it:**
- Kazomo Inc.: CBCA corporation in Ontario, short first year from June 2026.
- Teknoffice Technologies Inc.: Ontario. Accounting and Banking only.
- Kazomo For Online Selling: Dubai, AED, not VAT-registered.

Real company details are entered in the app and never committed.

---

## 2. Done

### Phase 0: foundations
- **Monorepo and tooling:**
  - pnpm and Turborepo, TypeScript 6.0.3 (pinned), Biome, Vitest, Playwright.
    A pre-commit hook (`prepare`: Husky + lint-staged) runs `biome check --write` on staged files.
  - GitHub Actions CI: lint → typecheck → migrate → unit and DB tests → build → e2e. On PRs it
    also warns about migrations that can't run unattended (`check-migrations`).
  - **Deploys** (`.github/workflows/deploy.yml`, docs/SETUP.md → Deploys): a Vercel Deployment
    Check. When a production build is ready, Vercel sends `vercel.deployment.ready`; the workflow
    waits for CI on that commit, applies safe pending migrations (`deploy-migrate`, under an
    advisory lock) and reports "Bookalyze: migrations" on the commit
    (`vercel/repository-dispatch/actions/status`). Vercel puts the build live only once it
    passes, so code never goes live before its migrations. A migration that drops, deletes,
    empties, renames or changes a column's type fails the check until a person allows it (Run
    workflow → Allow migrations) or runs it, then re-runs the check. The rules are in db
    `migration-safety.ts` (`migrationConcerns`; function bodies, comments and strings ignored;
    tested against every migration so far, which flags only 0059 and 0128; a new flagged one is
    added to that test once checked). One secret,
    `DATABASE_URL_MIGRATOR` (owner, direct), in GitHub only.
- **Database:**
  - Drizzle and PostgreSQL with row-level security on every tenant table, set by `withOrg()`.
  - The runtime role can't bypass RLS. Migrations run as the owner role.
  - Reference data: countries, 4,963 subdivisions, and currencies with minor units.
- **Auth (Better Auth):**
  - Email and password with verification and reset.
  - Google sign-in with account linking; Google-only users can set a password.
  - Organizations, roles (owner, admin, member) and invitations.
  - Sign-up is invite-only, except for `PLATFORM_ADMIN_EMAILS`.
  - Sign-up by email has a bot check, Cloudflare Turnstile, when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and
    `TURNSTILE_SECRET_KEY` are both set (`docs/SETUP.md` → Bot check): Better Auth's `captcha`
    plugin on `/sign-up/email` only, the widget in `components/auth/turnstile.tsx` (out of sight
    unless Cloudflare wants a click), the token sent as `x-captcha-response`. The form waits up
    to 10 seconds for a token and asks for a new one after each failed attempt.
- **Org setup:**
  - Onboarding wizard covering name, business type, country and region, main currency, timezone
    and locale.
  - Onboarding has an account menu (Account & security, Sign out), and a first-time user sees
    "Signed in as …" with a sign-out link, for someone who came in with the wrong Google account.
    No skip: without a company there is nothing to show.
  - Financial year end (any month and day) and a short first year.
  - Company settings, team members, and audit log (append-only).
- **Modules:**
  - Registry, plan entitlements ∩ org toggles, and dependency rules.
  - Features page and sidebar driven by the manifests.
- **Design system:**
  - Hand-written shadcn-style components in `apps/web/src/components/ui`.
  - Light and dark mode, toasts, subtle animations, logical (RTL-ready) properties.
  - Brand logo and favicons.
- **Emails:** React Email templates (verify, reset, invitation) sent with Resend, with a dev
  preview at `/dev/emails`.
- **Landing page:** `apps/landing/`, static with a PHP waitlist endpoint that writes to a Resend
  segment. Replaced by the public site below once its domain moves.

### Phase 1, slice 1: ledger foundations
- **Money maths** (`packages/core/src/money.ts`):
  - Exact BigInt decimal arithmetic on strings, no floats anywhere.
  - Rounds half away from zero.
  - Currency conversion rounds in one step.
- **Account taxonomy** (`packages/core/src/accounting/accounts.ts`):
  - Five types, 31 Wave-compatible subtypes.
  - Debit- or credit-normal balances.
  - System account keys.
- **Standard chart of accounts** (`chart-template.ts`):
  - 31 accounts with 1000–6000 codes.
  - Created automatically for new companies. Existing companies get a one-click "Use the
    standard chart of accounts" button.
- **Journal rules** (`journal.ts`):
  - `prepareJournalEntry()` validates an entry and computes signed amounts and base-currency
    amounts.
  - It is shared by the form (live totals) and the server (authority).
  - Property tests (fast-check) confirm every entry balances in both currencies.
- **Report shaping** (`reports.ts`):
  - Trial balance, profit and loss (with gross profit), and balance sheet.
  - Income and expenses are folded into equity as "Profit for this financial year" and "Profit
    from earlier years".
- **Database** (`packages/db/src/schema/accounting.ts`, migrations `0003_ledger` and
  `0004_ledger_invariants`):
  - Tables `accounts`, `journal_entries` and `journal_lines`, all with RLS.
  - Composite foreign keys keep lines on the same organization's accounts and entries.
  - A deferred constraint trigger requires at least two lines that sum to zero in both currencies.
  - The app role can't UPDATE or DELETE posted entries or lines. The only exception is setting
    `reversed_by_entry_id`, and only once.
- **Ledger writes** (`packages/db/src/ledger.ts`):
  - `createDefaultChart`, `postJournalEntry` (sequential `JE-0001` numbers under an advisory lock),
    `reverseJournalEntry` and `accountBalances` (sums by date range).
  - Reusable by future importers.
- **Screens** (`apps/web/src/app/o/[slug]/accounting/`):
  - Chart of accounts: tabs by type, grouped by subtype, balances, add, edit, archive and restore.
  - Journal entries: list with pagination; new-entry form with live balance check, "Balance with
    last line", and foreign currency with an exchange rate; entry detail; reversal with a date.
  - Reports: profit and loss with period presets from the financial year; balance sheet and trial
    balance as of any date; print.
- **Tests:**
  - Core: 36 at slice 1, 43 after slice 3, 51 after slice 6, 58 after slice 7, 70 after the importer, 76 with contacts and receipts, 78 with reconciliation.
  - Database: 18 at slice 1 (ledger invariants, RLS, helpers), 21 after slice 2, 24 after slice 3, 28 after slice 4, 32 after slice 5, 37 after slice 6, 42 after slice 7, 46 after the importer, 48 with contacts and receipts, 52 with reconciliation.
  - E2E: 7 at slice 1, 8 after slice 3 (transactions flow), 9 after slice 4 (receipts flow), 10 after slice 5 (customers and vendors), 11 after slice 6 (exchange rates), 12 after slice 7 (sales tax), 13 after the searchable dropdowns, 14 after the importer, 15 with reconciliation.

### Phase 1, slice 2: closed periods
- **Closing the books:**
  - `organization_profiles.books_locked_through`, set in Company settings → "Close the books"
    (owners and admins only, audited).
  - Quick picks for the end of the last financial year and the end of last month.
  - "Reopen all periods" asks for a second click.
- **Enforcement:**
  - `postJournalEntry()` refuses dates on or before the lock with `LedgerError` code
    `period_locked`; actions turn it into an inline date error.
  - A database trigger (migration `0006_period_locks`) refuses them too.
  - Reversals must be dated in an open period.
  - A reconciled entry can't be reversed (except by an edit that keeps its statement's fields,
    see "Editing reconciled transactions"): `reverseJournalEntry()` checks first and throws
    `LedgerError` code `reconciled` (with the account and statement date, and what to do), and
    the `guard_reconciled_entry` trigger refuses it too. A marketplace month or settlement whose
    figures changed after it was reconciled can only be posted again once that reconciliation
    (and any after it) is undone; the eBay page says so in its own words.
  - **Matching a payout to a reconciled deposit** (`moveDepositToClearing`, all four
    marketplaces): the deposit can't be replaced, so it stays as it is and one more entry moves
    what it was categorized as to the clearing account (same books, bank line and its tick
    untouched). Unmatching (`restoreDeposit`) reverses that entry. `depositCandidates` skips a
    deposit matched this way (`deposit_original_entry_id` with a `deposit_entry_id`).
- **In the forms:**
  - The entry form and the reversal dialog default to the first open day and warn inline.
  - Entries in a closed period show a "Closed period" badge.
- **Main currency lock:** the currency can't change once a company has journal entries. The UI
  disables it, the server action refuses it, and a database trigger refuses it.
- **Env files:** the database scripts and `next.config.ts` now read the repo-root `.env.local`
  before `.env`.

### Phase 1, slice 3: transactions
- **Screen** (`/accounting/transactions`, the Accounting home):
  - Every current entry that touches a money account: cash and bank, credit card, money in transit
    (`MONEY_ACCOUNT_SUBTYPES` in core).
  - Filters for account, category (`?category=`, any split counts; `categoryId` in
    `listTransactions`), type (money in, money out, transfers), reviewed status and search.
  - Choosing one account shows its balance.
- **Forms:** add income, add expense or transfer.
  - Income and expenses can be split across categories. A negative split goes the other way, for
    example fees taken out of a payout.
  - Foreign-currency accounts ask for an exchange rate.
  - Transfers between different currencies aren't supported yet and point to a journal entry
    instead.
- **Edit and remove:**
  - Editing reverses the original entry on its own date and posts the corrected one
    (`replaceJournalEntry`). Removing reverses it (`voidJournalEntry`).
  - Reversed entries and reversals are hidden from the list but stay in the journal.
  - Transactions in a closed period are read-only.
- **Reviewed tick:** stored in `transaction_reviews` (migration `0007`), apart from the immutable
  ledger. It carries over when a transaction is edited.
- **Code:**
  - Core: `transactionLines()` turns the form into journal lines, `describeTransaction()` turns
    lines back into a transaction.
  - Database: `listTransactions()`, `setTransactionReviewed()`, `replaceJournalEntry()`,
    `voidJournalEntry()` in `packages/db/src/transactions.ts`.

### Phase 1, slice 4: receipts and files
- **Storage** (`apps/web/src/server/storage.ts`):
  - The `s3` driver uses a private bucket. The browser uploads straight to it with a presigned
    PUT, and viewing redirects to a presigned GET (5 minutes).
  - The `local` driver keeps files in `apps/web/.uploads`, for development and CI
    (`STORAGE_DRIVER=local`). Uploads go through `/api/storage/upload` with an HMAC-signed token.
  - The `none` driver applies in production when S3 isn't configured. The UI says so.
  - Setup steps: SETUP.md → "AWS S3".
- **Upload flow:**
  1. `requestUploadAction` checks type and size (PDF and images including HEIC, up to 20 MB),
     creates a `pending` attachment and returns the upload target.
  2. The browser uploads directly, with progress (`apps/web/src/lib/upload.ts`).
  3. `completeUploadAction` checks the stored size and marks the attachment `ready`.
- **Viewing:** `/api/o/[slug]/attachments/[id]` checks membership and row-level security. Add
  `?download=1` to download.
- **Database** (migration `0008`):
  - `attachments` holds file metadata with the `storage_key`.
  - `attachment_links` connects files to records (`entity_type` is `journal_entry` for now; many
    to many).
  - Helpers live in `packages/db/src/attachments.ts`.
  - When a transaction is edited, its files are copied to the replacement entry.
- **Screens:**
  - **Receipts inbox** (`/accounting/receipts`): upload first, then attach each file to a
    transaction found with search, or delete it. Only unlinked files can be deleted.
  - The transaction dialog has a "Receipts and files" section. Files attach immediately on an
    existing transaction, or on save for a new one, and stay editable in closed periods.
  - The journal entry page has the same section.
  - A paperclip and count appear on transaction rows.
- **Mobile:** inputs and selects are 16px on phones, so iOS no longer zooms in on focus.

### Phase 1, slice 5: customers and vendors
- **Database** (migration `0009`):
  - `contacts` table: type `customer`, `vendor` or `both`, name, email, phone, tax number,
    address, notes and an archived flag. Names are unique per type, ignoring case.
  - `journal_entries.contact_id` has a composite foreign key, so an entry can only point at its
    own company's contacts. Reversals carry the contact over.
- **Helpers** (`packages/db/src/contacts.ts`):
  - `listContacts()` returns contacts with received and paid totals: base-currency money-account
    lines on current entries only.
  - `contactTotals()` takes an optional date range. `contactOptions()` feeds the pickers.
  - `listTransactions()` accepts a `contactId` filter.
- **Screens:**
  - `/accounting/contacts`: tabs for Everyone, Customers, Vendors and Archived; search; received
    and paid per contact.
  - `/accounting/contacts/[id]`: details, totals for this financial year and all time, recent
    transactions, a link to the filtered Transactions list, edit and archive.
- **Transaction form:**
  - An optional Customer (money in) or Vendor (money out) field.
  - "+ Add a new customer/vendor…" creates one inline.
  - Rows show "Description · Contact". `?contact=` filters, with a chip to clear it.
- **Journal entry page:** shows "With {contact}".
- **E2E:** the `signIn` helper retries after Better Auth's sign-in rate limit, because the suite
  signs in often.

### Phase 1, slice 6: exchange rates and transfers between currencies
- **Line currencies** (migrations `0010` and `0011`):
  - `journal_lines.currency` is backfilled from the entry, so entries can mix currencies.
  - The balance trigger now requires base amounts to sum to zero always, and amounts to sum to
    zero when every line shares one currency.
  - A new trigger refuses a line whose currency differs from its account's currency.
- **Rates table:** `fx_rates (date, base, quote, rate, source)`.
  - Global, not per company: rates are public data. The app may insert and update, never delete.
  - Bank of Canada rates are stored with base CAD.
- **Core** (`accounting/fx.ts`):
  - `parseBankOfCanada()` reads the Bank of Canada responses.
  - `crossRate()` derives any pair through CAD, using exact fractions rounded once.
  - The AED peg (3.6725 to USD) is handled as `PEGGED_CURRENCIES`.
  - `prepareTransfer()` (`accounting/transactions.ts`) records each side in its own currency.
    The base amount comes from the side already in the main currency, so the bank's real rate is
    what's booked. A rate is asked for only when neither side is the main currency.
  - `describeTransaction()` returns `receivedAmount` and `receivedCurrency` for these transfers.
- **Database helpers** (`packages/db/src/fx.ts`):
  - `upsertFxRates()`.
  - `fxRateOn()` returns the latest rate on or before a date, within a week, so weekends and
    holidays are covered.
  - `missingCadRates()`.
- **Web:**
  - `server/fx.ts` has `syncBankOfCanada()`, using the Valet API with 14 currencies, and
    `suggestRate()`, which fetches the missing week on demand for back-dated entries.
  - `/api/cron/fx-rates` (the daily job) is scheduled Tuesday to Saturday at 00:00 UTC by
    `apps/web/vercel.json`, after the Bank of Canada's weekday rates are out and in the same slot as
    the 4-hourly jobs, so the database wakes once for both. It needs `CRON_SECRET`.
  - The `RateField` component pre-fills the Bank of Canada or fixed rate on transactions and
    journal entries. It follows the date until the person types their own rate.
  - Transfers between currencies ask for "Amount sent" and "Amount received" and show the bank's
    rate.
  - Lists show both sides of a transfer between currencies. Journal pages show mixed entries line
    by line, with totals in the main currency.

### Phase 1, slice 7: sales tax
- **Schema** (migration `0012_sales_tax`):
  - `tax_rates`: name, rate (percent), the liability account that holds the tax, whether tax
    paid can be claimed back, archived. A trigger keeps the percentage, account and claim-back
    setting fixed once any line uses the rate (rename or archive instead).
  - `tax_registrations`: authority, registration number, filing frequency, registered since,
    active.
  - `journal_lines.tax_rate_id` (composite FK, so a line can't use another company's rate).
- **Amounts include tax**, as on a receipt or bank statement. Core `transactionLines(input,
  memo, { rates, decimals })` splits each taxed category into a net line and a tax line on the
  rate's account; both carry `tax_rate_id`. `splitTaxIncluded()` rounds the tax once and never
  loses a cent. Tax collected is always split out; tax paid is split out only for claimable
  rates (otherwise it stays in the cost). `describeTransaction()` merges the tax line back, so
  the form shows the tax-included amount.
- **Packs** (`packages/core/src/accounting/tax.ts`): `ca-gst-hst` (HST 13/14/15%, GST 5%,
  zero-rated, QST, BC PST) with defaults per province, and `ae-vat` (VAT 5%, zero-rated).
  `applyTaxPack()` creates the tax account (subtype `sales_tax`, code 2200 when free) and the
  chosen rates, skipping existing names, and starts a quarterly registration if none exists.
  Packs are starting points: rates are stored per company.
- **Report:** `salesTaxRows()` totals per rate for a date range. A taxed line on the rate's
  account is tax, any other taxed line is the amount it was charged on; credits are sales or
  tax collected, debits purchases or tax paid. Reversals are classified with the sign of the
  entry they undo, so edits and removals net out. `salesTaxSummary()` (core) nets collected
  against claimable.
- **Web:**
  - Accounting → Sales tax (`/accounting/sales-tax`): one-click starter for the company's
    country and province, rates (add, edit, archive), registrations.
  - Transactions: a tax picker per category (shown once rates exist) with a live "Includes $13.00
    HST you collected" hint. "Add category" copies the previous category's tax.
  - Reports → Sales tax (`/accounting/reports/sales-tax`): filing periods follow the active
    registration (months, financial-year quarters or years), defaulting to the last finished
    period. Shows collected, claimable and owing (or refund), per rate.
  - A company that isn't registered sets nothing up and sees no tax picker.

### Phase 1b: importing from other software
One importer for every program: Wave, QuickBooks, Xero, Zoho Books, Sage and "other". Each
reads a CSV of journal lines (one row per line of a transaction). A source only adds export
steps and its column names; adding software is a data change in `IMPORT_SOURCES`, not new code.
- **Core** (`packages/core/src/import/`):
  - `csv.ts`: a forgiving CSV reader (quotes, BOM, `,` `;` tab delimiters). It skips a
    report's title block to find the header row and keeps file line numbers for messages.
  - `values.ts`: dates in any common format, with day/month order detected from the column.
    Amounts with symbols, thousands separators, `(45.00)`, trailing minus and decimal commas.
  - `sources.ts`:
    - `IMPORT_FIELDS` (date, transaction ID, account, code, type, debit/credit or one amount
      column, descriptions, reference, customer/vendor).
    - `IMPORT_SOURCES` (export steps and column names per program).
    - `guessColumns()`.
    - `guessSubtype()`: maps Wave, QuickBooks and Xero account types, then account names, to
      our subtypes.
  - `plan.ts` `planImport()`:
    - Fills down blank dates and IDs (QuickBooks prints them once per entry).
    - Groups rows by transaction ID, or by running total for files without unique IDs.
    - Rejects entries that don't balance or have bad dates, listing them with line numbers.
    - Collects accounts and contacts. Contacts are customers or vendors by column, or by what
      their entries touch.
    - Gives every entry a stable `externalId`: `source:ID`, or a fingerprint of date and lines.
- **Database** (migration `0013_imports`):
  - The `import_batches` table.
  - `import_batch_id` on journal entries, accounts and contacts.
  - Source `import`, with a unique `(organization_id, source_id)` for imported entries, so a
    file imported twice only adds what's new.
  - `undo_import_batch()` (security definer) deletes an import's entries, plus its accounts and
    contacts if nothing else uses them. It refuses when an imported entry was since edited or
    removed, or falls in a closed period. This is the one sanctioned way posted entries are
    deleted.
  - Helpers in `packages/db/src/imports.ts`, posting entries in bulk.
- **Web** (Accounting → Import, owners and admins only):
  - A wizard: source and export steps, file, columns (prefilled, with a live preview), accounts
    (matched to yours by code, name or single-instance subtype, otherwise created by type), and
    a review. The review lists left-out rows, blocks closed periods and warns when the books
    already have entries in those dates.
  - The file is parsed in the browser and posted in chunks of 200, so there's no upload limit or
    timeout. The original file isn't stored.
  - The import list shows each batch, with Undo.
- **Customer and vendor lists** (`import/contacts.ts`):
  - Added on the review step. Columns are recognised by name (Wave's `customer_name`,
    `province/state`… and common ones elsewhere).
  - Emails, phones, a combined address and notes (contact person, website, currency) fill in the
    contacts. Existing contacts only get details they're missing.
  - `account_number` (vendors' bank accounts in Wave) is deliberately never read.
- **Receipt files** (`import/receipts.ts`, Import page):
  - Files named `YYYY-MM-DD-Merchant_Name.ext` (Wave's export) are matched to the transaction
    within 3 days that shares the most words with the name. Ties and no-matches go to the
    Receipts inbox, so nothing is attached to the wrong transaction.
  - Re-running skips files already uploaded under the same name.
  - Uploads go straight to storage, three at a time.
- **Limits:**
  - Amounts are taken as the main currency: Wave exports in the business currency, and
    foreign-currency accounts come in converted.
  - Wave's `bill_items.csv` isn't read. Bills already reach the books through the transactions
    file; it matters once Bookalyze has bills.

### Phase 1: reconciliation
- **Schema** (migration `0014_reconciliation`):
  - `reconciliations` (account, statement date and ending balance, `in_progress`/`completed`;
    one in progress per account).
  - `reconciliation_lines` (journal lines ticked, each clearable once). It references
    `journal_lines` by `(organization_id, id)`.
  - Triggers: a completed reconciliation's ticks can't be added or removed, and its transactions
    can't be removed (hint `reconciled`) until it's undone. `undo_import_batch()` also refuses
    imports with reconciled entries. Editing one is allowed where the statement doesn't care (see
    "Editing reconciled transactions" below).
- **Core** (`accounting/reconcile.ts`): `naturalAmount()` reads balances as statements do (a
  bank's money in, a card's amount owed). `reconciliationTotals()` works out the opening,
  cleared and difference.
- **Database helpers** (`packages/db/src/reconciliation.ts`):
  - Start, tick and untick, edit the statement (unticks lines after a new earlier date),
    complete (difference must be zero), cancel, and undo (latest only, while none is in progress).
  - `reconciliationState()` lists the lines up to the statement date not cleared earlier.
    Reversed transactions drop out.
- **Web:**
  - Accounting → Reconcile lists bank, card and cash accounts with "reconciled through" dates.
  - Each account's page has the start form, the reconcile screen and its history.
  - The reconcile screen has ticks, tick all shown, filter and search, and a sticky bar with
    statement, cleared and difference. Finish is enabled at zero.
  - A Balance column shows the balance after each line, in date order, starting from what
    earlier reconciliations cleared (under the amount on phones). When every line is on the
    statement it follows the statement's own balance, so a gap shows where they part ways.
- **Transactions list:** the review tick is at the end of the row. A receipt icon shows whether
  files are attached (faint when none), and a lock marks reconciled transactions (tooltip: the
  statement date).
- **Editing reconciled transactions** (migration `0097_reconciled_edits`, 2026-10-29): the
  category (a split's parts too, same total), description, customer or vendor and receipts can
  change; the kind, date, bank account and amount can't, and neither can removing it.
  `replaceJournalEntry()` reverses with `keepReconciled` and `moveReconciliationTicks()` moves
  each tick to the corrected entry's line with the same account, amount and currency, dated in the
  same statement period; otherwise `LedgerError` `reconciled` says what can change. The database
  backs it: `journal_entries_reconciled_commit_guard` (a deferred constraint trigger; the old BEFORE guard now passes everything) (a reversed
  entry may not keep ticks in a completed reconciliation, checked at commit) and
  `reconciliation_lines_move_guard` lets a completed tick move only onto the same money. Ticks in
  a reconciliation still in progress follow an edit too. Rules can now categorize reconciled
  transactions. The dialog and the list lock only the statement's fields.

### Customers & vendors: totals and setting them in bulk (2026-10-29)
- **Payments on purchase orders count for whoever they paid** (`entryContactSql` in
  `contacts.ts`): a transaction's own customer or vendor, or, when it has none, the contact on a
  purchase-order payment linked to it. Customers & vendors' totals, the Transactions list and its
  contact filter all use it, so supplier payments that arrived from the bank without a vendor
  still show under the supplier. Linking a payment to an order in the books (moved to Supplier
  deposits) also saves the supplier on the transaction if it names no one. The vendor stays
  optional everywhere.
- **Set a customer or vendor on many at once:** the Transactions selection bar has "Vendor" (or
  "Customer" when every pick is money in): `setContactAction` reposts each with the contact
  (`setEntryContact()`), reconciled ones included; transfers and closed periods are left alone and
  counted.
- **Open the transaction from elsewhere:** `/accounting/transactions?entry=<id>` shows just that
  transaction with its dialog open (a chip clears it; saving follows the corrected entry). A
  journal entry through a bank, card or cash account has "Open transaction", and each payment on
  a purchase order links to its transaction beside its journal entry.

### Phase 2, slice 1: Wise connection
- **Credential vault** (`packages/db/src/vault.ts`): AES-256-GCM with `APP_ENCRYPTION_KEY`
  (32 bytes, base64). Each secret is bound to its organization and connection (associated data),
  so a value copied to another row won't decrypt. Format `v1.<iv>.<tag>.<ciphertext>`.
- **Schema** (migration `0016_banking_connections`):
  - `connections` (provider `wise`, sealed `secret`, `settings` such as the Wise profile and fee
    account, last sync and last error) and `bank_feeds` (one per Wise balance → one `cash_bank`
    account, `sync_from`, `synced_through`). Both under RLS.
  - Unique `(organization_id, source_id)` where `source = 'bank_import'` and the entry is still
    in the books (migration `0038_reimport_removed_bank`): a bank line is posted once while it
    stands. Removing it frees the id, so the next sync or statement upload brings it back. An
    edit or a merge moves the bank line's link to the entry that stands for it, so that one is not posted again.
  - `syncable_connections()` (SECURITY DEFINER) gives the daily job organization and connection
    IDs only; each sync then runs inside `withOrg()`.
- **Core** (`banking/`): `parseWiseProfiles/Balances/Statement` (JSON numbers become exact
  decimals at the currency's precision; dates in the company's time zone), `BankTransaction`,
  `bankTransactionInput()` (bank line → Uncategorized income/expense, fee as its own split),
  `pairConversions()`.
- **Bank lines** (migration `0017_bank_lines`): every transaction a bank sends is stored once in
  `bank_lines`, unique on `(organization_id, external_id)` (Wise: `wise:<balance>:<reference>`; a
  statement upload will hash its rows the same way). Syncing again, overlapping windows or
  uploading the same file twice can't add it twice. Wise gives a card refund the same reference
  as the charge; a line whose ID is already used by one going the other way gets `:credit` or
  `:debit` added (`separateReversals()`, 2026-10-26), so refunds aren't dropped as duplicates.
  Status `posted` (`journal_entry_id`) or
  `pending` (`reason`, e.g. no rate yet; retried every sync). A posted line whose transaction was
  removed stays removed on a sync; only uploading the statement again posts it again
  (`importBankLines(…, { restoreRemoved: true })`, decided 2026-10-08). If that second post can't be made (an
  archived account, a currency the account no longer holds), the line goes back to pending and
  drops the link to the removed entry, so the sync doesn't fail the page. Editing a bank transaction
  (`replaceJournalEntry`) or merging it moves the link to the entry that stands for it now
  (`carryEntryLinks`), and an edited one keeps source `bank_import`.
- **DB** (`banking.ts`): connections and feeds, and `importBankLines()`: stores the lines, then
  posts each new or pending one, and each one whose transaction was removed (each in a savepoint). A conversion between two connected
  balances is one cross-currency transfer (source id `conversion:<ref>`); foreign lines use the
  Bank of Canada rate of the day.
- **Possible duplicates, the Wave way** (`duplicates.ts`, table `duplicate_suggestions`):
  everything the bank sends is posted; one that looks like a transaction already in the books is
  flagged (`open`). "Looks like": a line on the same account for the same signed amount within
  `DUPLICATE_WINDOW_DAYS` (5) days, still current, not itself flagged as a copy, and not sent
  separately by the same bank feed (the bank's own IDs already tell two same-day coffees apart).
  A conversion also needs the received amount on the other account. Nobody merges automatically:
  - `acceptDuplicate()` keeps the transaction that was in the books first and reverses the copy
    on its own date; bank link and receipts move to the one kept (`mergeEntries`).
  - `dismissDuplicate()` keeps both; the pair is never flagged again (unique per pair).
  - `mergeSelected()` merges two picked by hand when `mergeProblem()` (core) allows it: same
    amount and direction, same bank account, same category (for splits, the same categories).
    The older one (lower entry number) stays.
- **Web:** Banking → Bank accounts. "Connect Wise" (owners and admins): paste a read-only token,
  pick the profile, map each balance to a new or existing bank account, choose the start date
  and the fee account; it syncs straight away. "Sync now" for anyone; "Disconnect" deletes the
  token and keeps the transactions. The daily cron (`/api/cron/fx-rates`) fetches rates, then
  syncs every connection. `WISE_API_URL` points tests at `e2e/wise-mock.mjs`. The sync toast
  and a notice on Bank accounts say how many possible duplicates wait.
- **"Sync banks" on Transactions:** in the header when Wise sync is in the plan (Books Pro), a
  bank is connected and the books aren't read-only. `syncAllBanksAction` syncs each connection
  from `syncableConnections` (db) in turn through `syncCompanyConnections`, oldest sync first; one
  bank failing doesn't stop the others, and the toast (`syncAllMessage`) adds them up and names
  any that failed. Hover shows when the least recently synced bank last synced.
- **Transactions screen:** flagged rows are highlighted with "Possible duplicate of JE-…"; it opens
  both side by side with "Merge" and "Not a duplicate". A banner counts them and the Status filter
  has "Possible duplicates" (`?status=duplicates`). Each row has a tick box: with two ticked, a
  bar offers "Merge" (or says what doesn't match) and a confirmation shows which one stays.
  `Checkbox` is now a shared component (`components/ui/checkbox.tsx`).
- **Not yet:** Wise asks for strong customer authentication (a signed request) for profiles
  outside the US, Canada, Australia, New Zealand, Singapore and Malaysia, e.g. the UAE company.
  The sync shows a plain message for now; signing with an uploaded key comes next.


### Phase 2, slice 2: bank statement upload (any bank)
- **Core** (`banking/statement.ts`): `guessStatementColumns()` (date, description and a second
  description, one amount column or separate money out / money in columns, reference, account
  number; a column named after the account's currency wins for the amount), `readStatement()`
  (rows without a date and amount are skipped quietly, unreadable ones reported) and remembered
  settings by column name (`statementSettings`, `mappingFromSettings`).
  - External ID: `csv:<accountId>:<date>:<amount>:<hash of description>:<n>`, where `n` counts
    identical rows in the same file. The same file, or an overlapping one, adds nothing twice;
    two identical coffees on one day are both kept. Keyed by account, not feed, so removing and
    re-adding uploads doesn't duplicate either.
  - Files with several accounts (one account-number column): the user picks one; only a
    fingerprint (FNV-1a) and the last 4 digits are stored, never the number.
- **Schema** (migration `0018_statement_uploads`): connection provider `csv`, one connection and
  one feed per money account (`statementFeedFor`), settings under `settings.statement`. No secret,
  so `syncable_connections()` skips it.
- **Web:** Bank accounts → "Upload a statement" (any member). Choose the account and the file;
  the first time, match the columns (with a 5-row preview and the date range); later uploads
  reuse them ("Change columns" to adjust). Rows go to `uploadStatementAction` in parts of 500,
  through `importBankLines`, so they get the same duplicate check and possible-duplicate flags as
  Wise. Foreign-currency accounts fetch missing Bank of Canada rates first (`ensureRates`).
  Each upload account shows as a card with "Upload statement" and "Remove".
- **Transactions screen:** a select-all tick box (header, or a row above the list on phones)
  ticks every transaction on the page; the selection bar now offers "Remove" for any number
  (`removeTransactionsAction`: each reversed on its own date, closed-period or reconciled ones
  left alone and reported) besides "Merge" for two. "Show 25 / 50 / 100 per page" (`?per=`,
  default 50) sits beside the page count. One transaction is still removed from its edit dialog.
- `Field` now lets its control shrink (`grid-cols-[minmax(0,1fr)]`), so long dropdown labels
  truncate instead of widening dialogs on phones. Chart of accounts: an account's currency can
  change even after it has transactions (see "Changing an account's currency" in §4).


### Phase 2, slice 3: rules
- **Core** (`banking/rules.ts`): `ruleMatches()` / `firstMatchingRule()`: description contains
  the words (case and spacing ignored), money in / out / either, optional amount range
  (inclusive, on the size of the amount), optional bank or card account. First active rule in
  order wins.
- **Schema** (migration `0020_bank_rules`): `bank_rules` (match text, direction, amounts,
  account, category, contact, `position`, `is_active`) and `rule_applications` (which rule
  categorized which journal entry; editing posts a new entry, so the mark drops off). Both RLS.
- **DB** (`rules.ts`): list (with how many current transactions each categorized), create,
  update, delete, move up/down, `countRuleMatches()` and `applyRuleToExisting()`: current
  transactions still on Uncategorized income/expense with one money account are reposted with the
  rule's category (via `replaceJournalEntry`, so review tick, receipts and bank link stay);
  closed-period or reconciled ones are skipped and counted.
- **Import:** `postBankLines()` puts a matching bank line straight into the rule's category (fee
  split unchanged; fee lines never) and sets the rule's contact; `ImportResult.categorized`
  counts them and the sync/upload toast says so.
- **Web:** Banking → Rules. Plain-language form ("When the description contains", "Money", "On",
  "Amount from / up to", "Put it in", "Customer or vendor") with a live count of matching
  uncategorized transactions and "Save and categorize N". Each rule: apply to uncategorized,
  change, delete, reorder. Transactions shows a wand on rule-categorized rows, and "Make a rule"
  in a transaction's dialog opens the form filled in (`?text=&category=`). Rule-categorized
  transactions stay unreviewed.
- **Import fixes in the same PR:**
  - Accounts step: each account can show up to 5 of its transactions from the file (date,
    description, Dr/Cr amount, what's on the other side); ones that still need a choice open with
    them showing.
  - Re-importing brings back transactions that were removed (migration `0021_reimport_removed`:
    the unique import ID now ignores reversed entries). An edited imported transaction keeps its
    ID on the replacement (`replaceJournalEntry`), so it's still skipped; edits made before this
    are recognised by their reversal and replacement being posted together (same moment, next
    entry number).
  - Wave's "Unknown Account" (an asset) now defaults to "Other current asset" instead of needing
    a choice (it had been sent to Uncategorized income, which turned its transactions into
    income/expense entries with no bank side).
- **Chart of accounts:** accounts held in another currency show their balance in that currency
  (sum of line amounts as recorded), with the main-currency value underneath.


### Simpler like Wave: no-account transactions and deleting journal entries

- **"Account not chosen" on Transactions:** an entry with no bank, card or cash line but an
  Uncategorized income/expense line (e.g. Wave's "Unknown Account" mapped to Uncategorized) now
  shows on Transactions, highlighted, with "Choose account" where the account goes. A banner counts
  them ("Show only these" = status filter `no_account`). Opening one leaves "Paid from" empty with
  a hint; saving replaces it with an ordinary transaction (`replaceJournalEntry`).
  - Core: `describeTransaction(lines, isMoney, isPlaceholder?)` reads the Uncategorized lines as
    the money side (`needsAccount: true`, `moneyAccountIds: []`); if every line is Uncategorized,
    credits are the money out. `PLACEHOLDER_ACCOUNT_SUBTYPES` = uncategorized income/expense
    (by subtype, so imported accounts mapped there count too).
  - DB: `listTransactions` includes them (`needsAccount` filter, kind filter by the stand-in's
    sign); `countNeedsAccount()`.
  - Pure journal entries (no money account, nothing Uncategorized) still only appear in Journal
    entries.
- **Delete on a journal entry:** a plain Delete button (reverses on the entry's own date, same
  guards as removing a transaction: closed period, reconciled, already changed). "Reverse" on a
  chosen date stays, as a quieter button, for accountants.

- **Receipts inbox: select and delete several:** a tick box on each receipt and "Select all
  (n)" above the grid; a bar at the bottom deletes the ticked ones after a confirm
  (`deleteAttachmentsAction`, 200 per request; the inbox sends bigger selections in batches; files
   attached to a transaction are skipped and counted).

- **Transaction notes** (`transaction_notes`, migration 0101): a "Notes" box under the
  transaction dialog's fields for the longer story (what it was for, who it was for, what the
  receipt doesn't say), up to 5,000 characters; the one-line Description stays the bank's text.
  Notes sit beside the entry, not on it: `setTransactionNotes()` (db) writes them without
  reposting, so a notes-only save (`setNotesAction`) keeps the entry's ID and works on reconciled
  transactions and in closed periods (the read-only dialog shows **Save notes**). Any edit that
  replaces the entry carries them over (`replaceJournalEntry`), like the review tick. The list
  shows a note icon (hover for the text) and search matches notes. API/MCP: `notes` on
  `create_transaction`, `update_transaction` (alone it doesn't repost; "" removes) and in every
  transaction returned.

### Simpler like Wave: edit on the list, add categories anywhere

- **Edit straight from the Transactions list** (wide screens, `lg` and up): date, description and
  amount turn into a field when clicked (Enter or leaving the field saves, Escape cancels);
  account and category are dropdowns. Each change saves the row exactly as the dialog would
  (`rowInput()` in `transactions/row-input.ts` builds the full `saveTransactionAction` input), so
  it's a normal edit: a corrected entry replaces the old one, review tick and receipts carry over.
  The row shows the change at once and dims while saving; a failure puts it back with a toast.
  - Amount changes in place only for one-category rows and same-currency transfers; splits open
    the dialog. Picking an account in another currency opens the dialog to ask for a rate.
  - Rows still needing an account only allow choosing the account in place. Reconciled rows and
    rows in a closed period show plain values that open the read-only dialog.
  - Phones and tablets: the row is a compact summary and a tap anywhere opens the dialog (one
    set of cells, placed by the grid; a capture-phase click handler sends narrow-screen taps to
    the dialog). The table layout starts at `lg` (was `md`).
- **Row menu** (… at the end): Edit details (View details when read-only), **Copy as a new
  transaction**, Journal entry JE-…, Make a rule, Remove (asks first, `deleteTransactionAction`).
- **Copy as a new transaction** (for entries that repeat): opens Add a transaction titled "Copy of
  a transaction", filled in from the row (kind, account or from/to, description, customer or
  vendor, every split with its category, amount, description and tax) and dated today. Nothing is
  saved until **Add transaction**. Not copied: the receipts, the review tick, and the exchange
  rate (it's for the new date, so the rate field asks again). Works on reconciled rows and closed
  periods too, since the copy is new. The dialog's state is `{ mode: "copy", row }`; the form
  fills from `source` (edit or copy) while `row` stays the one being edited.
- **"Add a new category" in every category dropdown** (`components/accounting/category-picker.tsx`):
  the transaction dialog, the list rows and the rule form. Typing a name that doesn't exist offers
  "Add “…” as a new category", which opens a small form on top (type, what it's for, name, optional
  code; `saveAccountAction`). The new category is picked and appears in every dropdown on the page
  (`useCategoryList`) and, after the save, everywhere else.
- **Refunds, like Wave:** for money in (transactions and rules), the expense categories are listed
  under "Return on an expense recorded in Bookalyze" (searchable as "refund" or "return").
  Picking one books the money against that expense, lowering it; no separate account.
- E2E: `openTransaction()` helper opens a row through its menu (clicking a value now edits it);
  new test for adding a category on the spot, editing on the list and removing from the menu.


### Phase 2, slice 4: transfer matching

- **Suggested pairs:** money out of one bank/card/cash account and money into another, within
  `TRANSFER_WINDOW_DAYS` (5), both uncategorized (one money line, every other line on an
  Uncategorized account). Same currency: exact amount. Different currencies: main-currency values
  within 3% (`TRANSFER_FX_TOLERANCE_BP`). Each transaction pairs once, exact and closest first
  (`pairTransfers`, core `accounting/transfer-match.ts`). Found on the fly on page load
  (`suggestTransfers`, db `transfers.ts`, newest 3,000 candidates); nothing stored until someone
  decides.
- **Transactions screen:** a banner ("n possible transfers", "Show only these" = status
  `transfers`), a strip on each side ("Possible transfer to/from X") opening a review dialog:
  Match as transfer, or Not a transfer. Ticking two shows **Match** instead of Merge when
  `transferMatchProblem` allows (one out, one in, different accounts, same amount in one currency).
- **Matching** (`matchTransfer`): reverses both on their own dates and posts one transfer on the
  date the money left (`prepareTransfer`; between currencies each side keeps its amount, the main
  value from the side already in it or the sending side's recorded rate). Bank links, open
  duplicate flags and receipts move to the transfer. `transfer_matches` (migration
  `0022_transfer_matches`) records it: `matched` (with `transfer_entry_id`), `dismissed`, or
  `unmatched`; turned-down pairs aren't suggested again (ids follow edits in `carryEntryLinks`).
- **Unmatch** (button in the transaction dialog): reverses the transfer, reposts both originals
  as they were (same source and import ID, receipts copied back), bank lines go back by sign.
- **Editing a matched transfer** into income or an expense: `replaceJournalEntry` calls
  `followTransferEdit`, which reposts the side the new entry no longer touches (with its bank
  line), so nothing the bank sent goes missing. Removing a matched transfer removes both.
- **Reposting a bank side** (unmatch, or an edit that gives a side back) leaves its bank
  `source_id` on the reversed original: `journal_entries_org_bank_source_key` covers reversed
  entries too, so copying it failed with a duplicate-key error. The bank line links the copy.


### Phase 2, slice 5: rule suggestions

- A payee categorized the same way by hand at least 3 times in the last year (80%+ to one
  category, same direction) is suggested as a rule, unless a rule already covers it or someone
  turned it down. Payee = up to three words in a row from the bank text, minus reference numbers
  and filler ("POS PURCHASE BELL CANADA 0423" → "bell canada"), so it's always found as-is by
  `ruleMatches`. Core `banking/rule-suggestions.ts` (`payeeKey`, `suggestRules`); db
  `suggestedRules` (learns from entries with one money line and one non-Uncategorized category,
  not categorized by a rule; counts what's waiting uncategorized) and `dismissRuleSuggestion`
  (`rule_suggestion_dismissals`, migration `0023_rule_suggestions`).
- Rules page: "Suggested for you" cards ("Make this rule" opens the rule form filled in; X turns
  it down). Transactions shows a "n rules suggested" banner linking there.


### Phase 2, slice 6: Entity & compliance

- **Company → Profile** (`/company`): company details (legal name, trade name, type and year end
  come from the org profile and are changed in Company settings; jurisdiction, incorporation
  date and registered address are edited here, owners and admins only), registration numbers
  (`entity_identifiers`; kinds per country in core `IDENTIFIER_KINDS`, licenses can expire) and
  people (`entity_people`: roles, title, ownership %, start and end dates).
- **Company → Documents** (`/company/documents`): the vault. Files upload like receipts, then
  `entity_documents` holds the name, kind and expiry; the attachment is linked as
  `entity_document`, so it never appears in the receipts inbox. Deleting removes the file.
- **Company → Compliance calendar** (`/company/calendar`): worked out each time by
  `complianceCalendar` (core `entity/compliance.ts`), never stored:
  - Canadian corporations: T2 balance (2 months after year end; hint mentions CCPC's 3), T2
    return (6 months), annual return 60 days after the incorporation anniversary for CA-FED
    (Corporations Canada) and CA-ON (Ontario Business Registry).
  - UAE: corporate tax return 9 months after year end once a corporate tax TRN is added.
  - Sales tax registrations: one return per period (monthly/quarterly by fiscal quarter: 1 month
    after; annual: 3 months after year end; UAE VAT: 28 days after).
  - Licenses and documents with an expiry date; items added by hand (`compliance_items`, once or
    monthly/quarterly/yearly).
  Ticks are stored per occurrence (`compliance_completions`, item key + due date). Overdue items
  (last 90 days) show on top.
- **Reminders:** the daily cron (`/api/cron/fx-rates`) ends with `sendComplianceReminders`
  (`server/compliance.ts`): per company with the module on, one digest email
  (`emails/compliance-reminder.tsx`) to owners and admins for items due in 30, 7, 1 or 0 days,
  each lead time once (`compliance_reminders`); a missed run sends the latest one.
- **Home:** a "Coming up" card (next 60 days, overdue first) and the getting-started steps now
  link to the Wave import and bank accounts. Owners and admins can hide "Get started with
  Bookalyze" from the card or from Company settings (`getting_started_hidden` on the company
  profile, migration `0040_getting_started_hidden`); it stays hidden until someone shows it again.
- Migration `0024_entity_compliance` (also allows `entity_document` in `attachment_links`).


### Phase 3, slice 1: connect Amazon Seller Central

- **Commerce module is live** (Features → Commerce). Sidebar: Commerce → Orders, Channels
  (`/commerce/channels`).
- **Bring your own app:** an admin enters the region (North America / Europe, Middle East and
  India / Far East), the app's LWA client ID and secret, and the seller's refresh token. They're
  checked with Amazon (LWA token exchange, then `GET /sellers/v1/marketplaceParticipations`),
  then sealed as one JSON value in `connections.secret` (`provider = 'amazon_sp'`,
  `settings.region`, `settings.storeName`). Every call sends Amazon's required `user-agent`
  (`Bookalyze/1.0 (Language=TypeScript; Platform=Node.js)`) and `x-amz-date`. Amazon refuses the
  other regions' endpoints with a 403 that names no role, so a token is tried on the chosen
  region and then the others, and connected where it is accepted. A 403 on
  `sellingpartnerapi-eu.amazon.com` is expected for an Amazon.ae seller's own region when the
  app lacks Selling Partner Insights, or when the app lists a role the developer profile does
  not have (Tax Invoicing is the usual one): the refusal keeps Amazon's own words. One
  connection per region: connecting again replaces its credentials. No AWS signing is needed
  (SP-API dropped SigV4).
- **The roles, listed where you connect** (Add a channel → Amazon, `AmazonSteps`): Inventory and
  Order Tracking, Finance and Accounting, Buyer Solicitation, Buyer Communication, Amazon
  Fulfillment, Product Listing, Pricing, Selling Partner Insights, and Tax Invoicing only if the
  developer profile has it, each with what it's for, and a link to the site's
  `/guides/connect-amazon` (the same table). Keep the two in step.
- **Channels** (`sales_channels`, migration `0025_sales_channels`): one per marketplace the account
  is registered in; new ones start switched on where the seller participates. Switching a channel
  off means nothing is synced from it. Disconnecting deletes the credentials and switches channels
  off; their orders stay in the database but are hidden (Orders list, totals, order page) until
  that same seller account is connected again.
- **Same or different seller account:** SP-API gives no seller ID to self-authorized apps, so on
  connect we ask Amazon for the latest order of each of the region's connections
  (`amazonConnectionsForRegion`, web `ownsOrder`: Amazon only answers a seller's own orders). A
  match reuses that connection (its channels and orders come back); otherwise a connection with no
  orders is reused, or a new one is created. Any other connected account in the region is
  disconnected, so there is still one connected account per region. A connection with
  settlements but no orders can't be told apart this way.
- Code: core `commerce/amazon.ts` (regions, marketplace IDs, parser); web `server/amazon.ts`
  (LWA + SP-API calls with plain-language errors, access tokens cached in memory),
  `server/commerce.ts` (context, sealing), `app/o/[slug]/commerce/`.
- Amazon connections are left out of Banking (`listConnections`), and the daily bank sync only
  covers Wise (`syncable_connections()` replaced in 0025).
- Tests: `AMAZON_LWA_URL` / `AMAZON_SPAPI_URL` point at `e2e/amazon-mock.mjs` in e2e. Leave them
  unset in production.


### Bank balances beside the books (Banking → Bank accounts)

- Each synced or uploaded account shows **what the bank says** (Wise's balance, refreshed on every
  sync via `wiseBalances`; or the closing balance of the last uploaded statement that has a
  balance column) and **its balance in Bookalyze**, in the account's own currency. Compared on
  the bank's day: "Matches", or "The bank has X more/less" (reconcile to find it). An account
  with lines still in another currency says how many instead.
- Accounts no bank feeds are listed under "Other accounts" with their Bookalyze balance.
- Statement upload: new optional **Balance column** (guessed from "Balance", "Running balance"…).
  `readStatement` returns `closingBalance`: the latest day's last row in time, whichever way the
  file runs; a card statement's balance is negated like its amounts (debt is negative).
- `bank_feeds.bank_balance` / `bank_balance_on` (migration `0027_bank_balances`), written by
  `recordFeedBalance` (an older figure never replaces a newer one). Balances:
  `moneyAccountBalances` (db `banking.ts`).

### Phase 3, slice 2: Amazon orders

- **Home glance** (the company home page, when Commerce is on): orders, units and sales for the
  last 7, 30 or 90 days, one chart each. Pointing at a day shows that day's figure. Sales stay in each order currency and are not added
  together. Canceled orders are left out; a pending order counts even when it has no price yet.
  The figures come from orders already brought in (`orderGlance`).
- **Orders screen** (`/commerce/orders`, sidebar Commerce → Orders; `/commerce` opens it): tabs
  All / Open / Shipped / Cancelled, marketplace (when more than one), placed-from/to dates and a
  search over order number, SKU, ASIN and product title. A sales card per currency (cancelled
  left out), 50 orders per page. The Order date column shows how long ago the order was placed,
  the calendar day (`2026-10-06`) and the clock with the time zone (`11:46 a.m. PDT`), in the
  company's time zone. Order page (`/commerce/orders/[id]`): purchase date (`Tue, Oct 6, 2026,
  11:46 a.m. PDT`), items with SKU and ASIN, items / shipping / tax / discounts / total, ship-to
  region, who ships it, Prime / Business / Replacement, and "Open in Seller Central"
  (`sellercentral.<marketplace domain>`).
- **Orders don't post to the books.** Settlements will (one summarized entry per settlement,
  PLAN §3.4); orders are for operations and analytics. **No buyer PII on the order:** only
  ship-to country and region are kept (sales tax needs them). A customer invoice may ask Amazon
  for that order's name and tax number (see below); email and street address are never requested.
- **First time:** an admin picks "Bring in orders placed from" (defaults to the start of the
  financial year, at most two years back) for every switched-on marketplace
  (`startOrdersAction` → `startOrderSync`). An earlier date later re-reads from there.
  Marketplaces switched on afterwards get a "Bring theirs in too" prompt.
- **Sync** (`server/amazon-orders.ts`, `syncChannelOrders`), per channel within a time budget:
  1. Orders changed since the last sync less an hour (`orderSyncWindow`, core
     `commerce/orders.ts`; `LastUpdatedBefore` is now − 3 min as Amazon requires),
     `GET /orders/v0/orders` 100 per page. The page token and window end are kept on the
     channel (`orders_next_token`, `orders_window_end`), so a big first sync carries on across
     runs; an expired token restarts the window. A channel synced in the last 10 minutes isn't
     asked again.
  2. Items (`GET /orders/v0/orders/{id}/orderItems`) for orders without them, except Pending /
     PendingAvailability (not priced yet). A newer copy of an order with another status or
     total clears `items_synced_at`, so items are fetched again. An older copy never overwrites
     a newer one (`upsertOrders`, `setWhere` on `last_updated_at`).
  - Amazon's 429 is `AmazonError` code `throttled`: the sync waits (5 s orders, 2.1 s items)
    while the budget lasts, then stops with `more: true`.
- **Runs:** "Bring in new orders" (`syncOrdersAction`, any member, 20 s per call; the button
  calls again while `more`, up to 30 rounds, refreshing the list) and the order job
  `/api/cron/orders`, every 4 hours (00, 04, 08… UTC, with the other jobs, so the database wakes
  six times a day and sleeps in between; it was every 5 minutes, then every half hour) (`syncAllOrders`, 220 s; passes of at most 60 s per channel, then leftover time to channels still with more;
  over `syncable_sales_channels()`; route `maxDuration = 300`). Amazon allows about one order's
  items every 2 s, so a first sync of thousands of orders takes a few hours, on its own. Orders
  aren't listed again within 10 minutes of the last listing (`FRESH_MS`); items carry on.
- **Schema** (migration `0026_amazon_orders`): `orders` (unique per channel + order number;
  Amazon's own status text, mapped to words by `orderStatusLabel`), `order_items` (prices for
  the whole quantity), four `orders_*` columns on `sales_channels`, and the security-definer
  `syncable_sales_channels()` for the order job.
- Reconnecting a disconnected Amazon account puts the marketplaces back as Amazon reports them
  (disconnect had switched them all off). Orders of disconnected connections aren't listed
  (`connectedOrder` in db `commerce.ts`).
- Tests: core `amazon-orders.test.ts`, db `commerce.test.ts`, e2e "bring in Amazon orders" (the
  mock answers four orders in two pages, with items).
- **Sales cards per marketplace:** one card per marketplace (and currency). With more than one
  marketplace, a card filters the list to it (`?channel=`); clicking the active card clears it.
  The filter form is keyed by the filters in the URL, so its fields (the marketplace `Combobox`,
  which applies on choice, dates, search) always show what's applied. "Clear filters" keeps the
  status tab.
- **Marketplace filter (2026-12-10):** lists the switched-on channels plus every channel with
  orders on show (`orderFilterChannels` in db `commerce.ts`), so Noon, whose orders come in by
  upload or its own connection, is there beside Amazon. It shows once there are two or more.

### Customer invoices (on the order)

- **A PDF for the buyer**, not a ledger invoice. Orders still don't post to the books. Owners and
  admins use **Create invoice** on the order page. The first save assigns `INV-0001` (per
  company, under an advisory lock). **Correct details** replaces the PDF and keeps the number.
  `order_invoices` (migration `0039_order_invoices`) stores the snapshot and the file. One
  invoice per order. Download: `/api/o/[slug]/invoices/[id]`.
- **Arabic and English in one PDF** (`server/pdf-text.ts`): Latin text uses the standard
  Helvetica; Arabic uses Noto Sans Arabic (regular and bold, `server/fonts/`, SIL OFL), embedded
  as a subset so the letters join. Each line is put in reading order with the Unicode bidi
  algorithm (`bidi-js`), so Arabic names, addresses and titles inside English lines read
  correctly; characters neither font has are left out. Noto Sans (Latin) was tried and dropped:
  pdf-lib's subsetting loses its glyphs. `next.config.ts` traces the font files into the server
  functions.
- **What's on it:** legal name, trade name, registered address, trade license, and the sales-tax
  number when the company has an active registration. Lines, shipping, discounts and the order
  total come from the order. "Tax invoice" only when the company is registered; otherwise
  "Invoice" and "Not registered for VAT" (or GST/HST). Tax Amazon reported for an unregistered
  seller is labelled "Tax reported by Amazon". A refund is noted. The PDF says Amazon already
  collected the payment.
- **Buyer details:** opening the dialog, when no invoice exists yet, requests a restricted-data
  token for `GET /orders/v0/orders/{id}` with `dataElements: ["buyerInfo"]` and reads the name,
  company and tax number (`parseBuyerInfo`). Email is dropped and never stored. Street address
  is typed, not requested. A 403 explains the **Tax Invoicing** role (Seller Central → Develop
  Apps, then a new refresh token in Commerce → Channels). The form still saves without Amazon.
  The order row stays free of buyer fields.
- **Send to Amazon** (owners and admins, Amazon orders): checks `getMessagingActionsForOrder`
  lists the invoice message (core `messagingAllowsInvoice`), uploads the saved PDF through the
  Uploads API (`uploadDestinations/messaging/v1/orders/{id}/messages/invoice`, Content-MD5),
  then `POST /messaging/v1/orders/{id}/messages/invoice` with it attached (server `amazon.ts`
  `canSendInvoice` / `sendInvoice`, Buyer Communication role). `documents.sent_at` (`order_invoices.sent_at` /
  `sent_by` before PR 8) record it, the order's invoice request closes, and it's audited
  (`order_invoice.sent`). Downloading for Seller Central stays available.
- **By order number (API/MCP):** `loadInvoiceDraftAction`, `saveOrderInvoiceAction` and
  `sendInvoiceToAmazonAction` take the order's id or its marketplace order number
  (`402-1234567-1234567`), resolved in the company with db `findOrderIdsByExternalId`, so an AI
  agent can invoice an order with `call_app_action` from the number alone.
  Marketing: guide `/guides/ai-invoice-in-one-prompt`, linked from the AI assistants and Amazon
  invoices feature pages and the buyer-invoices guide.
- **Invoice requests** (`invoice_requests`, migration `0076_invoice_requests`): Amazon has no API
  for buyer messages, so each company gets a forwarding address
  `invoices-<token>@INBOUND_EMAIL_DOMAIN` (`invoice_inboxes`, 48-hex token). Resend receives the
  domain and posts `email.received` to `POST /api/inbound/email` (Svix-signed with
  `RESEND_WEBHOOK_SECRET`). The token is found anywhere in the event, or in the full email from
  Resend's API, since Gmail forwards keep the original To. The company is found through the
  security-definer `invoice_inbox_org()`. Core `parseInvoiceRequestEmail` reads "Invoice request
  from Amazon customer <name> (Order: <id>)". One row per order: the same email again changes
  nothing, a newer one reopens it. Any other email's subject is kept, so Gmail's forwarding
  confirmation code shows on Invoicing → Amazon requests (Commerce until PR 8), with the setup steps. Home's Needs your
  attention shows "N buyers are waiting for an invoice". The order page shows the request, with
  Answered / Dismiss for one handled elsewhere. The PDF uses standard fonts, so a name
  outside Latin-1 is left off the file (the dialog still shows what was typed).
- **Receipts by email** (migration `0077_receipts_by_email`): the same inbox token also gives
  `receipts-<token>@INBOUND_EMAIL_DOMAIN`, shown on Accounting → Receipts with a Copy button.
  For an email to it, the webhook lists its files with Resend's Attachments API
  (`GET /emails/receiving/{id}/attachments`, a one-hour `download_url` each), keeps PDFs and
  images the receipts inbox takes (up to 20 MB, 10 per email, not small inline logos), stores
  them and saves them as ready, unattached attachments with `source = 'email'`, `email_from`,
  `email_subject` and `email_ref` (`<email id>:<file id>`, unique per company, so a repeated
  webhook saves nothing twice). An email with no usable file is kept by its subject (Gmail's
  confirmation code). Inbox cards show the sender and subject, and the Attach dialog offers a
  one-click search for the sender's name (core `senderName`).
- **Registered or not:** a registration only counts when it's active, with the company's own
  country's authority, and has a number (or a TRN / GST number is saved under registration
  numbers): `invoiceRegistration`. Otherwise the PDF is an "Invoice" (فاتورة), with "Not
  registered for VAT" and no TRN; Amazon's reported tax is shown as Amazon's.
- **Shipping discounts** are kept per item (`order_items.shipping_discount`, migration
  `0067_brand`). Items synced before that are null; when lines + shipping − discounts minus the
  total is exactly the shipping, the shipping is shown as discounted.
- **Brand** (Company → Brand, `organization_branding`): logo, accent colour, Arabic name, footer,
  and a letterhead (PDF or full-page image) with top/bottom space and first-page or every-page,
  with a live preview of a sample invoice (`POST /api/o/[slug]/brand/preview`). Brand files are
  attachments linked as `brand_asset`, so they stay out of the receipts inbox; replaced files are
  deleted. Issued invoices keep the brand they were drawn with.
- **Invoice numbers:** Company → Brand → Invoice numbers sets a prefix and suffix around the
  4-digit running number (default `INV-` + `0001`), with `{YYYY}`, `{YY}`, `{MM}` from the
  invoice date (`formatInvoiceNumber`). The running number stays one sequence per company. An
  issued invoice keeps the number in its snapshot when it's corrected later.
- The invoice can't be created until the order has items and a total, or until Company has a
  registered address. File storage has to be set up (S3, or the local driver in development).

### Invoicing, PR 1: foundations (2026-11-29)

- **State:** PRs 1–10 are built and merged together on `claude/invoicing-all`; not yet merged to
  `main` or deployed. Owner actions before launch: §7 item 7.
- **Migrations** 0104 to 0109 run in this order: `0104_invoicing`, `0105_invoicing_app`,
  `0106_invoicing_sending`, `0107_amazon_invoicing`, `0108_invoicing_pro`,
  `0109_invoicing_connect`. The integration branch reordered the journal so they do; the 0109
  snapshot is the full schema.
- **Plan:** `docs/INVOICING.md`, approved 2026-11-29.
  - Free invoicing comes on a $0 plan with no card. Invoicing Pro is $9, or $15 with Books, and is
    included in Seller Plus.
  - Pay now through Stripe Connect, with a 1% fee on Free.
  - MCP tools for agents.
  - Amazon order invoices fold in later.
- **Core** (`packages/core/src/invoicing/`):
  - `kinds.ts`: nine document kinds, each with its posting, payable flag, due or expiry date,
    conversions and Arabic title.
  - `status.ts`: stored statuses. Overdue and expired are only shown (`displayStatus`).
    `allowedActions`, `statusAfterPayment`.
  - `terms.ts`: `dueDateFor`.
  - `numbering.ts`: series per kind, reusing `formatInvoiceNumber`.
  - `totals.ts`: `computeTotals`. Exact; document discount shared by largest remainder; tax per
    rate on its taxable total; tax-inclusive keeps the typed total; line nets add up to the net.
  - `plans.ts`: `INVOICING_PRO_FEATURES`, `FREE_PRESET_LIMIT` = 3,
    `FREE_PLATFORM_FEE_PERCENT` = 1, and the Pro selling points.
  - Exported names avoid the entity vault's `DOCUMENT_KINDS`: `INVOICE_DOCUMENT_KINDS`,
    `InvoiceDocumentKind`.
- **Modules:**
  - `invoicing` has no requirements, basePath `/invoicing`, and the full nav. PR 3 makes it
    available and switches it on for every company.
  - `invoicing_pro` requires `invoicing` and has no nav, so the sidebar skips modules without nav.
    It has no switch on Features: `getOrgContext` adds it whenever the plan includes it and
    Invoicing is on.
- **Billing:**
  - `invoicing` is added to every package.
  - New packages: `invoicing_free` ($0, `isFreePackage`), `invoicing_pro` ($9/$90) and
    `books_invoicing_pro` ($15/$150). Seller Plus gets `invoicing_pro`.
  - `parseLookupKey` reads the new keys, and `suggestedSelection` suggests them.
  - PR 6 adds the three to `SOLD_PACKAGE_KEYS`, so the plan picker and Checkout offer them.
  - The `subscription_items` check allows the new keys.
- **Schema** (migration `0104_invoicing`, `packages/db/src/schema/invoicing.ts`), all under RLS:
  - Tables: `invoicing_settings`, `document_series`, `invoice_templates`, `invoice_items`,
    `document_presets`, `recurring_profiles`, `documents`, `document_lines`, `document_payments`,
    `document_events`.
  - `documents` checks:
    - a number and number text once issued;
    - at most one template, built-in or custom;
    - a token format (32–64 URL-safe characters);
    - the due date on or after the issue date.
  - Journal sources `invoice` and `invoice_payment`.
  - Security-definer functions `document_by_token(text)` (never returns drafts) and
    `invoicing_due_orgs()`.
- **DB** (`packages/db/src/invoicing.ts`): settings, series and `nextDocumentNumber`, items
  (`findInvoiceItemsByName` for agents), presets, templates, documents (create draft, update
  draft, delete draft, issue, status, events, list and search, status counts, related), payments
  (insert, void, paid total), recurring, `documentByToken` and `invoicingDueOrgs`.
- **One line of invoice numbers:** `nextDocumentNumber(…, "invoice")` and the order invoices'
  `nextInvoiceNumber` share one advisory lock and series. The series continues after the highest
  number in either table. Its prefix and suffix start from Brand's invoice numbering, and saving
  the invoice series updates Brand too.
- **Tests:** core `invoicing.test.ts` (totals, including a fast-check property, terms, statuses,
  kinds, numbering, packages); db `invoicing.test.ts` (series, concurrency, drafts, the issue
  check, tokens, payments, lists, isolation, items, presets, settings).

### Invoicing, PR 2: rendering (2026-11-29)

- **Core** (`packages/core/src/invoicing/templates/`, pure TS, safe to import in the browser):
  - `design.ts`: the template **design** (version 1): page (A4 or Letter, margins in mm), font
    (`geist`, `serif`, `arabic`, `mono`; every stack ends in Noto Sans Arabic), colours, and
    ordered blocks (header, parties, meta, lines with chosen columns incl. HS code, origin and
    weight, totals, notes, payment, custom text, footer) with per-block options, plus the badge
    flag. `parseDesign` fills defaults, drops unknown values and says what it changed.
    `BUILTIN_TEMPLATE_NAMES` is the source for the db's `BUILTIN_TEMPLATES`.
  - `builtins.ts`: classic, modern, minimal, bold, bilingual (English and Arabic) and
    amazon_order (the order invoice's look).
  - `model.ts`: `buildRenderModel` turns a document, its lines, customer, seller, brand and
    settings into display strings. Totals come from `computeTotals`; amounts are rounded to the
    currency's minor units (KWD 3, JPY 0) and printed with the ISO code; tax names come from
    `salesTaxName`; delivery notes hide prices; drafts print "Draft" with a stamp; paid and void
    are stamped too.
  - `render.ts`: `renderDocumentHtml(model, template, { fontBaseUrl })` returns one standalone
    HTML page: inline CSS, `@page` size and margins, page numbers and the badge in the page
    margin, no JavaScript. Design templates and uploaded HTML templates both go through it.
  - `engine.ts`: a logic-less mustache-style engine. Every value is escaped (`{{{x}}}` too),
    sections, `{{#if}}…{{else}}…{{/if}}`, `{{^x}}`, limits on depth and size.
    `placeholders.ts` documents every placeholder (`TEMPLATE_PLACEHOLDERS`) and has a starter
    template. A broken template prints what's wrong instead of failing.
  - `sanitize.ts`: an allow-list HTML and CSS sanitizer. Uploaded templates are sanitized before
    and after they're filled in. Only `data:` images and our own asset URLs load; scripts, event
    handlers, frames, forms, `@import`, outside `url()` and `expression()` are removed.
  - Fonts (OFL) ship in `apps/web/public/invoice-fonts`: Geist, Geist Mono, Source Serif 4 and
    Noto Sans Arabic.
- **Web:**
  - `server/pdf-render.ts`: `renderPdf(html)` / `withPdfRenderer`. `puppeteer-core` with
    `@sparticuz/chromium` on Vercel, the local Chrome in development (`CHROME_PATH` or the usual
    paths). JavaScript off; the page is served from `https://document.bookalyze.invalid`; every
    request is intercepted and only `data:` URLs and our fonts (read from disk) load. The
    letterhead is drawn under the pages with pdf-lib, as before.
    **Gotcha:** the Chromium binary ships only with the routes listed in `next.config.ts`
    `outputFileTracingIncludes` (`PDF_FILES`). A new route or server action that prints must be
    under one of them, or it fails only in production with "The PDF printer couldn't start"
    (`@sparticuz/chromium/bin does not exist`). Check `.next/server/app/<route>.nft.json`. The
    binary must be traced by its real pnpm path (`node_modules/.pnpm/@sparticuz+chromium@*/…/bin`),
    not through the `apps/web/node_modules` symlink, or it ships where the package never looks.
  - `server/invoicing-render.ts`: `renderDocument(ctx, id)` and `renderDraftPreview(ctx, draft)`
    load the company, customer, tax rates, brand, settings and template. Custom templates need
    Pro for new documents; issued documents keep theirs. Labels need Pro; the badge prints
    unless Pro removes it.
  - `GET /api/o/[slug]/invoicing/documents/[id]/pdf`: the stored PDF if there is one, otherwise
    printed now. `POST /api/o/[slug]/invoicing/preview`: HTML (sandboxed by CSP) or a draft PDF
    for an unsaved document (`lib/validation/invoicing-preview.ts`). Both need the Invoicing
    module (`getInvoicingContext`).
  - `next.config.ts`: Chromium and puppeteer are `serverExternalPackages`; the invoicing API
    routes trace the fonts and the Chromium binary; `/invoice-fonts/*` sends CORS so sandboxed
    previews can load them.
  - `/dev/invoice-templates`: every built-in with sample data, any kind, `?format=pdf` to print.
    `scripts/render-sample-pdfs.ts` prints them all to a folder.
- **Checked:** every built-in printed with the local Chrome in about 0.1 to 0.25 s per PDF,
  Arabic included; classic, minimal, bold and amazon_order fit the sample on one page.

### Invoicing, PR 3: the Invoicing app (2026-11-29)

- **Switched on.** Migration `0105_invoicing_app` adds the seller's billing email, phone and
  website to `invoicing_settings` and turns the `invoicing` module on for every company; the
  module is `available` and on by default for new ones.
- **In the books** (core `invoicing/posting.ts`, db `invoicing-books.ts`):
  - Issuing an invoice, debit note, commercial or deposit invoice: Dr Accounts receivable, Cr each
    line's income account (item → line → Settings → the first income account), Cr each tax rate's
    account. A credit note is the reverse and is applied to the invoice it relates to (up to
    what's owed). A sales receipt debits the bank or cash account it was paid into. Quotes,
    proformas and delivery notes don't post.
  - A payment: Dr the bank, Cr receivable at the issue rate; the difference from the day's rate
    goes to exchange gains or losses. Removing a payment or voiding reverses entries on the
    original day if it's still open, else on the first open day.
  - Closed books refuse with the field (`issueDate`, `paidOn`): "The books are closed for that
    date…". Every write is audited as the person (or their API key).
  - Issuing freezes the template and snapshots the seller, customer and brand into `data`, so a
    printed document never changes. Numbers come from the kind's series; the series only moves
    forward (`setSeriesNextNumber`).
- **Server** (`server/invoicing.ts`, actions in `app/o/[slug]/invoicing/actions.ts`): drafts with
  server-worked totals, issue, record/remove payment, void with a reason, mark sent,
  accept/decline a quote, duplicate, convert (quote → invoice, invoice → credit note…), items,
  presets (3 free, Pro unlimited), settings, series and default templates (admins only), and
  `createDocumentForAgent` (names instead of IDs). Pro refusals carry `upgradeUrl`.
- **Screens** under `/o/[slug]/invoicing`: Overview (owed, overdue, paid this month, quotes
  waiting, what to chase, recent activity, a three-step start when empty); Invoices, Quotes and
  Other documents (status tabs with counts, search, kind chips); Recurring (PR 4); Customers (who owes, a page per customer with balance and
  documents); Items (archive, linked Inventory product when Inventory is on); Templates (the six
  built-ins drawn with the company's own name, logo and colour, a default per kind, the Pro
  designer teaser); Settings (contact details printed on documents, defaults, numbering per kind
  with a live "next one").
- **Editor** (`/invoicing/new`, `/documents/[id]/edit`): customer picker with add-on-the-spot,
  kind, dates and terms, currency and rate, lines (items, hours, discounts, headings, notes,
  subtotals, per-line details), document discount and shipping, presets, and a live preview
  (client-side `renderDocumentHtml` in a sandboxed iframe). On phones it's Details/Preview tabs
  with the total and Issue fixed at the bottom. Lines switch between cards and a table by their
  own width (a container query), so the side-by-side preview never crushes them.
- **Document page:** status, figures, the printed preview, payments, related documents, history,
  the journal entry, and actions (issue, record a payment, PDF, edit, duplicate, convert, mark
  sent, accept/decline, void, delete a draft).
- **PDF:** `GET /api/o/[slug]/invoicing/documents/[id]/pdf` stores an issued document's PDF on
  its first download (`invoiceKey`), unless the document changed while printing. Payments and
  voids clear the stored copy so the stamp is current. The route also accepts an API key.
- **API and MCP** (`server/api/ops/invoicing.ts`): `list_invoice_documents`,
  `get_invoice_document` (with `pdfUrl`), `create_invoice`, `issue_document`,
  `record_invoice_payment`, `void_document`, `archive_document`, `convert_document`, `list_invoice_items`,
  `save_invoice_item`, `list_invoice_presets`, `list_invoice_templates`. `unwrap` passes a
  refusal's `upgradeUrl` in `details`. `docs/API.md` lists the routes.
- **Archiving void documents** (migration `0126_document_archived`): `documents.archived_at`,
  with a check that only void documents carry it. Archived ones leave every list and the tab
  counts (`listDocuments` leaves them out unless `archived: true`, or `"any"` for the first-run
  check; `documentStatusCounts` counts them only as `archived`) and show on each list's Archived
  tab. Archive or restore one from its row menu or its page (`setDocumentArchived`, events
  `archived` / `unarchived`), or every void one of a list from its Void tab
  (`archiveVoidDocuments`). Nothing else changes: number, entries, timeline and customer link
  stay. API: `archive_document`, and `archived` on `list_invoice_documents`.
- **Tests:** core posting (`invoicing-posting.test.ts`), db issuing, payments, credits and void
  (`invoicing-books.test.ts`), and an e2e flow (create → issue → paid in full).
- **Dev:** `/dev/invoice-editor` shows the editor with made-up data and no database
  (`?kind=quote`, `?empty=1`). Checked there at 375px and 1100/1440px, light and dark.

### Invoicing, PR 4: sending and getting paid on time (2026-11-29)

- **Email** (`server/email.ts`): `sendEmail` takes `to` as one address or a list, `cc`, `bcc`,
  `replyTo`, `fromName` ("Maple & Co. via Bookalyze <the EMAIL_FROM address>") and `attachments`
  (Resend; the dev mail log lists each recipient and attachment). Existing callers are unchanged.
- **Customer emails** (`emails/invoicing/`): invoice, quote, credit note, receipt, reminder,
  statement, and "quote answered" for the company. Each carries the company's logo (inline,
  `cid:company-logo`) and accent colour, the message, a summary, a button to the hosted page,
  and a "Made with Bookalyze" badge unless Invoicing Pro (`invoicing.no_badge`). Replies go to
  the billing email in Invoicing settings. All are on `/dev/emails`.
- **Send dialog** on the document page: to (prefilled with the customer's email, several
  allowed), cc, subject and message (the company's words or the defaults, with {placeholders}
  filled), attach the PDF, send me a copy (hidden copy; default from Settings). Sending marks an
  issued document sent and adds an `emailed` event. "Send" is the main button until it has been
  sent once; "Copy the customer's link" is in the menu.
- **Hosted page** `/d/[token]` (`server/invoicing-hosted.ts`): found with `document_by_token()`,
  then read inside that company only (allow-listed in `tenant-access.test.ts`). Accent band,
  company, amount due, dates, a notice for overdue, partly paid, paid, void, accepted, declined
  and expired, how to pay, the Pay now button (PR 7), contact details, the printed
  document and a PDF (`/d/[token]/pdf`). Quotes are accepted or declined with a name and an
  optional comment; the company gets an email. Mobile first, dark mode, no app chrome, `noindex`,
  `no-referrer`, rate-limited per IP. **Viewed** is a beacon posted after the page loads (link
  scanners and prefetches don't run it); known bots are ignored and repeat visits are recorded at
  most every 12 hours. `/dev/hosted-document?state=…` previews every state without a database.
- **Reminders** (core `invoicing/reminders.ts`): days from the due date, -3, 1, 7 and 14 by
  default; Invoicing Pro chooses its own (−7 to 90, up to 8). At most one a day per document,
  claimed with `last_reminded_at` before sending; a missed day is caught up within 2 days. Paid,
  void and draft documents and customers without an email are skipped. Records a `reminded`
  event.
- **Recurring invoices** (core `invoicing/recurring.ts`, Invoicing → Recurring): a schedule from
  an invoice or preset, every N weeks, months, quarters or years from a start date (month ends
  clamp: Jan 31 → Feb 28 → Mar 31), ending never, after N invoices or on a date, issued and
  emailed, or issued and left for the company to send. The list shows the next three dates, invoices made and the last one; pause, resume
  (skips what was missed while paused), edit, and delete (a schedule that has made invoices is
  ended instead, so they keep their link). "Repeat on a schedule" on an invoice opens it
  prefilled. The job claims each run (`claimRecurringRun` compares `next_on`), makes, issues,
  books and emails the invoice; one that can't be issued stays a draft with a `recurring_held`
  event.
- **Late fees** (Invoicing Pro, `invoicing.late_fees`): see docs/INVOICING.md §8 item 4.
- **Statements** (core `invoicing/statement.ts`): Customers → a customer → Statement. Opening
  balance, the period's documents and payments with a running balance, closing balance, and
  aging (not yet due, 1–30, 31–60, 61–90, over 90). One currency at a time. HTML, PDF
  (`/api/o/[slug]/invoicing/customers/[id]/statement`) and email.
- **Settings → Sending and reminders:** reminders on or off and their days (Pro), "after the last
  reminder" every 3/7/14/30 days until paid (Pro, `reminders.repeatDays`, stops a year after the
  due date: `REMINDER_REPEAT_UNTIL_DAYS`), late fees (Pro), saved emails per kind (Pro; free
  invoicing can still edit each send), send me a copy.
- **Reminder by hand:** "Send a payment reminder" in an open invoice's menu (once it has been sent)
  opens the Send dialog in reminder mode (`sendReminderNow`); it sets `last_reminded_at`
  (`markReminded`) so the job skips that day, and the timeline shows "Reminder sent to …".
- **Job:** `/api/cron/invoicing`, every 4 hours with the other jobs (`vercel.json`), `runInvoicingJob` over
  `invoicing_due_orgs()` with a system context (`loadSystemOrgContext`, no user): recurring
  first, then late fees, then reminders.
- **API and MCP:** `send_document`, `send_reminder`, `create_recurring_invoice`, `customer_statement` and
  `send_customer_statement`.
- **Tests:** core (`invoicing-sending.test.ts`: reminders, recurring dates, late fees,
  statements, email words), db (`invoicing-sending.test.ts`: token path, emailed, viewed dedupe,
  quote answers, reminder and recurring claims, statements; not run locally), and the e2e
  invoicing flow now sends the invoice, opens the link from the mail log and sees "Opened by the
  customer".

### Invoicing, PR 5: Invoicing Pro (2026-11-29)

- **Migration `0108_invoicing_pro`:** `invoicing_customers` (per customer: template, labels,
  custom field values, portal token; RLS), `customer_portal_by_token()` (security definer, like
  `document_by_token()`), and `invoicing_due_orgs()` also wakes for a schedule milestone due within
  a week.
- **Template designer** (Invoicing → Templates → New): blocks to reorder, style (font, colours,
  spacing, page), live preview with sample data (long, custom fields, schedule). Core
  `templates/designer.ts`. `/dev/invoice-designer` (`?demo=1` for the free view).
- **HTML templates:** an editor with HTML, CSS, a placeholder list and preview; images uploaded to
  `/invoice-assets/[org]/[file]` (1 MB, PNG/JPEG/GIF/WebP, random names) and inlined into the PDF.
  `checkHtmlTemplate` reports what the sanitizer removes. `/dev/invoice-html-template`.
- **Custom fields** (core `invoicing/custom-fields.ts`, Settings → Custom fields): text, number,
  date or a choice, on each document, each line or each customer, printed or not. Values live in
  `documents.data.customFieldValues`, `document_lines.data.customFieldValues` and
  `invoicing_customers.custom_fields`; drafts print through today's definitions, issued documents
  freeze the printed lists (`data.customFields`, `data.customerFields`, line `data.customFields`).
  Placeholders `{{invoice.fields.key}}`, `{{customer.fields.key}}`, `{{fields.key}}` on lines.
- **Labels** (Settings → Labels and language): rename or translate any printed label for every
  kind (`"Bill to"`) or one kind (`"quote:Bill to"`), the document title included. A customer's
  labels win over the company's.
- **Per customer** (Customers → a customer): template, labels, custom field values and the portal
  link. A draft without its own template prints with the customer's, before the kind's default.
- **Bulk invoicing** (Invoicing → Bulk invoicing, core `invoicing/bulk.ts`): upload a CSV, match
  columns (guessed from headers), see every problem by file line, then make drafts, issue, or issue
  and email, ten at a time with progress. Rows sharing an "Invoice" value become one invoice.
  Template CSV at `bulk/template.csv`.
- **Customer portal** `/p/[token]`: every issued document for that customer, what they owe,
  and a statement, no sign-in. Read inside that company only (allow-listed in
  `tenant-access.test.ts`). Made, replaced or turned off on the customer page.
  `/dev/customer-portal`.
- **Payment schedules** (core `invoicing/schedules.ts`): a deposit or milestones (percent or amount,
  each with a due date) on payable documents, stored in `documents.data.schedule` with worked-out
  amounts (the last takes the rounding). Payments apply in order. Printed under the totals, on the
  hosted page as "Next payment", and reminders count from the next unpaid milestone.
- **Presets:** unlimited with Pro (free keeps 3, with an upgrade prompt).
- **Upgrade prompts** (`_components/pro-upgrade.tsx`): a preview and "$9/month" wherever a free
  company meets a Pro feature, all linking to `/settings/billing?upgrade=invoicing_pro`, which
  says what Pro adds and suggests the Pro package (sold since PR 6).
- **Downgrade:** what was made stays. Custom fields and schedules already on a draft are kept;
  new ones are refused with the upgrade link. Issued documents keep their look.
- **Badge:** hidden with `invoicing.no_badge` on the PDF, hosted page, emails and portal.
- **API and MCP:** `list_invoice_templates` lists the company's own (not archived),
  `create_invoice` takes `customFields` by key or name, new `save_invoice_template` and
  `bulk_create_invoices` (up to 50 per call, from `invoices` or a CSV).
- **Tests:** core `invoicing-pro.test.ts` (custom fields, labels, schedules, gating),
  `invoicing-bulk.test.ts`, `invoice-designer.test.ts`; db `invoicing-pro.test.ts` (per-customer
  settings, portal token path and isolation, schedule wake-up; not run locally).

### Invoicing, PR 6: billing (2026-11-29)

- **Sold:** `SOLD_PACKAGE_KEYS` is every package now, so Checkout and the plan picker offer
  Invoicing (free), Invoicing Pro ($9/$90) and Books + Invoicing Pro ($15/$150).
- **No Checkout for free invoicing:** "Start free, no card" creates the $0 subscription with
  Stripe's API (`createSubscription`, an idempotency key per company per minute) and records it
  at once (`syncSubscription`), so there's no Stripe page and no "authorize to charge" wording.
  Paid packages still go through Checkout; core `checkoutTerms` decides what it asks.
- **Checkout matches the theme:** the card form is Stripe's **embedded form** (`ui_mode: form`),
  styled in the browser by `FORM_APPEARANCE` in `embedded-checkout.tsx` (hex copies of
  `--card`/`--foreground`/`--primary`…, `night` in dark mode, Geist) under our own plan bar, which
  also shows Stripe's "Due today" total. It follows a theme switch while open
  (`changeAppearance`). The full embedded page and Stripe's hosted page get `branding_settings`
  from `CHECKOUT_BRANDING` in server/stripe.ts instead (their card panel stays white); if Stripe
  rejects the branding, the session is created again without it. Card fields stay in Stripe's
  iframe (PCI SAQ A).
- **Back from Checkout:** `/start/<slug>?checkout=done` calls `syncFromStripeAction` every 3s,
  which reads the customer's subscriptions from Stripe and records them, so a slow or missing
  webhook can't leave the owner waiting. After a minute it says to reload or contact support.
- **The webhook** records a free subscription like any other (`parseLookupKey` already read the
  keys; the `subscription_items` check allowed them). A free-plan company is entitled to
  `invoicing` only; its other switched-on modules are read-only (`readOnlyModules`).
- **Moving up from free:**
  - Plan and billing shows a "Your books are already started" card with the plan picker (free
    left out), suggesting Invoicing Pro, or Books + Invoicing Pro when Accounting is switched on.
  - `startCheckoutAction` allows a new Checkout while the live subscription is only free
    (`isFreePlan`), passing `subscription_data.metadata.replaces_subscription`.
  - The webhook cancels that free subscription once the new one is recorded
    (`DELETE /v1/subscriptions/:id`, only ever a free one, only the same company's).
  - Core `supersededSubscription` makes the webhook ignore the free one's cancellation (or any
    late news of it) while another subscription is live, since a company keeps one row.
  - `signupTrialDays` doesn't count a free plan as having had a plan: an owner's first company
    still gets its 30 days when it moves up.
  - Manage billing (the portal) still works for switching too, once the owner adds the products
    to the portal's configuration (see the owner actions).
- **Invoicing-only sign-up (`?plan=invoicing`):**
  - `/sign-up?plan=invoicing` says "Start invoicing free" and sends the new person to
    `/onboarding?plan=invoicing` (email and Google alike).
  - Onboarding asks three steps instead of four (no financial year: 31 December is kept and
    can be changed in Settings), and `createOrganization(…, { modules: INVOICING_ONLY_MODULES })`
    switches on Invoicing only. The default chart is still created, so the books are started.
  - Then `/start/<slug>?plan=invoicing`: free invoicing preselected, invoicing cards first,
    "Free forever / No card needed / Pro when you want it".
  - Everyone else's `/start` has a "Just invoicing: free" link to the same.
- **Plan picker:** two groups, Invoicing and Books and selling, the one the company came for
  first. Free shows "Free forever" and "no card", and its button says "Start free, no card". Pro
  cards list the first three `INVOICING_PRO_POINTS`, custom templates first.
- **Tests:** core `billing.test.ts` (sold keys, prices, lookup keys round trip, `checkoutTerms`,
  `isFreePlan`, `supersededSubscription`, trial kept from free, free-plan entitlements);
  marketing `pricing.test.ts` checks every sold package is on the site; e2e
  "free invoicing: signs up with no card…" (the Stripe stand-in now has the invoicing prices,
  shows "No card needed" for `if_required` at $0, and cancels subscriptions).

### Free books and Books Pro (2026-12-16, branch `claude/free-books`)

Plan and reasons: `docs/FREE-BOOKS.md`.
- **Catalogue (core `billing/`):** `invoicing_free` ("Invoicing and books"), `invoicing_pro` and
  `reviews_only` now include `accounting` and `banking`. Every package with Books gets the
  plan-only module `books_pro`, which is on only while the plan has it and Accounting is on
  (`PLAN_ONLY_MODULES`, `isPlanOnlyModule`). `memberLimit` is 1 unless the plan has a paid module.
  `partsFromModules` no longer turns Accounting into Books, so `/start` starts on the free plan.
- **Gates:** `booksProRefusal(ctx, BOOKS_PRO_FEATURES.x)` in server actions (Wise check, balances,
  connect and sync; rule save and apply; receipt upload, which also covers the MCP tools). The
  daily sync skips companies without `books.bank_sync`; forwarded receipts are noted, not stored.
  Statement uploads post without rules on the free books. Disconnecting and deleting rules stay
  allowed, so nothing is trapped.
- **One free company per owner:** `startCheckoutAction` refuses the free plan if another company
  the person owns has a live free plan.
- **App:** `BooksProUpgrade` prompts on Bank accounts, Rules, Receipts and Team members;
  `?upgrade=books_pro` ticks Books Pro in Plan and billing; `FreeBooksCard` switches the books on
  for companies that started with invoicing only.

### Plan checklist (2026-12-15, branch `plan-checklist`)

Replaces the nine package cards with one checklist, so nothing ticked is lost when you look at
another option.

- **Core** (`packages/core/src/billing/plan.ts`): `PlanPart` (books, marketplaces, stock, reviews,
  invoicing_pro) with `PLAN_PART_INFO` (name, who it's for, what's included, what it needs,
  modules). `togglePart` adds what a part needs and removes what needs it; `toggleNote` words it.
  `planItems` maps a choice to Stripe items reusing today's prices: none → `invoicing_free`;
  Books → `books`; + Marketplaces → `seller`; + Stock → `stock` add-on; + Reviews → `reviews`
  add-on ($5), or `reviews_only` ($9) without Marketplaces; Marketplaces + Stock + Reviews →
  `seller_plus` ($29, Invoicing Pro included); Invoicing Pro → `invoicing_pro_add_on` ($6/$60,
  new) with Books, else `invoicing_pro` ($9). `planSummary` (lines, bundle saving, total) equals
  the Stripe items' total for all 32 choices (tested). `partsFromModules` reads a plan back.
- **Links:** `parsePlanParam`/`planParam` (`?plan=stock,reviews`, `invoicing-pro`, `seller`,
  `invoicing` for free) and `parseBillingParam`. The plan rides through sign-up (chips "You're
  starting with…"), sign-in, `/`, onboarding (hidden `carry`) and `/start`, or straight to Plan
  and billing for a signed-in user. The site's `signUpUrl(parts)`: feature pages tick their part,
  marketplace/seller/online-store pages Marketplaces, Invoicing Pro cards `invoicing-pro`, Pricing
  whatever the visitor ticked.
- **Checkout and changes** (`settings/billing/actions.ts`): Checkout takes several prices. A
  company with a paid plan changes it in the app ("Change your plan"):
  `changeSubscriptionPrices` keeps matching items, deletes the rest and adds new ones with
  prorations. Stripe's portal can't switch a subscription with several items, so it's for the
  card, invoices and cancelling now.
- **Retired bundles:** `seller_reviews`, `seller_stock` and `books_invoicing_pro` aren't sold
  any more (the checklist builds them from Seller/Books plus an add-on). They stay in
  `BILLING_PACKAGES` so old subscriptions still read; their Stripe products and prices are
  archived. Removed with them: `SOLD_PACKAGE_KEYS`, `INVOICING_PACKAGE_KEYS`, `selectionTotal`,
  `suggestedSelection`, `LEGACY_ADD_ONS`; the site's `content/pricing.ts` is down to `PEGGED`,
  and its structured-data offers and llms price list come from core's `PLAN_PART_INFO`.
- **Stripe** (Bookalyze account `acct_1UT0H36Z4TTkZuGK`, live and test mode, 2026-12-15): the
  18 active prices are exactly the lookup keys `planItems` can ask for (books, seller,
  seller_plus, reviews_only, invoicing_free, invoicing_pro, and the add-ons stock $8/$80,
  reviews $5/$50, invoicing_pro_add_on $6/$60; checked for all 32 choices). The three retired
  bundles are archived in both. The old Kazomo-account sandbox isn't used.
- **Tests:** core `billing-plan.test.ts`; e2e signup (bundle from a link, untick/retick notes) and
  billing (change in the app, `?plan=reviews`); the Stripe stand-in updates subscription items.
- **Fix (migration 0118):** the database refused `invoicing_pro_add_on`, so Books (or Seller)
  with Invoicing Pro couldn't be saved after Stripe accepted it. The check on
  `subscription_items` is now built from `SUBSCRIPTION_ITEM_KEYS`, which db's `billing.test.ts`
  compares with core's `BILLING_ITEM_KEYS`; core checks every key `planItems` can ask for is in
  the catalogue. A new item key needs both lists and a migration.

### Invoicing, PR 7: Stripe Connect Pay now (2026-11-29)

Everything is off until `STRIPE_SECRET_KEY` and `STRIPE_CONNECT_CLIENT_ID` are set (Settings
says card payments are coming); payments are recorded only with `STRIPE_CONNECT_WEBHOOK_SECRET`.

- **Core** (`invoicing/pay-now.ts`): Stripe's decimals per currency (zero-decimal JPY…,
  three-decimal KWD… in multiples of 10), `toStripeAmount` refuses what can't be charged exactly,
  the platform fee (1% free, 0% with `invoicing.no_platform_fee`, rounded half away from zero to
  what the currency can charge, never more than the charge), the signed OAuth state, the account
  snapshot and status, and `connectEventAction` (a Connect event → what to do).
- **Connecting** (Invoicing → Settings → Card payments, `#payments`): an admin clicks Connect
  Stripe → `/api/stripe/connect/start` (a nonce cookie, plus a state HMAC'd with
  `BETTER_AUTH_SECRET` naming the company, the person and a 30-minute expiry) → Stripe's OAuth for
  Standard accounts → `/api/stripe/connect/callback` (state, cookie, company and admin all checked
  before the code is exchanged). One Stripe account belongs to one company. Refresh reads the
  account again; Disconnect deauthorizes and forgets it (taken payments stay). The "Test mode"
  badge follows the platform's key (`stripeLiveMode()`: a live key allowed by `STRIPE_LIVE`), not
  the account: Stripe's Account object has no `livemode`, so reading it showed "Test mode" on
  every account until 2026-12-18.
- **Pay now**: open, payable documents with something owed get a Pay button on the hosted page
  when the account takes payments. `/d/{token}/pay` (rate limited, bots and prefetch skipped)
  makes a Checkout Session on the connected account (direct charge) for what's owed, with
  `application_fee_amount`, metadata `organization_id`, `document_id` and `document_token`, an
  idempotency key per 5 minutes, and back to `?paid=1` or `?cancelled=1`. With a payment
  schedule (PR 5), Pay now charges what's left of the next milestone (`payNowCharge`).
  `get_invoice_document` returns `payNowUrl`.
  **On the page since 2026-12-18:** with `STRIPE_PUBLISHABLE_KEY` set, the Pay button opens
  Stripe's embedded Checkout page (`ui_mode: "embedded"`, Stripe.js basil with `stripeAccount`)
  on the document page itself (`d/_components/pay-now.tsx` → `startPaymentFromLinkAction`), back
  to `?paid=1`. The `/pay` link (emails, PDFs, API) then just opens `/d/{token}?pay=open`, and the
  page asks for the session, so link scanners never start one. Without the key it's Stripe's own
  page, as before. Cards only (`payment_method_types: ["card"]`, Apple Pay and Google Pay still
  show), address only when needed. Since the first live try: `wallet_options.link.display:
  "never"` (cards-only alone still showed Link and its "save my information" sign-up),
  Stripe's Adaptive Pricing left as the account has it (the customer may pay in their own
  currency; on API basil and later the session and its events stay in the document's currency,
  and a payment in another currency is ignored, `stripe_connect.currency_mismatch`), and **our
  own form** (`ui_mode: "elements"`, API endive, Stripe.js endive `initCheckoutElementsSdk`,
  `d/_components/pay-now-form.tsx`): Stripe's Currency Selector (Adaptive Pricing, only when
  offered), Express Checkout Element (Apple Pay and Google Pay, Link off), "or pay by card", an
  email field only when the session has none (`actions.updateEmail`), the Payment Element in the
  page's colours and theme, and our Pay button (`actions.confirm()`, then Stripe goes to
  `?paid=1`). The card fields stay in Stripe's small frames (PCI). Stripe's full embedded page
  stays the fallback if Stripe refuses `ui_mode: "elements"` for an account (the `ui_mode`
  refusal is remembered until restart). On endive "cards only" is `allowed_payment_method_types`
  (`payment_method_types` is refused there); the basil fallback keeps `payment_method_types`.
  `expires_at` sits on the idempotency key's 5-minute grid, so a repeat click sends the same
  parameters and gets the same session (a changing expiry made Stripe refuse the reused key). An option Stripe doesn't know (400 on `wallet_options`) is dropped and
  the session made again, so looks never stop a payment. Our domain is listed on each
  connected account (`/v1/payment_method_domains`) on connect, on Refresh and once per server
  start before a customer's first payment, so wallets show in the embedded page.
- **Webhook** `/api/stripe/connect/webhook` ("Events on Connected accounts"): signature checked
  with `STRIPE_CONNECT_WEBHOOK_SECRET`; the company comes from the event's account
  (`invoicing_org_for_stripe_account()`), and the metadata's company must match. Each event is
  claimed once in `stripe_connect_events`, in the same transaction as its work.
  - **Paid** (Checkout completed or async succeeded, or a PaymentIntent with our metadata): a
    payment into the `stripe_clearing` system account (1060, created on first use), once per
    PaymentIntent, a receipt to the customer and a note to the company. A payment that no longer
    fits (paid meanwhile, void) is kept as an `unapplied` event and emailed to the company.
  - **Fee**: Stripe's fee from the balance transaction → Dr `stripe_fees` (adopts the chart's
    payment processing fee account), Cr Stripe clearing, once (`fee_entry_id`). A fee in a third
    currency without a rate is saved but not posted (logged).
  - **Refunds**: a negative `document_payments` row (`refund_of_payment_id`), Dr receivable,
    Cr clearing at the payment's rate, for what's new on Stripe's running total. Stripe payments
    and refunds can't be removed by hand.
  - **Disputes**: an event on the document and an email to the company (its billing email in
    Invoicing settings, otherwise its owners and admins).
  - **account.updated / deauthorized**: the snapshot and status, or forgetting the account.
  - **Payouts**: saved in `stripe_payouts`; matched to the bank deposit of the same amount when
    exactly one fits (`depositCandidates` + `moveDepositToClearing`), then by the hourly
    invoicing job for 14 days, or by Match deposits in Settings; Undo restores the deposit.
- **Migration** `0109_invoicing_connect`: Stripe columns on settings and payments (refunds may be
  negative), `stripe_connect_events`, `stripe_payouts`, `invoicing_org_for_stripe_account()`, and
  `invoicing_due_orgs()` also returning companies with unmatched payouts.
- **Previews**: `/dev/hosted-document` (Pay button, `?return=paid|cancelled|unavailable|busy`,
  `?pay=0`) and `/dev/payments-settings` (off, new, active, restricted, as a member).
- **Tests**: core `pay-now.test.ts` (amounts, fees with JPY/KWD/0%, state, events, refunds); db
  `stripe-connect.test.ts` (account lookup, clearing on demand, events once, payment once per
  PaymentIntent, fee once, incremental refunds, payouts).

### Invoicing, PR 8: Amazon in Invoicing (2026-11-29)

- **Order invoices are documents.** An order's customer invoice is a `documents` row with
  `source = 'marketplace_order'` and `source_id` = the order's id (one per order:
  `documents_marketplace_order_key`). It's an invoice issued already **paid**, with the order's
  own figures (Amazon's total is the total) and the printed order invoice frozen in
  `data.orderInvoice` (core `marketplaceDocumentFields`, `marketplaceRenderParts`).
- **Never posts.** The sale is already in the books through settlements. Core
  `documentPostsToBooks({ kind, source })` is false for any marketplace document; db
  `issueDocument`, `recordDocumentPayment`, `voidDocument` and posting refuse one ("Correct it
  from the order"); duplicate and convert refuse it too (a credit note would reverse a booked
  sale); and the database checks `documents_marketplace_never_posts` (no journal entry, ever).
  Lists and the document page say **Paid on Amazon.ae**; the document page only offers the PDF
  and Open the order.
- **Issuing** (`server/order-invoices.ts`): the order dialog creates or corrects the document,
  with a **template** picker: every built-in (default **Amazon order**) and, with Invoicing Pro,
  the company's own; an invoice already printing with a custom template keeps it after Pro ends.
  A new invoice takes the next number of the shared invoice series and prints it with the
  series' prefix and suffix (Invoicing → Settings, seeded from Brand). Correcting keeps the id,
  number and date. The PDF is printed with the template engine and Chromium straight away and
  kept (`storeOrderInvoicePdf`); a print failure only means it's printed on the first download.
- **Send to Amazon** is unchanged: same Messaging checks and upload, same file name
  (`orderInvoiceFileName`: "INV-0001.pdf"), now the stored template PDF (printed first if there
  isn't one). It sets `documents.sent_at` and adds a "Sent to the buyer through Amazon" event.
- **Data migration** (`0107_amazon_invoicing`): `move_order_invoices_to_documents(p_order uuid
  default null)` copies each `order_invoices` row with its **id**, number, printed number, stored
  file (storage key and file name) and sent date, plus issued/sent events. Idempotent (skips an
  order that has its document, an id or a number already used); the migration runs it once for
  everyone, and the app runs it for one order (as the caller, under RLS) when it meets an invoice
  an older app version saved while the deploy was going out (`getMarketplaceDocument`, the
  download route). `order_invoices` stays, untouched and marked deprecated, for a rollback; the
  series keeps counting past its highest number. Old download links
  (`/api/o/[slug]/invoices/[id]`) keep working because ids are kept.
- **Amazon requests** moved to Invoicing (`/invoicing/amazon-requests`). The nav item has
  `requiresModule: "commerce"` (core `moduleNav`), so it only shows with Commerce on. Commerce →
  Orders links to it, Home's attention item points there, and `/commerce/invoice-requests`
  redirects permanently.
- **Retired:** `server/invoice-pdf.ts` (pdf-lib). Company → Brand's preview prints a sample with
  the Amazon order template (`printOrderInvoiceSample`). pdf-lib stays only for drawing the
  letterhead under Chromium PDFs (`pdf-render.ts`).
- **Tests:** core `invoicing-marketplace.test.ts` (mapping, never posts, every built-in prints
  it); db `marketplace-documents.test.ts` (migration mapping, re-run, late adoption, series,
  correction, never posts, lists and requests).
- **Not decided (owner):** order invoices never carry the "Made with Bookalyze" badge; they show
  in Invoicing's invoice lists (not in payments or AR); an order deleted with its channel leaves
  its invoice.

### Invoicing, PR 9: reports (2026-11-29)

- **Invoicing → Reports** (`/o/[slug]/invoicing/reports`, in the Invoicing nav): AR aging, Sales
  by customer, Sales by item and Tax summary. Each has the financial-year period presets (as of a
  day for aging), totals, a CSV download (`GET /api/o/[slug]/invoicing/reports/[report]`) and a
  print layout. Charts follow the repo's hand-drawn convention (no chart library): one stacked bar
  of the aging buckets and a thin share bar beside each customer and item.
- **From documents, not the ledger** (core `invoicing/reports.ts`, db `invoicing-reports.ts`), so
  free companies without Accounting have them. Drafts and void documents never count; quotes,
  proformas and delivery notes never count; credit notes count negative. Amounts are exact
  (BigInt), in the main currency at each document's `fx_rate`, with a per-currency breakdown.
  When a document is split (lines, tax rates), the rounding cent goes on the largest part, so the
  reports agree to the cent (sales by item's total = sales by customer's net; tax summary's total
  = its tax).
- **AR aging:** buckets current, 1–30, 31–60, 61–90, over 90 days past the due date (the issue date
  when there's none). As of a past day it counts only payments and credits dated by then. Unused
  credit (a credit note not yet taken off an invoice) sits in Current, negative. Customers open
  to their documents, each linking to the document page.
- **Tax summary** works each document's tax per rate out again with `computeTotals` from its
  stored lines (tax rates never change once created, so it's exactly what was issued).
- **Marketplace documents** (`source = marketplace_order`, PR 8) are left out by default; a switch
  ("Include marketplace order invoices") appears once a company has any, and the API takes
  `includeMarketplace`.
- **Customer page:** an aging strip ("How late"), and this financial year's sales, billed total,
  documents and last document date.
- **API and MCP** (`server/api/ops/invoicing-reports.ts`): `ar_aging`, `sales_by_customer`,
  `sales_by_item`, `invoice_tax_summary` (`GET invoicing/reports/…`). No new server actions.
- **Tests:** core `invoicing-reports.test.ts` (bucket maths, shaping, conversion rounding, CSV);
  db `invoicing-reports.test.ts` (as-of payments and credits, filters, marketplace toggle, tenant
  isolation; not run locally).
- **Dev:** `/dev/invoicing-reports?report=ar-aging|sales-by-customer|sales-by-item|tax-summary|customer`
  (`&empty=1`) shows the screens with made-up data. Checked at 375/390px and 1280px, light and dark.

### Invoicing, PR 10: marketing (2026-11-29)

Public site only (`apps/marketing`, `packages/core/src/site`). It describes the Invoicing app of
PRs 2–9, so deploy the public site only after the app is live.

- **`/invoicing`:** landing page. A live invoice in the hero (template and country pickers; draft →
  sent → viewed → paid; totals from core `computeTotals`), document kinds, the six templates, tax
  by country (bilingual Arabic), send/viewed/paid and reminders, the journal entry, AI assistants,
  Free vs Pro, FAQ. Sign-up links use `?plan=invoicing` (`INVOICING_SIGN_UP_URL`), which the app
  reads (PR 6).
- **Feature pages:** `invoicing`, `invoice-templates`, `online-payments` (Feature `plans` and
  `free`); Amazon invoices says it's part of Invoicing; AI assistants mentions any invoice.
- **Home** (chip, card, highlight), **Features** (Invoicing group), **Pricing** (an "Invoicing,
  free forever" card beside Pro; Books + Invoicing Pro under "Packages in between"; FAQ).
- **Nav:** Invoicing in `SITE_NAV`, three entries in `SITE_FEATURES`; footer links to Invoicing,
  the free generator and the blog.
- **Guides:** new "Invoicing" category, 12 guides (`content/guides/invoicing.ts`). The old
  "invoices" category is now "Marketplace buyer invoices".
- **Blog** (new, `/blog`, `/blog/[slug]`, `content/blog/`): six posts, BlogPosting JSON-LD, in the
  sitemap, llms.txt and llms-full.txt. Tax facts (UAE, Canada) checked against official sources in
  November 2026.
- **Free generator** (`/tools/invoice-generator`, plus `uae-tax-invoice`, `canada-hst-invoice`,
  `freelancer-invoice`, `us-invoice`): client-side form and live preview, draft kept in the
  browser, "Download PDF" through the browser's print (A4, only the invoice prints), "Made with
  Bookalyze" footer. It draws with the app's renderer (core `buildRenderModel` +
  `renderDocumentHtml`, built-in designs, `forceBadge`) in a sandboxed iframe, as does the
  `/invoicing` hero's live invoice; "Download PDF" prints the iframe, and the template fonts are
  served from the site's own `public/invoice-fonts` (a copy of the app's). `InvoicePaper` remains
  only for the template gallery and feature-page pictures.
- **Tests:** blog content, `lib/invoice` (money formatting, exact sample totals), features plans
  vs module, pricing vs `BILLING_PACKAGES`, sitemap and llms entries.

### Invoicing follow-up: what PRs 1–10 left out (2026-11-29)

Branch `claude/invoicing-gaps`. Migration `0111_invoicing_gaps`: `document_attachments` (RLS),
the `sales_discounts` system account (4050; in the chart template, created on first use for
existing companies), and payment columns for
refunds and matched deposits. Server code in `server/invoicing-money.ts`, screen actions in
`invoicing/money-actions.ts`.

- **Early-payment discounts (Pro):** Settings → Early-payment discount (company default), editor
  section per document (default / none / its own). Terms frozen in `data.earlyDiscount` on issue.
  "Pay by … and save …" on the PDF and hosted page; Pay now charges `documentEarlyPayAmount` (core)
  inside the window. Paying the rest in time adds a `discount` payment (Dr Sales discounts / Cr AR)
  before the cash payment. Free sees the setting with an upgrade prompt; a free company's custom
  discount is refused with needsPro.
- **Bank deposits → invoices:** Banking shows "Looks like payment for INV-…" on a matching
  deposit and "Record as invoice payment…" in the row menu; the invoice page has "Match a bank
  deposit". Reuses the settlements path (`moveDepositToClearing`/`restoreDeposit`) with AR as the
  clearing account, so the cash is never posted twice. Voiding the payment puts the deposit back.
- **Refunds outside Stripe:** "Record a refund" on a paid invoice or a credit note with unused
  credit. Negative `document_payments` row (Dr AR / Cr bank). Statement and reports include it.
- **Attachments:** upload through `POST /api/o/[slug]/invoicing/documents/[id]/attachments`
  (server actions cap bodies at 1 MB). 4 MB, 10 per document, PDF/PNG/JPEG/GIF/WebP sniffed from
  the bytes. Per file: send with the email (send dialog), show on the hosted page.
- **Exports:** `/api/o/[slug]/invoicing/export/[scope]/csv` and `/pdfs` from the list's menu, with
  its filters. The zip (core `storedZip`) takes the first 50 and stops printing at 240 s
  (`maxDuration` 300, needs Vercel fluid compute), listing anything left out in
  `not-included.txt`.
- **MCP/API:** `record_invoice_refund`, `list_refund_options`, `bank_deposit_suggestions`,
  `match_bank_deposit`, `list_document_attachments`.
- **Dev previews:** `/dev/invoice-money?view=document|deposit|refund|credit|banking|settings`
  (`&pro=0`), `/dev/hosted-document` (`?files=0`, `?early=0`).
- **Not verified against a database:** uploads, matching, refunds and the zip end to end; the new
  db test file only typechecks here.

### Invoicing settings in tabs (2026-11-30)

Branch `claude/invoicing-settings-tabs`. `/o/[slug]/invoicing/settings` is split into tabs:
General (contact details, defaults, notes, footer, how to pay you, income account), Numbering,
Payments (Stripe card payments, early-payment discount), Reminders and emails (reminders, late
fees, emails: one form, one save, as before) and Fields and labels (Pro). The open tab is `?tab=`
(`general` is the bare URL); switching uses `history.pushState`, so Back works and there's no
server round trip. Panels stay mounted (`forceMount`), so unsaved edits survive switching tabs.
Old anchors (`#sending`, `#payments`, `#early-discount`, `#custom-fields`, `#labels`) open the
right tab; the Stripe Connect start/callback routes now send `?tab=payments`. New
`components/ui/tabs.tsx` (Radix): the pill style of the payout tabs, scrolling sideways on a phone
with the open tab kept in view. "How to pay you" stays on General because it saves with that form.

### Quick actions on the document lists (2026-12-18)

Branch `claude/invoice-row-actions`. No migration. Every row of Invoices, Quotes and Other
documents has a "⋯" menu (`_components/document-row-actions.tsx`) beside the row's link, never
inside it, so opening it never opens the document. It offers what the document's own page does,
by `allowedActions(kind, status)`: View, Edit (drafts), Download PDF, Copy (on phones, Share) the
customer's link, Email to the customer / Email it again / Send a reminder (overdue; it opens the
document's page with its Send form, `?send=1`), Mark as sent, Record a payment (the page's
`PaymentDialog`), Mark accepted / declined, Duplicate, Turn into… (opens the new draft), Void (the
page's `VoidForm`, reason required), Archive / Restore (void documents) and Delete draft (a
confirm step). Results are toasts. No
new server logic: the same actions in `invoicing/actions.ts`. A marketplace order's invoice gets
only View and the PDF; while Invoicing is read-only on the plan (`mayChange`), only viewing.
Document actions have no role check on the server (any member may), so neither does the menu,
and none of them needs Invoicing Pro. Customer-link tokens come from `documentShareTokens`
(db), kept out of `listDocuments` because the API returns its rows as they are. The list's
columns were narrowed to make room, the issue date shows from 1280px wide (the due date always),
and the status tabs no longer widen the page past a phone's screen.

### AI invoicing: invoicing from Claude, ChatGPT and other MCP clients (2026-11-30)

Branch `claude/ai-invoicing`. No migration.

- **One sentence is enough:** `createDocumentForAgent` finds the customer by email first, then
  name, and adds them when new. Tax names go through core `matchTaxRate` (exact name, then words
  and percentage; ambiguous and missing rates get refusals that list the choices or say to call
  `add_tax_rate`). `create_invoice` takes `send`/`sendTo` and answers with `total`, `currency`,
  `pdfUrl`, `appUrl`, `hostedUrl`, `payNowUrl` (`documentLinks` in `ops/invoicing.ts`).
- **New tools:** `list_tax_rates`, `add_tax_rate` (country pack rate when the name matches, else a
  "<name> payable" account; idempotent; audited `tax_rate.created`), `list_payment_accounts`
  (cash/bank/money-in-transit from `invoicingAccountOptions`, so invoicing-only companies work;
  replaces `list_bank_accounts` in invoicing hints). `record_invoice_payment` takes `account` by
  name and defaults `paidOn` to today.
- **Errors:** `unwrap` (api/core.ts) spells out field errors instead of "Check the highlighted
  fields". MCP instructions cover the invoicing flow (draft first, links to hand over, `upgradeUrl`).
- **Public site:** `/ai-invoicing` (content in `content/ai-invoicing.ts`, FAQPage + HowTo JSON-LD,
  `/ai-invoicing.md`), guides `invoice-from-claude`, `invoice-from-chatgpt`, `set-up-mcp-server`,
  three blog posts, links from Home, Features, `/invoicing`, `/developers`, Pricing and the footer,
  sitemap and llms.txt / llms-full.
- **Checked:** the flow end to end over MCP against a local dev server (new and existing customer,
  HST before and after `add_tax_rate`, send, payment without an account, quote → invoice,
  `ar_aging`). Pro refusals not exercised locally (internal plan); they carry `upgradeUrl`.
- **Next:** invoicing-only companies have no screen to add a tax rate (Sales tax lives under
  Accounting), only `add_tax_rate`; the first-invoice guide still says Accounting → Sales tax.

### Invoice lines: N/A columns (2026-11-30)

Branch `claude/invoice-line-na`. No migration: the choice lives in `document_lines.data.na`
(core `LINE_NA_COLUMNS`: quantity, unitPrice, discount, tax; `lineNaColumns()` reads it).

- **Numbers follow the choice** (core `applyLineNa`, applied by the zod line schema and the editor's
  `effectiveLine`): quantity N/A → 1, price N/A → 0 (the amount prints N/A too), discount N/A →
  none, tax N/A → no taxes. Totals, posting and reports know nothing about N/A.
- **Printout:** the render model prints the `notApplicable` label ("N/A" / "لا ينطبق") in those
  columns; Pro label overrides can rename it.
- **Editor:** line menu → "Doesn't apply (prints N/A)" with Qty (Hours on an hours line), Price
  and amount, Discount, Tax. A N/A field shows a chip with ×; typing "N/A" in a box sets it.
  Discount lines and headings can't use it. Copies keep `na`.
- **Dev preview:** `/dev/invoice-editor` has a "Project management (included)" N/A line.

### Template designer: line custom fields as columns (2026-12-01)

- A Lines block's `columns` can hold `field:<key>` (core `fieldColumn` / `fieldColumnKey`, at most
  `MAX_FIELD_COLUMNS` = 6) next to the built-in ones. The heading is the field's label; a field
  with a column isn't repeated under the description; a column no line has a value for is left out.
- Designer → Lines → "Your line fields as columns" lists the company's line fields that print
  (from `preview.settings.customFieldDefs`); they go right after the description. Without any, it
  links to Settings → Custom fields. The preview sample gives every priced line made-up values.
- Dev: `/dev/invoice-designer` has two line fields (`?fields=0` for none).

### Team members: free invoicing is for one person (2026-12-09)

`memberLimit(entitlement)` (core billing) is `FREE_MEMBER_LIMIT` = 1 when the company has nothing
beyond free Invoicing (or no plan), and no limit on any paid plan, early access or the trial. It's
sold as an Invoicing Pro point ("Your team", feature `invoicing.team`). Enforced by Better Auth's
`membershipLimit` (via `companyMemberLimit` in server/org.ts) whenever someone joins, so an
invitation sent on a paid plan can't be used after it ends; the invite action also counts pending
invitations. Members already there stay. The Team members page shows an upgrade card in place of
the invite form once the one place is taken.

### Invoicing Pro: badge, and what happens when Pro ends (2026-12-01)

- **Badge:** `DEFAULT_DESIGN.badge` is now `false`, so the built-in templates (and new designs)
  print no "Made with Bookalyze" with Pro; free invoicing still forces it (`forceBadge`).
  Since 2026-12-18 a Pro company can keep it: Invoicing settings → General → "Show “Made with
  Bookalyze”" (`invoicing_settings.show_badge`, off by default; `showsBadge(ctx, settings)` decides
  for documents, hosted pages, the portal and emails).
  The on-screen copy now sits where the PDF prints it (bottom-left page margin, same font and
  size), and the editor's preview frame is drawn at the document's page size (the renderer writes
  `<meta name="page-size">`; the phone layout starts only below the page's width), so the
  preview matches the PDF (2026-12-18).
- **Ways to pay** (2026-12-18): the design "How to pay" block is an ordered list, `methods`:
  your own text (heading + details, e.g. "ACH transfer", "SWIFT transfer"), the card payment link,
  or "How to pay you" from Invoicing settings, each with an optional heading. Designs saved with
  the old `showInstructions`/`showPayNow` switches parse into the same two entries and print as
  before.
- **Drafts after Pro ends:** `applyProExtras` keeps custom field values, a payment schedule and
  early-payment terms that are unchanged from the stored draft (the editor sends back what it
  loaded) and refuses only new or changed ones. A custom template already on the draft is kept
  too; drafts render and issue with the built-in fallback until Pro is back.
- **Copies made by Bookalyze:** `withoutLapsedPro` drops Pro parts the company no longer has, for
  recurring runs (which otherwise failed every run) and Duplicate. Duplicate and Convert now keep
  custom field values (`applyCopiedExtras`, still checked against Settings) and Pay now off.
- **Issuing follows Pro:** without Pro no custom fields are frozen (matching the preview), and a
  customer's built-in template only applies with Pro. Renamed labels are frozen at issue
  (`data.labels`) and issued documents print those; older documents keep using the live ones.
- **Minor:** archiving a template needs no Pro; saving sending settings without Pro keeps the
  reminder days set while on Pro; a late-fee note uses the invoice's custom template too.

### Invoice editor: replace and delete presets (2026-12-01)

The server could already update (`savePresetFor` with an id) and delete (`removePreset`) presets;
the editor now offers both. "Save these details as a preset…" asks for a new preset or which one
to replace (replacing doesn't count toward free invoicing's limit, so at the limit the dialog opens
on Replace instead of the upgrade). Presets → "Manage presets…" lists them, each with Delete and an
inline Keep / Delete check.

### Custom fields: long text (2026-12-01)

A fifth custom field type, `textarea` ("Long text (several lines)"): a multi-line box in the
editor, on lines and on the customer page. Its value keeps line breaks (core `cleanLines`: each
line trimmed, blank runs folded, at most `CUSTOM_FIELD_LIMITS.longValue` = 2000); one-line types
still turn breaks into spaces. Printed values keep their lines (`pre-line` on party lines, meta
values with a break, line subs and field columns). No migration: the settings column's JSON type
only gained the value. Dev: `/dev/invoice-editor?pro=1` has a "Bank details" long-text field.

### Invoicing: Issue, or Issue and email (2026-12-01)

Issuing never emailed: it numbers the document and posts it, ready to download or print. The Issue
button (editor, its phone bar, and a draft's page) is now a split button, `IssueButton`: the main
click issues only; the arrow adds "Issue and email…", which issues and lands on the document with
`?send=1`, opening the email form (`DocumentActions` `openSend`, then the query is dropped). A draft
that needs a rate or a paid-into account goes through the Issue dialog first, then on to the email.
The editor's phone bar is marked `data-action-bar`, so the Help button sits above it.

### Invoice editor: line custom fields on every line (2026-12-01)

Line custom fields (Settings → Fields and labels, "Each line") now show on each priced line under
Tax, not inside the line's ⋯ → "Unit, discount, account…" panel where nobody found them.

### Invoices: Pay now on or off per document (2026-12-01)

Branch `claude/pay-now-toggle`. No migration: an invoice that turns it off keeps
`documents.data.payNow = false` (core `payNowTurnedOff()`); on is the default and stores nothing.

- **Editor:** payable documents with prices have "Let the customer pay online (Pay now link)",
  on by default. Without Stripe connected the hint links to Settings → Payments.
- **Off means off everywhere:** the render model (no button or link on the PDF and preview),
  `payNowOpen()` (hosted page and `/d/[token]/pay`), and the send email.
- Copies and conversions keep the choice. API/MCP `payNow` is optional and defaults to on, like
  `earlyDiscount` (an update that leaves it out turns it back on).
- **Dev preview:** `/dev/invoice-editor?stripe=0` shows the not-connected hint.

### Invoicing: subscriptions on recurring schedules (2026-12-18)

Branch `claude/recurring-subscriptions`. Migration `0124_recurring_subscriptions` (new columns on
`recurring_profiles`, all defaulted, so existing schedules are unchanged).

- **What it is:** a recurring schedule's "How does the customer pay?" is **They pay each invoice**
  (as before) or **Subscription**. A subscription needs Stripe connected and active. The customer
  subscribes on the first invoice's page: they tick the terms (core `subscriptionConsentText`: the
  amount today, then the amount and cadence, until when, and whether they can cancel) and pay it with
  Pay now; that Checkout uses `setup_future_usage: off_session` and a customer on the connected
  account (`customer_creation: always`, or the one already kept). Every later run issues the invoice
  and charges the saved card off-session (`chargeSavedCard`, a PaymentIntent with Pay now's
  metadata, idempotency key per invoice and amount); `payment_intent.succeeded` records it like any
  Pay now payment and sends the receipt, so no invoice email goes out. A decline (or a bank asking for
  the customer) adds `subscription_charge_failed`, emails the company Stripe's reason and sends the
  invoice email (even on a schedule that keeps drafts) with **Subscribe and pay**/Pay; paying it
  keeps the new card. Never framed as "auto-charge": the words are subscription, subscribe, receipt.
- **Amount in the terms:** each payment is what the schedule bills (`scheduleAmount`: its blueprint's
  repeating lines, with tax), not the invoice being paid. When that invoice comes to something else
  (a first invoice with a setup fee, or a schedule whose price changed since), the terms say "charge
  US$565.00 today, then US$452.00 every month".
- **First invoice only (setup fees):** on a repeating invoice, a line's menu offers **Only on the
  first invoice** (line `data.firstOnly: true`; API `create_invoice` lines `firstOnly`, with
  `repeat`). The schedule keeps the line in its blueprint; core `scheduleLines` puts it on the
  schedule's first invoice (no documents linked to it yet) and leaves it off every later run. A
  subscription started on an invoice counts that one, so the setup fee is charged once. A schedule
  needs at least one line that repeats. API `create_invoice` also takes `repeat` (the editor's
  Repeat this invoice), so a draft can carry the whole setup and start it when it's issued.
- **Cancel policy** (`cancel_policy`): `anytime` (a Cancel subscription button on every invoice page
  of the schedule, `cancelSubscriptionFromLink`, rate limited, emails the company) or `end_of_term`
  (needs an end: a count or a date; the page and the terms say it can't be cancelled before then and
  to contact the company). Terms a customer agreed to with `anytime` can't be changed to
  `end_of_term`. The company can always cancel (Recurring → ··· → Cancel subscription…, which ends
  the schedule instead of deleting it). Cancelling forgets the payment method id here (the card stays
  on the company's Stripe account) and a cancelled subscription never takes a card again.
- **Data:** `collection`, `cancel_policy`, `subscription_status` (pending, active, cancelled),
  `stripe_customer_id`, `stripe_payment_method_id`, `card_label` ("Visa ending 4242"),
  `subscribed_at`, `consent` (text, time, invoice), `cancelled_at`, `cancelled_by`. db
  `saveSubscriptionCard` (locks the row so a payment's two Stripe events count one first subscribe)
  and `cancelSubscription`. The consent text also travels in the Checkout metadata (`consent`, 500
  characters) and the audit log (`invoicing.subscription_started`).
- **Customer page:** a Subscription box (Not started yet / Active / Cancelled / Finished, the card,
  the next payment, the cancel wording) above Pay now; Pay now on a subscription's invoice shows the
  terms with a tick box and **Subscribe and pay …** (or **Pay … and keep this card** once active);
  the email's `/pay` link scrolls to the terms instead of opening the form. Invoice emails of a
  running subscription carry a Subscription row and **Subscribe and pay** until they've subscribed.
- **Company side:** the schedule dialog (choice cards for how they pay and whether they can cancel,
  the customer's exact words, a link to the guide), Subscription badges and status lines on the list,
  "Make it a subscription…" on an invoice's ··· menu (`/recurring?from=…&as=subscription`), a "Now you
  can bill subscriptions" tile in Settings → Card payments, timeline events (`subscribed`,
  `subscription_charged`, `subscription_charge_failed`, `subscription_cancelled`) and company emails
  (`PaymentNotice` kinds `subscribed`, `subscription_cancelled`, `charge_failed`). API/MCP:
  `create_recurring_invoice` takes `subscription` and `cancelPolicy`.
- **Site:** a Subscriptions feature page (`/features/subscriptions`, in the Features menu), the guide
  `invoicing-subscriptions`, the post `introducing-subscriptions`, and mentions on Home, Invoicing,
  Features, Pricing and AI invoicing.
- **Previews:** `/dev/hosted-document?sub=pending|active|term|cancelled` and `/dev/recurring`
  (`?new=subscription`, `&stripe=0`).
- **Starting from an invoice already sent** (follow-up, branch `claude/subscription-from-invoice`):
  a new subscription made from an issued, unpaid invoice in no schedule can start with it
  (`firstInvoice`; on by default from the invoice's "Make it a subscription…"). The schedule starts
  on that invoice's date, `nextOn` is the run after it (never before today), a count includes it,
  and db `linkDocumentToRecurring` sets its `recurring_profile_id` (only when empty) with a
  `subscription_first` event. Its page then shows the subscription and the tick box; the company
  sends it again. API/MCP: `create_recurring_invoice` `startWithInvoice`.
- **From the invoice editor** (same branch): an invoice draft has "Repeat this invoice, or make it a
  subscription" (`data.repeat`, core `readDocumentRepeat`; `editor-repeat.tsx`). Issuing it calls
  `startScheduleFromIssued` (from `issueDocumentNow`, so the editor, API and Issue and email all
  get it) before any email, with the invoice as the schedule's first; `data.repeat` is dropped from
  the issued snapshot. If the schedule can't start, the invoice stays issued and the editor shows why.
  Copies never repeat.
- **Price per period:** a subscription's invoices carry `data.subscription` ({frequency, every}: set
  by `linkDocumentToRecurring`, which also drops the stored PDF, and on each scheduled run), and the
  render model prints the total as "CA$50.00 / year" (`totals.total`, plus `totals.per` for HTML
  templates). Drafts preview it from `data.repeat`; the customer's page shows "/ year" beside the
  amount due.
- **Not yet:** automatic retries of a declined renewal (the invoice's reminders and Pay now cover
  it), `payment_intent.payment_failed` for payments that fail after Stripe accepted them, telling the
  customer by email when the company cancels, and detaching the card from Stripe on cancel.
- **Tests:** core `invoicing-subscription.test.ts` (wording, end dates, who can cancel, card names,
  metadata); db `invoicing-sending.test.ts` (first subscribe counted once, cancel once, no card after
  cancelling or on a non-subscription schedule).

### Switching companies keeps your place (2026-12-09)

Branch `claude/switch-keep-page`. The switcher links to `/o/<new>/switch?to=<path>` (route
handler), which opens the same kind of page in the new company using core
`companySwitchTarget`: a record's page goes up to its list (any segment that isn't lowercase
words is an ID), `new`/`edit` screens go to their list, only general query parameters carry over
(`from`, `to`, `status`, `tab`, `kind`, `currency`, `per`, `show`, `archived`), and a section the
new company doesn't use (module off, or a nav item's `requiresModule` off) goes to its home page
or the module's start with `?switched=<module>`. `SwitchNotice` (org layout) turns that into a
toast ("Birch doesn't use Accounting, so you're on its home page.") and takes it off the address.
Every page under `o/[slug]` was checked to map to an existing page. Keep new static route
segments lowercase-with-hyphens, or switching will treat them as IDs.

### Phase 3, slice 3: Amazon review requests

- **Review requests module is live** (Features → Review requests, needs Commerce). Sidebar:
  Review requests → Requests (`/reviews`), Automatic requests (`/reviews/automatic`).
- **Amazon's own "Request a Review" only** (Solicitations API): one standard message per order,
  in the buyer's language, from 5 days after the earliest delivery date to 30 days after the
  latest (core `reviewWindow`; the last day is kept free). Custom emails aren't possible (see
  PLAN §3.5). Amazon's GET of the order's actions is the source of truth; its 403 on the POST
  means the order was already asked (in Seller Central, say).
- **Amazon app roles:** Buyer Solicitation (requests) and Finance and Accounting (refund check).
  A missing role is a 403 with a plain message naming it (`roleMissing`, `server/amazon.ts`); the
  run stops for that company. Amazon's role changes need the app authorized again (new
  refresh token in Commerce → Channels).
- **Requests page:** cards (ready to ask now, scheduled, requested lately), tabs To ask /
  Scheduled / Requested / Left out with counts, marketplace chips, 50 per page. "Ask now" and
  "Don't ask" (with Undo) per order; select several to ask or leave out together; "Ask all N
  ready" asks every order whose window is open, 30 per call. "Put back" returns a left-out
  order to To ask. The order page has a "Review request" box with its status and "Ask for a
  review now". Owners and admins send and change settings; members see the lists.
- **Automatic requests** (`review_settings`, one row per company; core `ReviewSettings`): on/off,
  5–25 days after the latest delivery date, an hour in the company's timezone, weekdays, which
  marketplaces, shipped by any / Amazon / you, skip refunded (Finances API
  `GET /finances/v0/orders/{id}/financialEvents`: refunds, A-to-z claims, chargebacks; core
  `refundReason`), replacements, business orders, orders with a promotion, excluded SKUs, and a
  start (`starts_from`: delivered from a day on, or every order still in the window). Saving
  clears the automation's scheduled and auto-skipped rows and plans again straight away
  (`planOrgReviewRequests`, nothing is sent from the form).
- **Planner** (`server/reviews.ts`, `planReviews`): shipped orders with a delivery date, no
  request yet and an open window (`reviewCandidates`) get `reviewHold` (a reason → skipped) or
  `reviewSendDay` (the delay, no earlier than the window, moved to an allowed weekday) at
  `zonedInstant(day, hour, timezone)`. Orders need their items in when SKUs or promotions are
  filtered on.
- **Sender** (`reviewSender`): paces Amazon calls 1.1 s apart, waits out 429s while the budget
  lasts, then refund check → GET actions → POST. Not offered yet: tried again a day later, up to
  5 tries; errors retry an hour later. One request row per order (`review_requests`, unique
  `order_id`); a sent row is never overwritten (`recordReviewOutcome`).
- **Runs:** the job `/api/cron/review-requests` (every 4 hours, "0 */4 * * *" in `apps/web/vercel.json`,
  so a request goes out at the first run at or after its send hour,
  `CRON_SECRET`, 240 s, at most 60 s per company, over the security-definer
  `review_request_orgs()`), and the buttons (`askReviewsAction`, 45 s per call; the client calls
  again while `more`, up to 20 rounds). Orders still come in daily, so new deliveries are
  planned within a day.
- **Schema** (migration `0028_review_requests`): `orders.earliest_delivery` (Amazon's
  `EarliestDeliveryDate`), `review_settings`, `review_requests` (status scheduled / sent /
  skipped / not_eligible / failed; source auto / manual / bulk; due and sent times, reason,
  attempts) and `review_request_orgs()`.
- Tests: core `reviews.test.ts` (window, holds, send day, timezones, Amazon's answers), db
  `reviews.test.ts`, e2e "reviews: ask for a review by hand, then turn on automatic requests"
  (the mock offers one request per shipped order, then answers 403).

### Phase 4, slice 1: Amazon settlements (brought in, not posted)

- **Settlements screen** (`/commerce/settlements`, sidebar Commerce → Settlements; feature
  `commerce.settlements`): each payout's period, marketplace, deposit date and amount (negative:
  "No payout", the balance is carried or charged). The settlement page groups the amounts
  (core `settlementGroup`: sales, refunds, promotions, Amazon fees, advertising, tax Amazon
  collects and pays, reimbursements, held back and released, other) with plain names
  (`settlementLineLabel`: "Referral fee" for `Commission`…) and subtotals. Nothing posts yet.
- **How payouts work:** each settlement's total is what Amazon deposits (into RBC for
  Amazon.ca), 1–5 business days after the period. The report's own deposit date and total make
  the later bank match exact. Reserves are inside the total (their own lines).
- **From Amazon** (`server/amazon-settlements.ts`): the Reports API
  (`GET /reports/2021-06-30/reports?reportTypes=GET_V2_SETTLEMENT_REPORT_DATA_FLAT_FILE_V2`,
  then `/documents/{id}` → a signed link, gzipped). Amazon makes these on its own and lists the
  last ~90 days, so the first look goes back 89 days, later ones from the last look less 3 days
  (`connections.settlements_synced_at`; a connection looked at in the last 6 hours isn't asked
  again by the daily job). Reports already in (by report ID) aren't downloaded again. Amazon
  rations both calls hard (a listing about once a minute): throttled → wait 5 s while the
  budget lasts, else `more: true`. Needs the Finance and Accounting role.
- **Runs:** "Bring in settlements" (`syncSettlementsAction`, 40 s per call, up to 6 calls) and
  the daily job (`/api/cron/fx-rates` → `syncAllSettlements`, 90 s, at most 60 s per connection,
  over `syncable_amazon_connections()`).
- **Older periods by upload:** "Upload settlement files" (admins) takes Seller Central →
  Payments → All statements → "Flat File V2". The file is read in the browser
  (`parseSettlementReport`); only the summed settlement goes to `uploadSettlementAction` (zod).
- **Parser** (core `commerce/settlements.ts`): columns by header name; amounts in `1,234.56`,
  `1.234,56` or `12,30`; dates `2026-09-01 07:08:16 UTC`, ISO, or `01.09.2026 …` (EU / AE).
  Rows are summed by transaction type + amount type + description; `balanced` says the lines
  add up to the total (shown as "Check" when not). Built without Amazon's docs at hand (the
  SP-API knowledge connector was down): check it against a real Kazomo file.
- **Schema** (migration `0032_settlements`): `settlements` (unique per company + Amazon's
  settlement ID: the same settlement again replaces its lines; channel matched by marketplace
  name, else the only channel in its currency), `settlement_lines` (summed),
  `connections.settlements_synced_at`, and `syncable_amazon_connections()`.
- Tests: core `amazon-settlements.test.ts`, db `settlements.test.ts`, e2e "settlements: bring in
  Amazon's settlement report…" (the mock serves one gzipped report; a second is uploaded).

### Settlements from Amazon's date range transaction report

- **Settlements → Upload settlement files** also takes Amazon's **transaction report** (Payments →
  Reports Repository → Transaction, custom date range: one CSV, every row with its settlement
  ID, years back). Flat files only go back so far and come one per settlement; this rebuilds them
  all (Kazomo UAE: 79 settlements from 2023, each adding up to its payout).
- Core `parseTransactionReport` (`commerce/transaction-report.ts`): order and refund columns
  become flat-file-style lines (product sales → ItemPrice / Principal, selling fees → ItemFees /
  Commission, FBA fees → FBAPerUnitFulfillmentFee, promotional rebates → Promotion…), so
  `settlementGroup` sorts them unchanged; fee, adjustment and service rows keep Amazon's type
  and description ("Service Fee · Cost of Advertising"). Transfer rows aren't earnings: left out,
  each pays the settlement that closed last before it and gives it its deposit date. Dates are
  day-first or month-first with the zone (`readReportDate`); the currency comes from the
  marketplace.
- **What Amazon held back.** The report has no reserve rows, but a payout can differ from the
  period's total (new sellers: Amazon holds part back and releases it later; a period can pay
  nothing). For each closed settlement (a transfer follows it), the parser carries the balance
  held: "Previous Reserve Amount Balance" (released) and "Current Reserve Amount" (held), the
  flat file's own lines, so the total is the payout and the deposit matches. They post to "Held
  back and released"; the newest, still open, gets none.
- The page sends them 20 at a time (`uploadReportSettlementsAction`); settlements already here are
  kept as they are (Amazon's own report for them is more detailed), except an upload not in the
  books whose total now reads differently (an earlier upload of the report, before reserves):
  it's refreshed. One in the books that differs is counted and the toast says to take it out
  first. The newest is left out while it has no payout (it may still be open).
- Test: core `transaction-report.test.ts` (incl. held back and released).
- **Lines no group claimed.** The report's "other" money column (order and refund rows) is the
  buyer's money: a sale or refund, named "other" (it used to take the product's name, so "Coffee
  Mugs" read as a fee). `settlementGroup` also reads "FBA Inventory Reimbursement" in the amount
  type (flat file: FREE_REPLACEMENT_REFUND_ITEMS) and Seller Rewards as reimbursements, so
  nothing earned sits in the clearing account. Grouping happens when a settlement posts:
  taking one out of the books and posting it again applies it.

### Settlements: post again, and turned-down deposits

- **Post again** (a settlement's page, and on **How settlements post** for every settlement in
  the books): reverses its entry on its own date and posts it with the accounts and grouping as
  they are now. A matched deposit stays matched (it moved the payout through the clearing
  account, which the new entry still uses); in another currency the new entry must value the
  payout as the old one did, or it asks to unmatch first. Db `repostSettlement`,
  `postedSettlements`; `repostSettlementsAction` (one, or 25 per call with a cursor). Before,
  changing an account meant unmatching, taking out, posting and matching each one again, and
  unmatching turns the deposit down for that settlement.
- **Turned-down deposits** ("Not this one", or unmatched) can be suggested again from the
  settlement's page (`restoreDismissedDeposits`).
- Tests: db `settlements.test.ts` (post a matched settlement again with new accounts; suggest
  turned-down deposits again).

### Orders from Amazon's transaction report

- The same **Upload settlement files** also brings in the report's **orders** (core
  `parseTransactionReportOrders`: each Order row's SKU, quantity, product sales, shipping and
  promotions, grouped by order and marketplace, dated when the order settled). Amazon's Orders API
  only reaches about two years back; these fill the years before, so cost of goods sold can count
  them from the first sale. Refunds aren't orders and are left out.
- Db `addReportOrders`: inserts only orders not already here (the API's copy is fuller and stays
  as it is), with their items, marked as having items so the order sync doesn't fetch them.
  `uploadReportOrdersAction` (250 per call, audited `orders.uploaded`).
- Tests: core `transaction-report.test.ts` (orders), db `commerce.test.ts` (report orders).

### Phase 4, slice 2: settlements post to the books

- **How settlements post** (`/commerce/settlements/accounts`, admins): an account for each group
  (core `SETTLEMENT_ACCOUNT_KEYS`: sales, refunds, promotions, fees, advertising, sales tax,
  reimbursements, held back and released, other) plus the **clearing account** (an asset,
  ideally Money in transit) the payout goes to, and "Post settlements from" (default: the start
  of the financial year). Each dropdown has "Add a new account" (the category form): the new
  account is selected for that line, opening on a fitting type (income for sales, money in
  transit for the payout, sales tax for tax). Clearing still lists assets only. The first time,
  accounts are suggested from names and types (only a suggestion: posting reads the saved
  choices, `settlement_accounts`). Saved with `saveSettlementSetupAction` → `saveSettlementSetup`.
- **One entry per settlement** (core `buildSettlementEntry`, db `postSettlement`): each group's
  subtotal to its account (money to the seller credits it), the payout debited to clearing, lines
  for the same account combined; it refuses when the lines don't add up or an account is
  missing. Dated the period's last day (company time), reference = Amazon's settlement ID, memo
  "Amazon.ca settlement … · Jun 5 – Jul 17, 2026", `source: "settlement"`, `source_id` = the
  settlement. Another currency posts at that day's rate (slice 4). `settlements.journal_entry_id` links them; a settlement counts as posted while that
  entry isn't reversed. Main currency only for now (a USD settlement says so).
- **Buyer-paid tax isn't income:** `Tax`, `ShippingTax`, `GiftWrapTax` under ItemPrice are in
  the "Sales tax" group with Amazon's withheld (marketplace facilitator) tax, so they cancel out
  when Amazon pays it. Map the group to the sales tax liability account.
- **Screens:** the settlement page shows the entry (debit / credit per account) with "Post to
  books", or "Posted as JE-…" with "Take out of books" (`unpostSettlement`: reverses on the same
  day). The list shows In books / Ready to post / Before posting starts, and "Post N ready"
  (`settlementsToPost`: balanced, not posted, period ends on or after the start date; 50 per
  click, each in its own transaction). Posting needs an owner or admin.
- **The bank deposit** is matched to the clearing account in slice 3 (below).
- Schema (migration `0033_settlement_posting`): `settlement_accounts`, `settlement_settings`,
  `settlements.journal_entry_id`, journal source `settlement`. Tests: core
  `amazon-settlements.test.ts` (`buildSettlementEntry`), db `settlements.test.ts` (post once,
  take out, post again), e2e settlements test (choose accounts, post, take out).

### Phase 4, slice 3: matching each payout to its bank deposit

- **Why:** a posted settlement already counts its sales (and fees), with the payout in the
  clearing account. Its bank deposit, often categorized Amazon Sales (the Wave way), would count
  them again. Matching moves the deposit to the clearing account: clearing returns to zero and
  the sales are counted once.
- **Possible deposits** (db `settlementDepositCandidates`): current entries with exactly one
  money line (bank, card, cash, not the clearing account) of exactly the payout, in its
  currency, dated within core `settlementDepositWindow` (Amazon's deposit date −3 to +10 days, or
  the period's end to +10), not on the clearing account already, not a settlement entry, not
  turned down for this settlement. In any bank account (Amazon.ca may pay into RBC or Wise).
  Closest date first.
- **Matching** (`matchSettlementDeposit`, posted settlements only): `replaceJournalEntry` with the
  money line kept and one line to clearing for everything else, so bank links, receipts and the
  reviewed tick follow. `settlements.deposit_entry_id` (now) and `deposit_original_entry_id`
  (before) keep the link; it counts while that entry isn't reversed (editing the deposit undoes
  the match). **Unmatch** (`unmatchSettlementDeposit`) reposts the original lines and turns the
  deposit down for the settlement; **Not this one** (`dismissSettlementDeposit`,
  `settlement_deposit_dismissals`). Taking a settlement out of the books waits until its deposit
  is unmatched, unless the deposit is reconciled (then it can be left as it is).
- **Screens:** the settlement page's "Bank deposit" card: the match (date, bank account, entry)
  with Unmatch; else each possible deposit with where it's categorized now ("Now in Amazon
  Sales. Matching moves it to Amazon Clearing…"), Match and Not this one; else "No deposit of
  $X found between …". The list shows "In books · match deposit" / "In books · deposit
  matched", and "Match N deposits" (`settlementsWithOneDeposit`: posted settlements with exactly
  one possible deposit; a dialog says how many already have a category; 50 per click).
- **Negative settlements** (Amazon was owed: fees and refunds over sales): matched to the money
  *out* Amazon charged, the same way (`depositFit` and `depositCandidates` follow the total's
  sign: money in for a payout, money out for a negative one, never the other). Matching moves
  the withdrawal to clearing, so the fees aren't counted twice. When no charge comes (the next
  settlement carries the balance), nothing is needed. The settlement page calls it "Amazon's
  charge"; the list shows "In books · Amazon was owed" / "charge matched". "Match N deposits" and
  the daily job include them.
- Migration `0034_settlement_deposits`. Tests: core `amazon-settlements.test.ts`
  (`settlementDepositWindow`), db `settlements.test.ts` (found, matched, unpost refused,
  unmatched back to Sales, turned down), e2e settlements test (deposit added as Sales, matched,
  unmatched).

### Phase 4, slice 4: settlements in any currency, deposits in any currency, automatic posting

- **Posting another currency** (e.g. AED in a CAD company): the entry is in the settlement's
  currency at that day's rate (`fxRateOn`, Bank of Canada, the dirham via its USD peg; fetched
  first by `suggestRate` if missing), each line valued and rounded on its own, the cent left to
  the largest non-clearing line (core `convertSettlementEntry`). The clearing line is in the
  settlement's currency, or in the main currency when the clearing account holds only that
  (`clearingLineCurrency`); a clearing account in a third currency is refused. No rate yet: it
  says so and waits. `settlements.posted_fx_rate` and `payout_base_amount` (the payout's
  main-currency value) are kept; the page shows "valued at 1 AED = … CAD".
- **Deposits in any account and currency** (`settlementDepositCandidates` → core `depositFit`):
  the same currency must be the exact amount; another currency (an AED payout into a CAD
  account) is offered when within 10% (`SETTLEMENT_FX_TOLERANCE_BP`) of the market rate on
  Amazon's deposit date, showing the bank's rate, how far it is from the market and the exchange
  difference, with "Match at this rate". Converted ones are never matched in bulk or by the job.
- **Matching** (core `depositMatchLines`): the money line as it is, the payout out of clearing
  at `payout_base_amount`, and any main-currency difference to Loss/Gain on foreign exchange
  (`fx_loss` / `fx_gain`), so clearing returns to zero in both currencies. Same-currency,
  same-rate deposits are unchanged (two lines).
- **Automatic posting** ("Post new settlements automatically" on How settlements post,
  `settlement_settings.auto_post`): the daily job (`/api/cron/fx-rates` → `autoPostSettlements`,
  `server/settlement-posting.ts`) posts what's ready from the start date, then matches deposits
  with exactly one exact fit that are uncategorized or only in the sales account; anything else
  waits on the list. Audit entries have no user and `automatic: true`.
- Migration `0035_settlement_currencies`. Tests: core `amazon-settlements.test.ts`
  (`convertSettlementEntry`, `depositFit`, `depositMatchLines`), db `settlements.test.ts` (AED
  settlement in a CAD company, CAD deposit matched with the exchange loss).

### Phase 4, slice 5: profit by channel

- **Commerce → Channel profit** (`/commerce/profit`, feature `commerce.settlements`): for a
  period (the reports' presets and dates, `resolveRange` + `RangeControls`), one column per
  marketplace in its own currency and, when there's more than one or another currency, "All
  channels" in the main currency. Rows: sales, refunds, promotions → net sales; Amazon fees,
  advertising, reimbursements, other → net from the channel, margin (net over net sales); then
  sales tax and amounts held back (not profit) → paid out.
- From settlements, not the books (so it works before posting): core `addSettlementLines` sums
  lines by `settlementGroup`, `channelProfit` makes the totals. A settlement counts in the
  period its last day falls in (company time zone; db `settlementsForProfit`, shown settlements
  only). The main-currency total uses the rate a settlement posted at, else that day's rate
  (`suggestRate`); without one it's left out and the page says so. Product costs and your own
  costs came in slice 6.
- Columns come from the money in the period, not the channel list, so a channel switched off or
  whose account was disconnected still shows what it earned (the totals keep matching the books),
  tagged **Switched off** or **Disconnected** under its name (its account's status wins).
- Tests: core `amazon-settlements.test.ts` (`channelProfit`), db `settlements.test.ts`
  (`settlementsForProfit`), e2e settlements test (the page shows Amazon.ca's column); e2e "noon: choose how Noon posts…" switches Noon UAE off and sees its tag.

### The public site (bookalyze.com)

- **`apps/marketing`**, its own Next.js app and Vercel project (no database; every page static
  except the contact form's server action). Marketplaces are always named in the order Amazon,
  Walmart, Noon, eBay. Pages:
  - **Home**: "Accounting built for Amazon, Walmart and Noon sellers", the six countries, three
    highlights (automatic review requests, Wise bank sync, buyer invoices in seconds), "Are you
    really making money?" (the profit waterfall), pains → answers (`content/pains.ts`, each
    linking a guide), the money flow (Amazon, Walmart, Noon, eBay in), marketplaces, a section
    per highlight (`ReviewsPreview`, `WisePreview`, `InvoicePreview`), countries, features,
    multi-company, safety, FAQ.
  - **Marketplaces** `/marketplaces` and `/marketplaces/<slug>` from `content/marketplaces.ts`;
    **Sellers** `/sellers` and `/sellers/<country>` (US, Canada, Mexico, UAE, Saudi Arabia,
    Egypt) from `content/countries.ts`.
  - **Feature pages** `/features/<slug>` (`content/features.ts`, ten: review requests, Amazon
    invoices, settlements and payouts, banking, stock and cost of goods, reorder, channel profit,
    listing watch, bookkeeping, every company): what it does, how it works, questions and guides;
    "Included in" lists the packages whose modules include the feature, from core's
    `BILLING_PACKAGES`, so plans and prices can't drift. Linked from Features, the footer (Review
    requests, Amazon invoices) and the sitemap (its own Features section).
  - **Features**; **Pricing** (Books $9, Seller $19, Seller Plus $29 a company a month, yearly is
    ten months; Review requests only $9 in its own card; Seller + Reviews $24 and Seller + Stock
    $27 under "Seller, with just one extra"; local prices for the pegged AED
    and SAR; "Free during early access"; the independence rule in the FAQ) from
    `content/pricing.ts`.
  - **Contact** `/contact`: name, email, company, topic (`?topic=` preselects), message; a server
    action makes a support ticket in the app (`SUPPORT_INTAKE_URL` + `SUPPORT_INTAKE_SECRET`, the
    app's `/api/support/intake`), or, when that isn't set up or fails, sends it with Resend's REST
    API (reply-to the visitor) to `CONTACT_TO`. Honeypot,
    3-second minimum, Cloudflare Turnstile (`lib/turnstile.ts`, `components/turnstile.tsx`; on
    when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are both set, out of sight
    unless Cloudflare wants a click, lets visitors through if Cloudflare is down), 5 per address
    per 10 minutes. Development without `RESEND_API_KEY` logs and
    succeeds; production without it says email isn't set up.
  - **Guides** `/guides` (categories, search with `?q=`) and `/guides/<slug>` (breadcrumb, "On
    this page", blocks, related, "Was this helpful? Contact us"): 60 guides in 11 categories in
    `content/guides/` (getting started, marketplaces, payouts, banking, invoices, reviews and
    listings, accounting, stock and cost of goods, reports, your company, worked examples), each
    with where, steps, "What you should see" checks and "Not yet". **Help** `/help`: search,
    popular guides, categories, "Still stuck?" → contact form, or a ticket in the app (`APP_URL/help`).
  - Header: Marketplaces, Features, Pricing, Guides, Help. Footer: Product, Resources, Sellers in,
    Company. The sitemap lists every page and guide. It's served by `src/app/sitemap.xml/route.ts`
    (built from `src/lib/sitemap.ts`, static) with a stylesheet line, so browsers show it as a
    branded page grouped by section (`public/sitemap.xsl`, light and dark); crawlers read the XML.
    Browsers that drop XSLT just show the plain XML.
  - **One header and footer for every public page:** the links, tagline and trademarks line live
    in core `site/` (`SITE_NAV`, `SITE_FOOTER_COLUMNS`, `siteHref`: relative on its own side,
    absolute from the other). The site's `Header`/`Footer` and the app's `SiteHeader`/`SiteFooter`
    (`components/site/`, on `/terms` and `/privacy-policy` through `LegalPage`) read them; the
    auth pages' footer line uses the same Terms, Privacy and Contact links, and their logo goes to
    the site. The app finds the site at `NEXT_PUBLIC_SITE_URL` (default https://bookalyze.com).
  - **Features opens a menu** of every feature page (core `SITE_FEATURES`, a nav item's `menu`):
    a panel under it from lg (two columns: name and a one-line hint, then "All features"),
    across the header below lg, and a list that opens in the phone menu (`NavMenu`,
    `NavMenuList` in `components/nav-menu.tsx`, the app's copy in `components/site/`). It opens
    on click or hover and closes on Escape, a click elsewhere or leaving it. The site's
    `features.test.ts` checks `SITE_FEATURES` matches its feature pages, in order and by name.
- **Pictures of the app** are drawn in code with the app's tokens (`previews.tsx`), made-up
  companies and amounts, so they follow light and dark mode and hold no real data. They move
  like short GIFs (CSS loops, `anim-*` utilities in `globals.css`). Charts draw when scrolled into
  view (`InView`, `on-view-*`). The **money flow** infographic (`flow.tsx`) is an SVG with moving
  dots, a tall version for phones. With reduced motion every picture shows its finished state.
- **Legal pages stay in the app**, one copy each: `/privacy-policy` and `/terms`
  (`components/legal-page.tsx` shared by both). The site's `/terms`, `/privacy` and
  `/privacy-policy` redirect there. Sign-up says "By creating an account you agree to the Terms
  of service and Privacy policy"; the auth pages' footer links both.
- Brand tokens copied into `apps/marketing/src/app/globals.css`; dark mode follows the device.
  Checked at 390px and in dark mode. CI builds it (`pnpm --filter @bookalyze/marketing build`).
- **Launch (owner):** a Vercel project for `apps/marketing` with bookalyze.com, `SIGNUP_MODE=open`
  on the app, the `info@bookalyze.com` mailbox, a sending-only `RESEND_API_KEY` for the contact
  form, review of the terms' wording, then retire `apps/landing/` (`docs/SETUP.md` → Public site).
- Tests: marketing `guides.test.ts` (unique slugs, every guide linked from the site or another
  guide exists); e2e "the terms of service are public and linked from sign-up".

### Help & support: tickets

- **In the app:** sidebar → **Help & support** (`/o/[slug]/help`; `/help` redirects there for
  the current company, the site's "Still stuck?" link). Search the site's guides (opens
  bookalyze.com/guides), popular guides, **Contact support** (topic, subject, message; the page
  the person came from with `?from=`), **Your tickets**. A ticket's page has the thread, a reply
  box and **Mark as solved** / **Open again**. Every member of the company sees its tickets.
- **E2E and exchange rates:** the end-to-end tests talk to a Bank of Canada stand-in
  (`e2e/bank-of-canada-mock.mjs`, through `BANK_OF_CANADA_URL`) that publishes no rates, so tests
  use only the rates they store. With the real API, today's rate (published about 4:30 p.m.
  Toronto time) replaced a stored test rate each evening, and the Wise correction test failed
  until midnight.
- **Floating Help button** (`components/support/help-button.tsx`, in the company layout): bottom
  corner of every company page except Help & support itself; a short form (topic, subject,
  message) that calls `openTicketAction` with the current page, so it lands on the desk and
  emails the admins like Contact support; then "Sent" with a link to the conversation, plus
  links to the guides and to the person's tickets. Toasts sit above it (`offset` on the
  Toaster). Bars fixed along the bottom (journal entry, reconciliation, unsaved company settings)
  carry `data-action-bar`; the button rises above the tallest one showing. Mark any new bottom
  bar the same way, or the button covers its buttons. The site has its own "Questions? Talk to us" button (`components/contact-button.tsx`)
  opening `/contact` (hidden there), whose form also feeds the desk.
- **The desk** (`/admin/support`, platform admins in `PLATFORM_ADMIN_EMAILS`, a 404 for anyone
  else): tabs Needs a reply / Waiting on the customer / Solved and closed / All, each ticket's
  company (or "Website"), requester, page and topic, reply or **internal note** (never shown or
  emailed to the customer), status, priority, assign to me.
- **Statuses:** a customer's message → `waiting_on_us` (reopens solved and closed); the desk's
  reply → `waiting_on_you`; notes change nothing. Home's Needs your attention: "N support replies
  are waiting for you".
- **Email:** each new ticket and customer reply emails the desk; each desk reply emails the
  customer (`emails/support-message.tsx`). With inbound email set up, they carry reply-to
  `support-<token>@INBOUND_EMAIL_DOMAIN`; the Resend webhook (`/api/inbound/email`) adds a reply's
  new part (core `stripQuotedReply` cuts "On … wrote:", `>` lines, Outlook's block, signatures),
  from the requester's address as the customer or an agent's as the desk; anyone else's is
  dropped. The body is the event's `text` or Resend's received-email API. Resend's email id keeps
  a repeated webhook from adding it twice.
- **Website intake (D5):** `POST /api/support/intake`, `Authorization: Bearer
  SUPPORT_INTAKE_SECRET` (off without it), zod-checked, 5 per address per 10 minutes: a ticket
  with no company (`source = 'website'`), subject from the message's first line, company and topic
  at the top of the body; the desk is emailed. No acknowledgement goes to the visitor (the form
  can't be used to make us email a stranger); the desk's reply reaches them by email.
- **Schema** (migration `0081_support_tickets`): `support_tickets` (number from the global
  `support_ticket_number_seq`, shown T-0001; organization nullable; requester; topic, status,
  priority, assignee, source, page, token) and `support_messages` (author, from support,
  internal, body ≤ 20,000, via app/email/website, `email_ref` unique). RLS: a company sees its own
  tickets and their non-internal messages; `withSupportDesk()` (db `client.ts`) sets
  `app.support_desk` and the app_runtime role, which shows every ticket and note and opens no
  other tenant table. A trigger copies the ticket's company onto each message.
- **Code:** core `support/` (labels, `supportTicketLabel`, `supportRecipient`, `stripQuotedReply`,
  `emailAddressOf`); db `support.ts`; web `server/support.ts` (`isSupportAgent`,
  `requireSupportAgent`, `asDesk`, `emailDesk`, `emailCustomer`, `handleSupportEmail`),
  `app/o/[slug]/help/`, `app/admin/support/`, `app/api/support/intake/`. Audited:
  `support_ticket.opened`, `.solved`, `.reopened`.
- **Not yet:** files on tickets, canned replies, a satisfaction rating, auto-closing solved
  tickets, the desk's own search.
- Tests: core `support.test.ts`; db `support.test.ts` (one sequence, isolation, notes hidden,
  statuses, emailed reply once, the desk opens nothing else even on the owner's connection);
  e2e "support: a ticket from Help, the desk's reply and note, a reply by email, and the
  website's enquiries".

### Billing: packages and read-only modules (Stripe, test mode)

- **Prices** (core `billing/`, GROWTH-PLAN §2): Books $9 (Accounting, Banking, Entity &
  compliance), Seller $19 (+ Commerce), Seller Plus $29 (+ Inventory, Review requests, Analytics),
  **Review requests only** $9 (`reviews_only`: Review requests, with Commerce used only in part);
  Seller + Reviews $24 (`seller_reviews`), Seller + Stock $27 (`seller_stock`: + Inventory,
  Analytics). Yearly is ten months. **No add-ons** (owner's decision, October 2026): one package
  per subscription, because Stripe's customer portal can't switch a subscription with more than
  one product; the old Stock and Review requests add-ons (`LEGACY_ADD_ONS`) are no longer sold and
  only keep an older subscription's modules. Migration `0085_seller_packages` adds the keys.
  `catalogProblems()` checks every package gives each module what it `requires`; a module a
  package uses in part (`partly`) counts for what needs it.
- **Card at sign-up** (owner's decision, October 2026): when Stripe is set up, a new company's
  last onboarding step is `/start/<slug>`: choose a plan (the plan picker) and give a card in
  Checkout (`payment_method_collection: always`). Onboarding writes `billing_accounts` with
  `card_required` and `trial_days` (30 for the owner's first company, 0 for more;
  `requireBillingCard`, migration `0084_card_at_signup`, `stripe_customer_id` now nullable).
  Until Stripe confirms, the entitlement is `needs_card` and the org layout sends everyone to
  `/start/<slug>` (members who aren't owners are told to ask the owner). While Stripe's trial runs
  (`trialing`), everything is open (`trial`, `trialEndsOn` = the day before the charge); Stripe
  charges on day 31 unless the plan is cancelled in the portal; then the plan decides as usual.
  `signupTrialDays` gives the trial once: a plan cancelled and chosen again is charged at once.
  BILLING_STARTS_ON and early access don't apply to these companies. Companies from before carry
  on as they were (early access, then their 30 days), and their owners see a banner asking for a
  card throughout the trial. With no Stripe key nothing is asked and companies open as before.
- **Using a module in part** (`partly`, `Entitlement.partly`, `mayChange`): Review requests only
  keeps Commerce read-only except its connections (`CONNECTION_AREA`): connecting, testing and
  disconnecting marketplaces, adding and switching channels, who ships, and bringing in orders
  (the actions in `commerce/actions.ts` that pass `CONNECTION_AREA` to `adminContext` /
  `getCommerceContext`). Settlements, payouts, Noon reports, WFS stock, Channel profit, invoices,
  listing watch and the books stay read-only. The banner and Plan and billing say "Commerce
  (apart from connecting marketplaces and bringing in orders)". Migration `0083_reviews_only_plan`
  adds the item key.
- **Entitlements** (`entitledModules`): before `BILLING_STARTS_ON` (or with none set) everything
  is free (`early_access`). Then a **30-day free trial** (`TRIAL_DAYS`, `trialEndsOn`): every
  module, whatever plan was chosen, from the later of billing starting and the company being
  created, so existing companies get it when billing starts and new ones on sign-up. Plan and
  billing shows the days left; the org layout reminds owners in the trial's last week; a plan
  chosen in early access or the trial isn't charged before the day after it ends
  (`firstChargeOn`, Stripe's `trial_end`). No card is needed for the trial. After: the subscription's modules while `active`/`trialing`; for
  `BILLING_GRACE_DAYS` (7) after the first failed payment (`grace`); otherwise none. A module
  switched on but not paid for is **read-only** (`readOnlyModules`): it opens, nothing in it can
  change, nothing is deleted. Moving to a package without a module affects only that module (the
  independence rule; core and e2e tests: Seller Plus → Seller + Reviews leaves only Inventory
  read-only).
- **Enforced** in the module contexts (`getAccountingContext`, `getBankingContext`,
  `getCommerceContext`, `getReviewsContext`, `getInventoryContext`, `getEntityContext`) by
  `guardWrites`: a server action (a request with `Next-Action`) on a read-only module is sent to
  Plan and billing with `?readonly=<module>`, which explains it. The org layout shows a banner
  naming the read-only modules. `getOrgContext` carries `billing` (entitlement, read-only list,
  rows).
- **Settings → Plan and billing** (`/settings/billing`, owners choose): early-access note,
  monthly/yearly, the six packages (suggested from what's switched on), the
  total, **Continue to payment** (Stripe Checkout; during early access with a start date, a trial
  until that day so nothing is charged before it), the current plan with status and renewal,
  **Manage billing** (Stripe's customer portal: card, invoices, change, cancel), invoices from
  Stripe, a failed-payment banner.
- **Stripe** (web `server/stripe.ts`, REST, no SDK): prices by lookup key (`seller_month`…),
  customers, Checkout, portal, subscriptions, invoices, webhook signature check. A live key is
  ignored unless `STRIPE_LIVE=true`. **The card form is on our page** (Stripe's embedded form,
  `ui_mode: form`, that call pinned to API `2026-09-30.endive` with Stripe.js `endive` loaded
  from js.stripe.com by `embedded-checkout.tsx`, `billing_mode: classic` like earlier
  subscriptions; if Stripe refuses the form with a 4xx, logged `stripe.checkout_form_refused`,
  that server falls back to the full embedded page, `ui_mode: embedded` on `2025-03-31.basil`
  with Stripe.js `basil`) when `STRIPE_PUBLISHABLE_KEY` is set and
  pairs with the secret key's mode (`stripeKeysPair`); otherwise, and with the e2e stand-in
  (`STRIPE_API_URL`), Checkout is Stripe's hosted page. Both return to `?checkout=done`. **Webhook** `/api/stripe/webhook` (`server/billing-webhook.ts`):
  `checkout.session.completed` (reads the subscription), `customer.subscription.*` (applies it;
  an older event than the last applied changes nothing), `invoice.payment_failed` / `invoice.paid`
  (grace starts / ends). The company is found by its customer (security-definer
  `billing_org_for_customer`), checked against the metadata. Audited `billing.*`.
- **Schema** (migration `0082_billing`): `billing_accounts` (customer, per-company `starts_on`),
  `subscriptions` (status, interval, period end, cancel at period end, payment failed, Stripe's
  time), `subscription_items` (item key, Stripe item and price). Members read them; writes need
  `withBillingWriter()` (db `client.ts`, `app.billing_writer`), used only by the webhook and by
  Checkout recording the customer, so nobody can give their company a plan from the app.
- **Not yet:** the daily jobs (automatic posting, review requests, syncs) still run for read-only
  modules; seats or usage pricing; coupons; Stripe Tax; local-currency prices.
- Tests: core `billing.test.ts` (prices, requires, totals, lookup keys, entitlements, grace,
  independence); db `billing.test.ts` (writes refused outside the writer, stale events, grace
  from the first failure, isolation); e2e "billing: a plan through Checkout…" against
  `e2e/stripe-mock.mjs` (Checkout, portal, webhooks signed with a test-only secret).

### Growth: sign-up analytics (admin)

- **Where an account came from** (core `growth/`): the site (`apps/marketing/src/components/growth.tsx`)
  and the app's sign-in and sign-up pages (`components/growth/source-cookie.tsx`) keep the first
  source in the first-party cookie `bkz_src` on bookalyze.com for 90 days: `utm_source` (or `ref`,
  or `google`/`bing`/`facebook` from an ad click id), `utm_medium`, `utm_campaign`, the referring
  site (never our own) and the landing page. First touch wins, except that a direct visit gives
  way to the first visit with a source (`shouldReplace`). Better Auth's `user.create.after` hook
  saves it in `signup_sources` (migration `0088_signup_sources`, one row per user, not tenant
  data). The app may only insert there (RLS, no read policy); a failure never stops a sign-up.
- **Admin → Growth** (`/admin/growth`, platform admins only, like the support desk): for the last
  7 or 30 days, 90 days or 12 months, the people who signed up and how far each got with the first
  company they own: confirmed email, set up a company, gave a card, then in the trial, paying,
  payment failed, or cancelled (or cancelling); and the same by source. It reads totals through
  security-definer `platform_funnel()` and `platform_signup_sources()`, which never return a
  person or a company, and leave out `PLATFORM_ADMIN_EMAILS`. A company on free Invoicing (its
  subscription has only the `invoicing_free` item) isn't "gave a card" or "paying", here or on
  the Overview (migration `0112_invoicing_growth`).
  **Invoicing** section, from `platform_invoicing()` (same migration): new companies now on free
  Invoicing / with Invoicing Pro; companies whose first document was issued in the period;
  companies issuing; documents issued (and invoices), made through the API or MCP (`source
  api`), first emailed, paid in full; Pay now card payments. Amazon order invoices
  (`marketplace_order`) and admins' companies are left out.
- **Admin → Overview** (`/admin`, the admin area's home; "Admin dashboard" in a platform admin's
  account menu): people (new this week and in 30 days), active today / this week / in 30 days (a
  person is active on a day they signed in, by `session`, or changed something, by
  `audit_logs`), companies (new, and with changes in 30 days), paying / in the trial / payment
  failed / cancelled by each company's latest subscription, sign-ups and active people per day for
  30 days (UTC, bars with a table view), open support tickets, and AI or API keys used in 30
  days. "Customers only" (default) leaves out `PLATFORM_ADMIN_EMAILS` and the companies they own;
  "Include my accounts" (`?all=1`) counts everyone. Totals come from security-definer
  `platform_overview()` and `platform_daily()` (migration `0102_platform_overview`), which never
  return a person or a company.
- **Admin → Companies** (`/admin/companies`): every company, most recently active first, with
  how often it's used (active days in the last 7/30/90 days, read as "Most days", "Weekly", "Now
  and then"), changes (and how many through the API or an AI agent), screens opened and which
  areas, plan, and what it holds (transactions, invoices, connections, products, files). Each
  opens a page with activity per day, screens by area, changes by kind, API/AI changes and each
  member's activity. Counts and dates only, never any books; no outside analytics. Screen visits
  are our own count: `UsageBeacon` (org layout) posts the area ("invoicing",
  "accounting/reports") once per area per tab to `/api/o/[slug]/usage`, which adds to
  `usage_days` (one row per company, person, UTC day and area; tenant RLS). Platform admins
  aren't counted. Reads go through security-definer `platform_companies()` and
  `platform_company_usage()` (migrations `0127_usage_days`, `0128_usage_people_vs_automatic`).
  Only people count as activity: active days, last active, changes and the daily bars use screen
  visits and changes with a person or an API key. Changes the daily jobs make (no person, no
  key: marketplace and bank syncs, stock movements) are shown apart as "Automatic changes" and a
  "Done automatically" list.
- **Admin → People** (`/admin/people`): who signed up, newest first: name and email, when (UTC),
  sign-in method (email / google), whether they confirmed their email, their first company (owned
  first) with its country and plan, where they came from (`signup_sources`: source · medium ·
  campaign, and the landing page or referring site), when they were last here (latest session or
  change) and how many changes they made in 30 days. Periods 7 / 30 / 90 days or Everyone, or one
  day (`?day=YYYY-MM-DD`; each bar of the Overview's sign-up chart links there), search by name or
  email, 50 a page, "Include my accounts". A summary above: people, confirmed, with a company, by
  sign-in method and by company country. From security-definer `platform_people()` and
  `platform_people_summary()` (migration `0103_platform_people`): a person's account details and
  their company's name, country and plan, never any of a company's books. The Overview also lists
  the latest 8 sign-ups. On phones the admin links get their own scrolling row.
- **PostHog (product analytics)**, on when `NEXT_PUBLIC_POSTHOG_KEY` is set (both Vercel
  projects, production). Bookalyze shares the PostHog project with 3D Box Studio (the free plan
  allows one), so every event carries `product: bookalyze` and `surface: site|app`: filter on it.
  Events go through `/ingest` on our own domain (rewrites in each `next.config.ts`).
  - **App** (`components/growth/product-analytics.tsx`): nothing stored in the browser
    (`persistence: "memory"`); the org layout identifies the person by user ID only, with
    `internal: true` for platform admins; pageviews on route changes, autocapture with all text
    and attributes masked, no session recording, surveys or heatmaps; query strings are dropped
    from URLs.
  - **Site** (`apps/marketing/src/lib/posthog.ts`, started from `growth.tsx`): a visitor ID in
    local storage only where `maySetSource` allows (otherwise memory, each page on its own),
    never a cookie; session recordings with inputs masked; `start_free_clicked` with the page and
    where on it. The free invoice generator (`components/invoice-generator.tsx`) sends
    `invoice_generator_started` (first change in a visit) and `invoice_generator_downloaded`
    (Download PDF), with the template and page only, to PostHog, GA and Vercel Analytics.
  - **Server** (`apps/web/src/server/analytics.ts`, `productEvent()`): sent by the app's server
    after the response (`after()`), so ad blockers can't drop them and API/MCP work counts.
    `distinct_id` is the user ID (the same person as the browser's), or `company:<id>` for a
    job or webhook; every event has `company` (ID), `via` (app / api / system), `internal`,
    `surface: server`. Events: `document_created`, `document_issued` (kind, source, template),
    `document_sent`, `document_pdf_downloaded` (downloads only, not inline views),
    `invoice_payment_recorded` (method), `invoice_paid_online` (Pay now),
    `plan_checkout_started` (package, interval, fromFreeInvoicing, upgradeFrom), `plan_changed`
    (plan, interval, upgradeFrom), `plan_started_free`, and `plan_upgraded` (sent by
    `companyEvent()` from the Stripe webhook the first time a paid subscription is recorded:
    plan, status, fromFree, upgradeFrom). Never amounts, names, numbers or addresses.
  - **Upgrade prompts:** every `BooksProUpgrade` sends `upgrade_prompt_viewed` and, on its
    button, `upgrade_prompt_clicked` from the browser (`captureProductEvent`; plan `books_pro`,
    the feature, placement card/inline). Its link carries `&from=<feature>`
    (`booksProUpgradePath(slug, feature)`); Plan and billing passes it (checked by
    `upgradeSource`) to `startCheckoutAction`, which puts it on the events above and on the Stripe
    subscription's metadata as `upgrade_from`, so `plan_upgraded` names the prompt that sold it.
    The moment prompts (core `UPGRADE_MOMENTS`) use the same events with placement toast/banner:
    `books.statement_again`, `books.repeat_payee`, and `marketplaces.payout` (plan
    `marketplaces`, linking `?upgrade=marketplaces`).
- **Google Analytics 4** on the site only (`apps/marketing/src/lib/ga.ts`, started from
  `growth.tsx`): property "bookalyze.com" (measurement ID `G-VJR5Q5V9QW`, override with
  `NEXT_PUBLIC_GA_ID`) under bookalyze.com@gmail.com, kashan0094@gmail.com also Administrator.
  Consent mode: `analytics_storage` granted only where `maySetSource` allows, ads storage always
  denied; `start_free_clicked` sent there too. Search Console is the Domain property
  `sc-domain:bookalyze.com` (same two owners).
- **Spam left by the domain's previous owner:** Google knew ~125K URLs of a Japanese spam shop
  on bookalyze.com (`/?v=68713237329`, `/events.php?…`, `/stores.php?…`). The `.php` ones get
  Vercel's own 403; `/?<letter>=<8+ digits>` is rewritten to `/api/gone` (410, noindex) in
  `next.config.ts`, so Google drops them instead of indexing copies of the home page.
- **Search and AI assistants (2026-11-30):** JSON-LD from `lib/structured-data.ts` through
  `components/json-ld.tsx`, built from the same content as the pages: Organization (Teknoffice
  Technologies Inc., address, `sameAs` = `LISTINGS`, add each new directory listing there;
  `parentOrganization` Teknoffice and `founder` Kashan Shah, each with their own `sameAs`) and
  WebSite on every page; SoftwareApplication with every price on Home and Pricing; FAQPage
  wherever `<Faq>` shows plain-text answers; BreadcrumbList on every nested page; TechArticle on
  guides, BlogPosting on posts. Guides and posts name the social card. `robots.ts` names the
  search and AI crawlers (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended…) as
  allowed. The sitemap carries `lastmod` for blog posts. `/llms.txt` and `/llms-full.txt` open
  with "Key facts" (company, marketplaces, countries, every price from `pricing.ts`).
  **IndexNow:** key file `public/576a0ab…414.txt`; after a deploy that changes content, run
  `pnpm --filter @bookalyze/marketing indexnow` to send every sitemap URL to Bing and friends
  (Bing also feeds ChatGPT and Copilot search). Tests: marketing `structured-data.test.ts`,
  `sitemap.test.ts`.
- **Reviews of Bookalyze (2026-12-01):** `product_reviews` (db `schema/product-reviews.ts`,
  migration 0113), one per person. The company home page asks a week after sign-up
  (`review-ask.tsx`, rules in core `reviews/`): stars, a comment, the name to show and permission
  to show it on bookalyze.com. "Not now" sets a 30-day cookie. People who give 4–5 stars are then
  offered G2's review form (`G2_REVIEW_URL`) with their words to copy. Row-level security: a
  person reads and writes only their own review and only as "new" (a rewrite goes back to new);
  **Admin → Reviews** publishes or hides them through `withSupportDesk()`, and publishing needs
  their permission (a check constraint). The app serves published ones at `/api/public/reviews`
  (`published_product_reviews()`: stars, words, chosen name and line, date; no person or
  company). bookalyze.com reads that hourly (`lib/reviews.ts`, Home and Pricing `revalidate =
  3600`) and shows "What customers say" with `aggregateRating` and `review` in the
  SoftwareApplication JSON-LD, only once something is published. Google only accepts ratings
  collected on our own site, so G2's stars never go in the markup. Tests: core
  `product-reviews.test.ts`, db `product-reviews.test.ts` (RLS), marketing
  `structured-data.test.ts`.
- **Customer story and company link (2026-12-10):** `/blog/kazomo-customer-story` (topic
  "Customer story"): Kazomo, the founder's own kitchenware brand, two companies (CAD and AED) on
  Amazon, eBay and Noon; facts only, no figures. Blog and guide text can now hold
  `[links](https://…)` to other sites (`Rich` in `guide-blocks.tsx`). The footer's copyright line
  links "Teknoffice Technologies Inc." to teknoffice.com on the site and the app's public pages
  (`SITE_COMPANY` in core `site/`).
- **Comparison pages (2026-12-09):** `/compare` and `/compare/<slug>` from
  `content/comparisons.ts` (first: A2X): who should pick which, a feature table (stacked cards
  under `md`), sections, questions, guides. Each also at `/compare/<slug>.md` and in llms.txt,
  llms-full.txt and the sitemap; "Bookalyze vs A2X" is in the footer. Every claim about the other
  tool comes from its own site on the date in `checked`; recheck prices when either side changes
  them, and keep our side true to this file.
- **Bank fees on a payment (2026-12-09):** when the customer paid in full but less arrived (banks
  took a fee on the way), the invoice's Money panel offers "Settle the rest as bank fees", and
  "Match a bank deposit" offers "The rest was taken by the banks" when the deposit is short. Both
  call db `settleRestAsBankFees`: Dr the chosen expense account (suggested by core
  `guessBankFeeAccount`, e.g. 6050 Bank service charges), Cr receivable for exactly what's left
  (`receivableLeft`, at the last payment's rate, with exchange gain/loss), and a payment row with
  method `bank_fee` (migration 0114). Needs a received payment first; not refundable; removing it
  reverses the entry and the invoice owes the rest again. Tests: core `bank-fees.test.ts`, db
  `invoicing-money.test.ts` ("bank fees taken out of a payment").
- **Bank details in Notes (2026-12-10):** every bank line posted by a sync gets Notes from core
  `bankNotes`: the bank's description ("Wise: …"), From/To the counterparty, the payment
  reference, the fee taken out and Wise's transaction number, skipping what only repeats the
  memo (nothing for a plain statement line). Written in `postBankLines` with on-conflict-do-nothing,
  so notes someone typed are never replaced; edits and deposit matches carry notes over. Migration
  0115 backfilled the same notes for lines already posted. Tests: core `bank-notes.test.ts`, db
  `banking.test.ts` ("keeps what the bank said").
- **Spam URLs from the domain's previous owner (2026-12-10):** `next.config.ts`
  `spamQueryRewrites` sends `/?<letter>=<5+ digits>` and `/?category=….html` to `/api/gone`
  (410); `.php` addresses get Vercel's 403. Search Console on 2026-12-10: 23.8K indexed (mostly
  spam, falling since 34.3K on 2026-11-29), 103K not indexed; of our 106 sitemap pages 69 indexed,
  35 "Discovered – not indexed" (never crawled: /pricing, /features, most guides) because the
  spam soaks up Google's crawling. Recheck the sitemap filter in Pages before more SEO work.
- **Vercel Analytics events** (custom events need Vercel Pro; otherwise they're ignored):
  `Start free` on the site (any link to `/sign-up`, with the page and header/footer/page),
  `Sign up` (email form), `Plan chosen` (plan, interval) and `Card given` (back from Checkout).
- **Consent** (core `needsConsent`, `readConsent`, `maySetSource`): visitors in the EU, the EEA,
  the UK and Switzerland (Vercel's `x-vercel-ip-country`; the site asks its `/api/region`, the
  app's auth layout reads the header) get `bkz_src` only after saying yes to "Can we remember how
  you found us?" on the site. The answer is `bkz_consent` (yes/no, 180 days, shared with the
  app); "No thanks" also forgets a source already kept; **Cookie choices** in the site's footer
  (shown to them only) asks again. The app's sign-in pages never ask: there, they get the cookie
  only if they said yes on the site. If the site can't tell the region, it asks.
- **Legal pages** (October 2026 rewrite, in-house, not by a lawyer): the party is Teknoffice
  Technologies Inc.; terms cover business use, prices in USD plus tax where required, renewal,
  prorated changes, `BILLING_GRACE_DAYS` then read-only, 30 days' notice of price and term
  changes, no part-period refunds, the one trial per owner, marketplace rules (review requests),
  ownership, indemnity, a US$100 minimum liability cap; the privacy policy covers our processor
  role for companies' records, support, billing (Stripe), forwarded emails, legal grounds, EU/UK
  transfers and rights, retention (deletion within 30 days of a request), children and breaches.
  Contact for both: info@bookalyze.com. The footers say "Bookalyze, by Teknoffice Technologies Inc."

### Pagination on every paged list

- One component (`components/ui/pagination.tsx`) on Transactions, Orders, Settlements and Review
  requests: "51–100 of 1,234 orders", **Show 25 / 50 / 100 / 200 per page**, and Previous, page
  numbers (the first two, the last two, and the current page with one either side, `…` between)
  and Next. On phones the numbers fold to "3 / 25" between Previous and Next.
- In the address as `?page=` and `?per=` (core `pagination.ts`: `readPaging`, `pageNumbers`),
  beside each list's filters; changing the page size goes back to page 1; 50 is left out of links.
- Tests: core `pagination.test.ts`; e2e "home: …" pages through unreviewed transactions 25 at a
  time.

### Inventory → Reorder (the inventory forecast)

- **What it shows** (`app/o/[slug]/inventory/reorder`, feature `inventory.reorder` in Inventory):
  each product that's selling, in stock or on order, with how many it sells a day, stock, what's
  on order, the day it runs out, the last day to order, and how many to order. Status: **Order
  now** (stock and orders are at or below the reorder point), **Order soon** (order-by within two
  weeks), **Enough stock**, **Not selling**. "Order N" opens a new purchase order with the product
  and quantity filled in (`?add=productId:quantity`); the cost is typed there.
- **The maths** (core `inventory/reorder.ts`, `planReorder`), as PLAN.md §3.7: velocity
  0.5·7-day + 0.3·30-day + 0.2·90-day average; safety stock 1.65·σ(daily)·√lead time; reorder
  point velocity·lead time + safety stock; order = velocity·(lead time + cover) + safety stock −
  (in stock + on order), raised to the minimum order and rounded up to whole cartons.
- **The data** (db `reorder.ts`, `reorderProducts`): units ordered per day for 90 days (linked
  SKUs × units per listing, cancelled orders left out, company time zone); **in stock** = units
  left in stock lots less those shipped in months cost of goods sold hasn't posted (from its
  start month), so it's current without posting; on order from sent purchase orders.
- **Settings:** company lead time and days each order lasts (`reorder_settings`, defaults 45 and
  60, owners and admins), and per product an own lead time, minimum order and units in a carton
  (`products.lead_time_days`, `minimum_order`, `case_pack`). Migration `0066_reorder`.
- **Home:** "N products to reorder now" in Needs your attention.
- Not yet: days out of stock left out of the averages, seasonality, stock per location (FBA vs
  your warehouse), and returns and losses not yet posted.
- Tests: core `reorder.test.ts`; db `reorder.test.ts`; e2e "reorder: …".

### Analytics → Products to act on (phase 6, slice 1)

- **What it shows** (`app/o/[slug]/analytics`, feature `analytics.profitability`; the Analytics
  module is now available, nav "Products to act on"): every marketplace SKU sold in the period,
  plus every product in stock that sold nothing, with its warning signs, the numbers behind each,
  and a suggestion: **Discontinue**, **Watch**, **Continue** or **Too early to tell**. Cards at
  the top count each suggestion and filter the list (`?verdict=`). Period: last 90 days by
  default, or any report period.
- **The rules** (core `analytics/sku-flags.ts`, `assessSku`, PLAN.md §3.7): loses money before
  ads; ads make it lose; margin after ads below the threshold; return on cost (profit after ads ÷
  product cost) below the threshold; in stock and not selling; more days of stock than the
  threshold at the reorder planner's pace; oldest unit in stock older than the threshold (FIFO:
  units shipped but not yet costed come off the oldest lots, `oldestInStock`). Profit signs only
  once it sold the minimum units and its cost is known. **Discontinue**: loses money before ads,
  or not selling with old stock, or ads make it lose while its stock is slow or old; anything else
  flagged is **Watch**.
- **The data** (`server/sku-analytics.ts`): profit from `productProfit` (Profit by product, same
  numbers), stock and pace from db `reorderProducts`, lot ages from db `stockLotsByProduct`, SKU →
  product from `skuProductLinks`. A set (bundle) is judged by the component whose stock lasts
  longest, and its oldest lot.
- **Thresholds** (`analytics_settings`, owners and admins, migration `0120_analytics_settings`):
  lowest margin 10%, lowest return on cost 30%, most days of stock 120, oldest stock 150 days
  (Amazon's long-term storage starts at 181), 5 units before judging profit.
- Not yet: return rates (no per-SKU returns data yet).
- Tests: core `sku-flags.test.ts`; db `analytics.test.ts`.

### Analytics → the weekly email (phase 6, slice 2)

- **What it is** (feature `analytics.alerts`, `server/analytics-digest.ts`, template
  `emails/analytics-digest.tsx`): every Monday from 8 in the morning, company time, owners and
  admins get the last seven days against the seven before (sales, profit after ads, ad spend, in
  the main currency, from `productProfit`), the products **newly** to discontinue and to watch
  (first reason with its number, from the same `skuReason` as the page; last 90 days), and the
  Reorder planner's **Order now** products. Nothing new, no email.
- **New since when** (core `analytics/digest.ts`): `analytics_digests` keeps the Monday of the last
  week done and each row's suggestion then; a row is new when its suggestion is Discontinue or
  Watch and was something else (or it wasn't there). The first email lists everything flagged.
  `digestDue`: Monday from 8, or later in the week if a run was missed. A week where every send
  fails isn't marked done, so the next run tries again.
- **Who:** owners and admins, unless they switched it off (`analytics_digest_opt_outs`), with
  "Email me every Monday" on Products to act on, which also has "Send me one now" (to yourself
  only; it doesn't count as the week's email).
- **Job:** `/api/cron/analytics` every 4 hours with the others (vercel.json); companies come from
  the security-definer `analytics_digest_orgs()` (Analytics switched on), each opened with
  `loadSystemOrgContext` and checked for the plan. Migration `0121_analytics_digests`.
- Preview at `/dev/emails` ("Weekly analytics"). Tests: core `analytics-digest.test.ts`; db
  `analytics.test.ts`.

### Home: "Needs your attention"

- **One list on Home** (`app/o/[slug]/attention.tsx`, streamed in with `Suspense` so Home doesn't
  wait on it): everything waiting on someone, each line opening the page where it's done.
  - **Syncs that stopped:** any connection (Wise, statements, Amazon, Noon, eBay) in `error` or with
    a `lastError`, with its message → Bank accounts or Channels.
  - **Books** (Accounting on): transactions needing a category, possible duplicates, suggested
    transfers, transactions to review → Transactions with the matching `?status=` filter.
  - **Marketplaces** (`commerce.settlements`, per platform with a live channel: switched on, and
    added by hand or on a connection that isn't disconnected; db `liveChannels`): Amazon
    settlements ready to post, Noon and eBay months ready to post (or changed since posting), and
    payouts whose one bank deposit was found → Settlements / Noon transactions / eBay money. A
    platform with money but no posting setup shows "Choose how … posts" → its accounts page.
  - **Stock** (Inventory on): marketplace SKUs not linked to a product (`unlinkedSkus` total) →
    Products' "not linked" list, and months of cost of goods sold still to post
    (`cogsMonthsToPost` in `packages/db/src/cogs.ts`: over, with sales, from the start month,
    not posted) → Cost of goods sold, and the days Noon's two stock reports disagree
    (`noonLedgerCheck`) → Stock movements' "Noon's numbers checked".
  - **Sales-tax threshold** (Commerce on, company not registered in its own country): the last
    12 months of order totals after refunds (cancelled left out, db `salesByCurrencySince`),
    converted to the country's currency, against `VAT_THRESHOLDS` in
    `packages/core/src/accounting/vat-threshold.ts`: UAE and KSA 375,000 required / 187,500
    voluntary, Canada CAD 30,000. "Voluntary" (primary), from 80% "approaching" (warning), and
    "over" (destructive) → Sales tax. A currency with no stored rate is left out.
  - Nothing waiting: "You're all caught up."
- e2e "home: what needs your attention, each line opening where it's done"; db `cogs.test.ts`
  (`cogsMonthsToPost`).

### Phase 4, slice 7: one place for every marketplace's money

- **Tabs** (`components/commerce/payout-tabs.tsx`: `PayoutTabs`, `payoutPlatforms`,
  `payoutPath`): **Amazon · Noon · eBay** on top of Settlements, Noon transactions and eBay money,
  one tab per platform the company has a channel on (switched-off ones too). So Commerce →
  Settlements reaches every "bring in" button in one more click, where Noon's and eBay's used to be
  three or four pages in, through a channel's page. A company with no Amazon (and no Amazon
  settlements) lands on its first other platform's page.
- e2e "settlements: Amazon, Noon and eBay money are one click apart".

### Phase 4, slice 6: Channel profit with cost of goods sold and your own costs

- **Rows now go on to a profit:** … other → **Net from the marketplace** (subtotal, what was
  "Net from the channel"), then **Cost of goods sold** (cost less returns), **Stock lost or
  written off** (lost less found; the row shows only when there is some), **Your own costs**, and
  **Profit**; the margin is profit over net sales.
- **Cost of goods sold** (db `cogsForProfit`): each posted `cogs_periods` month whose last day is
  in the period, on its marketplace's column (in the main currency; converted into another
  currency's column at that day's rate) and in All channels.
- **Your own costs** (`/commerce/profit/costs`, "Your own costs" on Channel profit; table
  `channel_cost_accounts`, migration 0065; db `channelCostCategories`,
  `saveChannelCostAccounts`, `channelCostsForProfit`; action `saveChannelCostsAction`, audit
  `commerce.channel_costs_updated`): each expense category is Not counted, Shared (All channels
  only, not split) or counted against one channel. The report sums each counted category's lines
  dated in the period, in the main currency (into a channel's currency at the period's last
  day's rate), leaving out entries the marketplaces' own rows already count (sources
  `settlement`, `noon`, `ebay`, `cogs`) and their reversals (a settlement posted again, a month
  undone: counted, they showed as a refund of fees and ads), so an advertising account a
  settlement posts to isn't counted twice. Cost of goods sold and write-off system accounts aren't offered (they have their
  rows). A channel with costs but no sales in the period gets its column. The cell's hint lists
  each category's part.
- Tests: db `channel-costs.test.ts` (categories and their channel, sums in the period without
  the marketplaces' entries, cost of goods sold by month end, isolation); e2e "channel profit: an
  expense category counted against eBay Canada…" and the settlements test (Net from the
  marketplace, Profit).

### Phase 4b, slice 1: tax on Amazon's fees

- **Why:** Amazon charges VAT (UAE), GST/HST (Canada) on its fees. Whether that's a cost or
  recoverable input tax depends on the company being registered, which is the company's call
  (turnover outside the app counts too), not something the app works out.
- **Group** `feeTax` ("Tax on Amazon's fees", core `settlementGroup`): a fee line (fee or
  commission in its type or description) whose description names VAT, GST, HST, QST, PST or tax.
- **Account** (How settlements post): not registered → the fees account (a cost); registered →
  the recoverable tax account. Left empty it posts with the fees (`buildSettlementEntry`), so
  setups saved before keep posting as they did.
- **Channel profit:** when the chosen account is an asset or liability (input tax), tax on fees
  isn't counted as a cost (`channelProfit(…, { feeTaxRecoverable })`); it's still in "Paid out".
- Not built (by decision): a VAT registration threshold watch. Noon moved to phase 4c, after
  phase 5.
- Tests: core `amazon-settlements.test.ts` ("tax on Amazon's fees").

### Order badges: refunded, A-to-z claim, chargeback, replaced

- **Header badges on the order page**, and the same on the Orders list: Refunded / Partly
  refunded and A-to-z claim / Chargeback (red), Replaced / Replacement (amber). A strip under the
  header links a replacement and its original both ways (`getOrder` → `replaces`, `replacedBy`).
- **Why the refund showed only in the review card:** the review sender read the order's own
  financial events (`GET /finances/v0/orders/{id}/financialEvents`) but didn't keep them. Now
  `reviewSender.finance` saves the refunds (`saveRefunds`) and any claim (`orders.buyer_claim`,
  core `buyerClaim`) with `saveOrderFinance`, stamping `orders.finance_checked_at`. The order
  page's check (`checkOrderEligibility`) also reads them when they're over 6 hours old.
- **Refunds sync before items** in `syncChannelOrders` (step 2 of 3): a backlog of item details
  could use each run's whole budget and keep refunds from ever being read.
- **Replacements:** `ReplacedOrderId` is kept as `orders.replaced_order_id` (core
  `AmazonOrder.replacedOrderId`). Replacements already in get the link when Amazon updates them,
  or when orders are re-read from an earlier start date (`upsertOrders` also takes the same copy
  when it brings the replaced order's number for the first time).
- Returns without a refund aren't in the APIs used here (only in FBA returns reports).
- Migration `0031_order_claims_replacements`. Tests: core `amazon-orders.test.ts`
  (`ReplacedOrderId`), `reviews.test.ts` (`buyerClaim`), db `commerce.test.ts` (links both ways,
  claim kept).

### Review eligibility for FBA orders (and Amazon's answer on every order)

- **Why:** Amazon's Orders API gives `EarliestDeliveryDate` / `LatestDeliveryDate` only for
  orders the seller ships. FBA orders (most of the AE ones) had no window, so the order page
  never offered "Ask", the planner never scheduled them and "To ask" left them out.
- **Estimated window** (core `deliveryDates`, `ESTIMATED_DELIVERY_FROM_DAYS` /
  `ESTIMATED_DELIVERY_TO_DAYS`): without Amazon's dates, delivery is taken as 1 to 7 days after
  the purchase day (UTC), so the window is purchase + 6 to purchase + 37 days and the automatic
  send day is purchase + 7 + the chosen delay. `reviewWindow` says `estimated`. The SQL in db
  `reviews.ts` (`earliestDelivery` / `latestDelivery` / `opens` / `closes`) mirrors it, so no
  re-sync is needed for orders already in.
- **Amazon decides eligibility, and the answer is kept** on the order (`orders.review_eligible`,
  `review_checked_at`, migration `0030_review_eligibility`): every `canRequestReview` call goes
  through `reviewSender.eligible`, which saves it. Asked by:
  - the order page: when the answer is over an hour old it checks on its own
    (`EligibilityCheck` → `checkReviewEligibilityAction` → `checkOrderEligibility`), plus a
    "Check with Amazon" button;
  - the hourly job: after automatic requests, `checkEligibility` asks about shipped orders in
    the (estimated) window, not asked or left out, not checked for 12 hours, never-checked
    first (`ordersToCheckEligibility`). `review_request_orgs()` now also lists every company
    with a marketplace bringing orders in; the job checks the plan (`reviews.manual`).
- **Ready** (`readyToday`): Amazon said yes, or never asked and the window has opened. Amazon
  saying "not yet" takes the order out of "Ask all" until a later check says yes; "yes" makes it
  askable even before the estimated window (a quick delivery).
- **By hand, "not yet" is no longer final:** a manual or bulk ask Amazon doesn't take records
  nothing (status `later`, with the reason), so it can be asked again in a few days. An
  estimated window doesn't block a manual ask; Amazon's answer does.
- **Refunds:** an order the orders sync found refunded (`orders.refunded`) is skipped without a
  Finances call; claims and chargebacks are still checked per order.
- **Shown:** order page card ("Ready to ask" / "Not yet" with when it was checked, the estimate
  note for FBA, "Ask for a review now"); Reviews rows (same badges, "about" before estimated
  dates); Orders list ("Ready for review" / "Review requested").
- Tests: core `reviews.test.ts` (FBA estimate), db `reviews.test.ts` (FBA window, Amazon's
  answer, what's checked), e2e reviews test (the mock's FBA coaster order has no delivery dates;
  its page checks with Amazon, then asks; the partly refunded mug is skipped).

### Refunds on orders

- **Red badge:** "Refunded" (everything the buyer paid came back) or "Partly refunded" next to
  the status, on the Orders list and the order page (`refundState`, core
  `commerce/refunds.ts`; badge variant `destructive`). A **Refunded** tab lists them, the
  sales card shows the refunded total, and the order page lists each refund (date, SKU, units,
  amount) under the order total.
- **Where refunds come from:** the Orders API doesn't say; the Finances API does
  (`GET /finances/v0/financialEvents`, `RefundEventList`). The app needs the **Finance and
  Accounting** role; without it the sync says so (orders still come in).
- **Sync step 3** (`syncChannelOrders`, after orders are all in, since a refund is kept only
  against an order already here): events posted since the last sync less two days (Amazon
  posts some late), from the orders' start date the first time, at most 179 days per window
  (`refundSyncWindow`; Amazon allows 180), `PostedBefore` now − 3 min. Cursor on the channel
  (`refunds_synced_through`, `refunds_next_token`, `refunds_window_end`); an earlier start date
  resets it with the orders cursor. Throttled → waits 2.1 s.
- **Amount refunded** = −(item charge adjustments + promotion adjustments): price, shipping,
  tax and gift wrap given back, less promotions clawed back and restocking fees. Amazon's own
  fee refunds to the seller aren't counted. Compared with the order total for full or partial.
- **Schema** (migration `0029_order_refunds`): `order_refunds` (one row per refunded item,
  unique per order + Amazon's `OrderAdjustmentItemId`, so re-reading changes nothing) and
  `orders.refunded` / `orders.last_refund_at`, recomputed by `saveRefunds`.
- Financial events are per seller account, not per marketplace, so each channel of one
  account reads them (a little duplicate work; refunds of other channels' orders are ignored).
  Settlements (phase 4) will read the same API.
- Tests: core `amazon-refunds.test.ts`, db `commerce.test.ts` (refunds saved once), e2e "bring
  in Amazon orders" (mock refunds one of two mugs: "Partly refunded").

### Fix: foreign-currency amounts recorded in the main currency ("Correct from Wise")

- **Why:** Wave's accounting export has only main-currency (CAD) values, so a US$123 Wise
  payment came in as 173.62. Imported while the account held CAD, then the account was switched
  to USD (amounts are never converted on a switch), so it showed US$173.62. CAD reports were
  right all along (the line's base amount is Wave's CAD value); the account's own currency wasn't.
- **Found by:** `misrecordedAccounts` / `misrecordedLines` (db `amount-fix.ts`): current lines on
  an account with a currency whose line currency differs. Bank accounts shows a banner per
  account; the account dialog's currency hint now says to correct them there.
- **Correct from Wise** (admins, accounts a Wise balance fills): `previewAmountFix`
  (`server/amount-fix.ts`) reads the balance's statement over those dates (nothing posted) and
  core `matchStatementAmounts` (`banking/amount-fix.ts`) matches each line: same direction,
  within 4 days, within 3% of the CAD value at that day's Bank of Canada rate (the rate only
  judges the fit; Wise's amount is used); obvious ones first, descriptions break ties, real
  look-alikes are left for a person. The dialog shows counts (matched / need a choice / not in
  Wise), a choice per unclear one, amounts to type (or BoC estimates) for missing ones.
- **Apply** (`applyAmountCorrections`, 100 per request): each entry is replaced like an edit
  with the line in the account's currency and the **same base amount**, so CAD reports don't
  move; the Wise transaction is recorded in `bank_lines` so a later sync recognises it. Closed
  periods, reconciled lines and entries with a second misrecorded account are skipped with the
  reason. No migration.
- **Whole transaction in USD:** when the rest of the entry is categories in the old currency (the
  usual case), they move to the account's currency too, at the rate the fixed line implies
  (`restateAmounts`, core; rounding on the largest line), and the entry's currency and rate
  become USD and |base| ÷ |USD|. Otherwise (e.g. a transfer to a CAD account) the other lines
  keep their currency.
- **Entries corrected before that** (bank line USD, categories still CAD) read in USD anyway:
  `describeTransaction` restates the categories at the money line's own rate, and
  `listTransactions` reports the row in the money account's currency with that implied rate, so
  the edit form shows US$200 (not the CA$283.27 it's worth) and saving keeps the CAD value.
- **Correct from statements** (accounts no Wise balance fills, e.g. a bank's USD account): the
  person adds the bank's PDF statements; they're read **in the browser** (`unpdf`, i.e. pdf.js,
  in `lib/pdf-statement.ts`; the file isn't uploaded) and core `readPdfStatement`
  (`banking/pdf-statement.ts`) rebuilds the rows from positioned text: a header row names the
  columns (date, description, money out / in or one amount, balance), amounts belong to the
  column whose right edge they line up with (±40 pt), descriptions can span lines, dates carry
  down and get their year from the statement period, bold text drawn twice is de-duplicated,
  pages repeat their header. The **running balance** checks the reading (opening + rows = every
  printed balance and the closing balance): "Balances check out", or "Check the matches". The
  rows go to `previewAmountFixAction(slug, accountId, statement)` and the same matching and
  apply as Wise (no bank line is recorded, as there's no feed).
- Not covered: Cash in Hand USD and the 7 rows the import skipped for it (no statement exists:
  type the amounts on the same screen), and scanned (image) PDFs.

### Listing watch

- **What it is:** Commerce → Listing watch. Pick an ASIN on a connected marketplace, choose what
  to compare, how often, and whether owners and admins get one email when something changes.
  The first look is the baseline and does not email. Later checks write a timeline on the
  product and, when email is on, one digest (not one email per product). The digest has a card
  per product (photo, title, marketplace, ASIN) with a labelled row per change, at most four,
  and a green ▲ / red ▼ pill on best seller rank moves (`rankTrend()`: a lower rank is better).
  Each category's rank move is its own change, with `before`/`after` the plain rank numbers. The list and the
  product page show the latest price, featured offer (with its price and Prime), seller count
  and best seller rank. The product page lists how often it is checked (daily, weekly, or hourly)
  and, when email is on, the one or two addresses that receive it. The list also shows a short
  note of the title and description. An icon on each product, and on its page, opens that product
  on Amazon.
- **Recipients:** each product emails only its own addresses, one or two ("Send to" on the watch
  form, `listing_watches.notify_emails`, at most two by a database check, migration
  `0053_listing_watch_recipients`). A new watch starts with the signed-in person's email, which
  can be changed. With the switch on, at least one address is required; owners and admins are
  not emailed unless they're listed. A change is waiting to email only when the switch is on
  and there's an address (`unnotifiedListingChanges`). `emailListingChanges` sends one email per
  address with all its products. Migration `0054_listing_watch_default_recipient` gave watches
  that had email on and no address their creator's email (or the earliest owner's).
- **Only Amazon's official API.** Catalog Items 2022-04-01 (title, bullets, description, photos,
  best seller rank), Product Pricing v0 item offers for New (price with shipping, featured
  offer, how many sellers), and Customer Feedback 2024-06-01 review topics. `sortBy=MENTIONS`
  is required; without it Amazon answers 400 and nothing comes back. The answer is what buyers
  mention, how many reviews say it, how that moves the star rating, and up to three quotes. A
  204 is "not enough reviews"; a 400/403/404 on a supported store is "Amazon isn't sharing
  review topics" (Selling Partner Insights, and a child ASIN of a brand you sell), not a failed
  watch. Amazon only answers this call for Amazon.com, Amazon.co.uk, Amazon.de, Amazon.fr,
  Amazon.it, Amazon.es, and Amazon.co.jp. Amazon.ae is refused, so the page says so and does
  not call Amazon. The overall star
  average, the total review count, Amazon's Choice and "bought in the past month" are not in
  the API and are not offered. Best seller rank is the number, reported when it moves by at
  least 5 places and about 10%.
- **Cadence:** daily (default), weekly, or hourly. Hourly is only price, featured offer and
  other sellers, and at most 25 products (`MAX_HOURLY_WATCHES`); 200 watches in total. A failed
  look retries in an hour; a switched-off channel or bad credentials retries in a day. A
  throttle stops that run without marking the product done.
- **Job:** `/api/cron/listings` every 4 hours with the other jobs (`vercel.json`; an "Hourly" watch is
  checked at most every 4 hours until the schedule is tightened again), 45 s budget, up to 20 due watches
  per company, 400 ms between calls. Companies come from `listing_watch_orgs()` (security
  definer), then each company is opened with `withOrg`.
- **Schema** (migration `0037_listing_watches`): `listing_watches` (unique per company, channel
  and ASIN) and `listing_changes`. Any commerce member can add, edit, pause or stop a watch.
- Roles the Amazon app needs beyond orders: **Product Listing** and **Pricing**. Review topics
  also need **Selling Partner Insights**, and Amazon only returns them for a child ASIN of a
  brand the seller sells.
- Tests: core `listings.test.ts`, db `listings.test.ts`.

### Phase 5, slice 1: products and SKU links

- **What it is:** Inventory → Products (the Inventory module is now available; it needs
  Accounting and Commerce). A product is a thing the company sells: a name, the seller's own
  SKU (optional, unique per company in any case) and notes. Each marketplace seller SKU links to
  one product, with how many units of the product one listing unit holds (a 2-pack is 2;
  1 to 1,000). The list shows each product's linked SKUs as badges (`×2` for packs, the
  marketplace named only when links span more than one) and the product units sold in the last
  30 days (order quantity × units, cancelled and unfulfillable orders left out). Search covers
  names, own SKUs and linked SKUs; archived products are hidden unless "Show archived".
- **SKUs from orders:** above the list, a card lists seller SKUs seen on orders (of connected
  marketplaces) that aren't linked yet, most recently ordered first (10 shown, with the total):
  marketplace, SKU, latest title and order count. "Create product" makes a product named after
  the latest title, with the seller SKU as its own code (unless another product already uses
  it) and the SKU linked as 1 unit; "Link to…" (a `Combobox` of products) links it as 1 unit.
- **Edit dialog:** name, own SKU, notes, archive or restore, and the product's marketplace SKUs:
  unlink, or link another (marketplace `Combobox` when more than one is switched on, SKU, units).
  Linking a SKU again to the same product changes its units; a SKU linked to another product is
  refused ("… is already linked to …. Unlink it there first.").
- **Schema** (migration `0041_inventory_products`): `products` (unique `(organization_id, id)`,
  partial unique index on `lower(sku)`, trimmed non-empty name) and `product_skus` (composite FKs
  to `products` and `sales_channels`, both cascade; unique per company, channel and SKU; units
  check 1–1000; index on `product_id`). Both have `tenantIsolationPolicy`.
- **Code:** db `inventory.ts` (`listProducts`, `getProduct`, `createProduct`, `updateProduct`,
  `setProductArchived`, `linkSku`, `unlinkSku`, `unlinkedSkus`, `createProductFromSku`,
  `inventoryChannels`; friendly errors are `InventoryError`), web `server/inventory.ts`
  (`getInventoryContext`, gated on `inventory.products`), `lib/validation/inventory.ts`, and
  `app/o/[slug]/inventory/products/`. Any member can manage products (like listing watch);
  every write is audited (`product.*`).
- Tests: db `inventory.test.ts` (create/edit/archive, duplicate own SKU, unlinked SKUs, linking,
  units sold, duplicate link refused, tenant isolation), e2e "inventory: products from the SKUs
  on orders, and a 2-pack linked by hand".
- **Next (phase 5):** landed costs, FIFO lots, the FBA inventory ledger import, bundles
  (`product_components`), and cost of goods sold posting.

### Phase 5, slice 2: suppliers and purchase orders

- **What it is:** Inventory → Purchase orders (feature `inventory.purchasing`). Suppliers are
  vendor contacts (type vendor or both, not archived), so there's no second supplier list. A PO
  has a supplier, a currency (the main one by default), order and expected dates, the supplier's
  reference, notes, and lines of product × quantity × cost of one (4 decimal places). Line and
  order totals are exact (`purchaseLineTotal`, `purchaseOrderTotal` in core
  `inventory/purchasing.ts`), each line rounded to the currency's minor units.
- **Life of a PO:** Draft (edit, delete, **Mark as sent**) → Ordered (**Record a delivery**,
  **Cancel order**) → Partly received → Received; or Cancelled. Numbers are `PO-0001`… per
  company (advisory lock + unique). A sent order is cancelled, never deleted, so its number stays
  accounted for; it can't be cancelled once something arrived.
- **Deliveries:** the dialog fills in everything still to come; lower a number for a partial
  delivery. `receivePurchaseOrder` locks the PO row, refuses more than is still to come
  (`receiptProblems`), a date before the order date, and an empty delivery, then sets the status
  from what has arrived (`receivingStatus`). Each delivery is a `purchase_receipts` row with
  `purchase_receipt_lines`; slice 3 turns these into FIFO lots with landed costs.
- **Lists:** tabs Open (draft, ordered, partly received), Received, Cancelled, All, Archived;
  search by supplier, reference or `PO-12`. Products shows "N on order" (sent, not yet arrived).
- **Archiving** (migration `0125_po_archived`, `purchase_orders.archived_at`): a finished order
  (received or cancelled; a check constraint enforces it) can be archived from its page, and
  restored from there. It leaves every list but the Archived tab, and the API's
  `list_purchase_orders` unless `archived: true`. Nothing in the books changes: deliveries,
  lots, payments and settlement stay. For orders that belong to another company after a split
  (received orders can't be deleted). `setPurchaseOrderArchived` in db, audited as
  `purchase_order.archived` / `.restored`; app action `archivePurchaseOrderAction`.
- **Nothing posts to the books yet.** Costs reach the ledger with lots and landed costs.
- **Schema** (migration `0042_purchase_orders`): `purchase_orders` (composite FK to `contacts`,
  status check, expected ≥ order date), `purchase_order_lines` (composite FKs to the PO, cascade,
  and `products`; quantity 1–10,000,000; cost ≥ 0), `purchase_receipts`,
  `purchase_receipt_lines` (composite FKs, cascade; quantity > 0). All under RLS.
- **Code:** db `purchasing.ts` (`listPurchaseOrders`, `getPurchaseOrder`, `createPurchaseOrder`,
  `updatePurchaseOrder`, `markPurchaseOrderOrdered`, `cancelPurchaseOrder`,
  `deletePurchaseOrder`, `receivePurchaseOrder`, `supplierOptions`, `unitsOnOrder`; errors are
  `PurchasingError` with per-line messages), `lib/validation/purchasing.ts`,
  `app/o/[slug]/inventory/purchase-orders/`. Every write is audited (`purchase_order.*`).
- Tests: core `purchasing.test.ts`, db `purchasing.test.ts` (numbering, totals, draft-only edits,
  partial and full deliveries, over-receiving refused, cancel rules, tenant isolation), e2e
  "purchase orders: draft, send, a partial delivery, then the rest".

### Error logging

- **Why:** a failure (a provider refusing, a job breaking for one company, a bug) has to be found
  and fixed fast. Before this, most errors were turned into a message or swallowed, and almost
  nothing reached the logs.
- **`apps/web/src/server/log.ts`:** `logError` / `logWarn` / `logInfo` write one JSON line per
  event; `jobStep` runs a job step and logs its failure; `requestIdOf` reads a provider's request
  ID. Redaction and error shaping are in core (`log-format.ts`: `scrub`, `redactForLog`,
  `describeError`, which keeps the cause chain). Recipe in §5 "Logging"; where to read them in §6.
- **Unhandled errors:** `src/instrumentation.ts` (`onRequestError`) logs `request.failed` with the
  route and Next's digest. New error pages (`app/error.tsx`, `app/o/[slug]/error.tsx`,
  `app/global-error.tsx`) say "Something went wrong" and show the digest as the **error
  reference**, with Try again. Cancelled page loads ("The destination stream closed early.") are
  skipped: they aren't failures.
- **Providers:** Amazon (LWA and SP-API, every non-OK answer, report downloads), Noon and Wise log
  the path, status, the provider's request ID and its own words; network failures keep their
  cause (`AmazonError`, `NoonError`, `WiseError` take `{ cause }`). Bank of Canada fetches have a
  timeout and log; Resend failures log with the address masked; S3 head and delete failures log
  (`removeStoredFile` replaces the silent `deleteStoredFile(…).catch(() => {})`).
- **Jobs:** every cron route runs its steps through `jobStep` and logs a summary (`job.daily`,
  `job.orders`, `job.review_requests`, `job.listings`); a throw in one step no longer skips the
  rest of the daily job. Each `syncAll*` logs a company's or connection's failure with its IDs
  (`job.<name>_failed`) and handled problems (`job.<name>_problem`). Compliance reminders now
  isolate each company (one failure used to stop them all) and count `failed`.
- **Silent catches now log:** unreadable settlement reports, unreadable refund events, order
  items Amazon won't list, Wise balances, invoice file saves and their rollback, buyer lookups,
  auto-posting and deposit matching skips, listing-watch check failures, missing local files,
  vault (encryption key) problems, member and password errors.
- Tests: core `log-format.test.ts` (credentials scrubbed, keys redacted, emails masked, package
  paths kept, cause chains, Postgres codes and digests).

### Advertising: Amazon Ads for many stores and clients

Bookalyze keeps **one** Amazon Ads app (`AMAZON_ADS_CLIENT_ID`/`SECRET`) for every company; each
company signs in on Amazon's page and its refresh token is sealed to that company and connection.
Two gaps for agencies, bookkeepers and sellers with several stores are closed:

- **One store per channel** (core `amazonAdsAssignment`): a connection's settings keep
  `channelProfiles` (channel ID → profile ID) beside `profiles`. A channel's chosen store wins;
  otherwise the only seller profile in its marketplace across the company's live logins is used
  (no choice needed, as before), unless another channel of the same marketplace could take it
  too. Two or more fitting stores need a choice, so their reports never land on one channel and
  replace each other (`replaceAdMetrics` replaces a channel's days). A store one channel chose is
  left out of the others' choices. The sync (`syncAmazonAdsConnection`) brings in only the
  channels each connection serves; "Bring in ads now" and Disconnect use the serving connection.
- **Several logins per region**: connecting again replaces a connection only when it's the same
  login (its stores overlap) or the connection serves just this channel; otherwise a new
  connection is kept beside the others (named with the store). Connecting pins the channel's store
  when one fits and removes the channel's pin from other logins (`unpinChannelElsewhere`).
- **The channel's page**: the store's name, country and Amazon ID ("Ads account Kazomo (CA,
  A1…)"), and when there's a choice, **Which ads account is this store?** with Use this account
  (`chooseAmazonAdsProfileAction`, owners and admins; brings that store's ads in straight away).
  Amazon sending the admin back with several stores says to choose.
- Profiles now keep `accountId` (`accountInfo.id`, the seller's merchant ID); old saved profiles
  get it at the next Connect again.
- Tests: core `ads.test.ts` ("which ads account serves which channel"). The e2e stand-in has one
  Amazon.ca store, so the existing "ads: connect Amazon Ads…" test still connects without a choice.

### Advertising, slice 5: Amazon Sponsored Display

- **A third Amazon Ads report** (core `AMAZON_ADS_REPORTS`): `sdAdvertisedProduct`
  (`SPONSORED_DISPLAY`, by advertiser, daily): each promoted SKU and ASIN's cost, impressions,
  clicks, and `sales`, `purchases`, `unitsSold` (views and clicks, 14 days). Read like Sponsored
  Products (`parseAmazonAdsReport`), into `ad_metrics` as `sponsored_display` per SKU (an ASIN
  without a SKU finds it in the channel's list). Comes in with the others: same windows, same
  jobs, same "Bring in ads now". No new access: the Ads consent already covers it.
- So Profit by product and the SKU profit and loss count each product's Display spend and sales.
- Tests: core `ads.test.ts` (the request, a Display row per SKU); e2e "ads: connect Amazon Ads…"
  (the stand-in's Display rows land per SKU with their ASIN).

### Advertising, slice 4: eBay Promoted Listings

- **From the money already in** (core `ebayAdMetricRows`, db `refreshEbayAdMetrics`): every eBay
  charge whose fee type is advertising (`AD_FEE`…) becomes ad spend in `ad_metrics`
  (`source = 'ebay'`, `promoted_listings`; migration `0096_ebay_ad_source` adds the source). A fee
  on an order is shared over its lines by sales and the sale counts as the ad's (General is paid
  only when an ad sold it); a fee given back takes it off; a fee on no order (Priority's clicks,
  an order not in yet) is spend tied to no product. No new eBay access, nothing to reconnect.
- **Made again** from every ad fee after each eBay money sync and upload, and daily
  (`refreshEbayAds` in `runEbayDaily`), so a fee finds its products once its order comes in.
- **Where it shows:** Profit by product (eBay SKUs' ad spend, ACOS, TACOS) and the SKU profit and
  loss, which now takes eBay's ads from `ad_metrics` instead of the money rows (counted once).
- Not yet: impressions and clicks (the Marketing API's reports, a new eBay scope).
- Tests: core `ebay-ads.test.ts` (shared by sales, given back, on no order); db `ebay-ads.test.ts`
  (an order's fee by SKU, the rest untied, made again not added, isolation); e2e "ebay: bring in
  eBay's money…" (the ad fee is eBay ad spend, once).

### Advertising, slice 3: Walmart Connect

- **Bookalyze as a Walmart Connect API partner** (web `server/walmart-ads.ts`): every call is
  signed with the partner's private key (RSA-SHA256 over consumer ID, time and key version; core
  `walmartAdsSignedText`) and carries the partner token (env `WALMART_ADS_CONSUMER_ID`,
  `WALMART_ADS_PRIVATE_KEY`, `WALMART_ADS_KEY_VERSION`, `WALMART_ADS_TOKEN`,
  `WALMART_ADS_API_URL`; docs/SETUP.md → Walmart Connect). Without them the card says it isn't
  available on this server.
- **Linking** (Walmart channel page → **Walmart Connect**, admins, with payouts in the plan): the
  advertiser adds Bookalyze in Ad Center (Admin → API partners), then enters its advertiser ID;
  "Check and link" lists its campaigns to confirm access (a refusal says, next to the field, how
  to give it) and keeps a connection `walmart_ads` (no secret; settings advertiser and channel;
  migration `0093_walmart_connect` adds the provider and the `walmart_ads` ad source). Unlink
  keeps what came in. Audit `connection.created` / `connection.disconnected`.
- **The item report** (core `walmart-ads.ts`: `walmartAdsReportRequest`, `parseWalmartAdsSnapshot`,
  `parseWalmartAdsReport`, `nextWalmartAdsWindow`): `adItem` day by day, 30 days the first time
  and the last 15 every day after (attribution is 14 days), into `ad_metrics` as Sponsored
  Products (`source = 'walmart_ads'`), replaced by window like Amazon's (web
  `server/walmart-ads-sync.ts`: `syncWalmartAdsConnection`, `runWalmartAdsJob` in the daily and
  5-minute jobs). "Bring in ads now" waits up to ~45 seconds.
- **Items to SKUs:** Walmart's item ID is the listing; each new one is looked up once in the
  Marketplace catalog with the country's seller key (`POST /v3/items/catalog/search`, core
  `parseWalmartCatalogSku`) and kept on the SKU list (db `saveChannelSkuListingRef`,
  `knownListingRefs`; `saveChannelSkus` now keeps a listing ID a stock list doesn't send). Items
  the catalog doesn't know stay tied to no product; the toast counts them. So Profit by product
  takes each Walmart SKU's ad spend, ACOS and TACOS, as for Amazon.
- Built from Walmart's published API before a live account was seen: **check the first report
  against Ad Center** (field names, base URL).
- Tests: core `walmart-ads.test.ts` (signing text, request, snapshot states, JSON and CSV
  reports, catalog SKU, errors, the window); db `ads.test.ts` (item IDs kept on the SKU list and
  spend finding each SKU); e2e "walmart: link Walmart Connect…" (an advertiser without access
  refused, linked, ads in by item with one unmatched, Profit by product, unlinked).

### Security: password rules and the incident response plan

- **`docs/SECURITY.md`**: who has access (the owner only), minimum password requirements for
  people and systems, how credentials are kept, monitoring, and the incident response plan
  (contain, investigate, fix, notify: security@amazon.com within 24 hours for anything involving
  Amazon information, other providers, customers and regulators), records and yearly review.
  Written for the Amazon Ads API registration.
- **Password rules** (core `password.ts`: `PASSWORD_MIN_LENGTH` 12, `PASSWORD_MAX_LENGTH` 128,
  `passwordProblems`, `passwordError`): long enough, not common or guessable, not the person's
  name, email or "Bookalyze". Enforced on the server for sign-up, reset, change and set password
  (`server/password-policy.ts`, Better Auth `hooks.before`; `setPasswordAction` too), plus a check
  against Have I Been Pwned by k-anonymity that accepts the password if the service is down
  (`PASSWORD_BREACH_CHECK`, `off` in e2e). Every new-password field shows the rules ticking as
  they're met (`components/auth/password-rules.tsx`). Existing passwords keep working.
- Tests: core `password.test.ts`; e2e "a Google-only user can set a password…" (a common password
  and one made of the person's name are refused).

### Public API and MCP server for AI agents (2026-11-19)

Full reference: [`docs/API.md`](API.md). Public page: bookalyze.com/developers ("Bookalyze API + MCP:
for your apps, scripts and AI agents").

- **API keys, per person** (`api_keys`, migration `0099_api_keys`; `packages/db/src/api-keys.ts`).
  Made, named and revoked at **Account → API keys** (`/account/api-keys`, also in the account
  menu). The page and menu say keys are for your own website, apps and scripts as well as AI
  agents, with a "Use a key in your website, app or script" card (2026-12-20); guide
  `/guides/api-keys`.
  - Each key is read-only or read and write, for all companies or chosen ones, and expires after
    30/90/365 days or never.
  - The secret (`bka_` + 43 characters) is shown once with the `claude mcp add` command. Only its
    SHA-256 hash is stored.
  - RLS keeps the rows private to their owner (`withUser`). Lookups go through the SECURITY DEFINER
    `api_key_lookup` and `api_key_touch`.
  - The cap is 25 active keys per person. Keys can't manage keys: the actions refuse under an API
    key.
- **One operation registry, two front doors** (`apps/web/src/server/api/`). The ~45 operations in
  `ops/*.ts` serve both REST at `/api/v1` (OpenAPI at `/api/v1/openapi.json`) and MCP tools at
  `/api/mcp` (Streamable HTTP, stateless, JSON responses).
  - They cover: companies; chart of accounts; transactions (list/search, add, edit/categorise,
    delete, reviewed, transfer match/unmatch); journal entries (incl. multi-currency and owner
    contributions/drawings) and reversals; contacts; bank accounts with balances and last
    reconciled; reconciliation start/tick/finish/cancel/undo; bank feed sync; CSV statement upload
    (dry run first); receipts; every report; purchase orders and their payments.
  - **Everything else the browser does:** `GET /actions` and `call_app_action` call any of the
    ~200 org server actions, from a generated catalog.
- **Security.**
  - A key runs *as its person*: `runAsApiKey` puts a principal in AsyncLocalStorage, and
    `getSession()` returns that person. So every server action, role check, closed period,
    reconciliation lock and `audit()` applies unchanged.
  - On top of that: the key's scope (403 `insufficient_scope`; MCP hides write tools from read-only
    keys), its companies (others are 404), and the plan's read-only modules (403
    `module_read_only`; `guardWrites` only covers browser POSTs, so the API checks `mayChange`
    itself).
  - Also: zod on every input, 300 requests a minute per key, a 4.5 MB body limit, `no-store`
    responses, and an Origin check on MCP.
  - Every write is audited with `audit_logs.api_key_id`.
- **Neon free plan:** no polling, crons or background work. Everything runs on request, and
  `last_used_at` is written at most once a minute per key.
- **Sign in with Bookalyze (OAuth 2.1, MCP authorization 2025-06-18).** `claude mcp add --transport
  http bookalyze …/api/mcp`, then `/mcp` → sign in: no key to copy.
  - Discovery (RFC 9728 `/.well-known/oauth-protected-resource/api/mcp`, RFC 8414), dynamic
    registration (public clients), PKCE S256 only, `resource` checked, refresh rotation, revoke.
  - Consent screen `/oauth/authorize`: read/write, companies, lifetime; can't be framed; approving
    only in the browser session. A grant is an `api_keys` row with `client_id` (1-hour access
    token, rotating `bkr_` refresh token), shown as a connected app with **Disconnect**.
  - Tables `oauth_clients`, `oauth_codes`; SECURITY DEFINER `oauth_refresh`, `oauth_revoke` (all in
    `0099_api_keys`). Code: db `oauth.ts`, web `server/oauth.ts`, `server/oauth-request.ts`,
    `app/oauth/*`, `app/.well-known/*`. Details: `docs/API.md` → Sign in with Bookalyze.
- **Connect ChatGPT, Claude or Gemini (the headline feature).** **Settings → AI assistants**
  (`/o/<slug>/settings/ai-assistants`, and `/account/ai-assistants` from the account menu).
  - A card per assistant: **Connect** copies the MCP link and opens the assistant's connector page,
    with its steps and who can use it. Developer tools: Add to Cursor and Add to VS Code links, and
    commands for Claude Code and Gemini CLI.
  - The page shows which assistants are connected, with **Disconnect**. Home nudges until one is.
  - **Reconnect reminders**: a week before an assistant's access ends, and for 30 days after it has
    ended, home and Settings → AI assistants say so, with how to reconnect. Each can be dismissed
    (a cookie, `bk_ai_reminders`, no database write); "ends soon" and "has ended" are separate, so
    dismissing the first still warns when it ends. A live connection with the same name clears it.
    Logic: `assistantReminders()` in core (tested).
  - **App directories** (docs/AI-DIRECTORIES.md): what to submit to Claude's Connectors Directory,
    ChatGPT's Plugin directory (package in `integrations/chatgpt-plugin/`) and Google's Connected
    Apps preview. `CLAUDE_/CHATGPT_/GEMINI_DIRECTORY_URL` switch **Connect** to the listing once
    approved; until then Claude opens its add-connector form prefilled. MCP app actions are two
    tools (`read_app_action`, `call_app_action`) so each tool is plainly read-only or not.
    `/.well-known/openai-apps-challenge` serves `OPENAI_APPS_CHALLENGE`. Privacy policy: new "AI
    assistants and API access" section.
  - The MCP server sends its name, website and icons (`/connector-icon.png`, 256 px, under 10 KB
    for ChatGPT's icon field) in `serverInfo`, and the ChatGPT steps offer the icon to download.
  - One list for the app and the site: `packages/core/src/site/assistants.ts`.
  - OAuth made to work with hosted assistants: confidential clients (`client_secret_post`/`basic`,
    a hashed `bks_` secret in `oauth_clients.secret_hash`), Basic client auth, unknown scopes ignored.
  - Marketing: home hero and an "AI" section with a chat preview, top nav "AI assistants",
    `/features/ai-assistants`, an "AI assistants" guide category (connect ChatGPT/Claude/Gemini,
    month-end in conversation, safety), the footer and the FAQ.
- Tests: db `api-keys.test.ts` (format, hash-only storage, resolve, revoked/expired, RLS privacy,
  cap) and `oauth.test.ts` (PKCE, single-use codes, refresh rotation, expiry, revoke, one
  connection per app, stale clients, confidential clients); core `assistants.test.ts`; e2e
  "api keys: …" and "ai assistants: connect Claude from settings, sign in with Bookalyze, refresh
  and disconnect".

### Advertising, slice 1: profit after ads (Amazon Ads)

Design and reasoning: **`docs/ADS.md`** (the model, reconciliation with the books' ad fees,
Sponsored Brands, the numbers and the edge cases). Owner setup: `docs/SETUP.md` → Amazon Ads.
Analytics only, for profit: no keywords, search terms, placements, bids or budgets.

- **One store for every marketplace's ads** (migration `0089_ad_metrics`): `ad_metrics` (per
  channel, source, ad type, day, campaign and SKU: spend in the ads account's currency and in the
  main currency at that day's rate when known, impressions, clicks, attributed sales, orders and
  units, attribution window; `sku` null for Sponsored Brands; unique with nulls not distinct) and
  `ad_report_requests` (Amazon's asynchronous reports: pending, done, failed). A sync **replaces**
  a channel's rows of one source and ad type for the days it fetched (db `replaceAdMetrics`), so
  late attribution changes and removed campaigns win. An ASIN without a SKU finds it in
  `channel_skus`. Connection provider `amazon_ads`.
- **Amazon Ads API** (`server/amazon-ads.ts`, core `commerce/amazon-ads.ts`): Bookalyze's one Ads
  app (`AMAZON_ADS_CLIENT_ID`, `AMAZON_ADS_CLIENT_SECRET`), consent like eBay's (signed state and a
  browser cookie; `/api/amazon-ads/callback`), one connection per Ads region with its profiles in
  settings; profiles match channels by `accountInfo.marketplaceStringId`. v3 reports:
  `spAdvertisedProduct` (per SKU, 7-day attribution) and `sbCampaigns` (per campaign, 14 days),
  daily, gzipped JSON, at most 31 days each; a duplicate request (425) reuses Amazon's report.
- **Sync** (`server/amazon-ads-sync.ts`, core `nextAmazonAdsWindow`): 60 days back first, then
  every day the last 15 days again. The daily job asks; the 5-minute order job collects reports
  Amazon has finished; a report pending over 6 hours is failed and asked again. On the Amazon
  channel's page: **Amazon Ads** (Connect, Bring in ads now (waits about 45 s), Connect again,
  Disconnect; the ads account, other marketplaces the login covers, "Ad spend in through",
  reports being made, Amazon's last refusal). Connecting asks for the first reports at once
  (`after()`).
- **Channel profit → By product** (`/commerce/profit/products`, `server/product-profit.ts`): per
  channel, each SKU's units and sales (order lines bought in the period, cancelled left out, less
  promotions; db `skuSalesForProfit`), its share of what the marketplace leaves before ads (the
  **keep rate**: the amounts on orders only, with the books' advertising added back, over sales
  measured like the products' (after promotions when the order lines take them off), from the
  same settlements and transactions as Channel profit, `server/channel-totals.ts`; a SKU with 5+
  units in Amazon's settlements by SKU uses its own orders' rate, one with fewer Amazon's fee
  estimate for its listing (kept on `listing_prices` when Inventory → Prices reads prices; core
  `estimatedKeepRate`) less its own refunds; the last 90 days when the
  period has none), units given away (Vine, 100% off: core `giveawayCosts`) and the account's own
  costs (storage, the selling plan; core `accountCosts`) as their own lines, not in any product, a note of the sales after the last settlement (estimated at
  the same rates), its product cost (units × `listingCost`, bundles
  summed), and its spend from the ads reports. Core `skuProfit`: profit before and after ads (and
  per unit), ACOS, TACOS, ROAS, **break-even ACOS**, organic share, CPC, conversion, **break-even
  CPC**, margin, and a verdict (Losing money, Ads eat the profit, Ads with no sales, Ads cost more
  than they earn, Cost missing, Healthy), worst first. Summary cards in the main currency (profit
  after ads, ad spend and TACOS, products losing money and what they lost, ads with no sales).
  Sponsored Brands is its own line per channel, not allocated. A channel without ads reports
  shows the books' advertising as that line, so its products' profit isn't overstated. At the
  bottom: the books' advertising beside the reports' total and the difference. Download CSV
  (`/api/o/[slug]/commerce/product-profit`, core `productProfitCsvRows`).
- **Channel profit** gains muted rows **Ad spend in the ads reports** and **TACOS** (comparison
  only: Profit still counts the books' advertising) and a **By product** button.
- **Public site**: feature page **Profit after ads** (`/features/profit-after-ads`), a Home card
  and a pain; a guide category **Advertising and profit** (`profit-after-ads`,
  `connect-amazon-ads`, `acos-tacos-break-even`, `ads-in-your-books`, `ads-data-and-limits`) and
  the playbook `fix-products-losing-money`; Channel profit's and "Are you losing money?"'s guides
  point to it. Every guide and feature is also Markdown for AI assistants: `/llms.txt` (index,
  llmstxt.org format), `/llms-full.txt`, and `/guides/<slug>.md`, `/features/<slug>.md`
  (rewrites to `guides-md`, `features-md`; `lib/markdown.ts`), linked from Guides.
- Tests: core `ads.test.ts` (keep rate, profit maths with a property test that after = before −
  spend, verdicts, sorting, summary, merging, Amazon's tokens, profiles, report requests,
  statuses, rows, windows, CSV); db `ads.test.ts` (replace by window and ad type, SKU from ASIN,
  main-currency spend, period sums, SKU sales without cancelled orders, report state, isolation);
  marketing `markdown.test.ts`; e2e "ads: connect Amazon Ads, bring in ad spend, and see each
  product's profit after ads" with `e2e/amazon-ads-mock.mjs` (port 4016).

### Advertising, slice 2: SKU profit and loss, exact

Design: `docs/ADS.md` §6b. **Commerce → Channel profit → By product → Profit and loss, line by
line** (`/commerce/profit/products/pnl`; one SKU at `…/pnl/[sku]`).

- **Amazon settlements by SKU** (migration `0092_settlement_sku_lines`): `settlement_sku_lines`
  (per settlement: order, SKU, kind, amount, units from `quantity-purchased`, first posted day;
  no order and no SKU = the account's fees; RLS) and `settlements.sku_detail_at`. Core
  `parseSettlementReport` also returns `skuLines`; db `saveSettlement` keeps them,
  `saveSettlementSkuLines` (replace / complete) for uploads in parts
  (`uploadSettlementSkuLinesAction`, 1,500 lines a call, after `uploadSettlementAction`).
  **Refill**: the sync downloads again the reports of settlements without detail
  (`reportsWithoutSkuDetail`; looks back the full 90 days while there are any) and fills only
  their lines (`settlementByExternalId`): nothing in the books changes. Older ones: upload the
  flat file again. Only the flat file and the API's report fill them; the date range transaction
  report doesn't yet.
- **Rows by SKU** (db `sku-pnl.ts`): `skuOrderLines` (period's order lines, the order's refund
  shared by item price, returned units from `order_refunds`), `amazonSkuRows`,
  `noonSkuMoneyRows` (partner SKU), `ebaySkuMoneyRows` (by order), `walmartSkuMoneyRows` (PO,
  SKU and quantity columns by name, `walmartSkuColumns`; reports up to 45 days after the
  period): amounts on the period's orders, or on no order the company has and dated in the
  period. `postedUnitCosts` (lot consumptions of posted COGS months, per channel, month and
  product), `adSpendByDay`, `fxRatesForDays` (each day's rate in one read; `server/fx.ts`
  `dayRates` fetches Bank of Canada's for the range when a day has none).
- **Core `commerce/sku-pnl.ts`**: `channelSkuPnl` (settled lines actual; unsettled at the SKU's
  settled fee rates, else the channel's, else the keep rate; rows on an order with no SKU shared
  by item price; account fees shared by units; COGS posted or next unit; ads, the last 14 days
  estimated; Sponsored Brands own line or shared by ad sales; the books' ad charges only without
  ads reports), `summarizeSkuPnl` / `totalSkuPnl` (per SKU in any currency through a converter;
  profit, margin, per unit, TACOS, actual share), `skuWaterfall`, `splitUnits` (exact shares),
  `skuPnlCsvRows`.
- **Screens** (`server/sku-pnl.ts`): cards (profit, sales with units sold and returned, ad spend
  and TACOS, x% actual), a table per SKU worst first with ≈ on estimated amounts, a channel
  picker (All channels in the main currency at each amount's day's rate, or one channel in its
  own), a Sponsored Brands choice (own line, shared by ad sales), notes for settlements without
  detail, channels estimated by keep rate, ads not connected and amounts without a rate. One
  SKU: a waterfall and By channel (each line per channel in its currency). Download CSV
  (`/api/o/[slug]/commerce/sku-pnl`). By product links to it. Public guide
  `sku-profit-and-loss`.
- **Checked on Kazomo's live data** (2026-10-22): Amazon.ca's and Amazon.ae's settlements refilled
  by SKU from the Reports API, Noon UAE read by partner SKU; their per-product fees match the settlement's own lines. A channel with no fees to
  go by (switched off, so its settlements aren't read, and no keep rate) shows its fees, profit
  and actual share as "—" with a note, not 0.00 and 100% actual; a switched-off or disconnected
  channel's settlements are filled only by uploading their flat files, and the note says so.
- Tests: core `sku-pnl.test.ts` (SKU lines from the flat file, Amazon's kinds, settled and
  estimated lines, keep rate, shares by item price and units, orders not in Bookalyze, posted and
  next-unit COGS, ads and Sponsored Brands, the books' ads, property tests that lines add up to
  profit and shares to the whole, Noon, eBay and Walmart readers, waterfall, CSV); db
  `sku-pnl.test.ts` (lines kept and read by period, refill without changing the settlement, upload
  in parts, isolation, refund shares, Noon by partner SKU, posted unit costs, day rates); e2e "sku
  profit and loss" (the mock settlement now has `sku` and `quantity-purchased`).

### Phase 4c, slice 8: FBN stock (Noon's FBN inventory ledger)

- **Same movements as Amazon's FBA ledger:** core `parseNoonLedger` reads Noon's
  `fbn_inventoryv2_ledgerdetailedview` (transaction_date, transaction_type, reference_nr,
  reference_type, country_code, warehouse_code, nfsku, sku, partner_sku, inventory_condition,
  quantity_delta…) into `LedgerEvent`s: SKU = partner_sku (else Noon's sku), date from
  transaction_date (ISO or day/month/year), warehouse, condition, reference, country, and
  `reason` = "transaction type · reference type". `noonLedgerEventType` reads the types by their
  words: removals and partner/seller returns → VendorReturns; other returns → CustomerReturns;
  lost, found, damaged, disposal, adjustment, cycle count, QC fail… → Adjustments; transfers;
  inbound/receipts; outbound/orders → Shipments; anything else → Other (changes nothing).
  Kazomo's actual labels weren't known when this was built: the words are a best reading, and
  types not read show on Stock movements ("Movements not counted yet") to be mapped later.
- **Stored with Amazon's** in `inventory_ledger_events` (no migration): db `importNoonLedger`
  puts each row on the company's Noon channel for its `country_code` and moves every Noon
  channel's `ledger_synced_through` forward (a country with no movements had none); rows for a
  country not added are left out and named. `ledgerChannels` now lists Amazon and Noon
  channels (with kind and country); `ledgerOtherTypes` lists types not read.
- **So cost of goods sold counts them as for Amazon:** customer returns come back as a lot at
  the month's cost, net adjustments are written off (or found), and a Noon month waits until
  its ledger is in through the month's end.
- **Bringing it in** (server `noon-ledger.ts` `syncNoonLedger`): the export API like the
  transaction view (a year back, a month per export, then the last weeks again; state in the
  connection's `settings.ledger`; inputs from Noon's description, else from_date/to_date). On
  Stock movements: "Bring in from Amazon and Noon" (or either), and **Upload a ledger file**
  takes Noon's file too (told apart by `quantity_delta`; every row to its country). The daily
  job brings it in for companies whose key can download it and that have Inventory on.
  Amazon's ledger sync now runs for Amazon channels only (Noon and eBay channels used to make
  it stop with "This marketplace no longer exists").
- **Noon's stock and its ledger checked** (`fbn_inventoryv2_ledgersummaryview`, the summary
  view): core `noon-stock.ts` (`parseNoonStockSummary`: rows by day, warehouse, partner SKU and
  condition, each movement column kept; `noonLedgerMismatches`). Stored in `noon_stock_days`
  (migration `0060_noon_stock_days`, RLS; a day brought in again replaces the row). It has no
  country: a warehouse finds its Noon channel through the detailed ledger's warehouse codes
  (else the company's only Noon channel). db `noon-stock.ts`: `importNoonStockDays`,
  `noonStockByProduct` (sellable and other units on the summary's latest day, linked SKUs ×
  units), `noonLedgerCheck` (per day and SKU, closing − opening against the detailed ledger's
  movements, on the days both cover: up to the day every active Noon channel's ledger is in
  through). Server `syncNoonLedger` brings the summary in after the detailed ledger with the
  same export loop (`runExport`; state in `settings.summary`), where the key can download it;
  the detailed ledger goes first, since cost of goods sold waits on it. **Upload a ledger file**
  takes the summary too (told apart by `opening_quantity`/`closing_quantity`).
- On Stock movements: **Your stock against Amazon's and Noon's** has an "At Noon" column (units
  not sellable shown under it; the difference beside your lots is against both marketplaces),
  and **Noon's numbers checked** lists the days and SKUs where Noon's two reports disagree (up to
  20, with a count), or says they agree.
- Not yet: FBP stock (the seller's own).
- Tests: core `noon-ledger.test.ts` (types, rows, keys, stock changes) and `noon-stock.test.ts`
  (summary rows, mismatches); db `noon-ledger.test.ts` (rows per country, every country in,
  missing countries named, cost of goods sold sees Noon's returns and losses, types not read)
  and `noon-stock.test.ts` (days replaced, stock per product through each warehouse's channel,
  the check on the days both cover); e2e "noon: connect…" brings the ledger and its summary in
  from the mock (`fbn_inventoryv2_ledgerdetailedview`, inputs described as a JSON schema; the
  summary disagrees on one day last month), then uploads a summary file.

### Phase 4f, Orders API PR 6: uploading an orders file (2026-12-17)

A custom site's channel page takes a spreadsheet of orders (CSV), for a site with no developer to
connect the API, or for its older orders. Each order goes through the API's own checks
(`checkWebsiteOrder`) and is saved like one the site sent (`saveWebsiteOrder`), so the file and the
API accept the same orders and replace each other's copies.

- **The file** (core `commerce/website-orders-file.ts`): one row per order line, the API's field
  names as headers (`ORDERS_FILE_COLUMNS`, with a description and example each; any case, spaces
  and underscores ignored; other columns ignored and never saved). The order's own columns go on
  its first row; later rows repeat them or leave them empty, and a clash refuses the file. Dates
  without an offset (`2026-12-01`, `2026-12-01 14:30`) are read in the company's time zone
  (`zonedInstant`); amounts may have a sign or thousands commas; statuses and payment methods may
  use spaces. One fee (`fee`), one payment (`paymentMethod`, for the whole total) and one refund
  (`refunded`, id `refund`) per order. No `updatedAt`: each upload is the newest copy. Limits:
  5,000 rows, 1,000 orders, 4 MB. `fileProblem` points an API field's problem at the file's row
  and column. `ordersFileTemplate()` is the downloadable template (one order of two lines).
- **The action** (`ordersFileAction` in `commerce/site-actions.ts`): owners and admins; the browser
  sends the file gzipped (900 KB, like Walmart's settlement upload); needs the start date. Without
  `save` it's a dry run: new / already in / left out / refused for each order. With `save` all
  orders are written in one transaction and the upload is audited (`orders.imported`, with the
  counts). It takes form data, so it isn't in the API's action catalog.
- **The screen** (`channels/orders-file.tsx`): on the custom site's page whether or not it's
  connected: Template, Choose a file, then the preview (counts, the first note, refused orders with
  row and column) and "Bring in N orders".
- **Docs:** the guide's "Upload an orders file" section (the column table is tested against
  `ORDERS_FILE_COLUMNS`), and the site's "Not yet" lists no longer mention it.
- Tests: core `website-orders-file.test.ts` (the template is an order the API accepts, headers,
  grouping and clashes, times and amounts, problems mapped to rows). Checked in the app on a
  scratch database: a file of four orders (two new, one before the start date, one refused with
  its row), then a second file (one new, one updated, one unchanged), the Orders page and the audit
  log, at 1100 px light and 390 px dark.

### Phase 4f, Orders API PR 5: the guide on bookalyze.com (2026-12-17)

The developer guide is now a page on the public site, made from one Markdown file:
`apps/marketing/src/content/developers/orders-api.md` (moved from `docs/ORDERS-API.md`, which is now
a pointer). Edit the guide there; the page, its Markdown copy and the code comments all follow it.

- **The page** (`/developers/orders-api`, `app/developers/orders-api/page.tsx`): `lib/orders-api-doc.ts`
  reads the file at build time with `marked`'s lexer and splits it at its H2 headings, with
  GitHub's heading ids, so the guide's own `#…` links work on the page. `components/api-doc.tsx`
  draws the tokens: headings with anchors, code samples with their language or file name and a Copy
  button (`components/code-block.tsx`), and `marked`'s HTML for the rest, styled with Tailwind
  selectors. The H3s of "Code examples" (TypeScript, PHP, Python) become a language switch; a link
  to a heading inside a hidden language opens it. Copy falls back to selecting the code when the
  browser refuses the clipboard. The contents list is sticky on wide screens and folds away on
  phones; the guide's hand-written "On this page" list is dropped.
- **For AI assistants:** `/developers/orders-api.md` (rewritten to `app/developers-md/orders-api`),
  the guide as it is with a line pointing to its page; listed in `llms.txt` and included in
  `llms-full.txt`. In the sitemap.
- **The rest of the site:** custom-built sites are `connected: true` with `api: true` in
  `content/websites.ts`: "Orders by API" on the store cards, a store page that leads to the guide,
  and new copy (steps, what comes in, FAQ). The Online stores page, features and the
  "add-your-website" guide no longer say custom sites' orders come next; only uploading an orders
  file is "Not yet" (PR 6). `/developers` has an Orders API section.
- **The app** links to the guide from the custom site's channel page (`ORDERS_API_DOCS_URL`).
- Tests: `lib/orders-api-doc.test.ts`: the sections, every `#…` link lands on a heading, no two
  headings share an id, the language switch has its three clients, nothing says "not live" or links
  into the repository, and the Markdown copy names its page. Checked in the browser at 1280 px
  (light and dark) and 390 px: no sideways scrolling, links into PHP and Python open their tab.

### Phase 4f, Orders API PR 3: the custom site's screens (2026-12-17)

A custom-built site's channel page now connects it to the Orders API (`channels/custom-site.tsx`,
actions in `commerce/site-actions.ts`, owners and admins, `CONNECTION_AREA`, all audited).

- **Connect the site:** step 1 is the start date (`ordersFrom`; orders placed before it are
  `skipped`). Step 2 names a key and makes it. That also makes the site's `orders_api` connection
  (`ensureOrdersApiConnection`), so "What runs the site?" is locked until it's disconnected.
- **The key is shown once**, with the channel URL (`BETTER_AUTH_URL` + `/api/v1/companies/{slug}/
  channels/{host}`) and a ready-made `curl` to check the connection, each with Copy.
- **Connected:** last order received, start date (changeable), orders sent, and the last refusal
  in words (`connections.last_error`). Switched off, it says the site's orders are refused. The
  channel URL has Copy. The site keys list shows name, prefix, last used, made by (with
  `listChannelKeys` now giving `createdByName`), and Revoke (two clicks). New key goes up to five.
- **Disconnect** (`disconnectOrdersApi`, two clicks) revokes every key, marks the connection
  disconnected and takes it off the channel. The orders stay.
- **Delete its orders** (`deleteWebsiteOrders`, two clicks) is there whenever the site has sent
  orders, connected or not. Refused once a cost of goods sold month counts them.
- **Badges:** Connected; Needs attention when the last order was refused or the channel is off;
  Not connected. The Channels list shows the same, since `listWebsiteConnections` now includes
  `orders_api` (a refusal reads as `error`).
- **Orders page:** the "Connect a marketplace first" and start-date screens show only while the
  company has no orders, so a company whose only channel is a custom site sees its orders. With no
  connection Bookalyze reads from, the "Up to date as of" line is hidden. `orderSyncChannels` needs
  a secret, so custom sites stay out of "Bring in new orders".
- `ORDERS_API_DOCS_URL` in `custom-site.tsx` was null until PR 5 published the guide. The guide's
  Quickstart and go-live checklist now describe this screen.
- Tests: db `website-orders.test.ts` adds the connection, count, disconnect and Channels list
  status (17 tests in the file; passed against a scratch database). I checked the screens in the
  app on a scratch database: connecting, the key shown once, its `curl`, a received and a refused
  order, a second key, deleting test orders, disconnecting (the old key then gets 401), the
  Orders page with only a custom site, and the order's page, at 800 px and 390 px, light and dark.

### Phase 4f, Orders API PR 2: the endpoints (2026-12-16)

The five endpoints of `docs/ORDERS-API.md`, under `/api/v1/companies/{company}/channels/{channel}`:
`GET` (check the connection), `PUT orders/{orderId}`, `POST orders/batch` (up to 100),
`GET orders/{orderId}`, `GET orders`. Keys can't be made from a screen yet (PR 3), so nothing
uses them in production.

- **Their own router** (`apps/web/src/server/api/site-orders.ts`; `handleRest` tries
  `matchSiteRoute` first). They're not `ops/` operations: a site key never runs as a person and
  never reaches `execute()`, another operation or MCP. `authenticate()` refuses a `bkw_` key with
  403 `insufficient_scope` everywhere else.
- **Site key:** `resolveChannelKey`; unknown or revoked → 401, channel switched off → 409. The
  company is `loadSystemOrgContext(key.orgId)`; the URL's company slug and channel host
  (`websiteHost`, so `www.` and capitals don't matter) must be the key's own, else 404. Last used
  is touched without waiting.
- **Personal key:** as for other routes (read for `GET`, read and write for sending), through
  `getOrgContext`; sending also needs an owner or admin.
- **Gates, for both:** commerce off or no profile → 409; sending on a plan where commerce is
  read-only (`mayChange(…, CONNECTION_AREA)`) → 403 `module_read_only`; sending to a channel
  that's switched off or run by Shopify/WooCommerce → 409 `channel_inactive`.
- **Answers:** a refused single `PUT` is 400/422 with `details.fields`; a batch is always 200 with
  per-order `failed` results and the counts (`saved` = created + updated + valid). Removed refunds
  come back as `refund_removed` warnings. Activity and the last refusal go on the `orders_api`
  connection (`noteOrdersApiActivity`, never for a dry run); `GET` channel shows it as
  `lastReceivedAt`. Unknown query and body fields are refused by name.
- **Rate limit:** `checkRateLimit()` (core.ts), shared with personal keys: 300 a minute a key, 429
  with `Retry-After`. `ApiError` can now carry headers.
- **OpenAPI:** `site-openapi.ts` adds the paths, the order's JSON Schema (limits from core), the
  docs' example order and a `siteKey` bearer scheme.
- **Core:** unknown fields are reported after the others, so the message names a real field first;
  `websiteOrderOut()` gives an order read back its documented field order (jsonb sorts keys).
  Example dates moved to November 2026 so none is in the future.
- **Checked against a real server** (a scratch database, dropped after): every request and response
  in `ORDERS-API.md` matches exactly, the docs' Python, PHP and TypeScript clients work, and the
  refusals above (wrong company, other channel, revoked key, read-only key, member, switched off,
  WooCommerce channel, 101 orders, unknown fields, 429) answer as described. There are no route
  tests yet: the db tests cover the storage.

### Phase 4f, Orders API PR 1: order rules, site keys and storage (2026-12-16)

The first of six PRs for custom-built sites sending their own orders (plan:
`docs/ORDERS-API-PLAN.md`; developer docs, still marked "not live yet": `docs/ORDERS-API.md`).
Nothing is reachable from outside yet: the endpoints come in PR 2.

- **Order rules** (core `commerce/website-orders.ts`): `checkWebsiteOrder()` checks an order as
  the docs describe it, with the docs' messages (400 for the shape, 422 for numbers that don't
  agree). Unknown fields are refused at every level, so no customer details get in. Amounts are
  decimal text, checked in BigInt: the total must match the parts within 5 of the currency's
  smallest unit (`total_rounded` warning), the tax breakdown must match the tax on lines,
  shipping and fees, refunds can't exceed the total or the units ordered. `updatedAt` more than
  10 minutes ahead is refused; left out, it's the time received. Warnings: `missing_sku`,
  `currency_differs`. `websiteOrderRows()` maps to the shapes every channel keeps: lines as
  `line:<id>`, fees as `fee:<id>` with no units, shipping on the first line, the order discount
  spread by line value (`spreadOrderDiscount`, remainder on the last line), refunds one row a
  refunded line plus one for the rest. Statuses: pending → Pending, paid → Unshipped,
  partially_shipped → PartiallyShipped, shipped → Shipped, cancelled → Canceled. The docs'
  example order is `website-orders.examples.ts`.
- **Site keys** (`channel_keys`, migration `0119_website_orders_api`): `bkw_` + 43 characters,
  owned by a custom website channel (not a person), SHA-256 hash only, up to five live per
  channel, revoked not deleted. Tenant RLS; `channel_key_lookup()` / `channel_key_touch()`
  (SECURITY DEFINER, like `api_key_lookup`) find a key by hash before the company is known and
  say whether its channel is switched off. db `website-orders.ts`: `createChannelKey`,
  `resolveChannelKey`, `touchChannelKey`, `listChannelKeys`, `revokeChannelKey(s)`.
- **Storage:** `orders.website_order` (jsonb) keeps the order as last sent. `saveWebsiteOrder()`
  locks the order and keeps the newest copy by `updatedAt`: older → `skipped` (`older_copy`);
  same time and contents → `unchanged`; same time, other contents → `updated` (last sent wins);
  newer with the same contents → `unchanged`, but `updatedAt` moves on so a late copy can't win.
  The order, lines and refunds are written together and refunds the copy leaves out are removed
  (it doesn't reuse `saveRefunds` / `saveOrdersWithItems`, which keep old refunds and can update
  lines without the order). Orders before the channel's `ordersFrom` are `skipped`
  (`before_start_date`); `dryRun` writes nothing. `getWebsiteOrder`, `listWebsiteOrders`.
- **The site's connection:** `connections.provider` `orders_api` (no secret,
  `settings.channelId`), made by `ensureOrdersApiConnection`; `noteOrdersApiActivity` records
  orders received or the last refusal, at most once a minute.
- **Deleting test data:** `deleteWebsiteOrders()` deletes the orders a custom site sent (lines,
  refunds, review requests and invoices cascade), keeping the channel and its keys; refused once
  a cost of goods sold month is posted for the channel. Removing the channel also deletes its
  keys (cascade) and disconnects its `orders_api` connection. Screens for both come in PR 3.
- Tests: core `website-orders.test.ts` (25), db `website-orders.test.ts` (16; passed against a
  scratch database, run in CI).

### Phase 4f, slice 2: WooCommerce and Shopify sites connected (2026-12-14)

- **The owner's own key, pasted** (no public app, no callback, nothing to get approved): a
  website channel's page has **Connect WooCommerce** or **Connect Shopify** with the steps.
  One connection per site (`connections.provider` `woocommerce` / `shopify`,
  `settings.channelId`; migration `0117_website_connections`), the key sealed in the vault.
  Test connection, Replace key and Disconnect work as for Walmart; a connected site's "What
  runs the site?" is locked until it's disconnected; removing the channel forgets its key.
  The Channels list shows Connected / Needs attention.
- **WooCommerce** (core `woocommerce.ts`, server `woocommerce.ts`, `woocommerce-orders.ts`): a
  read-only REST key (WooCommerce → Settings → Advanced → REST API), sent as HTTP Basic over
  https to `<store>/wp-json/wc/v3`. The store's address can include a folder; a site that only
  answers with (or without) `www` is found once at connect and that address is kept
  (`settings.baseUrl`). Orders by creation date the first time, by `modified_after` afterwards,
  100 a page, oldest ID first; the page number is the cursor. **Every window starts 15 hours
  early** (`WOO_WINDOW_MARGIN_MS`): WooCommerce before late 2026 shifts a GMT boundary by the
  store's time zone and silently drops orders (woocommerce#69714); reading an order twice
  changes nothing. Line amounts are before tax, as WooCommerce reports them; a line without a
  SKU links by `#<variation or product id>`; fees are lines with no units; shipping goes on
  the first line. Refunds are read per refunded order (`/orders/{id}/refunds`): one row a
  refunded line, one for the rest (shipping, goodwill). Errors say what to do in WordPress
  (key revoked, no Read permission, Plain permalinks, a security plugin answering with a web
  page).
- **Shopify** (core `shopify.ts`, server `shopify.ts`, `shopify-orders.ts`): the owner makes an
  app for their own store in Shopify's Dev Dashboard (scopes `read_orders` and
  `read_all_orders`), installs it and pastes its **Client ID and secret**; Bookalyze exchanges
  them for a 24-hour token (client credentials grant; kept in memory, renewed five minutes
  early, never stored). An older admin-made custom app's `shpat_` token works too (those can't
  be made since 2026-01-01). The store is its `*.myshopify.com` address, never a custom
  domain. Admin GraphQL `2026-10` (`SHOPIFY_API_VERSION`: move it forward once a year). Orders
  by `created_at` the first time, `updated_at` afterwards, 12 a page (halved when Shopify says
  a page costs too much); a long order's remaining lines and a refunded order's refunds are
  read one order at a time. Test orders are left out. Tax-inclusive stores have the tax taken
  out of line prices, so prices are before tax like every channel's; shipping tax is what's
  left of the order's tax after its lines. The order ID kept is the number the owner knows
  (`#1001` → `1001`). Without `read_all_orders` Shopify shows only the last 60 days: the card
  says so. A store selling in another currency than the channel's gets a warning.
- **Status words:** Woo pending / on-hold → Pending, processing → To ship, completed and
  refunded → Shipped, cancelled / failed → Cancelled. Shopify: cancelled or voided →
  Cancelled; fulfilled → Shipped (sent wins over paid, for cash on delivery); partly
  fulfilled → Partly shipped; else To ship.
- **Sync:** nothing new scheduled. Both go through `syncChannelOrders` (by
  `connection.provider`), so the existing orders job and the Orders screen's "bring in orders
  from" and Sync cover them (`ORDER_PROVIDERS`). Nothing posts to the books yet.
- **Calls to an address a person typed** go through `server/outbound.ts` `publicFetch`: https
  on port 443 only, the host must resolve to public addresses (no private, loopback or
  link-local ranges), redirects are never followed (a www redirect is offered as the address
  to connect with), 20-second timeout. Shopify calls only ever go to `*.myshopify.com`.
- **Shopify refusals** (`server/shopify.ts`, a 403 or `ACCESS_DENIED`) show and log Shopify's
  own words, since it refuses for more than one reason. Orders are "protected customer data"
  at Shopify: beside `read_orders` the app needs that access, chosen in the Dev Dashboard under
  the app's Settings → Access requests (the message says so when Shopify's reason is "not
  approved to access…"). `read_all_orders` needs Shopify's approval first for an app in a
  Partner organization; a merchant's own app adds it freely. First production test
  (2026-12-15): WooCommerce verified end to end locally; a Partner-organization Shopify app
  connected but its orders were refused until Protected customer data access was saved.
- **Shopify, tested end to end in production (2026-12-16)** on a dev store, company "Shopify
  Test Co": add channel (the myshopify address picks Shopify) → Connect Shopify (Client ID and
  secret) → choose a start date → five orders in, totals right, ship-to region read with level-1
  access. Then fulfilled, part-fulfilled, part-refunded, cancelled-with-refund and
  refunded-in-full orders in Shopify; Bring in new orders brought each status and refund in.
  Products made from the SKUs in one click, opening stock lots, Stock and Cost of goods sold
  read the shipped units. Fixed from it: an order discount (not on a line) is read from
  `totalDiscountsSet`/`discountAllocations` and kept on the first line; units refunded before
  shipping (`nonFulfillableQuantity`) are neither shipped nor open, and an order refunded in
  full with nothing shipped is Canceled; Orders' refunded total leaves cancelled orders out,
  as its sales do; Shopify and WooCommerce re-sync after a minute, not ten (Amazon keeps ten);
  lines with no SKU aren't "unlinked" in cost of goods sold; "how long ago" on Orders counts
  calendar days in the company's time zone; Products, Stock and Add opening stock only talk
  about Amazon and Noon to companies that sell there; the connect steps include Protected
  customer data. Shopify refunds restocked as a return (`refundLineItems.restockType = RETURN`) are
  saved as `CustomerReturns` rows in `inventory_ledger_events` (key `shopify-restock:<refund>:<n>`,
  `parseShopifyRestocks`), so Stock adds them back and cost of goods sold takes them off at
  cost; `CANCEL` (refunded before shipping) and `NO_RESTOCK` change nothing. Stock movements
  lists marketplace warehouses only. **Known gaps:** WooCommerce's refunds don't say what was
  restocked, so its restocks stay costed as sold. The Stock table still shows empty Amazon and Noon columns to website-only
  companies.
- Actions: `connectWooAction`, `connectShopifyAction`, `testWebsiteAction`,
  `disconnectWebsiteAction` (audit `connection.created` / `connection.credentials_replaced` /
  `connection.disconnected`). db: `getWebsiteConnection`, `listWebsiteConnections`,
  `attachWebsiteChannel`, `disconnectWebsite`.
- Tests: core `woocommerce.test.ts`, `shopify.test.ts`; db `website.test.ts` (connect, locked
  platform, disconnect, isolation). **Not run yet:** the db and e2e tests, the screens in a
  browser, and **neither connection against a real store** (the Shopify query is built from
  Shopify's reference pages, not run). Try each on a real store before relying on it.

### Phase 4f, slice 1: Website channels (2026-12-14)

- **A website as a channel** (core `website.ts`): the company's own online store sits beside
  its marketplaces. There's no fixed list, so a site is known by its address: `websiteHost`
  reads whatever is typed or pasted ("https://www.Kazomo.com/shop?x=1") down to the host
  (`kazomo.com`), kept as the channel's `marketplace_id`. `www.` is dropped so a site can't be
  added twice; other subdomains stay (they can be different stores); IP addresses, localhost
  and email addresses are turned away. `WEBSITE_PLATFORMS` says what runs it: `shopify`,
  `woocommerce` or `custom`, each with its label, a hint and how its orders will come in
  (`WEBSITE_PLATFORM_INFO`). A `myshopify.com` address chooses Shopify by itself.
- **Channels → Add a channel → Website:** the address, a name (left empty, it's the address),
  what runs the site and the currency its prices are in (the company's main currency first,
  any currency allowed). A site already added says so; one switched off comes back on with its
  history and keeps its currency. The list row says the site, what runs it and "Not connected".
  The channel's page has **The website** card: the address (opens the site), what runs it
  (changeable, for a site that moves: `setWebsitePlatformAction`, audit
  `channel.website_platform_changed`) and how its orders will come in, saying that connecting
  comes next. Switching off, dropship (ships from your stock or not) and removing one added by
  mistake work as for every channel; SKUs link to products, and your own costs can be counted
  against it.
- **Database** (migration `0116_website_channels`): channel kind `website`,
  `sales_channels.website_platform` (set for a website with its host, null for every other
  kind: `sales_channels_website_platform_valid`), one channel per site per company
  (`sales_channels_website_marketplace_key`). The company ships a website's orders
  (`fulfilment = 'seller'`). db `listWebsiteChannels`, `addWebsiteChannel`,
  `setWebsitePlatform` (action `addWebsiteChannelAction`, audit `channel.added` /
  `channel.switched_on`).
- Tests: core `website.test.ts`; db `website.test.ts` (add, add again switches on and keeps the
  currency, what runs it, one per site, the checks, isolation); e2e "website: add your own
  site…". **Not run yet:** the db and e2e tests, and the screens in a browser (the Mac's disk
  was full on the day). Core tests, lint and typecheck pass.

### Phase 4e, slice 4d: Seller Center's settlement report, uploaded

- **For what the API can't give:** a company whose Walmart key can't read reports, or a
  settlement from before it connected, uploads the settlement's reconciliation report as Seller
  Center downloads it (Payments): "Upload Seller Center's report" on each Walmart country's
  settlements card (admins, with payouts in the plan; connected or not).
- **Read like the API's:** the browser sends the file gzipped (CompressionStream; refused above
  900 KB packed, about 10 MB of CSV, so the action stays under Next's 1 MB limit); the server
  unpacks it (at most 50 MB) and reads it with core `readWalmartSettlement`, so buyer columns are
  left out the same way. A file with no Amount column isn't Walmart's report and is refused in
  plain words; one with no rows or no period end too. Its currency, when the report doesn't say,
  is the country's (web `uploadWalmartSettlementAction`; audit `walmart.settlement_uploaded`).
- **Never in twice** (db `saveWalmartSettlement`, `walmart_settlements.source`: `api` or
  `upload`, migration `0090_walmart_settlement_source`): an upload is kept under its settlement
  date (core `walmartSettlementDate`: a settlement, payment or deposit date column, else the
  period's last day). One for a period already in replaces that settlement, under the date it
  has; the API's report for an uploaded period takes its place and moves it to the API's date. A
  replaced settlement that was posted shows "Changed since posted", as a corrected one does. An
  upload whose date already holds a settlement for another period is refused, not written over.
  Uploaded settlements say "Uploaded" on the card.
- Tests: core `walmart-settlement-file.test.ts` (the date an upload is kept under); db
  `walmart.test.ts` (an upload for a period in replaces it; the API's takes an upload's place);
  e2e "walmart: upload a settlement report from Seller Center…" (added, uploaded again to replace
  it, a wrong file refused, no buyer details kept).

### Phase 4e, slice 6: WFS returns and losses

- **WFS's inventory log** (core `walmart-inventory-log.ts`): `GET /v3/fulfillment/inventory-log`,
  asked per GTIN between two days, 200 entries a page (`walmartInventoryLogQuery`,
  `parseWalmartInventoryLogPage`). A SKU's GTIN comes once from the item API
  (`GET /v3/items/{sku}?productIdType=SKU`, `parseWalmartItemGtin`: the GTIN, else the UPC) and is
  kept on the channel's SKU (`channel_skus.gtin`, migration `0087_channel_sku_gtin`).
- **Read as Amazon's ledger is** (`walmartLogEventType`, word starts in the transaction type and
  reason): returned to the seller or removed → removals; any other return → customer returns;
  damaged, lost, missing, found, defective, disposed, destroyed, expired, shrink, adjustment, cycle
  count, unsellable → adjustments; receiving → receipts; customer order, shipped, fulfilled, sale
  → shipments; transfer → transfers; anything else → "Other", listed on Stock movements as not
  counted (with Walmart's name for it) so it can be read later. Units signed (in +, out −); each
  entry's Walmart id is its key, so bringing it in twice adds it once. Built from Walmart's
  published layout: **check the live account's names under "Movements not counted yet"**.
- **Kept in `inventory_ledger_events`** like Amazon's and Noon's (web `server/walmart-ledger.ts`
  `syncWalmartLedger`, `syncWalmartChannelLedger`): from the day after "in through" (the first
  time 90 days back, or the day orders start if later) to yesterday, each WFS SKU in turn; "in
  through" moves only once every SKU is read. So returns come back into the lots and losses are
  written off when cost of goods sold posts (which waits for "Walmart's WFS inventory log" to
  reach the month's end, as for Amazon's), and Stock's "in the books" counts them.
- **Where:** Stock movements lists each WFS Walmart country with the ledgers (db `ledgerChannels`)
  and "Bring in from … Walmart" reads it (`syncLedgerAction`); the daily job reads it after the
  WFS stock (`runWalmartDaily`).
- Tests: core `walmart-inventory-log.test.ts` (item GTIN, query, each kind of entry, page);
  db `stock-overview.test.ts` (a WFS country among the ledgers, SKU GTINs kept); e2e
  "walmart: bring in what WFS holds…" ends on Stock movements (the stand-in's log for the mug:
  received, sold, returned, damaged and an unread "Quality Hold" listed as not counted).

### Phase 4e, slice 5: WFS stock

- **What WFS holds** (core `walmart-inventory.ts`: `walmartWfsInventoryQuery`,
  `parseWalmartWfsInventoryPage`): `GET /v3/fulfillment/inventory`, 300 SKUs a page by offset,
  until Walmart's `totalCount` (else an empty page). Each SKU's WFS ship nodes add up to what can
  be sold now (`availToSellQty`) and what's on hand but held (`onHandQty` less that: held for
  orders, being checked, unsellable); seller-fulfilled nodes are left out. Built from Walmart's
  published layout: **confirm on the live account** (the key has Inventory access).
- **Kept like FBA's** in `channel_skus` (`fulfillable` = sellable, `reserved` = held) by web
  `server/walmart-inventory.ts` `bringInWfsStock`; no migration. The Stock page and the stock
  comparison now count a channel SKU's stock as Amazon's only on non-Walmart channels.
- **On the channel:** a **Stock at WFS** card on each WFS (or both) Walmart channel's page:
  SKUs, sellable and held as of the last time, "Bring in WFS stock" (admins, connected;
  `bringInWfsStockAction`, audit `walmart.wfs_stock_brought_in`), and a link to Stock. The daily
  job (`runWalmartDaily`) brings it in again once it's 20 hours old.
- **On Stock** (`/inventory/stock`): a **Walmart** column (sellable plus held, "N held" as its
  hint) for companies with WFS stock, in the difference like Amazon's and Noon's (db
  `stockOverview`: `walmart`, `walmartAt`). **Products** says "N at WFS" for an unlinked Walmart
  SKU (`unlinkedSkus` returns the channel's kind).
- WFS's returns and losses came in slice 6.
- Tests: core `walmart-inventory.test.ts`; db `stock-overview.test.ts` (WFS stock in Walmart's
  column, not Amazon's); e2e "walmart: bring in what WFS holds…" (the stand-in's
  `/v3/fulfillment/inventory`: the linked mug, 30 sellable and 4 held, and an unlinked tote).

### Phase 4e, slice 4c: Walmart in Channel profit

- **A column per Walmart channel** on Channel profit (`/commerce/profit`), in its currency, and in
  All channels at the rate each settlement posted at (else its last day's rate): each settlement
  counts in the period its last day falls in, as Amazon's, from its kept totals
  (`walmartPostingList`, posted or not). Core `walmartProfitTotals` maps Walmart's groups to
  Channel profit's: WFS fees with the marketplace's fees, shipping labels with other, sales tax
  passed through; "Paid out" is the net plus sales tax, which is Walmart's payout when the rows add
  up. A settlement that doesn't add up still counts, with a note linking to Walmart money.
- The Walmart stand-in's settlement periods now move with the calendar (two weeks ending two days
  before each report date), so the e2e period checks keep working.
- Tests: core `walmart-posting.test.ts` (`walmartProfitTotals`); e2e "walmart: choose how Walmart
  posts…" ends on Channel profit (Walmart Canada's column: 2 settlements, sales $119.94, paid out
  $104.14).

### Phase 4e, slice 4b-2: Walmart settlements in the books

- **Read by amount type** (core `walmart-posting.ts`): Walmart's reconciliation report has one
  row per amount, with what it's for in "Amount Type" and what happened in "Transaction Type".
  `walmartLayout` finds the Amount, Amount Type, Transaction Type and description columns (no
  Amount column: not Walmart's layout, nothing is read); `walmartRowGroup` puts each row in a
  group: tax (any amount type with "tax": collected and withheld cancel out), WFS fees
  (fulfilment, storage, inbound, prep), advertising (Sponsored Products, Walmart Connect),
  shipping labels, Walmart's fees (commission, referral, any other fee), refunds (price rows on
  a refund or return), sales (product, shipping and gift wrap prices) and other; rows that pay
  the balance out (deposit, payment, payout, transfer) aren't earnings. Built from Walmart's
  published layout before a live report was seen: **confirm it on the first live report**.
- **Only what adds up posts:** `walmartSettlementTotals` adds a settlement's rows up and
  `walmartSettlementProblem` says, in plain words, when its rows don't add up to Walmart's payout,
  an amount can't be read, or the layout isn't Walmart's. Such a settlement shows "Needs a look"
  and never posts. The totals are kept with each settlement (`walmart_settlements.totals`,
  `totals_version`) when it's brought in, and read again from its kept rows when core's
  `WALMART_READER_VERSION` changes (also for settlements brought in before this slice).
- **How Walmart posts** (`/commerce/walmart/accounts`, the shared `PostingAccountsForm`; db
  `walmart_accounts`, `walmart_settings`): an account for sales, refunds, Walmart's fees, WFS
  fees, advertising, shipping labels, sales tax and other, plus the **Walmart balance** (an
  asset); the day posting starts (by default, the first settlement's last day); "Post Walmart
  automatically". Refunds fall back to sales, WFS fees, advertising, labels and other to the fees
  (`buildWalmartEntry`); tax has no fallback, but only posts when it doesn't cancel out.
- **Settlements** (db `walmart-posting.ts`: `walmartPostingList`, `postWalmartSettlement`,
  `unpostWalmartSettlement`, `walmartSettlementsToPost`): each posts as one entry on its period's
  last day (source `walmart`, a new journal source; reference `WMT-<report date>`), each group to
  its account and the net to the Walmart balance, in Walmart's currency at that day's rate. A
  settlement Walmart corrects (brought in again with other rows or another net) shows "Changed
  since posted": it's reversed and posted again.
- **Payouts and deposits** (`walmartPayoutCandidates`, `matchWalmartPayout`,
  `unmatchWalmartPayout`, `dismissWalmartPayoutDeposit`, `walmartPayoutsWithOneDeposit`; table
  `walmart_deposit_dismissals`): a posted settlement's payout finds its bank deposit through the
  shared settlements helpers (`depositCandidates`, from three days before the report date to ten
  after; entries with source `walmart` are left out), and matching moves it out of the Walmart
  balance (in another currency, at the rate the settlement posted at).
- **Walmart money** (`/commerce/walmart`, a Walmart tab beside Amazon, Noon and eBay, linked from
  each Walmart channel's settlements card): each channel's settlements with sales, refunds,
  Walmart's fees, WFS fees, advertising, labels, other and the payout; their state with Post /
  Post again / Take out and why one needs a look; "Post N settlements", "Match N payouts", and
  **Payouts to your bank** with the suggested deposit, Match / Not this one / Unmatch. The daily
  job (`runWalmartDaily`, after eBay's) brings in new settlements for every connected Walmart
  channel, then with "Post Walmart automatically" posts the ready ones and matches a payout whose
  one exact deposit is uncategorized or in the Walmart sales account. Audit:
  `walmart.accounts_updated`, `walmart.settlement_posted` / `_reposted` / `_unposted`,
  `walmart.payout_matched` / `_unmatched`, `walmart.payout_deposit_dismissed`.
- **Database** (migration `0080_walmart_posting`): the three tables above, the posted entry, net,
  rows and rate, the deposit and the totals on `walmart_settlements` (nullable columns), and
  `walmart` in `journal_entries_source_valid`.
- Uploading Seller Center's report came in slice 4d. (Channel profit came in slice 4c, WFS stock
  in slice 5.)
- Tests: core `walmart-posting.test.ts` (layout, each row's group, totals, problems, the entry,
  fallbacks and errors); db `walmart-posting.test.ts` (setup, states, post, corrected and posted
  again, a settlement that doesn't add up, before posting starts, payout matched, unmatched and
  not suggested again, take out, totals read again, isolation); e2e "walmart: choose how Walmart
  posts, post a settlement and match its payout…" (the stand-in's report: sales, commission and a
  WFS fee adding up to its payout).

### Phase 4e, slice 4b-1: Walmart settlements brought in, kept row by row

- **Kept before they're read:** "Bring in from Walmart" on a Walmart channel's page (the
  **Walmart settlements** card, with the Settlements part of Commerce on) downloads every
  settlement report Walmart lists that isn't in yet, oldest first, within about 50 seconds (web
  `server/walmart-settlements.ts`, action `bringInWalmartSettlementsAction`, audit
  `walmart.settlements_brought_in`), and keeps each one's rows as Walmart sent them, by column
  name. So when the columns' meaning is settled (slice 4b-2), the books are read from what's
  kept, with nothing to download again.
- **No buyer details:** core `readWalmartSettlement` (on `readCsvTable`) leaves out every column
  whose name could say who or where a buyer is (ship-to, zip/postal code, city, county, customer
  name/email/phone, buyer, address, recipient) and says which it dropped. It picks out the
  period (Period Start/End Date), the payout (Total Payout / Total Payable / Net Payable) and its
  currency when a column says what they are; amounts read as exact decimals (`walmartAmount`:
  thousands commas, $, brackets for negatives), dates as ISO (`walmartDay`).
- **Database** (migration `0079_walmart_settlements`): `walmart_settlements` (one per channel
  and report date: period, currency, payout, row count, the columns kept) and
  `walmart_settlement_rows` (each row's cells as JSON, in the report's order), both under RLS
  and removed with their channel. Bringing a date in again replaces it whole (db
  `saveWalmartSettlement`; also `listWalmartSettlements`, `walmartSettlementDatesIn`,
  `walmartSettlementRowsOf`). Posting came in slice 4b-2.
- Tests: core `walmart-settlement-file.test.ts` (columns kept and dropped, period, payout,
  currency, dates, amounts); db `walmart.test.ts` (saved by date, replaced, rows in order,
  isolation); e2e "walmart: bring in Walmart Canada's settlements…" (two reports from the
  stand-in, its rows without the ship-to city and postal code it sends, nothing new the second
  time).

### Phase 4e, slice 4a: Walmart settlement reports, checked

- **Why first:** Walmart's docs weren't reachable while building, and its reconciliation report's
  columns differ between versions. So, like Noon's report check, the channel page first shows
  what Walmart's reports really hold, and the reader (slice 4b) is built on those columns.
- **Settlement reports** (admins, on a connected Walmart country's account card): "Look for
  settlement reports" lists the dates Walmart has a report for (`GET
  /v3/report/reconreport/availableReconFiles?reportVersion=v1`; `availableApReportDates` or
  `availableReportDates`, MMDDYYYY, newest first: core `parseWalmartReconDates`). "Check this
  report" downloads one (`reconFile?reportDate=MMDDYYYY&reportVersion=v1`), opens it when packed
  (gzip, or a zip's first file: core `zipFirstFile`, deflate inflated in the web app) and shows
  only its kind, column names and row count (core `previewReport`). Nothing is saved; the check
  is logged (`walmart.settlement_checked`, no rows).
- Tests: core `walmart-recon.test.ts` (queries, MMDDYYYY, both list shapes, a zip's first file);
  e2e "walmart: look for Walmart Canada's settlement reports and check one, keeping nothing"
  (the stand-in sends a real deflated zip with a CRC).

### Phase 4e, slice 3: Walmart orders

- **Orders API** (`GET /v3/orders`, core `walmart-orders.ts`): the first sync asks by creation
  date from the start date, later ones by last change (`createdStartDate`/`EndDate`, then
  `lastModifiedStartDate`/`EndDate`), 200 a page, following Walmart's `nextCursor`. Walmart
  lists the orders it ships apart from the seller's (`shipNodeType`: `SellerFulfilled`,
  `WFSFulfilled`), so the channel's "who ships" decides which lists are read
  (`walmartShipNodes`; both when it's both or not said).
- **An order** is Walmart's purchase order (its PO number is the order number), with its lines:
  SKU, product name, quantity, the product and shipping charges with their tax (exact decimals),
  WFS-shipped as the marketplace's (`fulfillment = 'amazon'`, shown "Walmart (WFS)"), the
  seller's as "You". States read like the others from the lines' statuses (all cancelled:
  Cancelled; all shipped or delivered: Shipped; some: Partly shipped; else To ship); last change
  is the latest line status date. Ship-to country (USA/CAN/MEX as US/CA/MX) and state only: no
  buyer name, address, phone or email kept. One order or line sent bare (not in a list) is read
  too.
- **Sync** (web `server/walmart-orders.ts`, `syncWalmartChannelOrders`): one channel at a time
  within the time budget, like eBay's; where a run stops (the list and Walmart's cursor in it,
  `node|cursor` in `orders_next_token`) and the window's end are kept on the channel, so the
  next run carries on. `syncChannelOrders` hands Walmart channels to it, so the 5-minute job and
  the Orders buttons cover Walmart; `listOrderConnections` takes Walmart connections. The orders
  feed cost of goods sold once their SKUs are linked to products.
- Tests: core `walmart-orders.test.ts` (query, cursor, nodes by who ships, states, amounts,
  WFS, no buyer details, bare items, last page); db `walmart.test.ts` (a connected country is
  among the order channels); e2e "walmart: bring in Walmart Canada's orders…" (both lists, one
  order a page from the stand-in, cancelled state, WFS order page, linked SKU, no buyer).

### Phase 4e, slice 2: connect Walmart

- **One key per country:** a seller's Walmart US, Canada and Mexico accounts are separate, so
  each Walmart channel's page has its own **Walmart account** card. "Connect Walmart" takes the
  client ID and secret from Walmart's Developer Portal (with the three steps to get them), checks
  them with Walmart and seals them in the vault (`sealWalmartCredentials`). One connection per
  country per company (`provider = 'walmart'`, `settings.marketplace` the channel key,
  `settings.market` us/ca/mx, `clientIdEnding` (the last four characters, shown as "Key ending
  …") and `scopes`); the country's channel goes on it (`attachWalmartChannel`), and a country
  added later joins its live connection.
- **Checked with Walmart** (web `server/walmart.ts`): a fresh token (`POST /v3/token`, Basic
  client ID and secret, `grant_type=client_credentials`; 15 minutes, kept in memory until a
  minute before it runs out, keyed by a hash, never the secret), then `GET /v3/token/detail`
  for what the key may do. Every call sends `WM_SVC.NAME`, a fresh `WM_QOS.CORRELATION_ID`,
  `WM_MARKET` and, after the token, `WM_SEC.ACCESS_TOKEN` (core `walmartHeaders`). A token
  Walmart stops taking is renewed once. Walmart's own error words are shown and logged with the
  correlation ID (core `walmartErrorDetail` reads its three error shapes).
- **What the key can see:** Orders, Reports and Inventory, each Full access, View only or No
  access (core `parseWalmartTokenDetail`); an area the key can't see gets a warning to give it
  access in Walmart's portal and test again.
- **Test connection**, **Replace key** (status back to active), **Disconnect** (key deleted,
  the channel comes off the connection and keeps everything; `disconnectWalmart`). The channel
  list shows Connected / Needs attention. Walmart connections are left out of Banking. Audit:
  `connection.created`, `connection.credentials_replaced`, `connection.disconnected`.
- Schema (migration `0075_walmart_connections`): `connections.provider` takes `walmart`.
- Tests: core `walmart-api.test.ts` (keys, Basic auth, headers, token, scopes, errors); db
  `walmart.test.ts` (a country's connection takes only its channel, a later country joins,
  disconnect keeps the channel, isolation, not in Banking); e2e "walmart: connect Walmart Canada
  with its API key…" against `e2e/walmart-mock.mjs` (an unknown key refused in Walmart's words,
  a key without Inventory warned, test, replace, disconnect). `WALMART_API_URL` points the app at
  it in e2e; leave it unset in production.

### Phase 4e, slice 1: Walmart channels

- **Walmart as a product** (core `walmart.ts`): each Walmart country is a channel in its
  currency, keyed `walmart-us`, `walmart-ca`, `walmart-mx`, with Walmart's market code (`us`,
  `ca`, `mx`: the `WM_MARKET` header its API takes) and site. `defaultWalmartMarketplace` offers
  the company's own country, else Walmart US. `WALMART_FULFILMENT` names who ships: Walmart
  Fulfillment Services (WFS, the channel's `fulfilment = 'marketplace'`), the seller, or both.
- **Channels → Add a channel → Walmart:** a country (one already added is greyed out; one
  switched off comes back on with its history) and who ships its orders (the seller by
  default). The list row says "Walmart ships (WFS)", "You ship" or "Walmart and you ship", and
  "Not connected". The channel's page changes who ships (`setChannelFulfilmentAction` answers in
  Walmart's words), switches it off, removes one added by mistake, and has a **Walmart account**
  card saying the API connection comes next. SKUs link to products like every channel's; your own
  costs can be counted against a Walmart channel.
- **Database** (migration `0074_walmart_channels`): channel kind `walmart`, one channel per
  Walmart country per company (`sales_channels_walmart_marketplace_key`). db
  `listWalmartChannels`, `addWalmartChannel` (action `addWalmartChannelAction`, audit
  `channel.added` / `channel.switched_on`).
- Tests: core `walmart.test.ts`; db `walmart.test.ts` (add, add again switches on with the new
  answer, who ships, one per country, isolation); e2e "walmart: add Walmart countries, say who
  ships, link a SKU, and remove one added by mistake".

### Phase 4d, slice 6: Seller Hub's transaction report upload

- **Upload eBay's report** on **eBay money** (`UploadEbayReport` in `commerce/ebay/ebay-sync.tsx`,
  `uploadEbayReportAction`): Seller Hub → Payments → Reports → Transaction report, CSV. For sellers
  whose Finances API calls need eBay's digital signatures (EU, UK), or to fill in history. Read in
  the browser (core `ebay-report.ts`: `parseEbayTransactionReport`), sent 1,000 rows a call.
  - **Columns by name**, since sellers add and remove them; eBay's lines above the table are
    skipped; comma, semicolon or tab. Dates as "Aug 3, 2026", "06-Jul-2026", ISO or
    "06.07.2026"; "--" is empty. Types map to the API's (Order → SALE, Refund, Claim and Payment
    dispute → DISPUTE, Other fee → NON_SALE_CHARGE with the description as its fee type, so
    Promoted Listings counts as advertising, Shipping label, Credit, Transfer…); Hold rows are
    left out. An order's fee columns (every column named "… fee") become its `fees`, so the groups
    work as with the API. No buyer details are read.
  - **No API id in the report:** rows are keyed `report:` + their fields (and a count for rows
    that repeat), so the same file again changes nothing. **Payout** rows become payouts (eBay's
    ids, so they never double up with the API's) and can be matched to bank deposits.
  - **Nothing counts twice** (db `ebay-transactions.ts`): `importEbayReport` leaves out report rows
    on days eBay's API already brought in, and the API sync drops the report's rows on each window
    it reads (`dropEbayReportRows`), so its rows replace them.
- Tests: core `ebay-report.test.ts` (header search, dates, amounts, types, fees, keys, payouts,
  groups, semicolons); db `ebay-transactions.test.ts` (days the API has, the same file again,
  the API replacing rows); e2e "ebay: upload Seller Hub's transaction report…".
- Not yet: eBay's digital signatures for EU and UK sellers' Finances calls.

### Phase 4d, slice 5: eBay payouts and posting
- **Payouts** (core `ebayPayoutsQuery`, `parseEbayPayoutsPage`, `ebayPayoutSent`): `GET
  /sell/finances/v1/payout` on the apiz host, 200 a page, filtered by `payoutDate`. Read with each
  money window once its last page is in (`syncEbayTransactions` → `readPayouts`); days read before
  this slice are caught up first, a month at a time (`settings.transactions.payoutsThrough`). Kept
  in `ebay_payouts` (migration 0063; eBay's payout id, status, date, currency, amount, the bank
  account's last four digits). Only SUCCEEDED and INITIATED payouts can match a deposit.
- **How eBay posts** (`/commerce/ebay/accounts`, the shared `PostingAccountsForm`; db
  `ebay_accounts`, `ebay_settings`): an account for sales, refunds, fees, advertising, shipping
  labels, credits, other and money moved, plus the **eBay balance** (an asset); the month posting
  starts; "Post eBay automatically". Refunds and credits fall back to sales, advertising, shipping
  and other to fees (core `ebay-posting.ts`, `buildEbayEntry`); money moved has no fallback.
- **Months** (db `ebay-posting.ts`: `ebayPostingMonths`, `postEbayMonth`, `unpostEbayMonth`,
  `ebayMonthsToPost`; table `ebay_periods`): each eBay site's month posts on its last day as one
  entry (source `ebay`, reference `EBAY-YYYY-MM`), each group to its account and the net (money
  moved included) to the eBay balance, in eBay's currency at that day's rate. States as Noon's
  (`noonMonthState`): a month whose rows changed since posting is reversed and posted again.
- **Payouts and deposits** (`ebayPayoutCandidates`, `matchEbayPayout`, `unmatchEbayPayout`,
  `dismissEbayPayoutDeposit`, `ebayPayoutsWithOneDeposit`; table `ebay_deposit_dismissals`): the
  shared settlements helpers (`depositCandidates`, a few days before eBay's date to ten after,
  `moveDepositToClearing`, `restoreDeposit`). `depositCandidates` leaves out entries with source
  `ebay`. Payouts before posting starts are listed only.
- **eBay money page:** "How eBay posts", "Post N months", "Match N payouts", each month's state
  with Post / Post again / Take out, and **Payouts to your bank** with the suggested deposit,
  Match / Not this one / Unmatch. The daily job (`runEbayDaily`) brings rows and payouts in, then
  with "Post eBay automatically" posts finished months and matches a payout whose one exact
  deposit is uncategorized or in the eBay sales account. Audit: `ebay.accounts_updated`,
  `ebay.month_posted` / `_reposted` / `_unposted`, `ebay.payout_matched` / `_unmatched`,
  `ebay.payout_deposit_dismissed`.
- Tests: core `ebay-finances.test.ts` (payouts page) and `ebay-posting.test.ts` (fallbacks, net,
  errors); db `ebay-posting.test.ts` (post, changed and posted again, take out, payout matched,
  unmatched and dismissed, failed payouts never match, isolation); e2e "ebay: choose how eBay
  posts, post a month and match a payout…" (the mock's `/sell/finances/v1/payout`: one sent, one
  failed; a sale the month before last).

### Phase 4d, slice 4: eBay money
- **From the Finances API** (core `ebay-finances.ts`: `ebayTransactionsQuery`,
  `parseEbayTransactionsPage`, `ebayGroupTotals`, `ebayProfitTotals`; server `ebay-finances.ts`
  `syncEbayTransactions`, `runEbayDaily`; db `ebay-transactions.ts`): `GET
  /sell/finances/v1/transaction` on the apiz host (`ebaySellGet` with `host: "apiz"` and the
  account's `X-EBAY-C-MARKETPLACE-ID`), 1,000 rows a page, filtered by `transactionDate`. Windows
  as Noon's (`nextNoonWindow`): a calendar month at a time from a year back to yesterday, then the
  last three weeks again at most every six hours. State on the eBay connection
  (`settings.transactions`: `through`, `refreshedAt`, and a window cut short with its page
  offset). The daily job runs it for every company with a live eBay connection.
- **Kept row by row** (`ebay_transactions`, migration 0062): eBay's id and type are the key;
  status, payout id, order id, fee type, currency (the payout currency), `amount` signed (credit +,
  debit −), `fees` (eBay's fees on it, positive) and eBay-collected tax. No buyer details. Each row
  sits on its order's eBay site, else the site in its currency, else the first; rows move to their
  order's site once it comes in (`placeEbayTransactionsByOrder`). A fee's order is also read
  from eBay's `references[]` (`ORDER_ID`), so ad fees follow their order. A row on no order
  Bookalyze has (store subscription, account fees, adjustments, transfers, orders older than the
  ones brought in) is `account_wide` (migration `0095_ebay_account_wide`): still kept on a site
  and posted with its month, but Channel profit shows it on its own **eBay (whole account)**
  column when there are several eBay sites (`ebayMonths(…, { splitAccountWide: true })`), so a
  site with no sales (eBay Canada, for a seller paid in CAD who sells on eBay US) isn't charged
  for the account. It stops being account-wide when its order comes in.
- **Groups:** a sale's fees are split out (sales = amount + fees; fees given back on a refund),
  refunds and disputes, eBay's fees (charges other than ads), advertising (`AD_FEE`, promoted),
  shipping labels, credits; transfers, withdrawals, loan repayments and purchases are money moved,
  not earnings. **Commerce → eBay money** (`/commerce/ebay`, linked from each eBay site's page)
  shows each site's months with those groups and what the month earned. **Channel profit** has a
  column per eBay site (each month at its last day's rate); "Paid out" and "Held back" show — until
  payouts come in.
- Not yet (then): payouts and their bank deposits, posting to the books (slice 5); the Seller Hub
  transaction report upload; eBay's digital signatures (needed for EU and UK sellers' Finances
  calls).
- Tests: core `ebay-finances.test.ts`; db `ebay-transactions.test.ts` (site by order or currency,
  re-import, moving to the order's site, monthly sums, sync state, isolation); e2e "ebay: bring in
  eBay's money…" (the mock's `/sell/finances/v1/transaction`: a sale and its refund on eBay US, an ad
  fee, a shipping label and a transfer on eBay Canada; Channel profit's eBay columns).

### Phase 4d, slice 3: eBay orders
- **From the Fulfillment API** (core `ebay-orders.ts`: `ebayOrdersQuery`, `parseEbayOrdersPage`,
  `ebayOrderStatus`; server `ebay-orders.ts` `syncEbayChannelOrders`; db `saveOrdersWithItems`):
  `GET /sell/fulfillment/v1/order`, 200 a page by offset. The first sync asks by `creationdate`
  from the start date (past eBay's default 90 days); later ones by `lastmodifieddate` since the
  last sync, through the same window helper as Amazon (`orderSyncWindow`: a little overlap, a
  short lag). The page's offset and the window's end are kept on the channel
  (`orders_next_token`, `orders_window_end`), so a long history carries on run after run.
  `ebaySellGet` renews an expired access token once and doesn't call a malformed request a
  sign-in problem.
- **Same tables as Amazon and Noon** (`orders`, `order_items`), each page saved with its items at
  once (no waiting on items). An older copy (read again in the overlap) changes nothing. The
  account's one connection serves every site; each site keeps the orders listed on it
  (`listingMarketplaceId`). Statuses in the Orders screen's words: cancelled → Canceled, unpaid →
  Pending, FULFILLED → Shipped, IN_PROGRESS → PartiallyShipped, else Unshipped. Fulfilment is
  always `merchant` ("You"). Items: the seller's SKU (a listing without one is matched by its item
  number), eBay's item number in `asin` (shown as "Item …"), price for the whole quantity,
  shipping, eBay-collected tax, promotions. Only the ship-to country and region are kept, no
  buyer details. eBay's fees come with the Finances slice.
- **Where:** `syncChannelOrders` hands eBay channels to `syncEbayChannelOrders`, so the
  every-5-minutes job, "Bring in new orders" and "Bring theirs in too" cover eBay. **Bring theirs
  in too** (`includeOrderChannelsAction`) starts only the channels not bringing orders in yet,
  from the others' first start date or two years back, whichever is later (an Amazon start over
  two years old used to be refused), and leaves the others' dates alone. The Orders page
  and `startOrdersAction` list channels through db `listOrderConnections` (Amazon and eBay, not
  disconnected, switched on). An eBay site's page has **Its orders**; an eBay order has **Open in
  Seller Hub** on its own site.
- **Cost of goods sold** counts eBay as it does Noon: units shipped by order month, once the SKUs
  are linked (Products → SKUs from orders).
- Tests: core `ebay-orders.test.ts` (query, statuses, parsing without buyer details, other sites
  left out, SKU fallback, paging); db `ebay-orders.test.ts` (saved with items, brought up to date,
  older copy ignored, start date, cost of goods sold, isolation); e2e "ebay: bring in eBay
  orders…" (the mock's `/sell/fulfillment/v1/order`: a shipped eBay US order with a linked SKU, an
  eBay Canada order to ship and a cancelled one).
- **Two years, from now:** eBay refuses an orders query whose start is more than two years
  before the moment it's asked ("Start date must be within '2' years from present date"). A
  start date chosen exactly two years back (the earliest the Orders screen allows, and what
  "Bring theirs in too" gives a new site) is already past that by a few hours, and moves further
  past every day a long first sync runs. So eBay's queries start no earlier than two years less
  two days before now (core `EBAY_ORDERS_KEPT_DAYS`, `orderSyncWindow`'s `keptDays`); older
  orders aren't at eBay any more anyway.

### Phase 4d, slice 2: Connect eBay

- **One app, many accounts:** Bookalyze's own eBay developer app (env vars `EBAY_CLIENT_ID`,
  `EBAY_CLIENT_SECRET`, `EBAY_RU_NAME`, `EBAY_ENVIRONMENT`, `EBAY_VERIFICATION_TOKEN`; setup in
  `docs/SETUP.md` → eBay). Each company connects its own seller account by consent; one eBay
  connection per company (provider `ebay`, migration `0056_ebay_connections`), shared by all its
  eBay sites (`attachEbayChannels`; sites added later join it).
- **Flow** (an eBay site's page → eBay account → **Connect eBay**): `startEbayConnectAction`
  (admins) signs a 10-minute state (slug, channel, user, nonce; HMAC with
  `BETTER_AUTH_SECRET`) and sets the nonce in an httpOnly cookie (path `/api/ebay`), then the
  browser goes to eBay's consent page (core `ebayConsentUrl`, scopes `EBAY_SCOPES`: orders
  read-only, finances, account read-only, identity). eBay returns to `/api/ebay/callback`
  (`?code` or `?error`): the state must verify, match the cookie and the signed-in admin; the
  code becomes tokens (`exchangeEbayCode`), Commerce Identity says who the account is, the
  refresh token (and its expiry, about 18 months) is sealed in the vault, settings keep the eBay
  user id, username, account type and registration site. Back on the site's page a toast says
  connected / declined / failed (`EbayConnectNotice`, then the address is tidied).
- **Test connection** (fresh access token, then who the account is), **Connect again**,
  **Disconnect** (sign-in deleted, sites stay with their history). Access tokens (2 hours) are
  cached in memory per account. The Channels list shows eBay sites as Connected / Needs attention.
- **Account-deletion notices** (`/api/ebay/account-deletion`, required by eBay for apps that keep
  eBay user data): GET answers eBay's check (`sha256(challenge + token + endpoint)`, endpoint from
  `BETTER_AUTH_URL`); POST verifies `X-EBAY-SIGNATURE` (eBay's public key from the Notification
  API with an app token, ECDSA over SHA-1; 412 when it doesn't verify), then in each company
  (`withOrg`) disconnects connections to that eBay user and drops the user's id and name
  (`forgetEbayUser`), with an audit entry.
  **eBay sends a notice for every eBay user who closes their account** (thousands a day), so a
  notice is first checked against `connectedEbayUsers()` (`server/ebay-users.ts`): the connected
  eBay user ids in Next.js' cache (`unstable_cache`, tag `ebay-connected-users`, read again
  daily and at once on connect, disconnect and forget via `ebayUsersChanged()`). A stranger's
  notice never touches the database. Before this (October 2026), every notice read the company
  list and opened a transaction per company, which kept Neon's compute awake around the clock
  and used up the free plan's 100 compute-hours (production down from 2026-10-24).
- Not yet: orders, transactions and payouts (slices 3 and 4).
- Tests: core `ebay-api.test.ts` (consent URL, tokens, user, errors, notices, signature header,
  key PEM); db `ebay.test.ts` (connection shared by the sites, later sites join, disconnect,
  forgetting a user only in the company that connected it); e2e "ebay: connect the eBay
  account…" against `e2e/ebay-mock.mjs` (declined, connected, test, every site connected, the
  endpoint check, a forged notice refused and eBay's own forgetting the account, disconnect).

### Removing a channel added by mistake

- **Channel page → "Remove {name}"** (Noon countries and eBay sites; owners and admins): for a
  channel added on the wrong company (Kazomo CA had Noon UAE with the Dubai company's Noon
  rows, counted in its Channel profit). Its orders, Noon or eBay transactions, ledger movements,
  SKU links and prices are deleted with it (cascade); the books don't change.
- **Only while nothing of it is in the books** (db `channelRemovalBlockers`): Amazon settlements,
  posted cost of goods sold months, Noon or eBay months whose entry still stands, Noon payouts
  matched to a deposit. The button is off and says what to take out first; `removeChannel`
  checks again under a row lock. Months already taken out keep their reversed entries.
- One Amazon marketplace isn't removed on its own: it comes from its account, which would list it
  again. Remove the whole account (below), or switch the marketplace off.
- `removeChannelAction` (audit `channel.removed`), `RemoveChannel` (channel-settings.tsx).
  Test: db `channel-removal.test.ts` (waits for a posted month, goes once it's reversed, takes its
  orders, items and SKU links; refuses Amazon and settlements; tenant isolation).

### Removing an Amazon account connected to the wrong company

- **An Amazon channel's page → "Remove this Amazon account"** (owners and admins; db
  `removeAmazonAccount`, `removeAmazonAccountAction`, audit `connection.removed` with the counts):
  every marketplace on the account with its orders, settlements, review requests, listing watches,
  SKU links, stock movements and ad spend, then the connection itself, so no sync brings it back.
  With no other account left in the region, its Amazon Ads logins are disconnected too (there'd be
  no page to do it from). Issued invoices, products, purchase orders and stock lots stay.
- **Waits while it's in the books** (`amazonAccountBlockers`): settlements whose entry stands and
  cost of goods sold months, each with a link to where it's taken out. A settlement already out
  of the books doesn't hold it. The dialog counts what goes (`amazonAccountContents`).
- **"Take out of books" with a reconciled deposit** (`unpostSettlement` `keepDeposit`): a deposit
  on a finished reconciliation can't always be unmatched (that replaces the bank entry), so the
  settlement can be taken out leaving it. The bank entry and its tick don't change, only the link is
  dropped; the clearing account keeps the deposit until a journal entry moves it (the dialog says so).
- **Fixed on the way:** a deposit reconciled *before* it was matched stands as it was, with one
  more entry moving it to clearing. The settlement page didn't show it (so no Unmatch), and
  unmatching it with a "money in transit" clearing account replaced that entry instead of
  reversing it. Both now look at whether the original deposit still stands.
- Not covered: an account already **disconnected** has no channel page, so it can't be removed from
  the app until it's connected again.
- Tests: db `channel-removal.test.ts` (reconciled deposit left as it is, unmatching one
  reconciled first, blockers, books unchanged, tenant isolation).

### Channels redesign: a list, "Add a channel", and a page per channel

- **Commerce → Channels** lists every channel the company has, whatever the platform (Amazon
  marketplaces, eBay sites, Noon countries), sorted by platform then name. Each row shows the
  platform, country, currency, who ships, and badges: Switched off, Connected / Needs attention /
  Not connected (eBay and Noon countries added by hand). Nothing is shown by default for a
  platform the company doesn't use: with no channel, the page asks "Add your first channel" with
  the three platforms.
- **Add a channel** (dialog): choose the platform, then its own form: Amazon's credentials
  (region, LWA client id and secret, refresh token, with the steps), an eBay site, or a Noon
  country and who ships. Back returns to the platforms. A new eBay site or Noon country opens its
  page; Amazon's marketplaces appear in the list (Amazon makes them from the account). The
  Amazon region offered is the company's own, else the first one not connected yet.
- **A page per channel** (`/commerce/channels/[id]`, `components` in `channels/[id]` and the
  platform files `channels/amazon.tsx`, `ebay.tsx`, `noon.tsx`, names and icons in
  `platforms.tsx`): switch it on or off ("Bring in orders from Amazon.ca" / "Use eBay US"), its
  platform settings (who ships a Noon country's orders), "Its orders" (Orders filtered to it),
  and the account behind it:
  - Amazon: the Seller Central account of its region (test, replace credentials, disconnect) and
    the account's other marketplaces with their switches. Credentials of another seller account
    make a new connection with new channels, so the page goes back to the list
    (`connectAmazonAction` returns `connectionId`); disconnecting goes back too.
  - Noon: Noon's API (one key for all the Noon countries: connect, test, report checks,
    disconnect) and, with the payouts feature, Noon transactions and How Noon posts.
  - eBay: the eBay account (connecting comes in phase 4d slice 2).
- A disconnected Amazon account's marketplaces stay hidden (list and page), like their orders.
  db `getChannel`. Add actions return the new `channelId`.
- e2e: the Amazon, eBay and Noon flows go through the list, the platform picker and the channel
  pages.

### Phase 4d, slice 1: eBay channels

- **eBay as a product** (core `ebay.ts`): each eBay site is a channel in its currency, keyed by
  eBay's own marketplace id (`EBAY_US`, `EBAY_CA`, `EBAY_GB`, `EBAY_AU`, `EBAY_DE`, `EBAY_FR`,
  `EBAY_IT`, `EBAY_ES`), the id eBay's APIs use, so orders and payouts brought in later find
  their channel by it. `defaultEbayMarketplace` offers the company's own country, else eBay US.
- **Channels → eBay:** add a site (dialog with the site and its currency; a site already added
  is greyed out; one switched off comes back on with its history), switch sites on and off.
  Sites are shipped by the seller (`fulfilment = 'seller'`, no choice shown: eBay's own
  fulfilment programme isn't covered). Channels have no connection yet, so they show orders and
  unlinked SKUs like Noon's, and their SKUs link to products (Inventory → a product → Marketplace).
- **Database** (migration `0055_ebay_channels`): channel kind `ebay`, one channel per eBay site
  per company (`sales_channels_ebay_marketplace_key`). db `listEbayChannels`, `addEbayChannel`.
  Amazon settlements, the FBA inventory ledger and review requests stay Amazon's only.
- Tests: core `ebay.test.ts`; db `ebay.test.ts` (add, add again switches on, one per site, kinds,
  isolation); e2e "ebay: add eBay sites…" (Canada offered first, no second Canada, switch off and
  back on, link a SKU).

### Phase 4c, slice 7: every Noon report, each with a check

- **Why:** FBN stock and returns need one of Noon's reports, and the key's category list gives
  only codes. Noon's `GetStock` / `ListWarehouses` APIs are for FBPI (the seller's own
  warehouses), not FBN, so FBN stock comes from a report.
- **Channels → Noon's API → "Reports this key can download (N)"** lists each code
  (`settings.reports`) with a plain name (core `noonReportName`: known names, else the code
  spelled out) and a **Check**: the same end-to-end check as the payouts report (asks for the
  last 7 days, waits for Noon, downloads, shows the file kind, columns and row count, keeps
  nothing). Admins only.
- **Inputs:** the connection keeps each report's params spec (`settings.reportParams`, filled on
  connect and test). `noonReportParams` sends only the date inputs a report describes: none for a
  report without dates, from_date/to_date for one Noon doesn't describe. A key connected before
  this has the payouts report's spec only; Test connection fills the rest.
- **Other inputs (slice 7b):** some reports need more than dates (Kazomo's stock report answered
  "Missing required fields: country, noon_status", inputs its description leaves out). Each
  check shows fields for a report's described non-date inputs (core `noonReportInputs`, with
  Noon's description as the hint), and when Noon answers "Missing required fields: …"
  (`noonMissingFields`) it adds those fields and asks for them inline. Country starts as the first
  Noon country's code in lower case (`ae`). `checkNoonReportAction` takes them as `inputs`
  (names `NOON_INPUT_NAME`, at most 20); `noonReportParams` adds the non-blank ones. Nothing is
  kept: the values Kazomo's reports need are to be recorded here once found.
- **Fix (2026-10-10):** Kazomo's transaction view check answered "Missing required fields:
  from_date, to_date": the check sent only the date inputs named in Noon's description, and
  found none there. Most likely Noon describes them as a JSON schema (`type`, `properties`,
  `required`, kept as text and cut at 200 characters), so the names read were `type`,
  `properties` and `required` (the sync, which falls back to from_date/to_date, was fine). core `noonSpecFields` now reads plain names or a schema (whole
  or cut short); `noonReportParams` sends from_date/to_date when the description names nothing,
  and dates a person types win over the 7-day range.
- **Date pickers (2026-10-10):** an input whose name is a day (`isNoonDateInput`: the words
  from/start/to/end/until or date/day, or ending `_at`/`_on`, e.g. `close_date`) is a date
  control, sent as YYYY-MM-DD; a range's ends say "Left empty, the check uses the last 7 days".
  Names are read as words (`noonDateRole`), so `vendor_code` is no longer taken for an end date
  (it held "end"). e2e: the mock's stock report also asks for `close_date`.
- `checkNoonReportAction` (was `checkNoonPayoutsReportAction`) takes the report's code and refuses
  one the key can't download; the `noon.report_checked` and `noon.export_failed` logs carry it.
- Tests: core `noon-api.test.ts` (params, names, inputs, missing fields); e2e "noon: connect"
  checks the orders report from the list, and a stock report that needs a country and a status
  (the mock answers like Noon until both are given).

### Phase 4c, slice 6: Noon orders

- **From the transaction view, not a separate report** (core `noon-orders.ts` `noonOrders`, db
  `refreshNoonOrders`): Noon's order APIs cover only seller-shipped (FBP) orders, but every order
  Noon charges, FBN or FBP, has an "Order" row per item. Each order number in a Noon country is an
  order (`orders`, status Shipped, dated Noon's order date at midday UTC), each item number one
  unit (`order_items`, the seller's Partner SKU, else Noon's Z-SKU, title, net proceeds as the
  price, quantity 1), and "Order Update" rows' negative net proceeds are its refunded amount.
  Fulfilment from the country: FBP (`seller`) → merchant, else Noon (`amazon` in the column,
  shown as "Noon (FBN)"). An order whose sale is before the first row brought in isn't made.
  Items are marked in (`items_synced_at`), so nothing waits on Amazon.
- **When:** every import of rows (API, upload, daily job) remakes the orders those rows belong
  to; the first import after this change (or into a company without Noon orders) makes all of
  them. So existing companies get their orders with the next "Bring in from Noon" or daily run.
- **Orders screens:** Noon orders show "Noon (FBN)" / "You" in the list and "Noon (Fulfilled by
  Noon, FBN)" / "You (Fulfilled by partner, FBP)" on the order; no Seller Central link and no
  review card. **Review requests are Amazon's only** now (`onAmazon` in db `reviews.ts`: the
  planner, Ask all, eligibility checks, manual asks and the Requests page).
- **Cost of goods sold** picks Noon up as it is: units shipped by order month per marketplace
  (`salesByMonth`), so linking Noon's Partner SKUs to products (Products → SKUs from orders) puts
  Noon in Inventory → Cost of goods sold. Noon returns don't come back into stock yet (FBN stock
  slice).
- Not built: Noon's FBPI order APIs (live FBP orders before Noon charges them, with addresses);
  "Both" countries show every order as Noon-shipped (the rows don't say which way each went).
- Tests: core `noon-orders.test.ts`; db `noon-orders.test.ts` (order and items from rows,
  re-import keeps one order with the return as its refund, left out of review candidates, counted
  in cost of goods sold, isolation); e2e "noon: upload Noon's transaction view" opens last month's
  Noon order.

### Phase 4c, slice 5: Noon in the daily job and in Channel profit

- **Daily job** (`/api/cron/fx-rates` → step `noon`, `server/noon-daily.ts` `runNoonDaily`, 60 s,
  up to 25 s per company): for each company with the payouts feature, brings in new rows from
  Noon's API where it's connected and the key has the transaction view (the same sync as the
  button: new days together with the last 21). Where **Post Noon
  automatically** is on (How Noon posts; `noon_settings.auto_post`, migration
  `0052_noon_auto_post`), it then posts every finished month (and reposts months Noon changed),
  each in its own transaction, and matches each payout with exactly one deposit of the same
  amount and currency that is uncategorized or only in the Noon sales account. Anything else waits
  for a person. Audit entries have no user and `automatic: true`; skips are logged
  (`noon.auto_post_skipped`, `noon.auto_match_skipped`, `noon.daily_sync_error`), and one
  company's failure (`noon.daily_company_failed`) doesn't stop the others.
- **Channel profit** now has a column per Noon country, from its rows in the period (by
  transaction date, db `noonMonthsForProfit`, core `noonProfitTotals`): sales and shipping
  credits → Sales, returns → Refunds, Noon's subsidies with promotions ("Promotions and
  subsidies"), Noon's fees → "Marketplace fees", Advertising, balance transfers and other →
  Other; what stayed in the Noon balance shows as "Held back and released", so "Paid out" is what
  Noon actually paid in the period. "All channels" converts each Noon month at the rate it posted
  at, else its last day's (or the period end's) rate. Column headers count settlements and Noon
  transactions.
- Tests: core `noon-posting.test.ts` (`noonProfitTotals` through `channelProfit`); db
  `noon-posting.test.ts` (profit rows by period with their posted rate, the automatic setting);
  e2e Noon posting test switches automatic posting on and finds Noon UAE in Channel profit. The
  daily job was run by hand against the e2e data (the cron route isn't in e2e).

### Phase 4c, slice 4: Noon in the books

- **Decided with the owner from Kazomo's year of rows**: Noon keeps a
  balance. Types, in Noon's own words: **Order** (initial charge on an order), **Order Update**
  (adjusted after a return or change), **Statement Fee** (fee not tied to an order: Kazomo's are
  all advertising, its details say "Advertising Fee", some fully subsidised), **Payment** (the net
  amount paid to the bank) and **Balance Transfer** (balance moved between contracts; Kazomo's
  go monthly from its Noon AE contract to another whose rows aren't in the export: what they pay
  for there is still to be found out). Kazomo's payment rows match its bank deposits from Noon
  one for one, to the fils.
- **Grouping** (core `noon-posting.ts`, `noonGroupTotals`): payments are left out (they're
  payouts); balance transfers → "Moved to another Noon contract"; statement fees → Advertising
  when the title matches `advertis`, else Noon's fees; other rows by column: net proceeds →
  Sales (Order Update: "Returns and order changes"), referral + fulfilment + other order +
  non-order fees → Noon's fees, shipping credits, subsidies (order + non-order), others (and what
  a row's columns don't explain) → Other. Types are read either way (`order_update`, "Order
  Update", `noonTypeKey`).
- **How Noon posts** (`/commerce/noon/accounts`, admins): an account per group plus the **Noon
  balance** (an asset; "Add a new account" opens on Money in transit) and "Post Noon from" (a
  month; default Noon's first month). Refunds and shipping credits fall back to sales, advertising
  and other to fees. Suggested from names the first time. The form is shared with Amazon's (`components/commerce/posting-accounts-form.tsx`).
  Tables `noon_accounts`, `noon_settings`.
- **A month posts** (Post on the month, or "Post N months") once it's over, as one entry on its
  last day (source `noon`, reference `NOON-2026-09`, memo "Noon UAE · September 2026"): each group
  to its account, the net ("earned") to the Noon balance (core `buildNoonEntry`, db
  `postNoonMonth` via `postClearingEntry`, shared with settlements, so another currency posts at
  the day's rate). `noon_periods` keeps what it held (earned, rows without payouts); when Noon's
  rows change after (late fees, the 3-week re-read) the month shows **Changed since posted** and
  "Post again" reverses and reposts. "Take out" reverses it. States: In books, Changed since
  posted, Ready to post, In progress, Before posting starts, and nothing to post (a month with
  only payouts, or groups that all come to zero: no badge, no button).
- **Payouts** (each payment row): matched to the bank deposit of the same amount from 3 days
  before to 10 after Noon's date (`depositCandidates`, shared with settlements); matching
  replaces the deposit with its bank line kept and the rest moved to the Noon balance
  (`moveDepositToClearing`), so it stops being income (Kazomo's deposits are categorised to
  "Noon AE", an income account). Match, Not this one (`noon_deposit_dismissals`), Unmatch
  (`restoreDeposit`), "Match N payouts" (exactly one exact deposit). Payouts before the start
  month aren't touched.
- **Balance check** (per currency, `noonBalanceCheck`): the Noon balance in the books against
  what Noon's rows say it owes from the start month, minus months not in the books yet and
  payouts not matched yet; what's left should be zero ("Your books agree with Noon"), to be
  checked against the closing balance on Noon's statement of account.
- **The page** now shows each month's groups and what it earned, "Paid out to your bank"
  separately (it used to sit in Others and made months look negative), the state and buttons,
  and each country's payouts with their deposit.
- Not done: VAT inside Noon's fees ("including VAT") posts with the fees (a cost); splitting
  out recoverable input VAT for a registered company is a follow-up. What the balance transfers
  pay for (owner input 4).
- Migration `0051_noon_posting`. Tests: core `noon-posting.test.ts`; db `noon-posting.test.ts`
  (groups, setup, post, changed and posted again, payout matched and unmatched, balance check,
  undo, isolation); e2e "noon: choose how Noon posts, post a month and check the Noon balance".

### Phase 4c, slice 3b: Noon transactions

- **Noon's transaction view** (export `noon_financeweb_transactionviewreportonitemlevel`; Kazomo's
  columns: Contract, Contract Title, Reference Nr, Order Nr, Item Nr, Order Date, Transaction
  Date, Title, SKUs, Partner SKUs, Transaction Type, Currency, Net Proceeds, then eight fee and
  subsidy columns "including VAT", Total). There is **no payout or statement number**: rows are
  kept one by one (`noon_transactions`, migration 0050) and grouped by month.
- **Reading it** (core `parseNoonTransactions`): columns by header name (spelling and order may
  vary; Noon's "Fullfilment" too), day-first and named-month dates, amounts as exact decimals.
  Required: reference, transaction type and date, currency, total. `balanced`: the money columns
  add up to Total (months with rows that don't show "to check"). Each row's `key` (reference,
  item, order, type, date, currency, contract, numbered within the file for look-alikes) makes
  bringing the same rows in again refresh their amounts, not double them.
- **Channel by currency** (db `importNoonTransactions`): AED → Noon UAE, SAR → Noon KSA, EGP →
  Noon Egypt; a missing country is added (switched on, on the live connection), since Noon says
  the company sells there. Rows in another currency are counted and left out.
- **Bring in from Noon** (Commerce → Noon transactions, admins, when the key has the payouts
  report; `server/noon-transactions.ts`): a year back from the first of the month, one calendar
  month per export, up to yesterday (core `nextNoonWindow`). Once the days left are all in the last
  21, those 21 days are asked for in one export, and read again at most every 6 hours (Noon's late
  rows, fees and updates). New days are never asked for alone: when Noon is slow a nightly run only
  fits one export, so a new day first kept the 21 days from ever being read (25–30 Dec 2026). The export Noon is still making
  is kept on the connection (`settings.transactions`: `through`, `pending`, `refreshedAt`), so the
  next call (or a closed tab) carries on with it. About 25 s per call; the page calls again while
  there's more (up to 60 calls per click). Logged: `noon.transactions_export_created`,
  `noon.transactions_imported` (rows, skipped, added, updated), `noon.transactions_export_failed`,
  `noon.transactions_unreadable` (kind and columns of a file it can't read). Audited
  `noon.transactions_imported` / `noon.transactions_uploaded`.
- **Upload a file**: the same view from Noon's seller portal (Finance → Transaction view, CSV),
  read in the browser and sent 1,000 rows per call (zod-checked); works without the API.
- **The page**: per Noon country, each month's transactions and total, with sales, fees (referral,
  fulfilment & logistics, other order and non-order fees), shipping credits, subsidies and others;
  and the transaction types Noon uses, with counts and totals. Linked from the Noon card on
  Channels. **Nothing posts** yet: how Noon's payouts post is decided with the owner from a year
  of real data (owner input 4).
- Tests: core `noon-transactions.test.ts` (Noon's real header, each money column, keys, dates,
  windows); db `noon-transactions.test.ts` (channel by currency, idempotent re-import, monthly
  sums, types, isolation, sync state); e2e "noon: connect Noon's API…" brings a year in from the
  stand-in (which now serves Noon's real header for the days asked) and again finds nothing new;
  "noon: upload Noon's transaction view" (a row already in, a KSA row adding Noon KSA, a wrong
  file).

### Phase 4c, slice 3a: Noon's reports by API (payouts report check)

- **Reports come from Noon's export API** (`server/noon.ts`): `createNoonExport` (`POST
  /impex/v1/export/create` with the category and its params) → `noonExportStatus` (`POST
  /impex/v1/export/status`; core `parseExportStatus`: ready once there's a `download_url`, failed
  when the status says fail/error/cancel/expire, otherwise working) → `downloadNoonExport` (the
  link as is, then once more with the session if refused; gunzipped; 50 MB at most).
- **Check the payouts report** (Channels → Noon's API, admins, when the key has the payouts
  report): asks for the last 7 days (company time) of the item-level transaction view, waits about
  25 s per call while Noon makes it (the page calls again with the export's code, for up to 6
  minutes), downloads it and shows only **what it is** (CSV, TSV, Excel, zip, JSON), **its
  columns** (with Copy names) and **how many rows**. Nothing is saved; no amounts or orders are
  shown. Logged as `noon.report_checked` (kind, column and row counts; renamed in slice 7).
- **Params by Noon's own names:** the category list's params are kept for the payouts report
  (`settings.payoutsParams`, refreshed by Test connection); a "from"/"start" param gets the first
  day and a "to"/"end" param the last, as YYYY-MM-DD (else `from_date` / `to_date`). If Noon wants
  another format, its error names the field and says so.
- **Reading files** (core `previewReport`): CSV/TSV header with quoted cells
  (`splitDelimitedLine`), row count, BOM; JSON keys; a zip's file names from its central directory
  (`zipEntryNames`), which tells an Excel file (`xl/…`) from a zip of CSVs. No spreadsheet library
  yet: added in slice 3b if Noon sends Excel.
- Tests: core `noon-api.test.ts` (export status states, CSV/TSV/JSON/zip/xlsx previews); e2e
  "noon: connect Noon's API…" now checks the payouts report against the stand-in (PROCESSING, then
  a gzipped CSV; only its column names show; 22 since slice 3b, Noon's real header).

### Phase 4c, slice 2: connect Noon's API

- **Commerce → Channels → Noon → Noon's API** (admins): "Connect Noon's API" takes the
  service-account **key file** (`.json`, chosen in the browser, read there and sent once to
  `connectNoonAction`; never stored as it came). The dialog says how to make one: access.noon.
  partners → User & Access → API Users → Add Service Account, a role that can download reports
  (Project Owner or Project Admin), **no IP whitelist** (Vercel has no fixed address).
- **Checked with Noon, then sealed:** core `parseNoonKeyFile` keeps `key_id`, `private_key` and
  `project_code` (plain errors for other files); web `server/noon.ts` signs the login JWT (RS256,
  `sub` = key ID, `iat` in whole seconds, a fresh `jti`; core `noonLoginClaims`), posts it with
  the project code to `POST /identity/public/v1/api/login`, keeps the session cookies in memory
  (a day; Noon keeps them 30) and lists `GET /impex/v1/export/category/list`. Every call sends
  `User-Agent: Bookalyze/1.0` (Noon requires one). A stale session signs in again once; a 429
  waits for `X-Ratelimit-Retry-After` once (up to 10 s). Errors read Noon's envelope
  (`noonErrorDetail`: `{ error: { code, message, fields } }`).
- **One Noon connection per company** (`provider = 'noon'`, `settings`: project code, the report
  codes the key can download, `payoutsReport`). Connecting again replaces the key. It puts every
  Noon channel on the connection, and a country added later joins it (`attachNoonChannels`,
  `addNoonChannel`). The card shows Connected / Needs attention, the project, when it was last
  checked and "N reports available, payouts included", with **Test connection** (signs in
  afresh), **Replace key** and **Disconnect**. A key without the payouts report (the item-level
  transaction view) gets a warning to give the account a finance role.
- **Disconnecting** deletes the key; the Noon channels come off the connection and stay as they
  are, with everything brought in (`disconnectNoon`). Noon connections are left out of Banking.
- Schema (migration `0049_noon_connections`): `connections.provider` takes `noon`.
- Tests: core `noon-api.test.ts`; db `noon.test.ts` (channels put on the connection, a later
  country too, left out of Banking, disconnect keeps channels and orders); e2e "noon: connect
  Noon's API with the key file, test it and disconnect" against `e2e/noon-mock.mjs`, which makes
  its own key pair at start (no key in the repo) and checks the JWT's signature, `iat`, project
  code and User-Agent like Noon. `NOON_API_URL` points the app at it in e2e; leave it unset in
  production.

### Phase 4c, slice 1: Noon channels

- **Built as a product** (PLAN decision log, 2026-10-08): all three Noon countries and both ways
  of fulfilling. Kazomo For Online Selling uses Noon UAE, FBN.
- **Commerce → Channels → Noon:** "Add a Noon country" (admins) picks the country (core
  `NOON_MARKETPLACES`: Noon UAE / AED, Noon KSA / SAR, Noon Egypt / EGP; the company's own country
  is offered first, else the UAE) and **who ships the orders** (`NOON_FULFILMENT`: Fulfilled by
  Noon (FBN), Fulfilled by you (FBP), or Both). Each country is a channel of its own, `kind =
  'noon'`, `marketplace_id` = core's key (`noon-ae`…), **no connection**. Adding a country again
  switches it back on with its history. Who ships can be changed on the list; the switch turns
  the channel off (`addNoonChannelAction`, `setChannelFulfilmentAction`, audited).
- **Products:** a Noon channel is a marketplace in the product dialog, so its SKUs (and bundles)
  link to products like Amazon's.
- **Channels without a connection always show:** orders (`connectedOrder`) and SKUs not linked
  yet (`unlinkedSkus`) only hide a channel whose connection is disconnected.
- **Amazon uploads stay on Amazon:** an uploaded Amazon settlement is matched to Amazon channels
  only (`settlementChannel`), so Noon UAE doesn't make Amazon.ae's AED ambiguous.
- Schema (migration `0048_noon_channels`): `sales_channels.kind` takes `noon`;
  `sales_channels.fulfilment` (`marketplace` / `seller` / `both`, null: not said); one Noon
  channel per country per company (partial unique index).
- Tests: core `noon.test.ts`; db `noon.test.ts` (added once, switched back on, other company's
  apart, fulfilment checked, orders shown without a connection, Amazon.ae's upload unaffected);
  e2e "noon: add a Noon country, say who ships, and link a SKU on it".

### Purchase orders: type the cost of one, the line total or the order total

- **Why:** suppliers are sometimes paid a total per line or for the whole order, and the cost
  of one is worked out later.
- **How it works:**
  - **Line total is a field.** Each line's Quantity, Cost of one and Line total can be typed.
    Whichever of cost or total was typed last is kept as typed; the other is worked out and
    shown dimmed, with a hover saying so. A caption above the lines explains it.
  - **Changing the quantity** keeps the typed field and works out the other.
  - **The order Total is a field too.** Typing a total (Enter or leaving the field) spreads it
    over the lines in proportion to their totals, or their quantities when nothing is priced
    yet, to the cent (`spreadTotal`, largest remainder through `splitByWeights`). Those lines
    then keep their totals. Escape cancels.
- **Exact totals:** a cost of one is now kept to **10 decimal places** (`UNIT_COST_SCALE`;
  migration `0059_po_unit_cost_scale` widens `purchase_order_lines.unit_cost` to
  numeric(24,10)). `unitCostFromTotal(total, quantity)` gives a cost whose line total
  (`purchaseLineTotal`) is the typed total to the cent for any quantity an order can hold.
  - The form shows a worked-out cost to 4 places ("17.5739") and keeps the exact one.
  - An order opened for editing with a cost of more than 4 places keeps its line total.
  - `Amount` reads up to 10 places.
- **Alibaba receipts** now work the cost of one out exactly, so their lines add up to the
  receipt to the cent (no "a few fils short" check any more).
- **Errors** under a line field go as soon as it's edited (they used to stay until the next
  save, so a fixed cost still said "Enter the cost of one").
- Tests: core `purchasing.test.ts` (exact costs from totals, including 9,999,991 units;
  spreading a total) and `alibaba-receipt.test.ts`; e2e "purchase orders: type the cost of
  one, the line total or the order total".

### Changing a delivery's arrival date

- **Change arrival date** on a delivery's page (Landed cost of the … delivery), for a delivery
  recorded on the wrong day (db `changeDeliveryDate`, action `changeDeliveryDateAction`, audit
  `purchase_order.delivery_date_changed`). The delivery and its stock lots move to the new day,
  so cost of goods sold uses them from then. For an order in the books, `postDelivery` now
  re-posts when the entry's date differs as well as its amount: the old entry is reversed on its
  own day and a new one posted on the new day.
- Refused: before the order date, in the future, once any of the delivery's stock is in a posted
  month (undo it first, as for changing costs), or on a day in a month already posted (the same
  rule as opening stock). A closed period refuses through the ledger, in its words.
- The exchange rate and costs stay as they are (they can be changed on the same page).
- Tests: db `purchase-books.test.ts` (lots and entries moved, same day changes nothing, before
  the order date refused), e2e landed cost test (a day before the order date is refused).

### Phase 5, slice 11: Amazon prices

- **Inventory → Prices** (`/inventory/prices`, feature `inventory.prices`): every linked SKU on an
  Amazon marketplace that's switched on and connected (`pricedSkus`), with what the listing holds,
  its price as Amazon last reported it, its cost, and the last change (Updating / Applied / Not
  changed with Amazon's reason). **Check Amazon for prices** reads them (`refreshChannelPrices`,
  least recently read first, about five a second, asked again while there's more).
- **Cost** (core `listingCost`, db `nextUnitCosts`): each product's next unit to sell (its oldest
  lot with units left, landed cost included; else its latest lot) × units in the listing, bundles
  summed; converted at today's rate (`suggestRate`) when the marketplace sells in another
  currency.
- **Change price** (owners and admins): the dialog reads the listing again, then shows Amazon's
  own fee estimate (Product Fees API, FBA or not from the listing's fulfilment channel), the cost,
  profit and margin now and at the typed price (core `priceProfit`). A change of 30% or more
  (`LARGE_PRICE_CHANGE_PERCENT`) needs a tick. **Update on Amazon** patches the listing's
  `purchasable_offer` with only "our price" changed: core `buildPricePatch` keeps the rest of the
  offer (sale price, minimum and maximum), because a replace replaces all of it. Audited
  (`listing.price_sent` / `listing.price_refused`).
- **After sending:** Amazon applies an accepted change within minutes. The Prices page (and each
  check) reads back changes older than 90 seconds (`checkPriceChanges`): the listing showing the
  new price marks it **applied**; after a day it's reported as not applied
  (`expireStalePriceChanges`).
- **Seller ID:** the Listings API needs the seller's merchant token, which a self-authorized app
  isn't given. It's found from the seller's own offer on a listing (Product Pricing listing
  offers, `MyOffer`), saved in `connections.settings.sellerId`; when Amazon doesn't say, the page
  asks for it (Seller Central → Settings → Account Info → Merchant Token).
- Roles: **Product Listing** (listings) and **Pricing** (fees, offers), both already needed.
- Schema (migration `0064_listing_prices`): `listing_prices` (per channel and SKU: price, currency,
  product type, status, the whole offer, error issues, found) and `price_changes`.
- Code: core `commerce/pricing.ts`; db `prices.ts`; web `server/amazon.ts` (`listingItem`,
  `patchListing`, `feesEstimate`, `sellerIdFromListing`), `server/amazon-prices.ts`,
  `app/o/[slug]/inventory/prices/`.
- Tests: core `amazon-pricing.test.ts`, db `prices.test.ts`, e2e "prices: Amazon prices next to
  cost, a change with its profit, and a refusal" (the mock's fees are 15% + $3.00 FBA; a price
  under the listing's minimum is refused).
- **Not yet:** sale prices with dates, changing several at once, FBM shipping templates, Noon and
  eBay prices.

### Phase 5, slice 10: a freight payment is its delivery's cost

- **Why:** freight, duty and other costs paid to someone else were entered twice, once as a
  cost on the delivery's landed cost (to split it across the products) and once as a payment
  on the order (the money), with nothing tying them together. A difference only showed up when
  settling.
- **Now:** recording a payment to someone other than the supplier **for a delivery** also puts
  it on that delivery's landed cost. The dialog asks **On the delivery's landed cost**: a cost
  entered by hand and not paid yet (suggested when the currency and amount match, else the same
  vendor), or **Add it as a new cost** of a kind (freight by default, split by value, the
  payment's label as its description).
  - The cost takes the payment's amount and currency, **at the rate it was paid**: what left the
    bank in the main currency over the payment's amount, shared by amount when the transaction
    pays several things in that currency (`paidRate`). So landed cost and Supplier deposits
    agree for it, and settling has nothing left over from it.
  - The delivery's lots are re-costed and, for an order in the books, the delivery re-posted.
  - When the delivery's stock is already in a month's cost of goods sold, the payment is still
    recorded, the landed cost is left alone, and the toast says why.
  - A payment already on the order for a delivery (recorded before this) has **Add to the …
    delivery's landed cost** in the payments list, with the same choice.
- **Paying from the landed cost page:** each saved cost not paid yet says so and has **Pay or
  link**. It opens the order's payment dialog (`?pay=<cost id>` on the order page) with the
  delivery, that cost, its amount, currency and description filled in; who was paid is asked for
  when the cost doesn't say (a delivery payment can't go to the supplier by default: the action
  refuses it without a payee). "A new payment" or "Already in my books" then links it as above.
  With unsaved changes on the page it asks to save first.
- **New vendors from "Paid to":** the payment dialog's and the landed cost rows' "Paid to" lists
  end with **Add "…" as a new vendor** (type a name): it adds the vendor (`addSupplierAction`,
  finds one with the same name) and picks it (`purchase-orders/new-vendor.tsx`).
- **On the landed cost page:** a paid cost shows "Paid on …" with its journal entry; its amount,
  currency, rate and payee are locked and it can't be removed. Saving keeps them as the
  payment's whatever the form sends, and refuses a save that drops it. Taking the payment off
  the order keeps the cost, unlinked and editable again. An unpaid cost with a payee says it
  becomes what was paid once its payment is recorded.
- Known simplification: a transaction corrected later (its amount changed) keeps the cost's
  amount and rate from when it was linked. Take the payment off and record it again.
- **Schema** (migration `0061_cost_paid_by`): `purchase_receipt_costs.payment_id` (unique,
  composite FK to `purchase_payments`, which gains `purchase_payments_org_id_key`).
- **Code:** db `landed-costs.ts` (`linkPaymentCost`, `paidRate`, `unpaidDeliveryCosts`; costs
  carry `paymentId` and `paidBy`; `saveDeliveryCosts` keeps paid costs), `purchase-payments.ts`
  (`addPurchasePayment` takes `cost` and `baseCurrency`; `removePurchasePayment` unlinks;
  payments carry `costId`). Actions `recordPurchasePaymentAction` (costId, costKind; a `note`
  for the toast) and `linkPaymentCostAction` (audited `purchase_order.payment_cost_linked`).
  Web: `CostPicker` and `LinkCostDialog` in `[id]/payments.tsx`; `costs-form.tsx` locks paid
  costs.
- Tests: db `purchase-books.test.ts` ("puts a freight payment on its delivery's landed cost, at
  the rate it was paid": USD freight paid from CAD at 1.40, a hand-entered duty paid later, a
  save can't change or drop a paid cost, the payment taken off keeps it). e2e "purchase orders
  in the books…" records freight for the delivery and checks deposits, the payment and the
  locked cost.

### Phase 5, slice 9: purchases in the books

- **What it is:** Purchase orders → **Put purchases in the books** (admins), from a date. For
  orders dated from then:
  - Payments go to **Supplier deposits** (system key `supplier_deposits`, new template account
    1250, an asset: paid, not yet in stock). A new payment is categorised there. Linking a
    transaction moves its single category there, through a corrected entry (`moveToAccount` →
    `replaceJournalEntry`). A transaction split across categories, or with tax, is refused with
    a hint. Taking a payment off such an order puts the transaction back on Inventory when no
    other order uses it.
  - Each **delivery** posts its landed cost on the day it arrived: Dr Inventory / Cr Supplier
    deposits (source `purchase`, `purchase_receipts.journal_entry_id`). This applies when it's
    recorded and whenever its costs or rate change. A changed cost reverses the old entry and
    posts a new one; the same cost changes nothing (`postDelivery`).
  - Freight and other costs paid to someone else are linked to the order (slice 8), so they're
    on deposits too, and the delivery's landed cost takes them off.
  - Once everything has arrived, **Settle the difference** posts what's left for the order:
    more paid than went into stock goes to Exchange losses, less goes to Exchange gains. That
    covers rates that moved between paying and receiving, and a cost that changed. It's dated
    today, or the first open day. **Undo** reverses it (`settleOrder`, `undoSettlement`).
- **On the order page:** a "Supplier deposits for this order" panel shows paid in, into stock,
  and left on deposits (or owed). Paid in is each payment's share of what its transaction put on
  deposits, split between orders by amount (`orderDeposits`). The payment dialog says where a
  new payment goes.
- **Switching on or moving the start** brings in every order dated from then
  (`savePurchaseSettings` → `syncOrderBooks`): payments onto deposits, deliveries posted.
  - What couldn't be moved (split transactions) is reported in the toast.
  - The start can't be on or before the books' closing date.
  - It can't move later once deliveries of orders it would leave out are posted.
  - Orders before the start stay as before: payments categorised to Inventory by hand, nothing
    posted for deliveries.
- **Known simplification:** an order received before it's fully paid shows as owed on the same
  account (Supplier deposits runs below zero for it). A separate Accounts payable step can come
  later if needed.
- **Schema** (migration `0058_purchases_in_books`): `purchase_settings` (one row per company:
  `post_from`), `purchase_receipts.journal_entry_id`, `purchase_orders.settlement_entry_id`.
  The system key and journal source checks gain `supplier_deposits` and `purchase`. All under
  RLS.
- **Code:** db `purchase-books.ts` (`getPurchaseSettings`, `orderInBooks`, `moveToAccount`,
  `postDelivery`, `syncOrderBooks`, `orderDeposits`, `settleOrder`, `undoSettlement`,
  `savePurchaseSettings`). Hooks in `receivePurchaseOrder`, `saveDeliveryCosts`,
  `addPurchasePayment` and `removePurchasePayment`. `postLines` and `ensureSystemAccount` (cogs)
  serve purchases too. Actions `savePurchaseSettingsAction`, `settleOrderAction` and
  `undoSettlementAction`, audited. Web `purchase-orders/books-setting.tsx` and the deposits panel
  in `[id]/payments.tsx`.
- Tests:
  - db `purchase-books.test.ts`: orders before the start untouched; two payments at different
    rates on deposits; the delivery posted at its rate; freight paid to a shipper and the
    delivery re-posted; settling to exchange losses and undoing it; a payment taken off goes
    back to Inventory; split transactions refused; no settling before everything arrives; the
    start can't move later.
  - e2e "purchase orders in the books: payments on deposits, deliveries into stock, settling".

### Phase 5, slice 8: paying for purchase orders

- **What it is:** a **Payments** section on every purchase order that has been sent (not
  drafts). It shows the order total, what's been paid to the supplier (with the share, e.g.
  "Paid (35.0%)") and what's still to pay, with a progress bar.
- **Payment plan** (optional, "Add a payment plan"): any number of parts, each a **percentage of
  the order or a fixed amount** in the order's currency, with what it's for ("Upfront",
  "Balance"). Nothing is assumed: 50%, 100%, USD 1,000, 35/60/5 are all just plans.
  - The dialog shows each percentage's amount and how much of the order isn't in the plan yet.
    "Add a part" suggests the rest as a fixed amount.
  - Parts over 100% and plans over the order are refused (`planProblems`).
  - Payments to the supplier fill the parts in order: Paid, partly paid (with how much), To pay
    (`planProgress`).
- **Record a payment:**
  - **Paid to:** the supplier by default, or any vendor (a shipping company, a customs broker).
    For someone else, it can name the delivery it was for and its currency. Only payments to
    the supplier count toward the order.
  - **How much:** a percentage of the order or an amount. The dialog suggests the next unpaid
    part of the plan, with its label.
  - **A new payment:** paid from which account, on which day. If the account is in another
    currency, it asks what left the account (and the exchange rate if that isn't the main
    currency). Saving adds it to Transactions as money out to **Inventory**, the current
    decision for supplier payments, through `saveTransactionAction`. The memo is "PO-0007 ·
    Upfront".
  - **Already in my books:** search money out and pick the transaction (e.g. one that came in
    from the bank). Its amount is suggested when it's in the same currency.
  - The same transaction can't be on the same order twice. A transaction can be split across
    orders.
- **Payments list:** date, what for, who (if not the supplier), amount, what left the account
  when that was another currency, and a link to its journal entry. **Take this payment off the
  order** (asks once more) unlinks it; the bank transaction stays in the books.
  - A corrected transaction carries its payments over (`carryEntryLinks`). A transaction
    removed from the books stays listed, dimmed, and no longer counts.
- **Delivery costs** can say who they're **paid to** (Landed cost page, "Paid to (optional)"),
  kept when costs are saved again.
- **In the books:** payments go to Inventory as before, unless purchases are in the books
  (slice 9).
- **Schema** (migration `0057_po_payments`): `purchase_orders.payment_plan` (jsonb, default
  `[]`), `purchase_payments` (order, optional delivery, payee contact, journal entry, label,
  amount > 0, currency; composite FKs; cascade from the order and the delivery),
  `purchase_receipt_costs.contact_id`. All under RLS.
- **Code:** core `inventory/purchase-payments.ts` (`percentOfTotal`, `paidPercent`,
  `planAmounts`, `planProgress`, `planProblems`). db `purchase-payments.ts`
  (`listPurchasePayments`, `addPurchasePayment`, `removePurchasePayment`, `savePaymentPlan`,
  `paidByOrder`, `ordersPaidBy`). Actions `savePaymentPlanAction`, `paymentCandidatesAction`,
  `recordPurchasePaymentAction` and `removePurchasePaymentAction`, audited as
  `purchase_order.plan_saved`, `.payment_added` and `.payment_removed`. Web
  `purchase-orders/[id]/payments.tsx`.
- Tests:
  - core `purchase-payments.test.ts`: amounts, progress, problems.
  - db `purchase-payments.test.ts`: plan, payments to the supplier and a shipper, no linking
    twice, carried over on correction, not counted once removed, cancelled orders, tenant
    isolation.
  - e2e "purchase orders: a payment plan, payments to the supplier and to a shipper".

### Phase 5, slice 7: purchase orders from Alibaba.com receipts

- **What it is:** New purchase order → **Fill in from an Alibaba receipt**. Drop in (or choose) the
  receipt PDF from an Alibaba.com order's page. It's read in the browser with pdf.js (`readPdfItems`
  in `lib/pdf-items.ts`, shared with bank statements), never uploaded, and only fills the form. A
  banner lists what to check, and nothing is saved until **Save draft**.
- **What it fills:**
  - The supplier: the vendor whose name matches the seller (`looseName` drops case, punctuation and
    Co./Ltd./Limited…). If none does, **Add as a vendor** under the supplier field adds the seller
    with its address (`addSupplier` in db: the one with that name if there, unarchived; a customer
    of that name becomes "both").
  - Currency as printed, the order date, and Alibaba's order number as the supplier's reference.
  - One line per item. Products are matched by SKU in the title, or by a product name whose words
    all appear in it (the longest wins). Under each line is "On the receipt: …" so the right
    product can be picked.
  - Cost of one: Alibaba rounds the price it prints (560 × AED 13.47 is not AED 7,537.85), so
    when quantity × price misses the line total, the cost is worked back from the total to 4
    decimals and the line says so. If the lines still miss Alibaba's subtotal by a cent or two, a
    check says by how much.
  - Lines billed by amount, not units (freight services print "411.25 × USD 1.0000"): one unit
    for the whole amount, flagged, with a hint that freight usually belongs on a delivery's costs.
  - Notes: the Alibaba order number, the shipping fee (to add to the delivery's costs when it
    arrives), the payment processing fee, and the contract currency with its total and rate
    ("Contract currency USD: USD 2,171.00 (1 USD = 3.739012 AED)").
- **Not read:** the buyer and ship-to blocks (personal addresses) and the payments.
- **Long product names** (Amazon-style titles) are cut short with "…" in the product dropdown, so
  quantity, cost and total stay in view; hovering shows the whole name (every `Combobox` does).
- **Code:** core `inventory/alibaba-receipt.ts` (`readAlibabaReceipt`: positioned text → seller,
  order, items, totals; `alibabaPurchaseDraft`: receipt + vendors + products → the form;
  `matchAlibabaProduct`, `looseName`, `alibabaDate`, `alibabaMoney`). Web
  `purchase-orders/new/new-order.tsx` (the drop zone and banner around `PurchaseOrderForm`, which
  now takes `suggestedSupplier` and `lineHints`), `addSupplierAction` (audited `contact.created`).
- Tests: core `alibaba-receipt.test.ts` (a synthetic receipt: wrapped titles, totals, contract
  currency, "-" shipping, not a receipt; draft costs, matching, notes, checks), db
  `purchasing.test.ts` (adding a seller), e2e "purchase orders: fill one in from an Alibaba
  receipt, check it, then save it" (a synthetic PDF built by `e2e/alibaba-receipt-pdf.ts` on the
  shared `e2e/text-pdf.ts`).

### Phase 5, slice 6: bundles

- **What it is:** one marketplace listing that holds several products (a gift set, a kit, a
  variety pack). Needed for Noon, where Kazomo sells bundles. A bundle is the same SKU linked to
  each product in it, with how many of each one listing holds (`product_skus` is now unique per
  marketplace, SKU **and product**; migration `0047_product_bundles`).
- **Everything already counts it:** every query joins order lines and ledger rows to
  `product_skus` on marketplace and SKU, so a bundle sale counts toward each product (units sold
  on Products, cost of goods sold from each product's own lots, returns and losses from the
  ledger, "your stock against Amazon's").
- **Making one:** on Products, an unlinked SKU's **Bundle** button opens "Make SKU a bundle":
  products and how many of each (two or more, each once), replacing any earlier link
  (`linkBundle`). Or, in a product's dialog, tick **It's a bundle** when linking a SKU that's
  already linked to another product (`linkSku({ bundle: true })`; without it the error says how).
- **Showing it:** a bundle SKU's badge on Products says "bundle" (tooltip: the other products);
  the product dialog lists "bundle with Mug ×2"; Stock movements names all its products.
- Tests: db `inventory.test.ts` (bundle needs the tick, units sold per component, not listed as
  unlinked, two or more products), e2e "bundles: one listing that holds several products".

### Phase 5, slice 5: Amazon's FBA inventory ledger

- **Inventory → Stock movements** (`/inventory/movements`, feature `inventory.cogs`): each
  marketplace's ledger state ("In through Sep 30 · 412 movements", or "Amazon is making a
  report"), **Bring in from Amazon** and **Upload a ledger file** (Seller Central → Reports →
  Fulfillment → Inventory Ledger, Detailed view, CSV or TSV, read in the browser and sent 2,000
  rows at a time with the day the report runs to), **Your stock against Amazon's** (units left in
  lots against what Amazon holds to sell, from the FBA inventory brought in on Products), and the
  last six months per SKU: shipped, returned, lost or found (net adjustments), removed, received.
- **From Amazon** (`server/amazon-ledger.ts`): the Reports API, `GET_LEDGER_DETAIL_VIEW_DATA`, a
  calendar month at a time from the day after "in through" (or the orders start date) to
  yesterday. A report is asked for (`requestLedgerReport`), its id kept on the channel
  (`ledger_report_id/from/to`), polled (`reportStatus`) and downloaded; a run that ends while
  Amazon is still making it leaves it for the next. CANCELLED means no movements (the days count
  as in). Needs the **Amazon Fulfillment** role. Daily with the settlements job
  (`syncAllLedgers`, 60 s), and on the button (50 s).
- **Parsing:** core `parseInventoryLedger` (`commerce/inventory-ledger.ts`) reads the detailed
  view; each row's `key` (its fields, numbered when identical rows repeat) keeps it from coming in
  twice (`inventory_ledger_events` unique per marketplace and key).
- **In cost of goods sold** (once a marketplace's ledger has been brought in at all, a month waits
  until it's in through the month's end):
  - **Customer returns** (any condition: the units are yours again) come back as a `return` lot on
    the month's last day, at this month's sales cost per unit (else the last costed unit, else the
    lots' average), out of cost of goods sold.
  - **Adjustments** net per product: negative (lost, damaged, disposed) is taken from the lots,
    oldest first after the month's sales, and written off; positive (found) comes back as a
    `found` lot. Condition changes (sellable → unsellable) net to zero.
  - Removals, receipts and transfers don't change what you own. Shipments still come from orders.
  - One entry per month: Cost of goods sold (sales − returns), **Inventory losses and
    write-offs** (losses − found; new system account `inventory_write_offs`, 5050, in the cost of
    goods sold section), Inventory the other way. Undo removes the month's return and found lots.
- **Schema** (migration `0046_inventory_ledger`): `inventory_ledger_events`; `sales_channels.
  ledger_synced_through` and the pending report columns; `inventory_lots.cogs_period_id`
  (cascade) and sources `return` / `found`; `lot_consumptions.kind` (`sale` / `write_off`);
  `cogs_periods` returned, lost and found units and costs.
- Tests: core `inventory-ledger.test.ts`; db `cogs.test.ts` (ledger coverage, returns as lots,
  found offsetting losses, write-offs at FIFO cost, undo removing return lots); e2e "stock
  movements: Amazon's inventory ledger, returns and losses".
- **Not yet:** Amazon's reimbursements stay settlement lines (posted with settlements); removal
  orders don't track where the units went.
- **Refunds as returns before the ledger** (Amazon keeps about 18 months of it): uploading the date
  range transaction report (Commerce → Settlements) also reads its Refund rows (core
  `parseTransactionReportReturns`: day, order, SKU, units) and adds them as `CustomerReturns` rows
  dated before the marketplace's first ledger row (db `addReportReturns`, key `report-refund:…`,
  audited `inventory_ledger.returns_from_refunds`). Cost of goods sold puts them back into stock
  like the ledger's returns, also when no ledger was ever brought in. When the ledger later reaches
  back over them, `importLedgerEvents` drops the refund rows from its first day on, so a return
  counts once. "In through" doesn't move. Tests: core `transaction-report.test.ts`, db
  `report-returns.test.ts`.
- **One refresh per report upload:** the report's parts (settlements, orders, refunds) don't
  revalidate the layout each; the upload refreshes the page once at the end, so a large report
  doesn't set off a stream of page requests. Its summary toast stays 15 seconds.

### Purchase orders: split payments, and the list by date

- **A split transaction can pay an order** when the part for this company is already on Supplier
  deposits (e.g. one freight bill shared with another company: this company's part on deposits,
  the other's on Owner drawings). That part is what the order counts (`orderPayments` reads the
  entry's lines on deposits); the transaction stays as it is (`moveToAccount` leaves it), and
  taking the payment off leaves it there too, to recategorise by hand. A split with no part on
  deposits is still refused. Test: db `purchase-books.test.ts`.
- **Its rate:** a cost paid in the transaction's own currency takes the transaction's own rate
  (what left the bank in the main currency over its amount), so a split one's part is priced
  right; it used to divide the whole transaction by the part linked (a $3,950 part of a $7,526
  bill came out at 7.00 AED/USD, not 3.6725). Paid in another currency, it's still what left the
  bank over what the payments on it say they were (`paidRate`).
- **Purchase orders list** by order date, newest first (then the latest number), not by number.

### Purchase orders: "How purchases post" instead of a banner

- Once purchases are in the books there's nothing to do, so the list no longer shows a card for
  it: a ghost **How purchases post** button in the header opens the explanation ("In your books
  for orders from …", deposits, deliveries into Inventory, settling), with the date for admins.
  The card stays while they aren't in the books (a step to take). Web
  `purchase-orders/books-setting.tsx`; e2e "purchase orders in the books".

### Sales-tax threshold: only the company's own marketplace accounts

- Home's "Sales passed the GST/HST threshold" counted every order of the last 12 months,
  including a disconnected account's (Kazomo CA still holds the Dubai company's Amazon.ae orders
  from when that account was connected to it by mistake): CAD 349,222 against a few thousand
  of real sales. db `salesByCurrencySince` now uses `connectedOrder`, as Orders does. Test: db
  `commerce.test.ts`.

### Dropship channels: "Ships from your stock"

- A channel page's **Ships from your stock** switch (on by default). Off for a dropship channel
  (a partner ships its orders and is paid as you go, like Kazomo CA's eBay sites): cost of goods
  sold leaves its months out (`salesByMonth`, its ledger moves, `channelsNotCosted`), and Stock
  and Reorder don't count its orders as taking stock. Months already posted stay listed.
  `sales_channels.ships_from_stock` (migration `0091_dropship_channels`, default true). db
  `setChannelShipsFromStock`; web `setChannelShipsFromStockAction` (audited
  `channel.dropship` / `channel.ships_from_stock`), `StockSwitch`. Test: db `cogs.test.ts`.

### Dropship SKUs: one listing at a time

- A channel can mix stock and dropship (Kazomo CA's eBay sites list both), so a single SKU can be
  marked **Dropship** from Products → "SKUs that aren't linked" (toast with Undo). It leaves that
  list and the Home count (`unlinkedSkus`), and cost of goods sold leaves its units and ledger
  moves out (`salesByMonth`: `dropship(...)`), so a month with only dropship sales disappears.
  Stock and Reorder follow linked SKUs only, so they leave it out already. Its cost is the
  partner's payment, booked as an expense. A folded "Dropship SKUs (N)" section on Products lists
  them, each with "Ships from my stock" to undo. Linking a dropship SKU to a product clears the
  mark; a linked SKU can't be marked (unlink first). The channel's "Ships from your stock" switch
  stays for channels that are dropship from top to bottom.
  `dropship_skus` (migration `0098_dropship_skus`). db `markSkuDropship`, `unmarkSkuDropship`,
  `listDropshipSkus`; web `setSkuDropshipAction` (audited `sku.dropship` /
  `sku.ships_from_stock`), `dropship-skus.tsx`. Tests: db `inventory.test.ts`, `cogs.test.ts`.
- **On the public site:** the home page names eBay in the headline and has an "eBay and
  dropshipping" section (`#dropshipping`, `DropshipPreview`), a hero chip and an FAQ for sellers
  without stock; the guide `dropshipping-on-ebay` (playbooks) walks through the switch, the
  per-SKU mark and counting supplier payments against eBay in Channel profit. The Channels guide
  now lists **Ships from your stock**.

### eBay: a site added later gets its money rows

- eBay money rows go to the site of their order (`placeEbayTransactionsByOrder`). That ran only
  while new rows were being read, so a site added later (eBay US on Kazomo CA) kept its orders'
  rows under the first site until the next window came in. It now also runs when eBay orders are
  saved (`server/ebay-orders.ts`) and at the start of every "Bring in from eBay"
  (`syncEbayTransactions`), even with nothing new to read. A posted month whose rows moved shows
  as changed, to post again.

### Dropship products: the supplier's price as the cost

- A product's **Who ships it** (Edit product) replaces the "Count its stock" switch: **From my
  stock**, **Made to order**, or **My supplier ships it (dropship)**. Dropship asks for the
  supplier (a vendor) and **their price for one** in the main currency, shipping included, and
  keeps the product out of stock like made to order (`tracks_stock` off, enforced by a check).
- Its cost comes from db `nextUnitCosts` (source `dropship`), so **Profit after ads**, **SKU
  profit and loss** (as the estimate, since no lots are consumed) and **Prices** show a dropship
  listing's profit. Cost of goods sold, Stock and Reorder leave it out as before; supplier
  payments stay expenses as they're paid (count them under Channel profit → Your own costs).
- Products shows a **Dropship** badge with the supplier and price; the folded **Dropship SKUs**
  list can now link a marked SKU to a product (dropship products first), which clears the mark.
  The "Cost missing" hint names the dropship route.
- `products.dropship`, `products.supplier_id` (FK to contacts), `products.supplier_unit_cost`
  (migration `0100_dropship_products`). db `ProductInput`/`ProductRow`, `createProduct`,
  `updateProduct`, `nextUnitCosts`; web product dialog, products page, `dropship-skus.tsx`.
  Test: db `prices.test.ts`.
- Next: post a dropship month's cost of goods at supplier prices against a supplier payable, so
  supplier payments clear it and Channel profit gets the cost without counting own costs.

### Products made to order: not counted in stock

- A product's **Count its stock** switch (Edit product). Off for something made to order (e.g.
  custom-printed magnets), whose costs go in the books as they're paid: it's only **In stock**
  or **Out of stock** (a second switch), shown on Products as "Made to order" / "Out of stock".
- Not counted: cost of goods sold leaves its units, returns and adjustments out (so its sales
  don't hold up a month for want of stock lots), and Stock, the stock comparison and Reorder
  leave it out. `products.tracks_stock`, `products.in_stock` (migration `0086_made_to_order`,
  both default true). db `cogs.ts`, `stock-overview.ts`, `inventory-ledger.ts`, `reorder.ts`;
  web product dialog. Test: db `cogs.test.ts`.

### Noon's summary from its API, saved as the window it covers

- Asked for a window of several days, Noon's API sends the FBN ledger summary as one row per
  warehouse and SKU for the whole window, dated a single day (the month's last, even mid-month).
  These were saved as that one day, so the check compared a month against a day. db
  `importNoonStockWindow` saves them as the window (`from_date` → `date`), replacing rows saved
  under the single day; daily rows stay daily. Used by the summary sync (`server/noon-ledger.ts`).
- **Remove** on a summary also rewinds the summary sync to the day before it (db
  `rewindNoonSummarySync`), so the next "Bring in" fetches those days again, now as windows.
  Tests: db `noon-stock.test.ts`.

### Noon's period summary, and the stock check by product

- **Upload a ledger file** reads Noon's newer **FBN ledger summary for a period** (one row per
  warehouse and SKU: `opening_stock` … `closing_stock`, no date column): it asks for the first
  and last day chosen on Noon, and saves each row as the period (`noon_stock_days.from_date` →
  `date`; migration 0078). core `parseNoonPeriodSummary`, `isNoonPeriodSummaryHeader`.
- **Noon's numbers checked** compares the summary with the detailed ledger **by product** on
  each channel (in units of it, through `product_skus`), so one product under two SKU spellings
  still matches; a SKU linked to no product is matched as itself. Noon's own SKU (all a period
  report has) is turned into the seller's through Noon's transactions. A period row is checked
  against the ledger added up over its days. The count is products, not days ("disagree on 3
  products"). "At Noon" uses the same SKU matching. core `noonLedgerMismatches` (key/label,
  `from`); db `noonLedgerCheck`.
- **Noon's summaries in** lists each day or period brought in, with **Remove** (click twice):
  db `noonStockUploads`, `removeNoonStockUpload`; web `removeNoonSummaryAction` (audited
  `noon_stock.removed`). Tests: core and db `noon-stock.test.ts`, e2e Noon test.

### Your stake: the entries behind it

- Each year's **Put in** and **Took out** on Your stake (and the All years total) opens
  **Put in and taken out** (`reports/your-stake/transactions?from&to&date&way=in|out`): every
  line on an owner account in those dates, each read the way its account counts on the stake's
  day (a line against it, negative: a correction; an account at zero counts the way its lines
  in those dates net, core `stakeLines`, so an entry and its reversal cancel), with Both / Put in
  / Took out tabs and totals that match the year. Lines open their journal entry. The year table's Net column is now
  "Net put in". core `ownerDirections`, `stakeLine`, `isOwnerAccount`; db `ownerLines`; web
  `loadStakeLines`. Tests: core `stake.test.ts`, db `reports.test.ts`.

### Channel profit: shared costs on their own row; quieter unlinked SKUs

- **Channel profit** shows costs counted against no one channel on their own row, **Shared costs
  (not split by channel)**, under All channels only (— in each channel's column), instead of
  inside "Your own costs". So a single channel's profit and All channels' differ by a row you can
  see. Hover a cell for each category.
- **SKUs that aren't linked to a product yet** (Products, and the attention count) leaves out
  listings never ordered with nothing at the marketplace (no units sellable, reserved, inbound,
  unsellable or researched): db `unlinkedSkus`. Tests: db `inventory.test.ts`.

### Your stake (the owner's view) and three financial years

- **Reports → Your stake** (`/accounting/reports/your-stake`, as of a day): what you put in
  (owner contributions), what you took out (drawings, dividends: everything that went from the
  company to you), net put in, and what the company is worth (what it owns less what it owes:
  cash, stock at cost, money on its way, everything else, less what it owes). "You're AED X up or
  down overall" is worth less net put in, which is every year's profit added up: a table by
  financial year (put in, took out, net, profit) from the first entry, plus profit from before
  (retained earnings brought in), and a check that worth = net put in + profit.
- Each owner equity account counts one way by its balance on the day (credit: put in; debit:
  taken out), so a contribution entered and then removed nets to nothing. core `yourStake`
  (`accounting/stake.ts`), db `firstEntryDate`, web `loadYourStake` and `reports/your-stake/`.
  Tests: core `stake.test.ts`.
- **Period dropdown** (profit and loss, channel profit): **Last 3 financial years** (the three
  before this one, e.g. FY2023–FY2025).

### Stock in one place

- **Inventory → Stock** (`/inventory/stock`, feature `inventory.cogs`): one row per product.
  - **In the books:** units left in the lots, less what sold in months cost of goods sold hasn't
    posted yet (from the start month on), plus returns and net adjustments in them; the hint
    shows both parts, and the page names the months.
  - **Amazon:** its FBA inventory (sellable + reserved + inbound + unsellable + being looked
    for; the hint breaks it down), from Check Amazon for all SKUs. The sync now keeps all five
    (`channel_skus.reserved`, `inbound`, `unfulfillable`, `researching`; core
    `parseFbaInventoryPage`).
  - **Noon:** its FBN summary's latest day (sellable + not sellable), when one was uploaded.
  - **At hand:** your own latest count (with you, a warehouse, a 3PL): **Count** / **Recount**
    with the day and a note, and remove a count made by mistake. It doesn't change the books.
  - **Difference:** in the books less everything counted (+: the books have more than anyone
    holds). "Matches" at 0; a small one (±2) is quiet, a bigger one a warning. Totals row.
  - Layout: product names wrap to two lines (cups' names only differ at the end), the hints
    are short, and At hand has room for its count, date and icon buttons (Recount, remove).
- **Schema** (migration `0071_stock_overview`): `stock_counts` (product, day, units, note, who;
  RLS) and the four `channel_skus` columns.
- **Code:** db `stock-overview.ts` (`stockOverview`, `addStockCount`, `removeStockCount`);
  actions `addStockCountAction` / `removeStockCountAction` (audited `stock_count.added` /
  `stock_count.removed`); web `inventory/stock/`.
- Tests: core `fba-inventory.test.ts` (the new quantities); db `stock-overview.test.ts` (months
  not posted, a return in them, Amazon's parts, the latest count, removing one).

### Stock taken out by hand

- **What it is:** Stock lots → a lot with units left → **Take out of stock** (box-minus button):
  how many, the day they left, where the cost goes (any equity or expense category: Owner
  drawings when the owner took or sold them outside the marketplaces, Inventory losses and
  write-offs, the default, when lost or thrown away) and a note. For units no marketplace or
  ledger accounts for. Each shows under its lot ("2 taken out on … · AED … to Owner drawings")
  with **Put back** (reverses the entry, the units return).
- **Books:** Dr the chosen account / Cr Inventory on the day, at the lot's cost in cents (the last
  units take what's left of the lot), source `stock_removal`.
- **Move to another product** (arrows button next to it): for units that are really another
  product (a label or listing mixed up). How many, the product, the day, a note: they leave the
  lot like a take-out and make a new lot of that product (source `moved`, "Moved here · From …"),
  on the day, at the same cost. Nothing posts (Inventory stays Inventory). The lot it left shows
  "4 moved to … on …" with **Put back**, which removes the new lot, unless some of it is already
  sold or taken out (undo those first). `stock_removals.account_id` is now null for a move and
  `moved_to_lot_id` set (exactly one of the two; migration `0073_stock_moves`). db `moveStock`,
  action `moveStockAction` (audited `inventory_lot.moved`), web `MoveStockDialog`.
- **Stock:** a `lot_consumptions` row of kind `removal` (now `cogs_period_id` or `removal_id`,
  never both) takes the units, so FIFO, prices, reorder and "Your stock against Amazon's" count
  them as gone. They come from the lot chosen, whenever they left; months posted later take from
  what's left. A lot with units taken out fixes its landed cost, like a posted month.
- **Schema** (migration `0068_stock_removals`): `stock_removals` (lot, day, units, cost, account,
  entry, note, who), `lot_consumptions.removal_id` (cascade), kind `removal`, journal source
  `stock_removal`. All under RLS.
- **Code:** db `stock-removals.ts` (`takeOutOfStock`, `putBackInStock`, `stockRemovalsFor`);
  actions `takeOutOfStockAction` / `putBackInStockAction` (audited `inventory_lot.taken_out` /
  `inventory_lot.put_back`); web `inventory/lots/take-out.tsx`.
- Tests: db `stock-removals.test.ts` (cost shared to the cent, more than left / before the lot /
  Inventory refused, opening lot can't be removed after, putting back, tenant isolation).

### Phase 5, slice 4: opening stock and cost of goods sold

- **Decisions** (PLAN decision log, 2026-10-08): supplier payments are categorised to
  **Inventory**; cost of goods sold posts **monthly per marketplace**; opening stock is booked
  against **Opening balance equity**.
- **Inventory → Cost of goods sold** (`/inventory/cogs`, feature `inventory.cogs`): each month
  with sales, newest first, and each marketplace in it. A row is **Posted** (cost, units, a link
  to the entry, **Undo** on the latest month), **Ready** (cost at FIFO, products × units,
  **Post**), **Needs attention** (an unlinked SKU sold, or more sold than the lots hold by the
  month's end), **Waiting** (names the month that posts first) or **In progress** (the current
  month).
- **Start:** cost of goods sold starts at the month of the earliest opening stock, or the first
  posted month if earlier (db `earliestOpeningStock`, `cogsStartMonth`). Months before it show
  **Before your start** and never hold the rest up (eBay's two years of orders reached back past
  Kazomo's opening stock and left every month Waiting). `postCogs` applies the same start when it
  checks months go in order (it used to ask for the oldest month with sales, before the start). A month after the start that comes
  before an already posted month shows **Needs attention**: undo back to it, then post in order.
- **Units sold:** order lines' `quantity_shipped` × the linked SKU's units per listing,
  cancelled orders left out, by purchase date in the company's time zone (orders carry no ship
  date). Refunds and returns don't come back into lots yet: that's the FBA ledger slice.
- **FIFO:** core `takeFifo` (`inventory/cogs.ts`) takes units from lots received by the month's
  end, oldest first; a lot's cost is shared so its takes add up to it exactly once used up.
  `postCogs` writes `cogs_periods` and `lot_consumptions` and posts Dr Cost of goods sold / Cr
  Inventory on the month's last day (source `cogs`). Months post in order across marketplaces
  (an advisory lock per company), only once over; `undoCogs` reverses the entry and gives the
  units back, newest month first. A delivery whose stock is already costed can't have its
  landed costs changed until those months are undone.
- **Only marketplaces still connected and switched on are costed** (`salesByMonth`, like orders
  and settlements): a disconnected account's or a switched-off marketplace's unposted months are
  left out, so they don't hold up the months after them (e.g. another company's Amazon.ae
  connected by mistake); months already posted stay. The page names the marketplaces left out
  (`channelsNotCosted`).
- **Opening stock** (Stock lots → **Add opening stock**): product, how many, cost of one, the day
  it was counted, a note. A lot with `source = 'opening'`, posted Dr Inventory / Cr Opening
  balance equity (source `opening_stock`); removable (entry reversed) until something is sold
  from it. Not allowed on or before a month already posted.
- **System accounts:** new keys `inventory`, `cost_of_goods_sold`, `opening_balance_equity`. The
  chart template tags 1200 Inventory and 5000 Cost of goods sold and adds 3050 Opening balance
  equity. Existing companies: `ensureSystemAccount` adopts their template Inventory / Cost of
  goods sold account (same type and subtype, no key yet) or creates it; Opening balance equity is
  always created, never adopted (it shares a subtype with share capital).
- **Stock lots** now shows units left per lot ("38 of 50 left") and per product.
- **Schema** (migration `0045_cogs`): `cogs_periods` (unique per company, marketplace and month),
  `lot_consumptions` (cascade from the period), `inventory_lots.source`, `journal_entry_id`,
  `notes` and a nullable `receipt_line_id` (checked against the source); the system key and
  journal source checks gain the new values. All under RLS.
- **Code:** core `inventory/cogs.ts`; db `cogs.ts` (`salesByMonth`, `previewCogs`, `postCogs`,
  `undoCogs`, `addOpeningStock`, `removeOpeningStock`, `ensureSystemAccount`, `lotsConsumed`);
  `app/o/[slug]/inventory/cogs/`, `inventory/lots/opening-stock.tsx`. Audited as `cogs.*` and
  `inventory_lot.opening_*`.
- Tests: core `cogs.test.ts`; db `cogs.test.ts` (units with packs, unlinked SKUs, shortfall,
  opening stock in the books, posting in order, oldest first, undo newest first, adoption,
  tenant isolation); e2e "cost of goods sold: opening stock, then each month by marketplace".

### Products: every Amazon SKU, and wide titles

- **Every SKU, sold or not:** the "SKUs that aren't linked to a product yet" list was built only
  from orders, so a variation with no orders since the orders start date (or whose order items
  were still being fetched) never showed. Now it also lists every SKU Amazon holds stock for: the
  FBA Inventory API (`getInventorySummaries`, needs the **Amazon Fulfillment** role), saved in
  `channel_skus` (migration `0044_channel_skus`) with ASIN, title and units that can be sold.
  Brought in once a day at the end of the orders sync (`syncChannelSkus`, step 4, only with time
  to spare) and with **Check Amazon for all SKUs** on Products. A never-ordered SKU shows
  "No orders yet · N at Amazon"; **Create product** names it after the listing title.
  Merchant-fulfilled SKUs with no FBA stock and no orders still need the Reports API later.
- **In the API** (2026-12-20): `list_channel_stock` (`GET /companies/{company}/channel-stock`,
  read) returns those counts per channel, SKU and ASIN with `seenAt`, `channel` narrowing to one
  by name or marketplace ID (`listChannelStock` in db); `sync_channel_stock` (`POST
  …/channel-stock/sync`, write) runs `syncAmazonSkusAction`. Used by kazomo.com's admin
  **Sync from Amazon** button to set its stock to what Amazon.ca can sell.
  Public docs: the MCP server's instructions, the Set up the Bookalyze MCP server guide ("The
  marketplace stock tools"), the Stock in one place guide and the developers page.
- **Layout:** a long title cut with "…" made its section as wide as the title, pushing the page
  past its column. `globals.css` lets every page section shrink (`main > .grid > * { min-width:
  0 }`), on every screen.
- Tests: core `fba-inventory.test.ts`, db `inventory.test.ts` (listed-only SKUs after ordered
  ones, order title wins, product from a listing), e2e inventory test ("Check Amazon for all
  SKUs" brings in a variation never ordered).

### Phase 5, slice 3: landed costs and FIFO stock lots

- **What it is:** each line of a delivery becomes one **stock lot** (`inventory_lots`): that
  product's units from that delivery, at its landed cost in the company's **main currency**. The
  lot's cost is the PO price (converted at the delivery's exchange rate) plus its share of the
  delivery's **extra costs**: freight, duty and import taxes, customs brokerage, prep and
  labelling, other. Sales will draw on the oldest lots first once cost of goods sold is posted.
- **Exchange rates:** a delivery on a PO in another currency asks for the rate (prefilled with
  the Bank of Canada suggestion through `RateField`); `receivePurchaseOrder` refuses it without
  one. Each extra cost has its own currency and rate.
- **Splitting:** by units, by value (the converted order price) or by weight (products have an
  optional **Weight of one**, in any unit used for all products, so nothing assumes kg or lb).
  `costDelivery` and `splitByWeights` in core `inventory/landed.ts` split to the minor unit by
  largest remainder, so shares always add up to the cost. Defaults: freight by weight (units if a
  product has no weight), duty and brokerage by value, prep and other by units.
- **Screens:** each delivery on a PO shows its landed total and links to **Landed cost of the
  … delivery** (`purchase-orders/[id]/deliveries/[receiptId]`): the rate, the extra costs, and a
  live preview of the lots (order price, extra, cost of one). **Inventory → Stock lots** lists
  lots per product, oldest first, with cost of one and the average.
- **Rebuilt in place:** saving costs or a new rate re-costs the delivery's lots with the same
  ids (upsert on `receipt_line_id`), so later consumption can point at them. Deliveries recorded
  before this slice have no lots until their costs page is saved ("Not costed yet").
- **Nothing posts to the books yet.** Decide in the COGS slice: supplier payments go to an
  Inventory asset account (today they're categorised by hand), and COGS moves FIFO cost out of
  it per settlement period.
- **Schema** (migration `0043_landed_costs_lots`): `products.unit_weight`,
  `purchase_receipts.exchange_rate`, `purchase_receipt_costs` (kind, amount, currency, rate,
  allocation; cascade from the receipt), `inventory_lots` (composite FKs to products and receipt
  lines; quantity > 0; costs ≥ 0), a unique (org, id) on `purchase_receipt_lines`. All under RLS.
- **Code:** core `inventory/landed.ts`; db `landed-costs.ts` (`getDeliveryCosting`,
  `buildLots`, `saveDeliveryCosts`, `deliveryCostSummary`, `listLots`); action
  `saveDeliveryCostsAction` (audited `purchase_receipt.costs_saved`); `app/o/[slug]/inventory/lots`.
- Tests: core `landed.test.ts` (splits, rates, JPY, problems), db `landed-costs.test.ts` (rate
  required, lots at PO cost, weight and value splits, rebuilt in place, rate change, missing
  weight, tenant isolation), e2e "landed cost: freight on a delivery, then the stock lots".

### Customers and vendors: a person or a business, with a contact person (2026-12-18)
- **Database** (migration `0122_contact_kind`): `contacts.kind` (`person` or `business`; null on
  contacts saved before it was asked, which print as before) and `contacts.contact_name` (a
  business's contact person; a check keeps it empty unless `kind = 'business'`). `name` stays the
  one name everywhere (the business's or the person's), so pickers, reports, the unique-name rule,
  imports and the API are unchanged. Contact search also matches the contact person.
- **Forms:** "Who is this? A person / A business" (`components/contact-kind.tsx`) on the contact
  form and the invoice editor's New customer dialog. A business gets "Business name" and an
  optional "Contact person"; a person gets "Full name". New contacts start as a business; older
  ones stay unset until someone chooses. The contact's page shows the contact person.
- **Documents:** "Attn: {contact person}" under the customer's name on every built-in design, the
  starter HTML template (`{{customer.contactName}}`, label `attention`) and statements. Issued
  documents keep the copy they were issued with (`data.customer.contactName`).
- **Emails:** a new fill-in `{contact}` (the contact person, else the customer's name); the
  default emails now open "Hi {contact},". `{customer}` is still the name, so companies' own
  custom emails don't change.
- **API:** `list_contacts` returns `kind` and `contactName`; `save_contact` takes them. Leaving
  `kind` out (older callers, and the save action) keeps what's saved.
- Tests: core `invoice-templates.test.ts` (Attn: on designs and HTML templates, nothing without
  one, issued copy kept), `invoicing-sending.test.ts` ({contact} greeting). Checked in the app on
  a scratch database: a business with a contact person, the live preview, quick-add as a person at
  390 px in dark mode, and switching a business to a person clears its contact person.

---

## 3. Next up (in order)

Pick from the top. Each item is roughly one PR. Tick items here as they land.

### Free books (docs/FREE-BOOKS.md §8)

- [x] Steps 1–4: the bug fix (PR #298), core, gates and the app (PR #300).
- [x] Step 5: the public site (branch `claude/free-books-site`): `/free-bookkeeping`, Pricing,
  Home, the Bookkeeping and Banking feature pages (`free` + `pro` on a feature), Books Pro notes on
  the Wise, rules, receipts and team guides, structured data and llms.txt.
  "Free, no card required" leads everywhere: the site title, home hero pill, Pricing, closing
  banners and every "no card" line. The header has a "Free bookkeeping" link (Guides moved to the
  footer) and shows the full bar from 1024px (`lg:`), in the site and the app's copy.
- [x] The free-versus-paid blog post: `/blog/free-bookkeeping-software`. The blog's sidebar card
  now offers the free books and invoicing (plain sign-up) instead of invoicing only.
- [x] The prompt analytics events (§7): `upgrade_prompt_viewed`/`_clicked` and
  `plan_upgraded` with `upgradeFrom` (see "PostHog" above). PR #303.
- [x] The moment prompts (§5), branch `claude/books-pro-moment-prompts`, free books only:
  - A repeat statement upload on an account (it has saved column settings) ends with a toast,
    "Bank with Wise? Books Pro brings these in every day." (`bankSyncPrompt` on
    `StatementUploadButton`).
  - Saving a transaction by hand returns `rulePrompt` when its payee has now gone to that
    category `RULE_SUGGESTION_MIN` (3) times, as the Rules page's suggestions count it
    (`ruleSuggestionForEntry` in db): a toast "Make this a rule with Books Pro" (`offerRule`).
  - Transactions shows a banner when money in from the last 180 days names Amazon, Walmart, Noon
    or eBay (`recentMarketplaceDeposits` in db, `payoutMarketplaces` in core), linking Plan and
    billing with Marketplaces ticked. Closing it hides it in that browser (localStorage).
  - Toasts show once per page for the same account or payee (`upgradeToast`).
- [ ] Owner: tell existing $9 Books customers they're now on Books Pro.

### Invoicing (docs/INVOICING.md §8)

All ten PRs are built on `claude/invoicing-all`. What's left is merging, the owner actions (§7
item 7) and deploying, app first.

- [x] PR 1: foundations (core model, schema 0104, modules, packages, one invoice series).
- [x] PR 2: rendering. Design schema, built-in templates, HTML renderer, sanitizer, Chromium PDF.
- [x] PR 3: the Invoicing app (screens, posting, MCP/API tools) and Invoicing on for everyone.
- [x] PR 4: email, hosted page, reminders, recurring invoices, late fees, statements.
- [x] PR 5: Invoicing Pro (designer, HTML templates, custom fields and labels, emails, bulk CSV,
  portal, payment schedules).
- [x] PR 6: billing. The $0 plan without a card, the invoicing packages sold, invoicing-only
  sign-up.
- [x] PR 7: Stripe Connect Pay now.
- [x] PR 8: Amazon order invoices and invoice requests in Invoicing.
- [x] PR 9: invoicing reports (AR aging, sales by customer and item, tax summary, CSV, API).
- [x] PR 10: marketing. Landing page, feature pages, guides, blog, free generator.
- [x] Follow-up (`claude/invoicing-gaps`): attachments, deposit matching, refunds outside
  Stripe, list exports, early-payment discounts.
- [ ] Merge to `main`, run migrations 0104–0109 then 0111 in order, deploy the app, then the
  public site.
- [x] Move the free generator and the landing page's live invoice to core `renderDocumentHtml`.
- [ ] Drop `order_invoices` in a later release, once PR 8 has run in production.

### Phase 1: remaining slices
1. [x] **Period locks.** Done in slice 2.
2. [x] **File uploads (S3), attachments and the receipts inbox.** Done in slice 4. Still to
   come:
   - Suggested matches (date, amount, vendor) and OCR.
   - Forwarding receipts by email. **Done:** `receipts-<token>@INBOUND_EMAIL_DOMAIN`, see Receipts.
   - A daily clean-up of `pending` attachments that were never completed (harmless meanwhile).
3. [x] **Transactions screen.** Done in slice 3. Still to come: a receipt count once
   attachments exist, bulk review and bulk categorize, and transfers between different
   currencies.
4. [x] **Contacts (customers and vendors).** Done in slice 5. Still to come: contacts on
   individual journal lines (for multi-party entries), and merging duplicate contacts.
5. [x] **Exchange rates and transfers between currencies.** Done in slice 6. Still to come:
   - Unrealized gain or loss on foreign-currency balances at period end (phase 7).
   - Splitting a bank conversion fee from the exchange rate, when the bank shows it separately.
6. [x] **Sales tax with Canada (GST/HST) and UAE (VAT) packs.** Done in slice 7. Still to come:
   - Tax on manual journal entry lines (today only transactions pick a rate).
   - Recording the filed return and the payment or refund (a "mark as filed" that posts the
     settlement and locks the period).
   - Tax-exclusive entry (type the amount before tax) for invoices, with phase-2 invoicing.
7. [x] **Searchable dropdowns everywhere.** Done: every dropdown is a `Combobox` (see §5,
   "Dropdowns"). Still to come: recently used categories at the top, and remembering a vendor's
   usual category.
8. [ ] **More reports:**
   - [x] General ledger and account transactions. `reports/general-ledger`: every account's
     opening, debits, credits and closing for a period; `?account=` lists one account's lines
     with a running balance (first 1,000 lines; totals and closing always cover the period).
     Accounts on the trial balance, profit and loss and balance sheet link into it (balance
     sheet and trial balance use the financial year to date, so the opening is everything
     before it). Queries: `ledgerActivity`, `accountLedgerLines` (db `reports.ts`); shaping:
     `generalLedgerSummary`, `accountLedger` (core).
   - [x] CSV and PDF export. Every report has "Download CSV" (`/api/o/[slug]/reports/[report]`,
     same URL params as the page; builders in core `accounting/export.ts`: plain numbers rounded
     to the currency, a header block, formula-safe text) and "Print or save PDF" (the browser's
     print dialog; printouts drop the navigation and always use the light theme). Pages and
     downloads share loaders in `reports/data.ts`, so they always agree. Ledger CSVs hold up to
     50,000 lines. A server-made PDF (letterhead, page numbers) can come later if needed.
   - [x] Accountant's export in Wave's layout. Reports → Accounting transactions (also "Export
     for accountant" on Transactions): one row per journal line with Wave's 22 "Accounting
     transactions" columns, built by `waveTransactionsCsv` (core `accounting/wave-export.ts`)
     from `transactionExportLines` (db). An entry and its reversal are left out when both fall
     in the period. Sales tax is split across the taxed lines; Wave's account group and type
     names come from `WAVE_TYPES`. A unit test reads the file back through our own Wave importer.
     Up to 200,000 lines per file (shorter period otherwise).
   - [x] Comparison columns on profit and loss. "Compare with" (`?compare=previous|last-year`):
     the period just before (whole months step back by months, otherwise by days) or the same
     dates a year earlier (month ends kept). Each account shows this period, the earlier one and
     the change with a percentage; accounts only active earlier still get a row. Core
     `accounting/compare.ts`; the CSV gets the same columns.

### Phase 5: inventory and cost of goods sold
1. [x] **Products and SKU links.** Done in slice 1.
2. [x] **Suppliers and purchase orders.** Done in slice 2.
3. [x] **Landed costs and FIFO lots.** Done in slice 3.
4. [x] **Inventory movements.** Done in slice 5 (the FBA inventory ledger: returns, losses, found).
5. [x] **Opening stock and cost of goods sold.** Done in slice 4 (monthly per marketplace).
6. [x] **Bundles.** Done in slice 6 (a SKU linked to several products).
7. [x] **Purchase orders from Alibaba.com receipts.** Done in slice 7. Later: remember which
   product each Alibaba title was (so the next receipt matches it), keep the receipt PDF on the
   order, and other suppliers' receipts or proforma invoices.
8. [x] **Paying for purchase orders.** Done in slice 8: a payment plan (percentages or fixed
   amounts), payments to the supplier and to others (freight), new or already in the books.
9. [x] **Purchases in the books.** Done in slice 9. Payments go to a Supplier deposits account; each delivery posts
   its landed cost (Dr Inventory, Cr Supplier deposits), reposted when its costs change; a
   received order settles what's left as an exchange difference. From a start date, so earlier
   months (payments categorised to Inventory) stay as they are.

### Phase 4c: Noon (as a product: UAE, KSA, Egypt; FBN and FBP)
Noon's partner API (docs: noon-docs.noonpartners.dev; its `llms.txt` lists every page, and the
pages are plain Markdown at `<page>.md`). The build container can't reach that host, so pages are
pasted in when needed:
- **Base URL** `https://noon-api-gateway.noon.partners`. Every request needs a `User-Agent`.
- **Credentials:** one service account per partner (access.noon.partners → User & Access → API
  Users), up to 5 keys each, optional IP whitelist and expiry. The key file: `key_id`,
  `private_key` (PEM), `project_code`, `channel_identifier`. Login: slice 2 above. Sessions
  last 30 days.
- **Rate limits** per project: a main and a burst window per endpoint (login and impex: 1,500 a
  minute). 429 carries `X-Ratelimit-Retry-After`; every answer has `X-Request-Id`.
- **Reports (impex):** `GET /impex/v1/export/category/list` (codes and their params), `POST
  /impex/v1/export/create` `{ export_category_code, params }` → `export_code`, `POST
  /impex/v1/export/status` `{ export_code }` → `export_status`, `download_url`. FBN orders and
  payouts come this way (the order APIs are FBPI only, for sellers who ship themselves).
- **Stock APIs:** `ListWarehouses`, then `GetStock` (warehouse and partner SKU pairs). These are
  FBPI (the seller's own warehouses); FBN stock should come from one of the reports (slice 7).
- **FBP (FBPI) orders:** `ListFbpiOrders` / `GetFbpiOrder` per warehouse, with webhooks.
- **Payouts:** the **item-level transaction view** (export
  `noon_financeweb_transactionviewreportonitemlevel`, from and to dates, per a third-party guide;
  the category list shows it to a key with finance access): every sale, fee, refund, subsidy and
  payout row. Columns include order, item and **reference numbers**, SKU, date, transaction type,
  currency, net proceeds, referral fee, fulfilment and logistics fee, shipping credits, other
  order fees, order subsidies and non-order fees. A sale's row comes the same day; its fees arrive
  later on "Order Update" rows; the statement later still. So re-read the last few weeks every
  time and key rows on the reference number.

1. [x] **Noon channels.** Done in slice 1.
2. [x] **Connect Noon's API.** Done in slice 2.
3. [x] **Transactions from the transaction view.** 3a (export pipeline, columns check) and 3b
   (rows kept one by one, a year back by API or by upload, monthly totals and transaction types)
   done.
4. [x] **Orders**: done in slice 6, from the transaction view (FBN and FBP alike). Noon's FBPI order
   APIs (live FBP orders before they're charged) aren't used yet.
5. [x] **Posting and deposit matching.** Done in slice 4 (monthly entries to a Noon balance,
   payouts matched to deposits, balance check).
6. [x] **Channel profit and the daily job** for Noon: done in slice 5. Still to do: VAT inside
   Noon's fees as recoverable input tax, for a registered company (owner input 4).
7. [x] **Cost of goods sold for Noon**, per month and marketplace, bundles included: Noon orders
   (slice 6) count once their SKUs are linked, FBN returns and losses come from the FBN ledger
   (slice 8), and a Noon month waits until that ledger is in through its end. A Noon month that
   needs attention names **Noon's FBN inventory ledger** (it said Amazon's), units Noon found
   become lots "Found by Noon", and a month with SKUs not linked links straight to them on
   Products ("Link the SKUs"). `CogsPreview.kind` carries the platform for the wording. Not
   counted: FBP returns (goods sent back to the seller show only as a refund in Noon's rows, and
   whether they're resellable isn't known). Test: db `noon-ledger.test.ts` (a Noon month waiting
   for Noon's ledger).
8. [x] **FBN stock**: returns back into stock, losses written off (slice 8), and what Noon
   holds beside your lots, with Noon's summary checking its detailed ledger day by day (the
   summary view; see slice 8 above).
   Slice 7 lists every report with a check of its columns. Kazomo's key can download these
   (columns checked 2026-10-10, column names only):
   - `fbn_inventoryv2_ledgerdetailedview` (**the one for FBN stock**, like Amazon's FBA ledger):
     transaction_date, transaction_type, reference_nr, reference_type, country_code,
     warehouse_code, fulfillment_type, nfsku, sku, partner_sku, partner_barcode,
     inventory_condition, quantity_delta, qc_fail_item_identifier.
   - `fbn_inventoryv2_ledgersummaryview` (per day and SKU; to check against): date, location,
     nfsku, sku, partner_sku, partner_barcode, inventory_condition, opening_quantity,
     inbound_quantity, vendor_return_quantity, disposal_quantity, customer_outbound_quantity,
     customer_return_quantity, transfer_in/out_quantity, transit_quantity, lost_quantity,
     found_quantity, damaged_quantity, other_quantity, closing_quantity.
   - `fbn_inventoryv2_aging` (stock age buckets by SKU), `fbn_inventory_fbninventorydetailreport`
     (on-hand by warehouse; inputs lang and close date).
   - `noon_noonoms_ordersexport` (FBN and FBP orders with status, delivery dates,
     is_fulfilled_by_noon), `namshi_financestatement` (Namshi, not used),
     `noon_financeweb_invoicesandcreditnotes` (inputs start_date, to_date, contract order nrs),
     `noon_catalog_reports_productviewsandsalesdata` (visits and units; inputs language,
     country), `noon_catalog_catalogexport` and `noon_catalog_globalcatalogexport` (listings,
     prices and FBN stock; inputs country and noon_status, `active`).
   Done in slice 8: the detailed ledger (returns back into stock, losses written off) and the
   summary view (stock at Noon, the ledger checked). Next: Kazomo's transaction types checked
   against what Stock movements lists as not counted.

### Phase 4d: eBay (as a product: any eBay site; the seller ships)
Built like Amazon and Noon: channels first, then the account, orders, money and the books.
- **Auth:** OAuth 2 authorization code grant. Bookalyze is one eBay developer app (keys are system
  secrets: `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`, `EBAY_RU_NAME`, sandbox or production), so a
  company only clicks **Connect eBay** and agrees on eBay's page; no developer account of its
  own. Consent `https://auth.ebay.com/oauth2/authorize` → our callback → `POST
  https://api.ebay.com/identity/v1/oauth2/token` (Basic client id:secret). The refresh token
  (about 18 months) is kept encrypted in `connections`; access tokens last 2 hours. Scopes:
  `sell.fulfillment.readonly`, `sell.finances`, `sell.account.readonly`,
  `commerce.identity.readonly`.
- **Orders:** Fulfillment API `GET /sell/fulfillment/v1/order` (filter `creationdate`, 200 a
  page; 90 days back by default, up to 2 years by date filter). Line items carry the SKU,
  quantity, price, and eBay's fees per order (`totalMarketplaceFee`).
- **Money:** Finances API (`apiz.ebay.com/sell/finances/v1`): `/transaction` (every sale,
  refund, fee, shipping label, dispute and payout, with marketplace and order ids) and `/payout`
  (bank transfers). Sellers in the EU and UK must sign Finances calls (eBay's "digital
  signatures"). Fallback: the Seller Hub Payments "Transaction report" CSV upload.

1. [x] **eBay channels.** Done in slice 1.
2. [x] **Connect eBay.** Done in slice 2 (needs the app keys in Vercel to be used: owner
   input 5).
3. [x] **Orders** from the Fulfillment API, a year back and every half hour; SKUs, so cost of
   goods sold counts eBay. Done in slice 3.
4. [x] **Transactions** from the Finances API kept row by row (a year back), monthly totals, in
   Channel profit. Done in slice 4 (the transaction report upload isn't built yet).
5. [x] **Posting and deposit matching**: monthly entries per eBay site to an eBay balance
   clearing account, payouts matched to bank deposits (the shared settlements helpers). Done in
   slice 5.
6. [x] **Daily job and Channel profit.** Done in slices 4 and 5 (Channel profit converts a posted
   month at its posted rate; payouts are the whole account's, so its "Paid out" stays —).
7. [x] **Seller Hub transaction report upload.** Done in slice 6.
8. [ ] **eBay's digital signatures** (EU and UK sellers' Finances calls).

### Phase 4e: Walmart (as a product: US, Canada, Mexico; WFS and the seller ships)
Built like Noon and eBay: channels first, then the account, orders, money and the books.
- **Auth:** the seller's own API keys. In Walmart's Developer Portal (developer.walmart.com,
  signed in with the Seller Center account) the seller creates a client id and secret; Bookalyze checks them and seals
  them in the vault (one Walmart connection per company, shared by its countries). Tokens:
  `POST https://marketplace.walmartapis.com/v3/token` with Basic client id:secret and
  `grant_type=client_credentials`; access tokens last 15 minutes. Every call sends
  `WM_SEC.ACCESS_TOKEN`, `WM_SVC.NAME: Walmart Marketplace`, a fresh `WM_QOS.CORRELATION_ID` and
  `WM_MARKET` (us, ca, mx). Becoming a Solution Provider (one-click consent) can come later.
- **Orders:** `GET /v3/orders` (created date range, cursor pages): order lines with SKU,
  quantity, charges and the fulfilment type (WFS or the seller).
- **Money:** the reconciliation report: `GET /v3/report/reconreport/availableReconFiles` (the
  dates a settlement file exists), then `GET /v3/report/reconreport/reconFile?reportDate=…`
  (CSV, `reportVersion=v1`): every sale, refund, commission, WFS fee, adjustment and the payout.
  Fallback: uploading Seller Center's reconciliation report.
- **WFS stock:** the WFS inventory and its inventory health/ledger reports, like FBA's.

1. [x] **Walmart channels.** Done in slice 1.
2. [x] **Connect Walmart** with the seller's client id and secret. Done in slice 2.
3. [x] **Orders** from the Orders API, the seller's and WFS's. Done in slice 3.
4. [x] **Settlements** from the reconciliation report kept row by row, by settlement period, in
   Channel profit; the report upload. Slices 4a (reports listed, one checked), 4b-1 (kept row
   by row), 4c (Channel profit) and 4d (the upload) done.
5. [x] **Posting and deposit matching:** each settlement as one entry to a Walmart balance
   clearing account, payouts matched to bank deposits; the daily job. Done in slice 4b-2 (confirm
   the reading on the first live report).
6. [x] **WFS stock:** what Walmart holds beside your lots (slice 5), returns and losses (slice 6).

### Advertising: profit after ads (docs/ADS.md)
1. [x] **The ad metrics store, Amazon Ads (Sponsored Products and Brands), Profit by product.**
   Done in slice 1.
2. [x] **SKU profit and loss, exact** (docs/ADS.md §6b; the main output). Done in slice 2. Next:
   Confirmed on live data (2026-10-22): Amazon.ca (Kazomo CA) and Amazon.ae and Noon UAE (Kazomo
   UAE), settlements refilled by SKU. Left: Walmart's live report columns once it has
   settlements, then the date range transaction report's SKUs.
3. [ ] **Noon**: first check Noon's "Reports this key can download" for an ads report; otherwise an
   upload of Ad Manager's CSV/XLSX export into `ad_metrics` (`source = 'upload'`), its SKUs matched
   to Noon channels' Partner SKUs.
4. [x] **eBay Promoted Listings**, from eBay's own ad fees (per SKU through their orders). Done in
   advertising slice 4. Later: impressions, clicks and Priority spend per listing through the
   Marketing API (a new eBay scope, so every company connects again).
5. [x] **Sponsored Display** (`sdAdvertisedProduct`, per SKU). Done in advertising slice 5.
6. [ ] Sponsored Brands shared by each ASIN's share of SB-attributed sales (`sbPurchasedProduct`).
   The SKU profit and loss already shares it as a choice, by Sponsored Products ad sales.
7. [x] **Walmart Connect** (Sponsored Search, per item, through Bookalyze as an API partner).
   Done in advertising slice 3.

### Phase 0 leftovers
- [x] `CRON_SECRET` is set in Vercel, so the daily rates job runs.
- [x] Encrypted credential vault (AES-GCM) and a `connections` table. Done in phase 2, slice 1.
- [ ] Platform admin console: list organizations, set plans, overrides.
- [ ] Two-step sign-in UI. The Better Auth twoFactor plugin is already enabled.
- [ ] Vercel Workflows and Cron wiring.
- [ ] Run migrations automatically on deploy. Today they're manual; see §5.

### Phase 1b: migration, remaining
- [ ] Run the importer on the owner's real Wave export. The column names came from Wave's
  export format and were tested with synthetic files. Fix any differences in `IMPORT_SOURCES`.
- [ ] Foreign-currency lines: a currency column plus a main-currency amount column.

### Phase 3: review requests, remaining
- [x] Manual, bulk and automatic review requests. Done in slice 3.
- [x] FBA orders (no delivery dates): estimated window, and Amazon's eligibility answer kept on
  each order and shown on the Orders list, the Reviews page and the order page.
- [ ] Amazon's real delivery dates for FBA orders would sharpen the estimate (only in reports,
  e.g. the FBA "Amazon Fulfilled Shipments" report). Worth it if "not yet" answers pile up.
- [ ] Add the Buyer Solicitation and Finance and Accounting roles to Kazomo's Amazon app,
  authorize it again, paste the new refresh token, and turn automatic requests on.
- [ ] Add the Tax Invoicing role the same way, so customer invoices can prefill the buyer's name
  and tax number. Until then the form is filled in by hand.
- [ ] Send the invoice PDF through Amazon's invoice message (`sendInvoice`) once Buyer
  Communication allows that action for the order.
- [ ] Custom review emails: not possible with the official API today (PLAN §3.5). Revisit if
  Amazon opens a route that doesn't need buyer data.

---

### Phase 4f: Websites (as a product: Shopify, WooCommerce, custom-built)
Built like the marketplaces: channels first (done), then orders, then the money and the books.
One thing differs from a marketplace and shapes everything: **a marketplace is also the bank**
(it collects, takes its fees and pays out), and a website isn't. A website's orders come from
the store, and its money comes through payment processors (Shopify Payments, Stripe, PayPal,
cash on delivery through a courier, bank transfer). So orders and money are two feeds.

- **One order shape, three doors.** Whatever runs the site, an order becomes the same thing
  (core `website-orders.ts`, written for the Orders API; see "Orders API PR 1" above): the site's order id and number, placed and paid
  times, status, currency, lines (SKU, name, quantity, unit price, discount, tax), shipping
  charged, tax by rate, the payment method, and refunds (whole or by line, with whether the
  goods came back). It lands in the existing `orders`, `order_items` and `order_refunds`, so
  Orders, SKU links, cost of goods sold, stock and Channel profit work with no change. Upsert
  by the site's order id: the same order sent twice is one order.
- **Slice 2: custom-built sites, by API and by file.** Being built as the Orders API: six PRs in
  `docs/ORDERS-API-PLAN.md`, documented at bookalyze.com/developers/orders-api. It changed from what's below:
  a site uses its own `bkw_` site key (owned by the channel), not a person's `bka_` key, and the
  site endpoints are not MCP tools. The first idea: `PUT /api/v1/companies/{company}/
  channels/{channel}/orders/{externalId}` (an op in `apps/web/src/server/api/ops/`, so it's an
  MCP tool too), with a `bka_` key of scope write. The site calls it when an order is paid,
  changed, refunded or cancelled; sending the whole order each time keeps it simple and safe to
  repeat. Plus "Upload an orders file" on the channel page (a CSV with our columns, and the
  Shopify and WooCommerce order exports read as they are), which is also every platform's
  fallback. First user: Kazomo's own site. A short developer guide goes on
  bookalyze.com/developers.
- **WooCommerce and Shopify: done with the owner's own key** (see "Phase 4f, slice 2" above).
  Later, if owners ask: WooCommerce's approval screen (`/wc-auth/v1/authorize`, posts a key to
  a callback) instead of pasting; one public Bookalyze Shopify app installed from a link;
  webhooks for both (WooCommerce `X-WC-Webhook-Signature`, Shopify `X-Shopify-Hmac-SHA256`
  keyed with the client secret) so orders arrive as they happen; Shopify Payments payouts.
- **Slice 5: the money.** Each payment method of a site is a **balance account** in the books
  (like Noon's and eBay's balance): "Shopify Payments balance", "Stripe balance", "PayPal
  balance", "Cash on delivery with <courier>". A site's month is one entry: sales, shipping
  charged, discounts, refunds and **sales tax collected** (the seller owes it; a website is not
  a marketplace facilitator, so the tax goes to the sales tax liability by rate, through Phase
  1's tax rates) against those balances. Then each processor's payout empties its balance into
  the bank, with its fees to Payment processing fees, and is matched to the bank deposit like
  a marketplace payout. Sources for payouts and fees: Shopify Payments payouts (API); Stripe
  balance transactions, reusing the Stripe connection Invoicing's Pay now already has; PayPal
  and couriers by statement upload first.
- **Slice 6:** websites in Channel profit and Profit by product (ads from Meta and Google
  through "Your own costs" first) and Home's sales glance. **The public site is done**
  (2026-12-15): `/online-stores` and a page each for Shopify, WooCommerce and custom-built sites
  (`apps/marketing/src/content/websites.ts`, each with a `notYet` list to shorten as slices
  land), the Online stores feature page and Features/Home sections, five guides
  (`content/guides/websites.ts`: add-your-website, connect-shopify, connect-woocommerce,
  website-orders, website-connection-problems), a blog post, the header and footer links (core
  `site/`), the sitemap, llms.txt and the A2X comparison's Shopify rows. The site says orders
  are read "a few times a day" (the orders job runs every 4 hours). When the money slice
  lands, update `websites.ts`, the feature's "Not yet" section, the guides' "Not yet" blocks,
  the blog post and `comparisons.ts`.
- **Later, only if asked:** stock levels pushed back to the site, more platforms (BigCommerce,
  Wix, Squarespace, Magento) as new values of `website_platform` behind the same order shape,
  and one site selling in several currencies (orders already carry their own currency).

## 4. Ledger rules (read before touching accounting code)

- **Journal entries vs transactions:**
  - A journal entry is the underlying record: balanced debit and credit lines, able to describe
    anything.
  - A transaction is the everyday view of an entry that moves money in or out of a money account
    (bank, card, cash).
  - Every transaction is a journal entry. Entries that don't touch a money account (depreciation,
    accruals) appear only under Journal entries. Both feed the same reports.

- **Signed amounts:**
  - Debits are positive and credits negative.
  - `journal_lines.amount` is in the entry currency; `base_amount` is in the organization's base
    currency.
  - Both columns sum to zero per entry. The database checks this at commit.
- **Currency and rate:**
  - One currency and one exchange rate per entry (`fx_rate`: base units per one unit of the entry
    currency).
  - Rounding residue in base amounts goes on the largest line.
  - Accounts with a `currency` (bank, card) accept only entries in that currency.
  - Only assets and liabilities can have a `currency` (`canHoldOneCurrency` in core). Income,
    expense and equity categories take any currency: `accountSchema` drops one sent for them,
    the account dialog hides the field, and migration `0036_categories_any_currency` cleared the
    ones saved before (the add-account dialog used to carry the bank default over).
- **Never edit or delete posted entries.** Correct them with `reverseJournalEntry()` and post a new
  entry. The database enforces this.
- **Always validate first.** Call `prepareJournalEntry()` (core), then `postJournalEntry()` (db),
  inside `withOrg()`, then `audit()`. Importers follow the same path and set `source` and
  `sourceId`.
- **System accounts:**
  - These are accounts with a `system_key`: receivables, payables, retained earnings,
    uncategorized income and expense, and FX gain and loss.
  - They can be renamed but not archived, and their type can't change.
  - Look them up by `system_key`, never by name or code.
- **Closed periods:** nothing may be dated on or before `books_locked_through`. Every write goes
  through `postJournalEntry()`, which checks it, and the database checks again.
- **Year end:** there are no closing entries. The balance sheet computes current-year and
  prior-year profit from income and expense balances, using the financial year from
  `fiscalYearFor()`.
- **Report sums** come from `accountBalances(tx, { from, to })`. Shaping happens in core
  (`trialBalance`, `profitAndLoss`, `balanceSheet`) so it can be unit-tested.

---

- **Changing an account's currency** (migration `0019_account_currency_change`): allowed at any
  time, and no amount changes. Lines already written keep the currency they were written in;
  only new lines must be in the account's new currency (`assert_line_currency_matches_account`).
  Reversals are exempt, so an old transaction can still be edited or removed: it's undone in
  its original currency. Base amounts never change, so CAD reports stay the same.

## 5. How we work

### Branches, PRs, deploys
- Work on a feature branch and open a PR to `main`. CI must be green. Vercel builds a preview for
  every PR.
- **Migrations aren't run by Vercel.** When a PR adds a migration, run it against Neon after
  merging (or just before) with:
  ```bash
  DATABASE_URL_MIGRATOR='<Neon owner, direct (DATABASE_URL_UNPOOLED)>' pnpm db:migrate
  ```
  The migrator falls back to `DATABASE_URL_UNPOOLED`, then `DATABASE_URL`, so after
  `vercel env pull` a bare `pnpm db:migrate` works too.

### Before pushing
```bash
pnpm lint && pnpm typecheck && pnpm test     # always
pnpm build && pnpm e2e                       # for UI or flow changes (EMAIL_DEV_LOG=true)
```
For UI changes, also look at the screens at **390px width and in dark mode** (Playwright
screenshots work well).

### Recipes

**Logging:** use `logError` / `logWarn` / `logInfo` from `apps/web/src/server/log.ts`, never
`console.*`.
- One JSON line per event: `event` (a dotted name, e.g. `noon.request_failed`), the error (name,
  message, code, cause chain, stack) and context. Give context as IDs: `orgId`, `connectionId`,
  `channelId`, `settlementId`, a path, an HTTP status and the provider's `requestId`
  (`requestIdOf(response)`).
- `logError` for what someone must fix (a bug, a job failing); `logWarn` for what the app handled
  (a refused key, a skipped row); `logInfo` for job summaries.
- Never log credentials, response bodies that may carry them, or personal data. Redaction (core
  `redactForLog`, `scrub`) replaces secret-sounding keys and takes PEM blocks, bearer tokens,
  JWTs and refresh tokens out of strings, and masks email addresses. It's a safety net, not
  permission.
- A catch that swallows or converts an error logs it first (or the error was logged where it was
  thrown: Amazon, Noon and Wise errors are logged in their clients with the request ID). Job
  steps run through `jobStep(job, step, fn)`, which logs a failure and lets the other steps run.
- Unhandled server errors are logged once by `src/instrumentation.ts` (`onRequestError`, event
  `request.failed`, with the route and Next's `digest`).

**Dropdowns:** use `Combobox` from `src/components/ui/combobox.tsx` for every choice list. Pickers of products, vendors and customers always show search (`searchable`), however few there are; others show it from 8 options.
- Options are `{ value, label, group?, description?, keywords?, disabled? }`.
- `group` lists options under headings (account types, "All time zones").
- `keywords` are searched but not shown (codes, currency names).
- A search box appears for lists longer than 7. Typing on the closed trigger starts a search.
- `footer` pins an action under the list, e.g. "Add a new vendor".
- Label it with `<Field htmlFor={id}>` or `aria-label`.
- **New tenant table:**
  1. Add it to `packages/db/src/schema/*.ts` with `organizationId` and
     `tenantIsolationPolicy(...)`. Add composite `(organization_id, id)` foreign keys when it
     references other tenant tables.
  2. Run `pnpm db:generate`.
  3. For triggers or grants, add a custom migration: `npx drizzle-kit generate --custom --name …`
     in `packages/db`.
  4. Add an RLS test in `packages/db/src/__tests__/`.
- **New screen in a module:**
  1. Add a route under `apps/web/src/app/o/[slug]/<module>/…`. A static folder overrides the
     `[module]` placeholder route.
  2. Gate it with a context helper like `getAccountingContext(slug)`, which 404s if the module is
     off.
  3. Add the nav item in `packages/core/src/modules/registry.ts`.
- **Server action:**
  - Use `"use server"`.
  - Resolve the context (membership plus module), then validate with zod
    (`apps/web/src/lib/validation/*`).
  - Do the work in `inOrg(ctx, tx => …)`, call `audit(tx, …)` and `revalidatePath`.
  - Return `{ ok, data } | { ok: false, message?, errors? }`. Never throw for user errors.
- **Client forms:**
  - Show inline field errors and confirm with a `sonner` toast.
  - Disable while pending, with a `Spinner`.
  - Use plain-language labels plus a hint wherever a choice isn't obvious.

### Testing
- **Core** (`packages/core/src/__tests__`): pure logic. Use fast-check property tests for anything
  with money.
- **Database** (`packages/db/src/__tests__`): a real Postgres. Global setup drops and re-migrates
  `bookalyze_test`. Files run serially, so make inserts idempotent (`onConflictDoNothing`) for
  shared reference rows.
- **E2E** (`apps/web/e2e/smoke.spec.ts`): one serial flow. Later tests reuse the owner created by
  the first.
- E2E tests get 90 s each (`playwright.config.ts`): they're whole flows, and CI runs about twice
  as slow as a laptop. Each step still waits 5 s at most, so a real hang still fails fast.
- `choose()` (e2e helpers) picks from the list its trigger opened, via `aria-controls`: a list
  that's still closing, or an open list sharing its trigger's label, no longer confuses it.

---

## 6. Gotchas

- **Pages wider than a phone.** A page's outer `grid` has one column that would grow to its widest
  row's minimum width (a grid item's `min-width: auto`), so a long row or a tab strip made the
  whole page scroll sideways at 390px. The org template (`app/o/[slug]/template.tsx`) gives the
  page grid's sections `min-w-0`, so wide content wraps, truncates or scrolls inside its own
  `overflow-x-auto` instead. Checked by measuring `scrollWidth` on every org page at 390px.
- **eBay's Finances API answers 204 with no body when nothing matches** (a month with no
  transactions, a window with no payouts), not a page with `total: 0`. The parsers read that as an
  empty page; before they did, "Bring in from eBay" stopped at the first empty month a year back
  with "eBay's list of payments didn't make sense". A body that still doesn't parse is logged as
  `ebay.transactions_unexpected` / `ebay.payouts_unexpected` with its keys only. The mock answers
  204 the same way.
- **e2e reuses a running app on port 3000.** A `next start` left over (say, for screenshots, without
  the mock servers' URLs) makes provider tests fail against the real services. Stop it first (the
  process shows as `next-server`).
- **Finding what went wrong:** Vercel → the project → Logs. Every line Bookalyze writes is JSON
  with an `event`; search for it, a company ID, or the **error reference** a person saw on the
  error page (it's Next's digest, logged as `error.digest` with `request.failed`). Jobs log a
  summary each run (`job.daily`, `job.orders`, `job.review_requests`, `job.listings`) and a line
  for each company or connection that failed (`job.<name>_failed`, `job.<name>_problem`).
  Amazon, Noon and Wise failures carry the provider's `requestId` for their support.
- **Amazon's 4xx answers carry the reason.** SP-API errors come as
  `{"errors":[{"code","message","details"}]}`; `send()` in `server/amazon.ts` keeps that line
  (`amazonErrorDetail` in core), and the order sync adds the marketplace and step ("Amazon.ae,
  refunds: …"). A bare "error (400)" told nobody what to fix.
- **Settlements of a disconnected account or a switched-off marketplace are hidden** (like its
  orders), with a "n settlements … aren't shown" note on the list; ones in the books always show,
  so no entry is left without its settlement. They aren't offered for posting either.
- **Negative settlements** (fees above sales, e.g. a quiet month with the $29.99 plan fee): no
  payout. Posted, they leave clearing negative (what's owed to Amazon) until Amazon charges the
  card on file (that card charge belongs in clearing, by hand for now) or carries the balance into
  the next settlement. Nothing to match, so the list just says "In books".
- **Amazon keeps financial events 730 days.** A refunds query starting earlier is a 400 ("not
  valid, given the retention period: 730"), so `refundSyncWindow` starts at most 729 days back,
  whatever the orders' start date.

- **pnpm only: no `package-lock.json`.** With an npm lockfile at the root, Vercel installs with
  `npm install` (only the root's few dev packages) and the build uses stale cached modules, so a
  newly added dependency is "Module not found" (this broke production builds once). It's in
  `.gitignore`; use `pnpm add`.
- **Dialog triggers made on the server** (`trigger={<Button>…</Button>}` from a page into a
  client dialog) arrive as lazy references, and Radix `asChild` threw "Primitive.button failed to
  slot onto its children". `DialogTrigger` in `components/ui/dialog.tsx` unwraps them first (and
  falls back to a `display: contents` wrapper). Use it rather than `DialogPrimitive.Trigger`.
- **Drizzle wraps Postgres errors.** The real message and code are on `error.cause` (see
  `pgError()` in the accounting actions).
- **Never run `pkill -f <pattern>`** in an agent shell; it can kill the shell itself. Find
  servers with `ps aux | grep next-server` and kill them by PID. `lsof -i:3000` can miss them.
- **A stale `next start` on port 3000** makes Playwright reuse it (`reuseExistingServer`) and
  serve an old build. Symptoms: "This page couldn't load", `ChunkLoadError` or missing chunks.
  Kill it before running e2e.
- **TypeScript is pinned to 6.0.3.** TS 7 native breaks the toolchain here.
- **Better Auth rate limiting** can trip in e2e. The tests wait where needed.
- **Clicks right after `page.reload()`** can land before the page hydrates and do nothing on CI
  (the Transactions list is heavy). Retry the click until the URL changes:
  `expect(async () => { await link.click(); await expect(page).toHaveURL(…, { timeout: 2_000 }); }).toPass()`.
- **Server-only modules** (`@/server/*`) import `"server-only"`. Client components may only
  `import type` from them.
- **Client bundle size:** `@bookalyze/core` re-exports reference data, so client components that
  import it ship those lists. Acceptable for now. Split core entry points if bundle size matters.
- **Visually hidden (`sr-only`) grid headings** are absolutely positioned, so they take no grid
  cell and shift every later heading. Wrap them in a plain `<span>`.
- **A Radix dialog that is closing** swallows clicks for about 300ms. Key the dialog per opening
  (see `transaction-list.tsx`) when it can reopen straight away.
- **Migrations that UPDATE `journal_lines` must pause the deferred `journal_lines_balanced`
  trigger** (`DISABLE TRIGGER` … `ENABLE TRIGGER`, see `0010_fx.sql`). Otherwise its pending
  events block any later `ALTER TABLE` in the same migration run. Test databases start empty, so
  CI won't catch this. Apply new migrations to a dev database that has entries before pushing.
- **Removing or renaming a column or table takes two PRs:** first code that stops using it
  (deploys as usual), then the migration that drops it. Deploy's check fails on that migration
  until a person allows it (docs/SETUP.md → Deploys), because the version still running may use it.
- **This sandbox can't reach bankofcanada.ca** (egress policy). Rate tests use a sample of
  Valet's format, and the e2e test stores today's rate itself. Live fetching happens on Vercel.
- **Mobile inputs must be at least 16px** or iOS zooms in on focus. `Input` and `Combobox` (its
  trigger, search box and options) use `text-base sm:text-sm`. Keep that when adding new controls.
- **Uploads never go through server actions or route bodies on Vercel** (4.5 MB limit). The
  browser uploads to S3 with a presigned URL.
- **Presigned S3 uploads need `requestChecksumCalculation: "WHEN_REQUIRED"`** on the S3 client
  (`server/storage.ts`). Without it, AWS SDK v3.729+ signs a CRC32 of an empty body into the
  URL and S3 answers the browser's PUT with 403. e2e uses local storage, so only a real bucket
  shows this.
- **Database URLs:** `createDb()` rewrites `sslmode=require` to `verify-full`
  (`withVerifiedSsl`). This is node-postgres's current behaviour, made explicit, which silences
  its SSL warning.
- **`next start` logs "The destination stream closed early"** during e2e navigation. It's harmless
  noise from aborted RSC streams.
- **Server pages can't use values from `"use client"` files.** A constant or helper exported
  from a client file becomes a client reference on the server (calling it throws, and objects
  read as `undefined`). Put shared helpers and labels in `@bookalyze/core` or `src/lib`.
- **Dropdowns are `Combobox`, not `<select>`.** There is no native `<select>` in the app.
  - Grid placement (`col-span-…`) goes in `wrapperClassName`; `className` styles the trigger.
  - Picking an option fires no native `change` event, so a form's `onChange` doesn't see it.
    Track it in state (see `touched` in `components/org/profile-state.ts`).
  - Pass `name` to post the value with a form (it renders a hidden input).
  - In e2e, use `choose(trigger, "Option label")` from `e2e/helpers.ts`, not `selectOption`.
  - Its list is in a portal, but React still bubbles the list's key presses to the form around
    the trigger. `Combobox` stops Enter there; a form `onKeyDown` should also ignore targets
    outside itself (`e.currentTarget.contains(e.target)`), like the onboarding wizard does.
- **Multi-step forms use `noValidate`.** The browser's own checks can't focus a field on a
  hidden step ("An invalid form control … is not focusable"), so the submit just does nothing.
  Check `input.validity.badInput` yourself (a half-typed date posts as empty) and send the user
  to that step, as `unreadable()` in `app/onboarding/onboarding-form.tsx` does.
- **Tenant isolation lives in `withOrg()`.** Production logs in as Neon's owner (`DATABASE_URL`
  from Vercel's Storage integration), which bypasses RLS on its own. `withOrg()` switches each
  transaction to `app_runtime` (`set_config('role', 'app_runtime', true)`, i.e. SET LOCAL ROLE,
  safe with PgBouncer), so RLS applies inside. Outside `withOrg()` the app has owner rights:
  query tenant tables only inside it. `tenant-access.test.ts` lists the web files that use
  `getDb()` directly (reviewed: sign-in, membership and reference tables only) and fails when a
  new one appears. Migration 0015 grants the owner SET on `app_runtime` (Postgres 16 doesn't
  give a role's creator that by default). Local dev and CI still log in as `bookalyze_app`.
- **Drizzle leaves the column unqualified** (`"id"`) when a query selects from one table. Inside a
  hand-written subquery, qualify outer columns yourself (`"journal_entries"."id"`) or Postgres
  reports `column reference "id" is ambiguous`.
- **Env files:** the app's live in `apps/web/` (`.env`, `.env.local`), which Next.js reads itself;
  `packages/db/scripts/load-env.ts` reads them for the database scripts. A repo-root `.env` /
  `.env.local` still works (`apps/web/next.config.ts` and the scripts load it after the app's own).
  The public site reads only `apps/marketing/.env*`.
- **The API's action catalog is generated.** `apps/web/scripts/gen-action-catalog.mjs` writes
  `src/server/api/action-catalog.generated.ts` from every `"use server"` file under
  `app/o/[slug]` whose exported function takes `slug` first. `dev`/`build` regenerate it,
  `typecheck` fails when it's stale (`pnpm -C apps/web gen:actions` to refresh). A new action
  that only reads belongs in `READ_ONLY` in `ops/app-actions.ts`, or read-only keys can't call it.
  Action names must be unique across the app: the API finds an action by name alone, so the
  generator refuses a second one with the same name. Two clashes were renamed for this:
  Company → Documents' delete is `deleteEntityDocumentAction` (invoicing keeps
  `deleteDocumentAction`) and Settlements' deposit match is `matchSettlementDepositAction`
  (invoicing keeps `matchDepositAction`). Before, `call_app_action` on the invoicing name ran the
  other one and reported success without deleting the draft.
- **Code that reads the session works under API keys too.** `getSession()` returns the key's
  person inside `runAsApiKey`, with a synthetic session id `api-key:<id>`. Don't treat
  `session.session.id` as a Better Auth row there, and keep anything that must stay browser-only
  (key management, password, sign-in methods) behind a `currentApiPrincipal()` check.
- **Local e2e and migrations follow `.env`**, which may point at the live database. Shell
  variables win over `.env`, so export `DATABASE_URL`, `DATABASE_URL_MIGRATOR` and
  `DATABASE_URL_UNPOOLED` for the local Docker database (as in CI) before `pnpm db:setup`,
  `pnpm build` or `pnpm e2e`. To migrate the test database, also set `DATABASE_URL` to its app
  role, so `migrate.ts` grants it `app_runtime`.

---

## 7. Owner input (none of it blocks code or migrations)

Every company-specific answer is entered by the owner in the UI, so the code must handle all
cases. These answers only help pick sensible defaults and test data:

1. GST/HST registration and filing frequency for Kazomo Inc. and Teknoffice: entered in
   Accounting → Sales tax. Registered and unregistered both work.
2. Try Accounting → Import with a real Wave export (Settings → Data export → Accounting
   transactions, CSV). It runs in your browser, can be undone, and the file is never stored or
   committed. Report any column or account it gets wrong.
3. Roles: today every member can manage accounts and post entries. A future "accountant" or
   read-only role is a permissions change, not a data change.
4. Noon (phase 4c): set up and posted from March 2026; the books agree with Noon. Switch on
   **Post Noon automatically** (How Noon posts). Kazomo isn't VAT-registered (Noon's fees post
   with their VAT, as a cost; revisit if it registers). Link Noon's Partner SKUs to products
   (Products → SKUs from orders) so cost of goods sold counts Noon. Still unknown: which contract
   the balance transfers go to and what they pay for (Noon's transaction view, Contracts filter, or
   Noon seller support). For FBN stock: on Channels → Noon UAE → Noon's API, open "Reports this
   key can download", press Test connection once, then Check the reports whose names mention
   stock, inventory, FBN, warehouse or returns, and share their names and column names (only the
   columns, no rows). A report that asks for a country and a Noon status: country `ae`; the
   status values are in Noon's own reports page for that report.
5. eBay (phase 4d): which company sells on which eBay sites (Channels → Add a channel → eBay). For
   connecting: an eBay developer account (developer.ebay.com, free), a production keyset, and a
   redirect (RuName) whose "auth accepted" URL is `https://app.bookalyze.com/api/ebay/callback`
   and privacy policy URL is `https://app.bookalyze.com/privacy-policy`, and the account-deletion
   endpoint; then set `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`,
   `EBAY_RU_NAME` and `EBAY_VERIFICATION_TOKEN` in Vercel (steps in `docs/SETUP.md` → eBay).
   These are Bookalyze's own app keys, not a company's; each company's eBay access comes from
   its own consent and is kept encrypted. Then Connect eBay on each company's eBay site.
6. Amazon Ads: register Bookalyze's Ads app (a Login with Amazon security profile), apply for
   Amazon Ads API access and link the profile, add the return URL
   `https://app.bookalyze.com/api/amazon-ads/callback`, and set `AMAZON_ADS_CLIENT_ID` and
   `AMAZON_ADS_CLIENT_SECRET` in Vercel (steps in `docs/SETUP.md` → Amazon Ads). Then Connect
   Amazon Ads on Amazon.ca (North America) and on Amazon.ae (Europe), signing in on Amazon's page
   with the login used for each marketplace's Campaign Manager. If Amazon charges ads to a card,
   count that card's advertising category against the marketplace in Channel profit → Your own
   costs.
7. **Invoicing** (before launch; the same list as `docs/INVOICING.md` §9, steps in
   `docs/SETUP.md`). Test mode first, then live.
   - [ ] Stripe prices for the six lookup keys: `invoicing_free_month` / `_year` ($0),
     `invoicing_pro_month` / `_year` ($9 / $90), `books_invoicing_pro_month` / `_year` ($15 /
     $150).
   - [ ] The three products in the customer portal's plan switching (9 of its 10 products).
   - [ ] Stripe Connect: OAuth for Standard accounts, the redirect URI
     `https://app.bookalyze.com/api/stripe/connect/callback`, `STRIPE_CONNECT_CLIENT_ID`, the
     Connect webhook `/api/stripe/connect/webhook` (events on Connected accounts) and its
     `STRIPE_CONNECT_WEBHOOK_SECRET`.
   - [ ] `CRON_SECRET` in Vercel for `/api/cron/invoicing` (hourly at :00).
   - [ ] The `EMAIL_FROM` domain verified in Resend.
   - [ ] On a Vercel preview: the Chromium function's size (about 60 MB compressed, under the
     250 MB limit) and cold start; raise the PDF routes' memory if printing is slow.
   - [ ] Migrations 0104 to 0109 run in order.
   - [ ] Deploy the app before the public site.
   - [ ] In a later release, drop `order_invoices`.

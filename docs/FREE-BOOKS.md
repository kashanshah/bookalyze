# Free Books: plan

Status: built, 2026-12-16. Step 1 in PR #298, steps 2–4 in PR #300, step 5 (the site) in PR #301,
prompt analytics (§7) on branch `claude/books-pro-prompt-analytics`. Decisions in §10 taken as
recommended. Left: telling existing $9 Books customers, and the moment-based prompts in §5.

## 1. What we're doing

Bookkeeping joins invoicing in the free plan: $0, no card, no time limit. Today's $9 Books part
becomes **Books Pro**, which adds automation, files and a team.

**The line:** Free does the books by hand. Pro does them for you.

No prices change, no new Stripe products are needed, and everyone paying keeps what they have.

## 2. Free and Pro

| | Free | Books Pro ($9) |
|---|---|---|
| Transactions, journal entries, chart of accounts | Yes | Yes |
| Bank statement upload (CSV), duplicates, transfers | Yes | Yes |
| Reconciliation, closing the books | Yes | Yes |
| Sales tax, exchange rates, all reports, export | Yes | Yes |
| Free invoicing, as today | Yes | Yes |
| MCP and API | Yes | Yes |
| Wise daily sync | No | Yes |
| Rules that categorise automatically | No | Yes |
| Receipts and files, including forwarding by email | No | Yes |
| Document vault and compliance calendar | No | Yes |
| People | 1 | Unlimited |

- Reports, reconciliation and export stay free. Limiting them makes the books look broken.
- MCP stays free because "do your books from Claude or ChatGPT, free" is the most distinctive
  thing we can advertise.
- No transaction cap at launch. Add one only if usage calls for it (§7).
- Marketplaces still needs Books Pro, so Seller stays $19.

## 3. How to build it

Extend the existing `invoicing_free` package and add a `books_pro` module, built the way
`invoicing_pro` is. Keeping the `invoicing_free` key means `isFreePlan`, checkout, the webhook and
the $0 Stripe price all carry on unchanged, and current free companies get the books without a
data migration.

**Catalogue (`packages/core/src/billing/index.ts`)**
- `invoicing_free` gains `accounting` and `banking`.
- `reviews_only` and `invoicing_pro` gain them too. Otherwise a paying company would have less
  than a free one.
- `books`, `seller`, `seller_plus` and the three retired bundles gain `books_pro`.

**Registry (`modules/registry.ts`)**
- New `books_pro` module with features `books.bank_sync`, `books.rules`, `books.files` and
  `books.team`. `entity` stays a paid module, as now.

**Places that treat "has accounting" as "pays for Books"**
- `memberLimit`: any module besides `invoicing` lifts the one-person limit. Unchanged, every free
  company would get unlimited people. Test for paid modules instead.
- `partsFromModules`: `accounting` ticks Books. It must read `books_pro`, or free companies open
  the picker with a $9 part ticked.
- `/start/[slug]`: new companies have `accounting` on by default, so it would pre-tick Books Pro.
  Default to nothing ticked.
- `effectiveEnabledModules`: treat `books_pro` like `invoicing_pro` (on only while the plan has it).
- `partForModule`: `accounting` and `banking` now return null (free).

**Checklist (`billing/plan.ts`)**
- Rename the `books` part to "Books Pro" with the new list. Keep the part key and `?plan=books`
  so existing links work. The free card becomes "Invoicing and books".

## 4. Gates to add

Each refuses on the server and links to `settings/billing?upgrade=books_pro`.

| Gate | Where |
|---|---|
| Connect or sync Wise | `connectWiseAction`, `syncConnectionAction`, MCP `sync_bank_connection` |
| Daily Wise sync | `syncAllConnections`: it has no plan check today, so lapsed companies sync too |
| Create or apply rules | Banking → Rules |
| Upload a receipt | `requestUploadAction`, MCP `upload_receipt` |
| Receipts by email | `inbound-email.ts`, `saveReceipts` |

**Moving down from Pro to Free:** nothing is deleted. Existing files still open and download, Wise
stops syncing, rules are kept but stop running, and current members stay (the limit only stops new
ones).

## 5. Upgrade prompts

One line at the moment of need, never a pop-up on arrival.

| Moment | Prompt |
|---|---|
| After a second statement upload on an account | "Bank with Wise? Books Pro brings these in every day." |
| Categorising the same payee a third time | "Make this a rule with Books Pro." |
| Clicking Attach receipt | "Keep receipts with your transactions with Books Pro." |
| Inviting someone | "Add your accountant with Books Pro." |
| A deposit from Amazon, Walmart, Noon or eBay | "Split this payout into sales, fees and tax with Marketplaces." |

The last one matters most: it finds the sellers among the free users. An owner's first company
still gets its 30-day trial when it moves up.

## 6. Costs and abuse

- **Neon compute** is the main cost: it is billed for the hours the database is awake, so scattered
  use costs more than stored rows. Free books add no scheduled work; the existing invoicing job
  still covers free companies.
- **Storage is small, not zero.** Free invoicing already stores invoice PDFs, and I found no plan
  check on invoice attachments (4 MB each, 10 per document). See decision 2.
- **Email** (sign-up and invoices) and **support** grow with users.
- **Abuse:** sign-up already has a Turnstile check. Add a limit of one free company per owner.
  Existing extra free companies stay.
- **Dormant companies:** leave them. Idle rows cost little, and deleting someone's books is a
  serious step. Revisit if storage grows.

## 7. Measuring it

| Measure | Use |
|---|---|
| Sign-ups → first 20 transactions within 7 days | Are the free books useful? |
| Free → paid within 60 days | Is the line in the right place? |
| Which prompt led to each upgrade | Which Pro features sell |
| New $9 Books subscriptions, before and after | Is Free replacing paid? |
| Neon compute hours a month ÷ active free companies | When to consider a cap |

Review 60 days after launch. If few upgrade, move one feature across the line rather than adding
several limits at once.

## 8. Order of work

1. [x] **Fix first: Books + Invoicing Pro can't be recorded** (§9). Fixed in PR #298.
2. [x] **Core:** catalogue, registry, `memberLimit`, `partsFromModules`, with tests for every
   combination of parts. Nothing paid loses a module.
3. [x] **Gates** (§4) and the one-free-company limit. Ships together with step 2; step 2 alone would
   give Wise sync and receipts away.
4. [x] **App:** checklist, `/start`, onboarding, prompts, analytics events. Existing free companies
   have only Invoicing switched on, so show them a "Turn on your free books" card.
5. [x] **Site:** pricing, home, features, FAQ, the free-versus-paid blog post, and a "free
   bookkeeping software" page.

The e2e test "free plan: signs up with no card, turns on its free books…" now covers the free books
and the Books Pro prompts. Database and e2e tests run in CI only. Prompt analytics (§7): each prompt
sends `upgrade_prompt_viewed` and `upgrade_prompt_clicked`, and `plan_upgraded` names the prompt
(`upgradeFrom`) that led to the upgrade. Only the four feature prompts are built; the moment-based
ones in §5 (second statement upload, third time categorising a payee, a marketplace deposit) aren't.

## 9. Bug found while planning (fixed in PR #298, migration 0118)

`planItems` sells Books + Invoicing Pro as `books` + `invoicing_pro_add_on`, but the database check
`subscription_items_key_valid` (last set in migration 0104) doesn't allow `invoicing_pro_add_on`.
Saving the subscription should therefore fail after Stripe has accepted it: at sign-up the company
wouldn't open, and an existing one would keep its old plan. The same applies to Books +
Marketplaces + Invoicing Pro, and any other non-bundle choice with Books and Invoicing Pro.

Found by reading the code and migrations, not by reproducing it. The fix is a small migration
adding the key, plus a test that every key `planItems` can return is allowed by the database.

## 10. Decisions for the owner

1. **Rules in Pro?** Recommended. Wise is the only live bank connection and doesn't work for every
   profile (the site says UAE ones can't connect yet), so without rules, people who don't use Wise
   have little reason to pay $9.
2. **Invoice attachments:** recommended to leave them as they are. Free companies can use them
   now, and the files are small.
3. **Existing $9 Books customers:** they keep everything as Books Pro. Tell them before launch
   that a free plan exists.

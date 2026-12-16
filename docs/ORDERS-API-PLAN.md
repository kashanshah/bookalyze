# Plan: orders from custom-built websites

Phase 4f, slice 3 (the part of [STATUS §3 "Phase 4f"](STATUS.md) still open for custom sites).
Written 2026-12-16 against `main` at `bcbadff`. Nothing here is built yet.

**Goal.** Any developer can connect any website to Bookalyze from the documentation alone. Orders,
refunds and cancellations reach Commerce → Orders, stock and cost of goods sold, as they do for
Shopify and WooCommerce.

**The contract is written first:** the developer guide,
[`apps/marketing/src/content/developers/orders-api.md`](../apps/marketing/src/content/developers/orders-api.md)
and published at bookalyze.com/developers/orders-api, is the full developer
documentation (quickstart, every field, cURL requests with responses, errors, TypeScript, PHP and
Python clients, recipes). Build to it. If building shows it's wrong, change the document in the same
PR.

## What exists and what's missing

| Piece | Today |
|---|---|
| Website channel with "Custom-built" as what runs it | Done (#290). The channel's page promises the API |
| `orders`, `order_items`, `order_refunds`, shared by every marketplace | Done |
| Public API: router, errors, OpenAPI, personal keys, rate limit | Done (`apps/web/src/server/api/`) |
| A way for a custom site to send orders | **Missing** |
| A key that's safe to put on a website's server | **Missing**: a `bka_` key can do everything its owner can, in the books too |
| Response shapes and examples in the OpenAPI document | **Missing**: it lists inputs only |
| Developer documentation beyond the AI agents page | **Missing** |

## How it works

```text
Your site                                      Bookalyze
order changes ─► outbox row (same transaction)
                    │
                    ▼  job
              PUT /orders/{orderId} ─────────► site key → channel → validate → lock the order
              whole order, updatedAt           → save order, lines, refunds in one transaction
                    ▲                                        │
                    └── created / updated / unchanged / skipped, or an error saying what to fix

once a day: POST /orders/batch with the last two days' changes (catches anything missed)
```

The site sends; Bookalyze never calls the site. So there's no polling job, no address to secure and
nothing new that keeps the database awake when no orders arrive.

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | **A site key (`bkw_…`) belongs to the channel**, not to a person. This changes STATUS, which says a `bka_` key with write scope | A hacked website would otherwise expose the company's whole books. It also keeps working when the person who made it leaves, and any admin can see and revoke it |
| 2 | `PUT` the whole order each time, by order number | Repeating is safe, and one call covers paid, shipped, refunded and cancelled |
| 3 | The customer-facing order number is the identity; there's no separate internal ID | It's what `orders.external_id` shows and what people search for |
| 4 | `updatedAt` decides which copy wins; left out, it's the time received | Queues deliver late and out of order |
| 5 | Unknown fields are refused | Catches typos on the first request, and keeps customer details out of our database |
| 6 | The total must match its parts, within 5 of the currency's smallest units | Catches the usual mistakes (unit price for line price, tax counted twice) before they reach reports |
| 7 | Lines take `subtotal` for the whole line, not a unit price | It's how the order is stored, and it's exact when prices include tax |
| 8 | `dryRun` in place of a separate test environment | Developers can test on the real channel without leaving test orders behind |
| 9 | The order is kept as received in one `jsonb` column, beside the normal tables | Gives exact read-back, an exact "unchanged" answer, and the tax rates and payment methods that posting to the books will need. Decision 5 keeps personal data out of it |
| 10 | Orders in another currency are accepted with a warning | Same as Shopify and WooCommerce today |

**Left out of this version:**

- **Posting sales and payouts to the books:** the next slice, for every kind of website. The docs say
  so plainly
- **Returned units going back into stock:** cost of goods sold reads returns from Amazon's ledger
  only, so this needs its own design for all websites. The API takes no "restocked" field until it
  would do something
- **Pushing stock levels or prices to the site**
- **An npm or Composer package:** the clients in the docs are about 45 lines and have no
  dependencies

## The work, as pull requests

In order. Each one ships alone and updates `STATUS.md`.

### PR 1: The order shape and the database

**Merged (2026-12-16).** As below, plus `deleteWebsiteOrders()` so test orders can be
deleted without removing the channel, and channel removal now deletes the keys and disconnects
the `orders_api` connection. The core checks are hand-written rather than zod, to give the exact
field paths and messages the docs show; PR 2 wraps them in the op's input schema. Details in
`docs/STATUS.md`, "Orders API PR 1".

- `packages/core/src/commerce/website-orders.ts`, pure and tested:
  - The zod schema from [the order object](ORDERS-API.md#the-order-object), strict, with the messages
    the docs show
  - The total, tax, refund and shipped-quantity checks, in BigInt units
  - Spreading the order discount over lines by `subtotal`, with the rounding remainder on the last
    line
  - Mapping to the existing `AmazonOrder`, `AmazonOrderItem` and `AmazonRefund` shapes. Statuses
    become `Pending`, `Unshipped`, `PartiallyShipped`, `Shipped` and `Canceled`. Fees become lines
    with no units and shipping goes on the first line, as WooCommerce's do
- `website-orders.examples.ts`: every request body in the docs, used by the tests, OpenAPI and the
  public page
- One migration:
  - `channel_keys`: organization, channel, name, prefix, SHA-256 hash, made by, last used, revoked.
    Tenant RLS, and lookup and touch functions like `api_key_lookup`
  - `orders.website_order jsonb`
  - `orders_api` added to the allowed `connections.provider` values. A connected custom site then gets
    Connected / Needs attention, last received and last error from what's already there
- db `saveWebsiteOrder()`: locks the order, compares, then writes the order, lines and refunds
  together

**Two traps in the existing save functions.** Don't reuse them as they are:

- `saveRefunds` ignores a refund it already has, so a corrected amount would be dropped, and it never
  removes one. A whole-order `PUT` has to replace the set.
- `saveOrdersWithItems` with an equal `lastUpdatedAt` replaces the lines but not the order's total or
  status. Ours must write both or neither.

### PR 2: The API

**Merged (2026-12-16).** Changed from the list below: the five endpoints are their own
router (`apps/web/src/server/api/site-orders.ts`), not operations in `ops/`, so a site key never
reaches `execute()`, any other operation or MCP, and they are not MCP tools. `authenticate()`
refuses a site key outright (403) everywhere else, MCP included. Personal keys work on the five
endpoints too, for an owner or admin. OpenAPI lists them with the order's JSON Schema, the docs'
example and a `siteKey` scheme (`site-openapi.ts`). Every request in `ORDERS-API.md` was replayed
against a real server and answers exactly as documented. Details in `docs/STATUS.md`, "Orders API
PR 2".

- `authenticate()` accepts `bkw_` keys and returns a **site principal**: organization and channel, no
  person.
  - `execute()` refuses it for every operation not marked for site keys, before reading any input
  - `getSession()` returns `null` for it. It must not fall through to the browser cookie path
  - The MCP server refuses it
  - Company and channel in the URL must match the key's own, else 404
  - The plan check runs on the company's billing, loaded without a session, and honours the
    "connections" area so Review requests only companies behave as they do for other channels
- `ops/website-orders.ts`: `get_website_channel`, `save_website_order`, `save_website_orders`,
  `get_website_order`, `list_website_orders`. They're MCP tools too, for personal keys
- `http.ts` and `core.ts`:
  - `Retry-After` on 429
  - Optional `output` schema and `examples` on an operation, shown in OpenAPI
  - `bkw_` described as a second security scheme
- A refused order sets the connection's last error, at most once a minute. Log the order number and
  field names, never the body
- Orders aren't written to the audit log one by one, like every other order sync. Making and revoking
  keys is

### PR 3: The screens

**Merged (kashanshah/bookalyze#309).** As below, with three changes:

- Making the first key connects the site (its `orders_api` connection), so "What runs the site?" is
  locked from then on.
- A custom site has a **Disconnect** that revokes every key, like Shopify's and WooCommerce's.
- **Delete its orders** stays available after disconnecting.

The docs link came with PR 5. Details in
`docs/STATUS.md`, "Orders API PR 3".

- The channel's page for a custom site:
  - **Connect your site:** start date, then the channel URL and key with copy buttons, the key shown
    once, and a link to the docs
  - **Keys:** name, prefix, last used, made by, Revoke, and up to five
  - **Last order received** and **last order refused**, with the reason in plain words
- Orders page: a company whose only channel is a custom site now sees "Connect a marketplace first" or
  the start-date screen even when orders exist. `listOrderConnections` and `orderSyncChannels` assume
  a connection Bookalyze reads from. Fix both, and keep custom sites out of "Bring in new orders"
- Removing a channel revokes its keys. Switching it off makes the API answer 409
- Owners and admins only, as for other connections. Check at 390 px and in dark mode

### PR 4: Kazomo's site, as the first real user

**Changed (2026-12-17): a co-worker builds this, working only from the published docs**, as any
customer's developer would. What they find unclear or hard is the test of the docs and the API,
so it comes after PR 5 and PR 6, and what they report goes back into the docs. The notes below are
for them and for reviewing their work.

In the `kazomo` repository (Next.js, Prisma, Stripe).

- An outbox table written by checkout, `markOrderPaid`, `setOrderStatus` and the admin actions, and a
  job that sends it. It needs its own table because `Order.updatedAt` is `@updatedAt`: saving a "sent
  at" on the order would make it look changed every time
- One channel and key for each company, chosen by `Order.region` (Kazomo's Canadian orders to
  kazomo-ca, the UAE's to its UAE company)
- Any daily catch-up runs on the hour or half hour, beside Bookalyze's own jobs, to let its database
  sleep
- Map statuses: `DRAFT` isn't sent; `AWAITING_ETRANSFER` and `PENDING_STRIPE` → `pending`; `PAID` and
  `READY_FOR_PICKUP` → `paid`; `SHIPPED` and `FULFILLED` → `shipped`; `CANCELLED` → `cancelled`

**Kazomo's site is missing three things Bookalyze needs:**

| Missing | Effect | Proposed |
|---|---|---|
| Products have no SKU | Orders arrive but can't be linked by your real SKUs | Add `sku` to `ProductRegion` and fill it in; until then send the product's slug |
| A refund is only a status, with no amount, date or shipped state | Part refunds can't be sent, and a full one must be guessed | Add a refunds table, filled from Stripe's refund webhook and by hand for e-transfer |
| Orders store no tax amount | Orders go in with no tax | Confirm whether prices include tax before the books slice relies on it |

### PR 5: Publish the documentation

**Merged (kashanshah/bookalyze#310).** Done before Kazomo's site (see PR 4). As below, except:

- The guide moved into the marketing app (`src/content/developers/orders-api.md`) and is the page's
  only source; `docs/ORDERS-API.md` is now a pointer.
- Custom sites are `connected: true` with a new `api: true`, so the site says "Orders by API" and
  sends people to the guide. Uploading an orders file stays under "Not yet" until PR 6.

Planned:

- `bookalyze.com/developers/orders-api` from `ORDERS-API.md`, with a language switch on code blocks,
  copy buttons and a linked contents list
- A Markdown copy at its own address and an entry in `llms.txt`, so a developer can hand the page to
  an AI assistant
- A developers page that leads to both "Connect your website" and "AI agents"
- Update what says "Not yet": `content/websites.ts`, `guides/websites.ts` ("add-your-website"), the
  Online stores pages and the channel screen. Move custom sites to `connected: true`
- `docs/API.md`: site keys, the new routes, and a pointer to this document

### PR 6: Upload an orders file

**Built (2026-12-17), not merged.** As below, except that Shopify's and WooCommerce's own exports
aren't read: those stores connect. A file takes one fee, one payment and one refund per order;
anything more needs the API. Details in `docs/STATUS.md`, "Orders API PR 6".

Planned:

- "Upload an orders file" on the channel's page, for shops whose developer isn't available, with a
  template to download
- One row an order line, the API's field names as headers, a preview before saving, and the same
  checks as the API
- Shopify's and WooCommerce's own exports read as they are, if wanted after that

## How we'll know it works

| Check | Where |
|---|---|
| Every documented request is accepted or refused exactly as the docs say, and every response matches | CI: reads `ORDERS-API.md` and runs each example against the API |
| A site key gets 403 on every other operation and 404 on every other channel and company | CI: loops over all of `OPERATIONS`, so a new operation is covered on the day it's added |
| Two copies of one order sent at once leave one whole order | db test |
| Corrected, added and removed refunds; older, equal and newer copies | db test |
| Tax-inclusive prices, three-way discount rounding, JPY and PKR | core test |
| Make a key, send an order, see it in Orders, revoke the key, get 401 | e2e |
| One real Kazomo order each: paid, shipped, part refund, cancelled | By hand, before PR 5 |
| A developer who hasn't seen it connects a test site from the docs alone | By hand, before announcing it |

Database and e2e tests run in CI only, as there's no local test database for them.

## Risks

| Risk | What we do |
|---|---|
| A site key leaks | It reaches one channel's orders. Revoke takes effect at once; last used and last received show misuse |
| A site goes quiet and nobody notices | Last received on the channel's page. An email after unusual silence can follow if it happens |
| Orders change after that month's cost of goods sold is posted | Same as other channels today. The posted month stays until it's undone |
| A busy site wakes the database often | Each order wakes it for a few minutes. Fine at Kazomo's volume; a busy site should send batches |
| The 300 a minute limit is counted per server instance, so it isn't exact | Good enough to stop a runaway loop. Revisit with a shared counter if a site abuses it |

## Decided (2026-12-16)

1. **Site keys owned by the channel** (decision 1): yes.
2. **Kazomo before the public docs** (PR 4 before PR 5): yes.
3. **Kazomo's SKUs and refunds:** yes, SKUs before connecting, refunds in the same PR as the
   connection. Test orders must be deletable afterwards: `deleteWebsiteOrders()` (PR 1), with a
   button in PR 3.

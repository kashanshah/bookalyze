# Orders API: send your website's orders to Bookalyze

Send each order from your own website to Bookalyze when it's placed, paid, shipped, refunded or
cancelled. The order then shows in **Commerce → Orders** beside Amazon, eBay, Noon and Walmart,
and counts toward stock and cost of goods sold.

You need one HTTP request, `PUT` the whole order, and you can repeat it safely. Any language that
can send JSON over HTTPS works.

**On this page**

1. [Quickstart](#quickstart)
2. [How it works](#how-it-works)
3. [Authentication](#authentication)
4. [The order object](#the-order-object)
5. [Endpoints](#endpoints)
6. [Order lifecycle, with requests](#order-lifecycle-with-requests)
7. [Errors](#errors)
8. [Retries, rate limits and ordering](#retries-rate-limits-and-ordering)
9. [Code examples: TypeScript, PHP and Python](#code-examples)
10. [Recipes](#recipes)
11. [Upload an orders file](#upload-an-orders-file)
12. [Go-live checklist](#go-live-checklist)
13. [Troubleshooting](#troubleshooting)

Shopify and WooCommerce stores don't need this API. Connect them from the channel's page instead.
No developer? [Upload an orders file](#upload-an-orders-file).

## Quickstart

### 1. Make a site key

In Bookalyze, an owner or admin of the company:

1. Opens **Commerce → Channels → Add a channel → Website**, types the site's address and chooses
   **Custom-built or something else**.
2. On the channel's page, under **Connect the site**, chooses the first day to take orders from,
   names the key (such as `Live site`) and chooses **Connect the site**.
3. Copies the site key and the channel URL shown. The key is shown once. The screen also shows a
   ready-made request to [check the connection](#2-check-the-connection).

The channel's page then shows when the last order arrived and, if one was refused, why. It's also
where you make more keys (up to five), revoke them, change the start date, delete test orders and
disconnect the site.

Put both in your server's environment. The key must never reach a browser or a mobile app.

```bash
export BOOKALYZE_CHANNEL_URL="https://app.bookalyze.com/api/v1/companies/northside-goods/channels/yourshop.com"
export BOOKALYZE_SITE_KEY="bkw_your_site_key_here"
```

### 2. Check the connection

```bash
curl "$BOOKALYZE_CHANNEL_URL" \
  -H "Authorization: Bearer $BOOKALYZE_SITE_KEY"
```

`200 OK`

```json
{
  "data": {
    "channel": "yourshop.com",
    "name": "Northside Goods",
    "currency": "CAD",
    "active": true,
    "ordersFrom": "2026-01-01",
    "lastReceivedAt": null
  }
}
```

### 3. Try an order without saving it

Add `"dryRun": true`. Bookalyze checks the order exactly as it would a real one and saves nothing.

```bash
curl -X PUT "$BOOKALYZE_CHANNEL_URL/orders/1041" \
  -H "Authorization: Bearer $BOOKALYZE_SITE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "dryRun": true,
    "placedAt": "2026-11-16T09:00:00-05:00",
    "status": "paid",
    "currency": "CAD",
    "total": "27.12",
    "lines": [
      { "id": "1", "sku": "MUG-BLUE", "name": "Blue mug",
        "quantity": 1, "subtotal": "24.00", "tax": "3.12" }
    ]
  }'
```

`200 OK`

```json
{
  "data": {
    "orderId": "1041",
    "result": "valid",
    "reason": null,
    "id": null,
    "url": null,
    "updatedAt": null,
    "warnings": []
  }
}
```

### 4. Send it for real

Remove `dryRun`. The `result` is now `created`, and `url` opens the order in Bookalyze.

## How it works

Four rules explain the whole API:

- **Send the whole order every time.** There's no "add a refund" or "mark as shipped" call. When
  anything about an order changes, send the order as it is now. Bookalyze replaces its copy.
- **Your order number is the identity.** The same number sent twice is one order, so a repeated
  request never makes a duplicate.
- **The newest copy wins.** Send `updatedAt`, and a delayed older copy can't overwrite a newer one.
- **No customer details.** Bookalyze takes the ship-to country and region only. A request with a
  name, email, phone or street address is refused, so personal data can't be sent by accident.

What happens to an order once it's in:

| In Bookalyze | What your order does |
|---|---|
| Orders list | Shows at once, with its items, status and refunds |
| Stock and cost of goods sold | Counts units marked shipped, for SKUs linked to a product |
| Your books (profit and loss, sales tax) | **Nothing yet.** Sales and payouts aren't posted from website orders |

A refund lowers the order's sales. It doesn't put units back into stock.

## Authentication

Send the site key on every request:

```http
Authorization: Bearer bkw_your_site_key_here
```

A **site key** (`bkw_…`) belongs to one website channel. It can read and write that channel's
orders and nothing else: not your bank transactions, invoices, reports or other channels.

| | Site key `bkw_…` | Personal API key `bka_…` |
|---|---|---|
| Made in | The channel's page | Account → API keys |
| Reaches | One website's orders | Everything its owner can do |
| Put it on a web server | **Yes** | **No** |
| Use it for | Your website | Scripts and AI assistants you run yourself |

Personal keys also work on these endpoints, which is useful for a one-off import from your own
computer. Writing needs a read and write key, and its owner must be an owner or admin of the
company.

**Replacing a key.** A channel can have up to five active keys:

1. Make a new key on the channel's page.
2. Deploy it to your site.
3. Check that **Last used** has moved to the new key, then revoke the old one.

If a key leaks, revoke it first. Revoking takes effect on the next request.

## The order object

Field names are exact. An unknown field is refused with its name, so a typo is caught on your first
request.

**Formats**

- **Amounts** are strings with a dot and up to 4 decimals: `"1250.00"`. A JSON number such as
  `1250.00` is refused, because floating-point numbers can't hold money exactly. Amounts are never
  negative, refunds included.
- **Times** are ISO 8601 with an offset: `"2026-12-16T14:30:00Z"` or
  `"2026-12-16T09:30:00-05:00"`. Responses use UTC.
- **IDs** (`orderId`, line, fee and refund `id`) are 1 to 64 letters, digits, `.`, `_` and `-`,
  starting with a letter or digit. For order `#1042`, send `1042`.

### Order

| Field | Type | Required | What it is |
|---|---|---|---|
| `orderId` | string | In the URL (in the body for a batch) | Your order number, as customers see it. It must never change |
| `placedAt` | time | Yes | When the customer placed it. Decides the month it's counted in |
| `updatedAt` | time | Recommended | When the order last changed on your site. See [Ordering](#retries-rate-limits-and-ordering). Left out, it's the time Bookalyze receives it |
| `status` | string | Yes | See [Statuses](#statuses) |
| `currency` | string | Yes | ISO 4217 code, such as `CAD` |
| `total` | amount | Yes | What the customer was charged: after discounts, with tax, shipping and fees, before refunds |
| `lines` | [Line](#line)[] | Yes | 1 to 500 items |
| `discount` | amount | No | A discount on the whole order, such as a coupon. Bookalyze spreads it over the lines by `subtotal` |
| `shipping` | object | No | `{ "amount", "tax" }`: shipping charged after any shipping discount, before tax, and its tax |
| `fees` | [Fee](#fee)[] | No | Other charges, such as a cash on delivery fee |
| `taxes` | [Tax](#tax)[] | No | The order's tax by rate |
| `payments` | [Payment](#payment)[] | No | How it was paid |
| `refunds` | [Refund](#refund)[] | No | **Every** refund so far |
| `shipTo` | object | No | `{ "country": "CA", "region": "ON" }`. Country is two letters; region is up to 10 characters |
| `dryRun` | boolean | No | `true` checks the order and saves nothing |

`taxes` and `payments` are kept with the order for posting sales to your books later. Nothing on
screen uses them yet. Send them if you have them, so older orders won't need sending again.

### Line

| Field | Type | Required | What it is |
|---|---|---|---|
| `id` | string | Yes | Unique within the order, and the same each time you send it |
| `sku` | string | Recommended | Links the line to a product. Without one, the line can't count toward stock or cost of goods sold |
| `name` | string | Yes | The product's name on your site, up to 300 characters |
| `quantity` | integer | Yes | Units ordered, 1 or more |
| `quantityShipped` | integer | Only when `partially_shipped` | Units sent so far. For other statuses Bookalyze works it out |
| `subtotal` | amount | Yes | Price × quantity for the **whole line**, before tax and discounts |
| `discount` | amount | No | Taken off this line only |
| `tax` | amount | No | Tax on the whole line, after discounts |

### Fee

| Field | Type | Required | What it is |
|---|---|---|---|
| `id` | string | Yes | Unique among the order's fees |
| `name` | string | Yes | Such as `Cash on delivery fee` |
| `amount` | amount | Yes | Before tax |
| `tax` | amount | No | Tax on the fee |

### Tax

| Field | Type | Required | What it is |
|---|---|---|---|
| `name` | string | Yes | Such as `HST` or `VAT` |
| `rate` | string | Yes | The percentage: `"13"` for 13% |
| `amount` | amount | Yes | Tax charged at this rate across lines, shipping and fees |

When `taxes` is sent, its amounts must add up to the tax on the lines, shipping and fees.

### Payment

| Field | Type | Required | What it is |
|---|---|---|---|
| `method` | string | Yes | `stripe`, `paypal`, `card`, `cash_on_delivery`, `cash`, `bank_transfer` or `other` |
| `amount` | amount | Yes | Amount paid this way |
| `paidAt` | time | No | When it was paid |
| `reference` | string | No | The processor's ID, such as Stripe's `pi_…`. Never a card number |

### Refund

| Field | Type | Required | What it is |
|---|---|---|---|
| `id` | string | Yes | Unique within the order, and the same each time you send it |
| `refundedAt` | time | Yes | When the money went back |
| `amount` | amount | Yes | Everything given back in this refund, with tax |
| `lines` | array | No | `{ "lineId", "quantity", "amount" }` for each item refunded, with tax. Leave out for a goodwill refund |

Lines can add up to less than `amount` (the rest is shipping or goodwill), never to more. All
refunds together can't exceed the order's `total`.

### Statuses

| `status` | Use it when | Shows in Orders as | Units shipped |
|---|---|---|---|
| `pending` | Placed, not paid (bank transfer awaited, payment processing) | Pending | None |
| `paid` | Paid, or accepted for cash on delivery, and not sent | To ship | None |
| `partially_shipped` | Some units sent | Partly shipped | Each line's `quantityShipped` |
| `shipped` | Everything sent, collected or delivered | Shipped | All |
| `cancelled` | Cancelled before it was sent | Cancelled | None |

There's no `refunded` status. Keep the order's real status and add the refund to `refunds`.

### The total has to add up

Bookalyze works the total out from the parts and compares it with `total`:

```text
total = sum of line (subtotal − discount + tax)
      − order discount
      + shipping amount + shipping tax
      + sum of fee (amount + tax)
```

A difference of up to 5 of the currency's smallest units (0.05 in CAD, 5 in JPY) is taken as
rounding and returns a `total_rounded` warning. More than that is refused with the total
Bookalyze expected.

## Endpoints

Every path starts with your channel URL:

```text
https://app.bookalyze.com/api/v1/companies/{company}/channels/{channel}
```

`{company}` is the company's short name in Bookalyze's own addresses, and `{channel}` is the
website's address without `https://` or `www.`. Copy the whole URL from the channel's page.

| Method and path | What it does |
|---|---|
| [`GET /`](#check-the-connection) | Check the key and read the channel's settings |
| [`PUT /orders/{orderId}`](#create-or-replace-an-order) | Create or replace one order |
| [`POST /orders/batch`](#send-up-to-100-orders) | Create or replace up to 100 orders |
| [`GET /orders/{orderId}`](#get-an-order) | Read one order back |
| [`GET /orders`](#list-orders) | List what Bookalyze has, to compare with your site |

Successful responses are `200 OK` with `{ "data": … }`. The machine-readable description is the
OpenAPI 3.1 document at `https://app.bookalyze.com/api/v1/openapi.json`, which Postman, Insomnia
and code generators can import.

### Check the connection

`GET {channel URL}`

| Response field | What it is |
|---|---|
| `channel` | The website's address |
| `name` | Its name in Bookalyze |
| `currency` | The channel's currency |
| `active` | `false` when the channel is switched off in Bookalyze; orders are then refused |
| `ordersFrom` | Orders placed before this day are skipped |
| `lastReceivedAt` | When an order was last saved, or `null` |

See [Quickstart step 2](#2-check-the-connection) for the request and response.

### Create or replace an order

`PUT {channel URL}/orders/{orderId}` with an [order](#the-order-object) as the body.

| Response field | What it is |
|---|---|
| `orderId` | Your order number |
| `result` | What happened: see below |
| `reason` | Why an order was skipped, else `null` |
| `id` | Bookalyze's own ID for the order |
| `url` | Opens the order in Bookalyze |
| `updatedAt` | The version Bookalyze now has |
| `warnings` | `{ "code", "field", "message" }` for anything worth checking. The order was saved |

| `result` | Meaning |
|---|---|
| `created` | New order saved |
| `updated` | Your copy replaced the earlier one |
| `unchanged` | Bookalyze already had exactly this |
| `skipped` | Not saved, and that's fine. `reason` is `older_copy` (Bookalyze has a newer version) or `before_start_date` |
| `valid` | `dryRun` only: it would be accepted |

Treat every `200` as delivered, `skipped` included. Don't send it again.

| Warning `code` | Meaning |
|---|---|
| `missing_sku` | A line has no SKU, so it can't count toward stock |
| `currency_differs` | The order isn't in the channel's currency. It's kept in its own |
| `total_rounded` | `total` is a few cents off the sum of its parts |
| `refund_removed` | A refund sent before is missing from this copy, and was removed |

Requests and responses for each step are in
[Order lifecycle](#order-lifecycle-with-requests).

### Send up to 100 orders

`POST {channel URL}/orders/batch`

Use this for a first import and for a nightly catch-up. Each entry is an order with `orderId` in
the body. `dryRun` goes beside `orders` and covers the whole batch.

Orders are saved one by one, so one bad order doesn't stop the rest. The response is `200 OK` even
when some were refused: **check `failed`**.

`saved` counts orders `created` or `updated`, or, in a dry run, `valid`. `unchanged`, `skipped`
and `failed` count the rest, so the four add up to `received`.

```bash
curl -X POST "$BOOKALYZE_CHANNEL_URL/orders/batch" \
  -H "Authorization: Bearer $BOOKALYZE_SITE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "orders": [
      {
        "orderId": "1001",
        "placedAt": "2026-11-02T15:04:00Z",
        "updatedAt": "2026-11-05T18:20:00Z",
        "status": "shipped",
        "currency": "CAD",
        "total": "67.80",
        "lines": [
          { "id": "1", "sku": "BOARD-OAK", "name": "Oak board",
            "quantity": 1, "subtotal": "60.00", "tax": "7.80" }
        ]
      },
      {
        "orderId": "1002",
        "placedAt": "2026-11-03T11:30:00Z",
        "status": "shipped",
        "currency": "CAD",
        "total": "54.24",
        "lines": [
          { "id": "1", "sku": "MUG-BLUE", "name": "Blue mug",
            "quantity": 2, "subtotal": "24.00", "tax": "3.12" }
        ]
      }
    ]
  }'
```

`200 OK`

```json
{
  "data": {
    "received": 2,
    "saved": 1,
    "unchanged": 0,
    "skipped": 0,
    "failed": 1,
    "results": [
      {
        "orderId": "1001",
        "result": "created",
        "reason": null,
        "id": "0b9d5c1e-6a47-4f0e-9f53-2d8f3b7a1001",
        "url": "https://app.bookalyze.com/o/northside-goods/commerce/orders/0b9d5c1e-6a47-4f0e-9f53-2d8f3b7a1001",
        "updatedAt": "2026-11-05T18:20:00.000Z",
        "warnings": []
      },
      {
        "orderId": "1002",
        "result": "failed",
        "error": {
          "code": "invalid_request",
          "message": "total: The parts add up to 27.12, not 54.24. subtotal is for the whole line (price × quantity).",
          "details": {
            "fields": {
              "total": "The parts add up to 27.12, not 54.24. subtotal is for the whole line (price × quantity)."
            }
          }
        }
      }
    ]
  }
}
```

Results are in the order you sent them. Order 1002's `subtotal` was the price of one mug, not two.
Fix it and send that order again. A batch counts as one request toward the rate limit, and its body
can be up to 4.5 MB.

### Get an order

`GET {channel URL}/orders/{orderId}`

Returns the order as you last sent it, with Bookalyze's `id` and `url`. Times are in UTC. An order
Bookalyze doesn't have returns `404 not_found`.

```bash
curl "$BOOKALYZE_CHANNEL_URL/orders/1001" \
  -H "Authorization: Bearer $BOOKALYZE_SITE_KEY"
```

`200 OK`

```json
{
  "data": {
    "id": "0b9d5c1e-6a47-4f0e-9f53-2d8f3b7a1001",
    "url": "https://app.bookalyze.com/o/northside-goods/commerce/orders/0b9d5c1e-6a47-4f0e-9f53-2d8f3b7a1001",
    "order": {
      "orderId": "1001",
      "placedAt": "2026-11-02T15:04:00.000Z",
      "updatedAt": "2026-11-05T18:20:00.000Z",
      "status": "shipped",
      "currency": "CAD",
      "total": "67.80",
      "lines": [
        {
          "id": "1",
          "sku": "BOARD-OAK",
          "name": "Oak board",
          "quantity": 1,
          "subtotal": "60.00",
          "tax": "7.80"
        }
      ]
    }
  }
}
```

### List orders

`GET {channel URL}/orders`

| Query parameter | Default | What it does |
|---|---|---|
| `placedFrom` | None | Orders placed at or after this time |
| `placedBefore` | None | Orders placed before this time |
| `limit` | `100` | 1 to 500 |
| `offset` | `0` | How many to skip, for paging |

Orders come oldest first by `placedAt`. `count` is how many match in all, so keep adding `limit` to
`offset` until you've read `count`.

```bash
curl "$BOOKALYZE_CHANNEL_URL/orders?placedFrom=2026-11-01T00:00:00Z&placedBefore=2026-12-01T00:00:00Z" \
  -H "Authorization: Bearer $BOOKALYZE_SITE_KEY"
```

`200 OK`

```json
{
  "data": {
    "count": 1,
    "orders": [
      {
        "orderId": "1001",
        "status": "shipped",
        "currency": "CAD",
        "total": "67.80",
        "refunded": "0.00",
        "placedAt": "2026-11-02T15:04:00.000Z",
        "updatedAt": "2026-11-05T18:20:00.000Z"
      }
    ]
  }
}
```

## Order lifecycle, with requests

One order from payment to refund. Each request is the whole order as it stands at that moment.

### The order is paid

Two mugs at 24.00 and a board at 60.00, a 10% coupon, 10.00 shipping and 13% HST.

```bash
curl -X PUT "$BOOKALYZE_CHANNEL_URL/orders/1042" \
  -H "Authorization: Bearer $BOOKALYZE_SITE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "placedAt": "2026-11-16T14:30:00Z",
    "updatedAt": "2026-11-16T14:31:12Z",
    "status": "paid",
    "currency": "CAD",
    "total": "121.14",
    "discount": "10.80",
    "lines": [
      { "id": "1", "sku": "MUG-BLUE", "name": "Blue mug",
        "quantity": 2, "subtotal": "48.00", "tax": "5.62" },
      { "id": "2", "sku": "BOARD-OAK", "name": "Oak board",
        "quantity": 1, "subtotal": "60.00", "tax": "7.02" }
    ],
    "shipping": { "amount": "10.00", "tax": "1.30" },
    "taxes": [{ "name": "HST", "rate": "13", "amount": "13.94" }],
    "payments": [{ "method": "stripe", "amount": "121.14",
                   "paidAt": "2026-11-16T14:31:10Z", "reference": "pi_1234567890" }],
    "shipTo": { "country": "CA", "region": "ON" }
  }'
```

`200 OK`

```json
{
  "data": {
    "orderId": "1042",
    "result": "created",
    "reason": null,
    "id": "0b9d5c1e-6a47-4f0e-9f53-2d8f3b7a1042",
    "url": "https://app.bookalyze.com/o/northside-goods/commerce/orders/0b9d5c1e-6a47-4f0e-9f53-2d8f3b7a1042",
    "updatedAt": "2026-11-16T14:31:12.000Z",
    "warnings": []
  }
}
```

The parts: 48.00 + 60.00 − 10.80 + 5.62 + 7.02 + 10.00 + 1.30 = 121.14.

### The order is shipped

The same order with a new `status` and `updatedAt`.

```bash
curl -X PUT "$BOOKALYZE_CHANNEL_URL/orders/1042" \
  -H "Authorization: Bearer $BOOKALYZE_SITE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "placedAt": "2026-11-16T14:30:00Z",
    "updatedAt": "2026-11-17T16:05:00Z",
    "status": "shipped",
    "currency": "CAD",
    "total": "121.14",
    "discount": "10.80",
    "lines": [
      { "id": "1", "sku": "MUG-BLUE", "name": "Blue mug",
        "quantity": 2, "subtotal": "48.00", "tax": "5.62" },
      { "id": "2", "sku": "BOARD-OAK", "name": "Oak board",
        "quantity": 1, "subtotal": "60.00", "tax": "7.02" }
    ],
    "shipping": { "amount": "10.00", "tax": "1.30" },
    "taxes": [{ "name": "HST", "rate": "13", "amount": "13.94" }],
    "payments": [{ "method": "stripe", "amount": "121.14",
                   "paidAt": "2026-11-16T14:31:10Z", "reference": "pi_1234567890" }],
    "shipTo": { "country": "CA", "region": "ON" }
  }'
```

`200 OK`

```json
{
  "data": {
    "orderId": "1042",
    "result": "updated",
    "reason": null,
    "id": "0b9d5c1e-6a47-4f0e-9f53-2d8f3b7a1042",
    "url": "https://app.bookalyze.com/o/northside-goods/commerce/orders/0b9d5c1e-6a47-4f0e-9f53-2d8f3b7a1042",
    "updatedAt": "2026-11-17T16:05:00.000Z",
    "warnings": []
  }
}
```

### One mug is refunded

The status stays `shipped`, `total` stays what the customer was first charged, and `refunds` has the
refund: 24.00 less 10%, plus 13% tax, is 24.41.

```bash
curl -X PUT "$BOOKALYZE_CHANNEL_URL/orders/1042" \
  -H "Authorization: Bearer $BOOKALYZE_SITE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "placedAt": "2026-11-16T14:30:00Z",
    "updatedAt": "2026-11-21T10:15:00Z",
    "status": "shipped",
    "currency": "CAD",
    "total": "121.14",
    "discount": "10.80",
    "lines": [
      { "id": "1", "sku": "MUG-BLUE", "name": "Blue mug",
        "quantity": 2, "subtotal": "48.00", "tax": "5.62" },
      { "id": "2", "sku": "BOARD-OAK", "name": "Oak board",
        "quantity": 1, "subtotal": "60.00", "tax": "7.02" }
    ],
    "shipping": { "amount": "10.00", "tax": "1.30" },
    "taxes": [{ "name": "HST", "rate": "13", "amount": "13.94" }],
    "payments": [{ "method": "stripe", "amount": "121.14",
                   "paidAt": "2026-11-16T14:31:10Z", "reference": "pi_1234567890" }],
    "shipTo": { "country": "CA", "region": "ON" },
    "refunds": [
      { "id": "re_1", "refundedAt": "2026-11-21T10:14:50Z", "amount": "24.41",
        "lines": [{ "lineId": "1", "quantity": 1, "amount": "24.41" }] }
    ]
  }'
```

`200 OK`

```json
{
  "data": {
    "orderId": "1042",
    "result": "updated",
    "reason": null,
    "id": "0b9d5c1e-6a47-4f0e-9f53-2d8f3b7a1042",
    "url": "https://app.bookalyze.com/o/northside-goods/commerce/orders/0b9d5c1e-6a47-4f0e-9f53-2d8f3b7a1042",
    "updatedAt": "2026-11-21T10:15:00.000Z",
    "warnings": []
  }
}
```

A second refund later means sending **both**. Leaving one out removes it, with a `refund_removed`
warning.

### An old copy arrives late

Your queue retries the "paid" copy from 16 November after the refund went through. Bookalyze keeps
the newer version:

```bash
curl -X PUT "$BOOKALYZE_CHANNEL_URL/orders/1042" \
  -H "Authorization: Bearer $BOOKALYZE_SITE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "placedAt": "2026-11-16T14:30:00Z",
    "updatedAt": "2026-11-16T14:31:12Z",
    "status": "paid",
    "currency": "CAD",
    "total": "121.14",
    "discount": "10.80",
    "lines": [
      { "id": "1", "sku": "MUG-BLUE", "name": "Blue mug",
        "quantity": 2, "subtotal": "48.00", "tax": "5.62" },
      { "id": "2", "sku": "BOARD-OAK", "name": "Oak board",
        "quantity": 1, "subtotal": "60.00", "tax": "7.02" }
    ],
    "shipping": { "amount": "10.00", "tax": "1.30" }
  }'
```

`200 OK`

```json
{
  "data": {
    "orderId": "1042",
    "result": "skipped",
    "reason": "older_copy",
    "id": "0b9d5c1e-6a47-4f0e-9f53-2d8f3b7a1042",
    "url": "https://app.bookalyze.com/o/northside-goods/commerce/orders/0b9d5c1e-6a47-4f0e-9f53-2d8f3b7a1042",
    "updatedAt": "2026-11-21T10:15:00.000Z",
    "warnings": []
  }
}
```

### An order is cancelled

Send the order with `"status": "cancelled"`. If the customer had paid, add the refund too. There's
no delete: a cancelled order stays in the list and counts for nothing.

```bash
curl -X PUT "$BOOKALYZE_CHANNEL_URL/orders/1043" \
  -H "Authorization: Bearer $BOOKALYZE_SITE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "placedAt": "2026-11-16T18:00:00Z",
    "updatedAt": "2026-11-16T19:10:00Z",
    "status": "cancelled",
    "currency": "CAD",
    "total": "27.12",
    "lines": [
      { "id": "1", "name": "Blue mug",
        "quantity": 1, "subtotal": "24.00", "tax": "3.12" }
    ],
    "refunds": [
      { "id": "re_2", "refundedAt": "2026-11-16T19:10:00Z", "amount": "27.12" }
    ]
  }'
```

`200 OK`

```json
{
  "data": {
    "orderId": "1043",
    "result": "created",
    "reason": null,
    "id": "0b9d5c1e-6a47-4f0e-9f53-2d8f3b7a1043",
    "url": "https://app.bookalyze.com/o/northside-goods/commerce/orders/0b9d5c1e-6a47-4f0e-9f53-2d8f3b7a1043",
    "updatedAt": "2026-11-16T19:10:00.000Z",
    "warnings": [
      {
        "code": "missing_sku",
        "field": "lines.0.sku",
        "message": "Line 1 has no SKU, so it can't count toward stock or cost of goods sold."
      }
    ]
  }
}
```

## Errors

An error has a stable `code` for your program and a `message` for a person. `details.fields` maps
each bad field to what's wrong with it. List positions count from 0.

```bash
curl -X PUT "$BOOKALYZE_CHANNEL_URL/orders/1044" \
  -H "Authorization: Bearer $BOOKALYZE_SITE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "placedAt": "2026-11-16",
    "status": "complete",
    "currency": "CAD",
    "total": 27.12,
    "customerEmail": "sam@example.com",
    "lines": [
      { "id": "1", "sku": "MUG-BLUE", "name": "Blue mug",
        "quantity": 1, "subtotal": "24.00", "tax": "3.12" }
    ]
  }'
```

`400 Bad Request`

```json
{
  "error": {
    "code": "invalid_request",
    "message": "placedAt: Use a time with an offset, like 2026-12-16T14:30:00Z.",
    "details": {
      "fields": {
        "placedAt": "Use a time with an offset, like 2026-12-16T14:30:00Z.",
        "status": "Use pending, paid, partially_shipped, shipped or cancelled.",
        "total": "Send amounts as text, like \"27.12\".",
        "customerEmail": "Unknown field. Bookalyze doesn't take customer details."
      }
    }
  }
}
```

A well-formed order that breaks a rule, such as a total that doesn't add up, is a `422`:

```bash
curl -X PUT "$BOOKALYZE_CHANNEL_URL/orders/1044" \
  -H "Authorization: Bearer $BOOKALYZE_SITE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "placedAt": "2026-11-16T18:00:00Z",
    "status": "paid",
    "currency": "CAD",
    "total": "37.12",
    "lines": [
      { "id": "1", "sku": "MUG-BLUE", "name": "Blue mug",
        "quantity": 1, "subtotal": "24.00", "tax": "3.12" }
    ]
  }'
```

`422 Unprocessable Entity`

```json
{
  "error": {
    "code": "invalid_request",
    "message": "total: The parts add up to 27.12, not 37.12. subtotal is for the whole line (price × quantity).",
    "details": {
      "fields": {
        "total": "The parts add up to 27.12, not 37.12. subtotal is for the whole line (price × quantity)."
      }
    }
  }
}
```

A wrong or revoked key:

```bash
curl "$BOOKALYZE_CHANNEL_URL" \
  -H "Authorization: Bearer bkw_not_a_real_key"
```

`401 Unauthorized`

```json
{
  "error": {
    "code": "unauthorized",
    "message": "This API key isn't valid. It may have been revoked or have expired."
  }
}
```

### Every error

| Status | `code` | Meaning | What your code should do |
|---|---|---|---|
| 400 | `invalid_json` | The body isn't a JSON object | Fix the code. Don't retry |
| 400 | `invalid_request` | A field is missing, unknown or the wrong type | Fix the order. Don't retry |
| 401 | `missing_api_key` | No `Authorization` header | Check your settings. Keep the order |
| 401 | `unauthorized` | Unknown or revoked key | Replace the key. Keep the order |
| 403 | `insufficient_scope` | A site key used outside its orders, or a read-only personal key | Use the right key |
| 403 | `module_read_only` | The company's plan doesn't include changes to marketplaces and orders | Tell the owner. Keep the order |
| 404 | `not_found` | No such order, or this key can't reach this channel | Check the channel URL |
| 404 | `route_not_found` | No such address | Check the path |
| 405 | `method_not_allowed` | Wrong HTTP method | Fix the code |
| 409 | `channel_inactive` | The channel is switched off, or it's now a Shopify or WooCommerce channel | Tell the owner. Keep the order |
| 413 | `too_large` | Body over 4.5 MB | Send smaller batches |
| 415 | `unsupported_media_type` | No `Content-Type: application/json` | Fix the code |
| 422 | `invalid_request` | The amounts, quantities or refunds don't agree | Fix the order. Don't retry |
| 429 | `rate_limited` | Over 300 requests in a minute | Wait for `Retry-After` seconds, then retry |
| 500 | `internal_error` | A fault on our side, logged with a reference | Retry |

## Retries, rate limits and ordering

**Never make a customer wait for Bookalyze.** Save the order on your site, answer the customer, and
send it afterwards from a queue or background job. If Bookalyze is down, checkout must still work.

**Retry** on a network error, a timeout, `429` and any `5xx`. Wait longer each time, for example
1 minute, 5 minutes, 30 minutes, 2 hours, then daily. Retrying is always safe because `PUT` replaces
the order.

**Stop and alert someone** on `401`, `403`, `404` and `409`: the settings are wrong, and every order
will fail until a person fixes them. Keep the orders and send them once it's fixed.

**Don't retry** `400`, `413`, `415` or `422`. The same body gets the same answer.

**Timeout.** Allow 15s for one order and 60s for a batch.

**Rate limit.** 300 requests a minute for each key. For more, use
[batches](#send-up-to-100-orders): 100 orders count as one request.

**Ordering.** `updatedAt` decides which copy is newer:

- An older `updatedAt` than Bookalyze has: `skipped`
- The same `updatedAt` and the same contents: `unchanged`
- The same `updatedAt` and different contents: `updated`, the last one sent wins
- A newer `updatedAt` and the same contents: `unchanged`, and Bookalyze keeps the newer time
- More than 10 minutes in the future: refused with `422`, because a wrong clock would block later
  updates

Take `updatedAt` from your database's "last changed" column. Don't use the time of sending, or a
late retry of an old copy will look new.

**Catch what was missed.** Once a day, send every order changed in the last two days as a batch.
Orders Bookalyze already has come back `unchanged`.

## Code examples

Each example keeps amounts as whole cents on your side and turns them into strings when sending.

### TypeScript (Node.js 18 or later)

The client. It returns Bookalyze's answer, or throws an error that says whether to retry.

```typescript file=bookalyze.ts
const channelUrl = process.env.BOOKALYZE_CHANNEL_URL;
const siteKey = process.env.BOOKALYZE_SITE_KEY;

export class BookalyzeError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retry: boolean,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

export async function sendOrder(orderId: string, order: object) {
  let response: Response;
  try {
    response = await fetch(
      `${channelUrl}/orders/${encodeURIComponent(orderId)}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${siteKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(order),
        signal: AbortSignal.timeout(15_000),
      },
    );
  } catch (cause) {
    throw new BookalyzeError(`No answer: ${cause}`, 0, true);
  }
  const body = await response.json().catch(() => null);
  if (response.ok && body?.data) return body.data;
  throw new BookalyzeError(
    body?.error?.message ?? `HTTP ${response.status}`,
    response.status,
    response.status === 429 || response.status >= 500,
    body?.error?.details?.fields,
  );
}
```

The mapping from your own order to Bookalyze's. Change the left-hand names to yours.

```typescript file=to-bookalyze.ts
type ShopOrder = {
  number: string;
  createdAt: Date;
  updatedAt: Date;
  status: "awaiting_payment" | "paid" | "sent" | "cancelled";
  currency: string;
  totalCents: number;
  couponCents: number;
  shippingCents: number;
  shippingTaxCents: number;
  country: string;
  items: { id: string; sku: string; title: string; quantity: number;
           unitCents: number; taxCents: number }[];
  refunds: { id: string; createdAt: Date; amountCents: number }[];
};

const STATUS = {
  awaiting_payment: "pending",
  paid: "paid",
  sent: "shipped",
  cancelled: "cancelled",
} as const;

// For currencies with 2 decimals. Use String(amount) for JPY and others with none.
const money = (cents: number) => (cents / 100).toFixed(2);

export function toBookalyze(order: ShopOrder) {
  return {
    placedAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    status: STATUS[order.status],
    currency: order.currency,
    total: money(order.totalCents),
    discount: money(order.couponCents),
    shipping: {
      amount: money(order.shippingCents),
      tax: money(order.shippingTaxCents),
    },
    shipTo: { country: order.country },
    lines: order.items.map((item) => ({
      id: item.id,
      sku: item.sku,
      name: item.title,
      quantity: item.quantity,
      subtotal: money(item.unitCents * item.quantity),
      tax: money(item.taxCents),
    })),
    refunds: order.refunds.map((refund) => ({
      id: refund.id,
      refundedAt: refund.createdAt.toISOString(),
      amount: money(refund.amountCents),
    })),
  };
}
```

Using both from a background job:

```typescript file=job.ts
import { BookalyzeError, sendOrder } from "./bookalyze";
import { toBookalyze } from "./to-bookalyze";

export async function syncOrder(order: Parameters<typeof toBookalyze>[0]) {
  try {
    const saved = await sendOrder(order.number, toBookalyze(order));
    console.log(`Order ${order.number}: ${saved.result}`);
    return "done";
  } catch (error) {
    if (!(error instanceof BookalyzeError)) throw error;
    console.error(`Order ${order.number}: ${error.message}`, error.fields);
    return error.retry ? "retry" : "needs attention";
  }
}
```

### PHP (8.1 or later)

```php file=bookalyze.php
<?php

final class BookalyzeException extends RuntimeException
{
    public function __construct(
        string $message,
        public readonly int $status,
        public readonly bool $retry,
        public readonly array $fields = [],
    ) {
        parent::__construct($message);
    }
}

function bookalyze_send_order(string $orderId, array $order): array
{
    $url = getenv('BOOKALYZE_CHANNEL_URL') . '/orders/' . rawurlencode($orderId);
    $request = curl_init($url);
    curl_setopt_array($request, [
        CURLOPT_CUSTOMREQUEST => 'PUT',
        CURLOPT_HTTPHEADER => [
            'Authorization: Bearer ' . getenv('BOOKALYZE_SITE_KEY'),
            'Content-Type: application/json',
        ],
        CURLOPT_POSTFIELDS => json_encode($order, JSON_THROW_ON_ERROR),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 15,
    ]);
    $raw = curl_exec($request);
    $status = (int) curl_getinfo($request, CURLINFO_RESPONSE_CODE);
    if ($raw === false) {
        throw new BookalyzeException('No answer: ' . curl_error($request), 0, true);
    }
    $body = json_decode($raw, true);
    if ($status === 200 && isset($body['data'])) {
        return $body['data'];
    }
    throw new BookalyzeException(
        $body['error']['message'] ?? "HTTP $status",
        $status,
        $status === 429 || $status >= 500,
        $body['error']['details']['fields'] ?? [],
    );
}
```

Sending an order:

```php file=send.php
<?php

require 'bookalyze.php';

$money = fn (int $cents): string => number_format($cents / 100, 2, '.', '');

try {
    $saved = bookalyze_send_order('2001', [
        'placedAt' => '2026-11-16T14:30:00Z',
        'updatedAt' => '2026-11-16T14:31:12Z',
        'status' => 'paid',
        'currency' => 'CAD',
        'total' => $money(2712),
        'lines' => [[
            'id' => '1',
            'sku' => 'MUG-BLUE',
            'name' => 'Blue mug',
            'quantity' => 1,
            'subtotal' => $money(2400),
            'tax' => $money(312),
        ]],
    ]);
    echo "Order {$saved['orderId']}: {$saved['result']}\n";
} catch (BookalyzeException $error) {
    echo $error->getMessage(), $error->retry ? " (will retry)\n" : "\n";
}
```

### Python (3.9 or later)

This uses the standard library only.

```python file=bookalyze.py
import json
import os
import urllib.error
import urllib.request
from urllib.parse import quote


class BookalyzeError(Exception):
    def __init__(self, message, status, retry, fields=None):
        super().__init__(message)
        self.status = status
        self.retry = retry
        self.fields = fields or {}


def send_order(order_id, order):
    url = f"{os.environ['BOOKALYZE_CHANNEL_URL']}/orders/{quote(order_id, safe='')}"
    request = urllib.request.Request(
        url,
        data=json.dumps(order).encode(),
        method="PUT",
        headers={
            "Authorization": f"Bearer {os.environ['BOOKALYZE_SITE_KEY']}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return json.load(response)["data"]
    except urllib.error.HTTPError as error:
        try:
            problem = json.load(error).get("error", {})
        except ValueError:
            problem = {}
        raise BookalyzeError(
            problem.get("message", f"HTTP {error.code}"),
            error.code,
            error.code == 429 or error.code >= 500,
            problem.get("details", {}).get("fields"),
        ) from error
    except OSError as error:
        raise BookalyzeError(f"No answer: {error}", 0, True) from error
```

Sending an order:

```python file=send.py
from bookalyze import BookalyzeError, send_order


def money(cents):
    return f"{cents // 100}.{cents % 100:02d}"


try:
    saved = send_order("3001", {
        "placedAt": "2026-11-16T14:30:00Z",
        "updatedAt": "2026-11-16T14:31:12Z",
        "status": "paid",
        "currency": "CAD",
        "total": money(2712),
        "lines": [{
            "id": "1", "sku": "MUG-BLUE", "name": "Blue mug",
            "quantity": 1, "subtotal": money(2400), "tax": money(312),
        }],
    })
    print(f"Order {saved['orderId']}: {saved['result']}")
except BookalyzeError as error:
    print(error, "(will retry)" if error.retry else error.fields)
```

## Recipes

### Never lose an order: the outbox

Calling Bookalyze straight from your payment webhook loses the order if that call fails. Write down
that the order needs sending, in the same database transaction that changes it:

```sql
CREATE TABLE bookalyze_outbox (
  order_number text PRIMARY KEY,
  attempts     integer NOT NULL DEFAULT 0,
  next_try_at  timestamptz NOT NULL DEFAULT now(),
  last_error   text
);

-- In the transaction that creates, pays, ships, refunds or cancels an order:
INSERT INTO bookalyze_outbox (order_number) VALUES ('1042')
ON CONFLICT (order_number)
DO UPDATE SET attempts = 0, next_try_at = now(), last_error = NULL;
```

A job then reads the rows that are due, loads each order **as it is now**, sends it, and deletes the
row on `200`. On a retryable error it moves `next_try_at` later. Before deleting, check the order
hasn't changed since you read it, or a change made while sending would be missed.

Keep this in its own table. If you store "sent at" on the order itself, saving it can change the
order's "last changed" time, and the order will look new forever.

### Prices that include tax

Bookalyze wants `subtotal` before tax. With 5% VAT and a price of 100.00 that includes it:

```text
subtotal = 100.00 ÷ 1.05 = 95.24
tax      = 100.00 − 95.24 = 4.76
```

Work out `subtotal` for the whole line, round it, then take it from the line's price to get `tax`.
The two then always add up to what the customer paid. Discounts that include tax are split the same
way.

### Cash on delivery

Send `paid` when you accept the order, with the fee in `fees` and a `cash_on_delivery` payment
without `paidAt`. Send `shipped` when it leaves. If the customer refuses the parcel, send
`cancelled`.

### Import your older orders

1. Check `ordersFrom` with [`GET {channel URL}`](#check-the-connection). To go further back, change
   the start date on the channel's page first.
2. Send one batch with `"dryRun": true` and fix what's refused.
3. Send the rest in batches of 100, oldest first, with each order's real `updatedAt`.
4. Compare your own count with `count` from [`GET /orders`](#list-orders).

### One site, several countries

If each country belongs to a different company in Bookalyze, add the website as a channel in each
one. Each has its own URL and key, and your code picks one by the order's country.

If one company sells in several currencies, send each order in its own currency. The
`currency_differs` warning is expected.

### Subscriptions and digital goods

Send each renewal as its own order with its own number. Digital goods are `shipped` as soon as
they're delivered.

## Upload an orders file

No developer to connect the site? The site's owner can upload its orders as a spreadsheet instead,
on the channel's page under **Upload an orders file**. It's also a quick way to bring in older
orders before the API takes over. Each order goes through the same checks as `PUT`, and the file
is checked first: nothing is saved until you confirm.

- **Save it as CSV** (comma, semicolon or tab). Start from the **Template** button: it has every
  column and one example order.
- **One row per item.** The order's own columns go on its first row; its other rows can repeat them
  or leave them empty, but never disagree.
- **Headers** are the names below, in any order and any case (`Order ID` works). Other columns,
  such as a customer's email, are ignored and never saved.
- **Dates** can be `2026-12-01` or `2026-12-01 14:30`, read in your company's time zone, or a time
  with an offset.
- **Amounts** can have a currency sign or thousands commas: `$1,234.50`.
- **Upload it again** whenever orders change. Each order is replaced with the file's copy; orders
  placed before the channel's start date are left out.
- At most 5,000 rows and 1,000 orders a file.

| Column | Per | Required | What it is |
|---|---|---|---|
| `orderId` | Order | Yes | Your order number. Every row of the order has it. |
| `placedAt` | Order | Yes | When it was placed: 2026-12-01, or 2026-12-01 14:30 (your company's time zone). |
| `status` | Order | Yes | pending, paid, partially shipped, shipped or cancelled. |
| `currency` | Order | No | Three letters, like CAD. Empty: the channel's currency. |
| `total` | Order | Yes | What the customer was charged, with tax, shipping and fees, before refunds. |
| `discount` | Order | No | A discount on the whole order, such as a coupon. |
| `shipping` | Order | No | Shipping charged, before tax. |
| `shippingTax` | Order | No | Tax on shipping. |
| `fee` | Order | No | Any other charge, such as a cash on delivery fee, before tax. |
| `feeTax` | Order | No | Tax on the fee. |
| `paymentMethod` | Order | No | stripe, paypal, card, cash on delivery, cash, bank transfer or other. |
| `paidAt` | Order | No | When it was paid. |
| `paymentReference` | Order | No | The processor's ID, such as Stripe's pi_…. Never a card number. |
| `refunded` | Order | No | Everything refunded so far, with tax. |
| `refundedAt` | Order | No | When the money went back. Needed with refunded. |
| `shipToCountry` | Order | No | Two letters, like CA. |
| `shipToRegion` | Order | No | Province or state, like ON. |
| `lineId` | Line | No | The line's ID within the order. Empty: its place in the order (1, 2, 3…). |
| `sku` | Line | No | Links the line to a product, for stock and cost of goods sold. |
| `name` | Line | Yes | The product's name. |
| `quantity` | Line | Yes | Units ordered. |
| `quantityShipped` | Line | No | Units sent so far. Only for partially shipped. |
| `subtotal` | Line | Yes | Price × quantity for the whole line, before tax and discounts. |
| `lineDiscount` | Line | No | Taken off this line only. |
| `lineTax` | Line | No | Tax on the whole line, after discounts. |

A file takes one fee, one payment (for the whole `total`) and one refund (everything refunded so
far) per order. Orders with several of each, refunds of single items or tax by rate need the API.

## Go-live checklist

- [ ] The key is in the server's environment, not in the code, the browser or the repository
- [ ] Orders go out from a queue or background job, after the customer's request has finished
- [ ] `updatedAt` comes from your database, not from the time of sending
- [ ] Payment, shipping, refund and cancellation each send the whole order again
- [ ] Every refund so far is included, not only the latest
- [ ] Temporary failures are retried, and permanent ones reach a person
- [ ] A daily batch sends orders changed in the last two days
- [ ] A test order with a coupon, shipping, tax and a refund matches in **Commerce → Orders**
- [ ] Test orders are deleted: **Delete its orders** on the channel's page (it keeps the channel,
      its keys and its start date)
- [ ] SKUs are linked to products under **Inventory → Products**

## Troubleshooting

**The order was accepted but isn't in Orders.** Look at `result`. `skipped` with `before_start_date`
means it was placed before the channel's start date. `valid` means `dryRun` was still on.

**An update doesn't show.** A `skipped` result with `older_copy` means `updatedAt` didn't move when
the order changed. Check that the column is updated by every change, refunds included.

**"The parts add up to…".** The usual causes are:

- `subtotal` is the price of one unit, not the line
- `subtotal` includes tax
- `tax` was worked out before the discount
- A shipping charge, fee or coupon is missing

**Stock doesn't go down.** Only shipped units count, and only for SKUs linked to a product. Check
that the status is `shipped` and that the SKU matches letter for letter.

**`404` with a key that works elsewhere.** The key belongs to another channel. Copy the URL and the
key from the same channel's page.

**Nothing arrives.** The channel's page shows when the last order came in, and the last one that was
refused with the reason.

**Still stuck?** Write to us from **Help** in Bookalyze with the order number, the time and the whole
response. Never send the key.

## Versions

This is version 1 of the Orders API. Within v1 we may add response fields, optional request fields,
warning codes and `result` or `reason` values, so ignore what you don't recognise. We won't remove
or rename a field, or make an optional one required. A change like that would be a new version with
its own address.

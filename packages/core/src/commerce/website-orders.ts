import { formatDecimal, parseDecimal } from "../money";
import { getCurrency } from "../reference-data";
import type { AmazonOrder, AmazonOrderItem } from "./orders";
import type { AmazonRefund } from "./refunds";

/**
 * Orders a custom-built website sends to Bookalyze (the Orders API, apps/marketing/src/content/developers/orders-api.md). The site
 * sends the whole order each time it changes; this file is the pure part: checking an order the
 * way the docs promise (same fields, same messages), and turning it into the shapes every channel
 * already keeps (`orders`, `order_items`, `order_refunds`). No customer details are accepted:
 * an unknown field is refused, so a name or an email can't arrive by accident.
 */

export const WEBSITE_ORDER_STATUSES = [
  "pending",
  "paid",
  "partially_shipped",
  "shipped",
  "cancelled",
] as const;
export type WebsiteOrderStatus = (typeof WEBSITE_ORDER_STATUSES)[number];

export const WEBSITE_PAYMENT_METHODS = [
  "stripe",
  "paypal",
  "card",
  "cash_on_delivery",
  "cash",
  "bank_transfer",
  "other",
] as const;
export type WebsitePaymentMethod = (typeof WEBSITE_PAYMENT_METHODS)[number];

export const WEBSITE_ORDER_LIMITS = {
  lines: 500,
  fees: 50,
  taxes: 20,
  payments: 20,
  refunds: 100,
  name: 300,
  sku: 100,
  label: 100,
  reference: 100,
  quantity: 1_000_000,
} as const;

/** A copy whose `updatedAt` is this far ahead of the server's clock is refused. */
export const WEBSITE_ORDER_CLOCK_SKEW_MS = 10 * 60_000;

/** How many of the currency's smallest units `total` may be off by, taken as rounding. */
export const WEBSITE_ORDER_ROUNDING_UNITS = 5;

export type WebsiteOrderLine = {
  id: string;
  sku?: string;
  name: string;
  quantity: number;
  quantityShipped?: number;
  subtotal: string;
  discount?: string;
  tax?: string;
};
export type WebsiteOrderFee = { id: string; name: string; amount: string; tax?: string };
export type WebsiteOrderTax = { name: string; rate: string; amount: string };
export type WebsiteOrderPayment = {
  method: WebsitePaymentMethod;
  amount: string;
  paidAt?: string;
  reference?: string;
};
export type WebsiteOrderRefund = {
  id: string;
  refundedAt: string;
  amount: string;
  lines?: { lineId: string; quantity: number; amount: string }[];
};

/**
 * An order as the site sent it, checked. Times are ISO in UTC; everything else is as sent
 * (amounts keep their own decimals), with optional fields left out when they weren't sent. This
 * is what's kept (`orders.website_order`) and what reading the order back returns.
 */
export type WebsiteOrder = {
  orderId: string;
  placedAt: string;
  updatedAt: string;
  status: WebsiteOrderStatus;
  currency: string;
  total: string;
  discount?: string;
  lines: WebsiteOrderLine[];
  shipping?: { amount: string; tax?: string };
  fees?: WebsiteOrderFee[];
  taxes?: WebsiteOrderTax[];
  payments?: WebsiteOrderPayment[];
  refunds?: WebsiteOrderRefund[];
  shipTo?: { country: string; region?: string };
};

export type WebsiteOrderWarning = {
  code: "missing_sku" | "currency_differs" | "total_rounded" | "refund_removed";
  field: string | null;
  message: string;
};

export type WebsiteOrderCheck =
  | { ok: true; order: WebsiteOrder; dryRun: boolean; warnings: WebsiteOrderWarning[] }
  /** 400: the shape is wrong (missing, unknown or mistyped fields). 422: the numbers disagree. */
  | { ok: false; status: 400 | 422; fields: Record<string, string> };

const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/i;
const AMOUNT = /^\d{1,15}(\.\d{1,4})?$/;
const RATE = /^\d{1,3}(\.\d{1,4})?$/;
/** 13 to 19 digits in a row, with or without spaces or dashes: a card number. */
const CARD_NUMBER = /(?:\d[ -]?){13,19}/;

const ID_MESSAGE =
  "Use 1 to 64 letters, digits, dots, dashes or underscores, starting with a letter or digit.";
const TIME_MESSAGE = "Use a time with an offset, like 2026-12-16T14:30:00Z.";

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** Collects problems by field path ("lines.0.subtotal"), keeping the first one for each. */
class Problems {
  readonly fields: Record<string, string> = {};
  add(path: string, message: string) {
    this.fields[path] ??= message;
  }
  get any() {
    return Object.keys(this.fields).length > 0;
  }
}

function only(raw: Raw, allowed: readonly string[], path: string, problems: Problems) {
  for (const key of Object.keys(raw)) {
    if (!allowed.includes(key)) {
      problems.add(
        path ? `${path}.${key}` : key,
        "Unknown field. Bookalyze doesn't take customer details.",
      );
    }
  }
}

function readId(raw: Raw, key: string, path: string, problems: Problems): string | undefined {
  const v = raw[key];
  const at = path ? `${path}.${key}` : key;
  if (v === undefined || v === null || v === "") return void problems.add(at, "Required.");
  if (typeof v !== "string" || !ID.test(v)) return void problems.add(at, ID_MESSAGE);
  return v;
}

function readText(
  raw: Raw,
  key: string,
  path: string,
  problems: Problems,
  opts: { required: boolean; max: number },
): string | undefined {
  const v = raw[key];
  const at = path ? `${path}.${key}` : key;
  if (v === undefined || v === null) {
    if (opts.required) problems.add(at, "Required.");
    return undefined;
  }
  if (typeof v !== "string") return void problems.add(at, "Send this as text.");
  const s = v.trim();
  if (!s) {
    if (opts.required) problems.add(at, "Required.");
    return undefined;
  }
  if (s.length > opts.max) return void problems.add(at, `Keep it to ${opts.max} characters.`);
  return s;
}

function readAmount(
  raw: Raw,
  key: string,
  path: string,
  problems: Problems,
  required: boolean,
): string | undefined {
  const v = raw[key];
  const at = path ? `${path}.${key}` : key;
  if (v === undefined || v === null) {
    if (required) problems.add(at, "Required.");
    return undefined;
  }
  if (typeof v === "number") {
    const example = Number.isFinite(v) ? Math.abs(v).toFixed(2) : "27.12";
    return void problems.add(at, `Send amounts as text, like "${example}".`);
  }
  if (typeof v !== "string") return void problems.add(at, 'Send amounts as text, like "27.12".');
  if (v.trim().startsWith("-")) {
    return void problems.add(at, "Amounts are never negative, refunds included.");
  }
  if (!AMOUNT.test(v)) {
    return void problems.add(
      at,
      "Use a plain decimal with a dot and up to 4 decimals, like 1250.00 (no commas or symbols).",
    );
  }
  return v;
}

function readTime(
  raw: Raw,
  key: string,
  path: string,
  problems: Problems,
  required: boolean,
): string | undefined {
  const v = raw[key];
  const at = path ? `${path}.${key}` : key;
  if (v === undefined || v === null) {
    if (required) problems.add(at, "Required.");
    return undefined;
  }
  if (typeof v !== "string" || !TIME.test(v)) return void problems.add(at, TIME_MESSAGE);
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return void problems.add(at, TIME_MESSAGE);
  return d.toISOString();
}

function readCount(
  raw: Raw,
  key: string,
  path: string,
  problems: Problems,
  opts: { required: boolean; min: number },
): number | undefined {
  const v = raw[key];
  const at = path ? `${path}.${key}` : key;
  if (v === undefined || v === null) {
    if (opts.required) problems.add(at, "Required.");
    return undefined;
  }
  if (
    typeof v !== "number" ||
    !Number.isInteger(v) ||
    v < opts.min ||
    v > WEBSITE_ORDER_LIMITS.quantity
  ) {
    return void problems.add(
      at,
      `Use a whole number from ${opts.min} to ${WEBSITE_ORDER_LIMITS.quantity}.`,
    );
  }
  return v;
}

function readList(
  raw: Raw,
  key: string,
  path: string,
  problems: Problems,
  opts: { required: boolean; max: number },
): Raw[] | undefined {
  const v = raw[key];
  const at = path ? `${path}.${key}` : key;
  if (v === undefined || v === null) {
    if (opts.required) problems.add(at, "Required.");
    return undefined;
  }
  if (!Array.isArray(v)) return void problems.add(at, "Send a list.");
  if (opts.required && !v.length) return void problems.add(at, "Send at least one.");
  if (v.length > opts.max) return void problems.add(at, `At most ${opts.max}.`);
  const out: Raw[] = [];
  v.forEach((item, i) => {
    if (isObject(item)) out.push(item);
    else problems.add(`${at}.${i}`, "Send an object.");
  });
  return out.length === v.length ? out : undefined;
}

const units = (s: string | undefined) => (s ? parseDecimal(s) : 0n);

/** An amount at the currency's own decimals ("27.12", "1500" for JPY), for messages. */
export function displayAmount(value: bigint, currency: string): string {
  const decimals = getCurrency(currency)?.minorUnits ?? 2;
  const s = formatDecimal(value);
  const [whole, fraction = ""] = s.split(".");
  const kept = fraction.slice(0, decimals);
  // Show more only when the amount has more (an exact 4-decimal amount isn't cut short).
  const extra = fraction.slice(decimals).replace(/0+$/, "");
  return extra ? s.replace(/0+$/, "") : decimals ? `${whole}.${kept}` : `${whole}`;
}

/** What the order's parts add up to: lines after discounts with tax, shipping and fees. */
export function websiteOrderParts(
  order: Pick<WebsiteOrder, "lines" | "discount" | "shipping" | "fees">,
) {
  let total = 0n;
  let tax = 0n;
  for (const l of order.lines) {
    total += units(l.subtotal) - units(l.discount) + units(l.tax);
    tax += units(l.tax);
  }
  total -= units(order.discount);
  total += units(order.shipping?.amount) + units(order.shipping?.tax);
  tax += units(order.shipping?.tax);
  for (const f of order.fees ?? []) {
    total += units(f.amount) + units(f.tax);
    tax += units(f.tax);
  }
  return { total, tax };
}

/**
 * Checks one order as the site sent it. `orderId` is the one in the address (PUT); a batch
 * entry carries its own. `now` is the server's clock: an order with no `updatedAt` gets it.
 * `channelCurrency` lets a different currency be named in a warning.
 */
export function checkWebsiteOrder(
  raw: unknown,
  opts: { orderId?: string; now: Date; channelCurrency?: string },
): WebsiteOrderCheck {
  const problems = new Problems();
  if (!isObject(raw)) return { ok: false, status: 400, fields: { input: "Send a JSON object." } };

  let orderId: string | undefined;
  if (opts.orderId !== undefined) {
    if (!ID.test(opts.orderId)) problems.add("orderId", ID_MESSAGE);
    else if (raw.orderId !== undefined && raw.orderId !== opts.orderId) {
      problems.add("orderId", `The address says ${opts.orderId}. Send the same number in both.`);
    } else orderId = opts.orderId;
  } else orderId = readId(raw, "orderId", "", problems);

  const placedAt = readTime(raw, "placedAt", "", problems, true);
  const sentUpdatedAt = readTime(raw, "updatedAt", "", problems, false);
  const status = raw.status;
  if (
    typeof status !== "string" ||
    !(WEBSITE_ORDER_STATUSES as readonly string[]).includes(status)
  ) {
    problems.add("status", "Use pending, paid, partially_shipped, shipped or cancelled.");
  }
  let currency: string | undefined;
  if (typeof raw.currency !== "string" || !/^[A-Z]{3}$/.test(raw.currency)) {
    problems.add("currency", "Use a 3-letter ISO 4217 code in capitals, like CAD.");
  } else if (!getCurrency(raw.currency)) {
    problems.add("currency", `${raw.currency} isn't a currency Bookalyze knows.`);
  } else currency = raw.currency;
  const total = readAmount(raw, "total", "", problems, true);
  const discount = readAmount(raw, "discount", "", problems, false);
  let dryRun = false;
  if (raw.dryRun !== undefined) {
    if (typeof raw.dryRun !== "boolean") problems.add("dryRun", "Use true or false.");
    else dryRun = raw.dryRun;
  }

  // Lines
  const lines: WebsiteOrderLine[] = [];
  const rawLines = readList(raw, "lines", "", problems, {
    required: true,
    max: WEBSITE_ORDER_LIMITS.lines,
  });
  const lineIds = new Set<string>();
  rawLines?.forEach((l, i) => {
    const at = `lines.${i}`;
    only(
      l,
      ["id", "sku", "name", "quantity", "quantityShipped", "subtotal", "discount", "tax"],
      at,
      problems,
    );
    const id = readId(l, "id", at, problems);
    if (id && lineIds.has(id)) problems.add(`${at}.id`, `Line ${id} is in the order twice.`);
    if (id) lineIds.add(id);
    const sku = readText(l, "sku", at, problems, {
      required: false,
      max: WEBSITE_ORDER_LIMITS.sku,
    });
    const name = readText(l, "name", at, problems, {
      required: true,
      max: WEBSITE_ORDER_LIMITS.name,
    });
    const quantity = readCount(l, "quantity", at, problems, { required: true, min: 1 });
    const shipped = readCount(l, "quantityShipped", at, problems, { required: false, min: 0 });
    if (
      status === "partially_shipped" &&
      shipped === undefined &&
      l.quantityShipped === undefined
    ) {
      problems.add(`${at}.quantityShipped`, "Required when status is partially_shipped.");
    }
    const subtotal = readAmount(l, "subtotal", at, problems, true);
    const lineDiscount = readAmount(l, "discount", at, problems, false);
    const tax = readAmount(l, "tax", at, problems, false);
    if (id && name && quantity !== undefined && subtotal !== undefined) {
      lines.push({
        id,
        ...(sku ? { sku } : {}),
        name,
        quantity,
        ...(status === "partially_shipped" && shipped !== undefined
          ? { quantityShipped: shipped }
          : {}),
        subtotal,
        ...(lineDiscount !== undefined ? { discount: lineDiscount } : {}),
        ...(tax !== undefined ? { tax } : {}),
      });
    }
  });

  // Shipping
  let shipping: WebsiteOrder["shipping"];
  if (raw.shipping !== undefined && raw.shipping !== null) {
    if (!isObject(raw.shipping)) problems.add("shipping", 'Send { "amount", "tax" }.');
    else {
      only(raw.shipping, ["amount", "tax"], "shipping", problems);
      const amount = readAmount(raw.shipping, "amount", "shipping", problems, true);
      const tax = readAmount(raw.shipping, "tax", "shipping", problems, false);
      if (amount !== undefined) shipping = { amount, ...(tax !== undefined ? { tax } : {}) };
    }
  }

  // Fees
  const fees: WebsiteOrderFee[] = [];
  const feeIds = new Set<string>();
  readList(raw, "fees", "", problems, { required: false, max: WEBSITE_ORDER_LIMITS.fees })?.forEach(
    (f, i) => {
      const at = `fees.${i}`;
      only(f, ["id", "name", "amount", "tax"], at, problems);
      const id = readId(f, "id", at, problems);
      if (id && feeIds.has(id)) problems.add(`${at}.id`, `Fee ${id} is in the order twice.`);
      if (id) feeIds.add(id);
      const name = readText(f, "name", at, problems, {
        required: true,
        max: WEBSITE_ORDER_LIMITS.label,
      });
      const amount = readAmount(f, "amount", at, problems, true);
      const tax = readAmount(f, "tax", at, problems, false);
      if (id && name && amount !== undefined) {
        fees.push({ id, name, amount, ...(tax !== undefined ? { tax } : {}) });
      }
    },
  );

  // Taxes
  const taxes: WebsiteOrderTax[] = [];
  readList(raw, "taxes", "", problems, {
    required: false,
    max: WEBSITE_ORDER_LIMITS.taxes,
  })?.forEach((t, i) => {
    const at = `taxes.${i}`;
    only(t, ["name", "rate", "amount"], at, problems);
    const name = readText(t, "name", at, problems, {
      required: true,
      max: WEBSITE_ORDER_LIMITS.label,
    });
    let rate: string | undefined;
    if (typeof t.rate !== "string" || !RATE.test(t.rate)) {
      problems.add(`${at}.rate`, 'Send the percentage as text: "13" for 13%.');
    } else rate = t.rate;
    const amount = readAmount(t, "amount", at, problems, true);
    if (name && rate && amount !== undefined) taxes.push({ name, rate, amount });
  });

  // Payments
  const payments: WebsiteOrderPayment[] = [];
  readList(raw, "payments", "", problems, {
    required: false,
    max: WEBSITE_ORDER_LIMITS.payments,
  })?.forEach((p, i) => {
    const at = `payments.${i}`;
    only(p, ["method", "amount", "paidAt", "reference"], at, problems);
    const method = p.method;
    if (
      typeof method !== "string" ||
      !(WEBSITE_PAYMENT_METHODS as readonly string[]).includes(method)
    ) {
      problems.add(`${at}.method`, `Use ${WEBSITE_PAYMENT_METHODS.join(", ")}.`);
    }
    const amount = readAmount(p, "amount", at, problems, true);
    const paidAt = readTime(p, "paidAt", at, problems, false);
    const reference = readText(p, "reference", at, problems, {
      required: false,
      max: WEBSITE_ORDER_LIMITS.reference,
    });
    if (reference && CARD_NUMBER.test(reference)) {
      problems.add(
        `${at}.reference`,
        "That looks like a card number. Send the payment processor's ID instead.",
      );
    } else if (typeof method === "string" && amount !== undefined) {
      payments.push({
        method: method as WebsitePaymentMethod,
        amount,
        ...(paidAt ? { paidAt } : {}),
        ...(reference ? { reference } : {}),
      });
    }
  });

  // Refunds
  const refunds: WebsiteOrderRefund[] = [];
  const refundIds = new Set<string>();
  readList(raw, "refunds", "", problems, {
    required: false,
    max: WEBSITE_ORDER_LIMITS.refunds,
  })?.forEach((r, i) => {
    const at = `refunds.${i}`;
    only(r, ["id", "refundedAt", "amount", "lines"], at, problems);
    const id = readId(r, "id", at, problems);
    if (id && refundIds.has(id)) problems.add(`${at}.id`, `Refund ${id} is in the order twice.`);
    if (id) refundIds.add(id);
    const refundedAt = readTime(r, "refundedAt", at, problems, true);
    const amount = readAmount(r, "amount", at, problems, true);
    const refundLines: NonNullable<WebsiteOrderRefund["lines"]> = [];
    readList(r, "lines", at, problems, {
      required: false,
      max: WEBSITE_ORDER_LIMITS.lines,
    })?.forEach((rl, j) => {
      const lat = `${at}.lines.${j}`;
      only(rl, ["lineId", "quantity", "amount"], lat, problems);
      const lineId = readId(rl, "lineId", lat, problems);
      const quantity = readCount(rl, "quantity", lat, problems, { required: true, min: 0 });
      const lineAmount = readAmount(rl, "amount", lat, problems, true);
      if (lineId && quantity !== undefined && lineAmount !== undefined) {
        refundLines.push({ lineId, quantity, amount: lineAmount });
      }
    });
    if (id && refundedAt && amount !== undefined) {
      refunds.push({
        id,
        refundedAt,
        amount,
        ...(Array.isArray(r.lines) ? { lines: refundLines } : {}),
      });
    }
  });

  // Ship to
  let shipTo: WebsiteOrder["shipTo"];
  if (raw.shipTo !== undefined && raw.shipTo !== null) {
    if (!isObject(raw.shipTo)) problems.add("shipTo", 'Send { "country", "region" }.');
    else {
      only(raw.shipTo, ["country", "region"], "shipTo", problems);
      const country = raw.shipTo.country;
      const region = raw.shipTo.region;
      let ok = true;
      if (typeof country !== "string" || !/^[A-Za-z]{2}$/.test(country)) {
        problems.add("shipTo.country", "Use the two-letter country code, like CA.");
        ok = false;
      }
      if (
        region !== undefined &&
        region !== null &&
        (typeof region !== "string" || !region.trim() || region.trim().length > 10)
      ) {
        problems.add("shipTo.region", "Use up to 10 characters, like ON.");
        ok = false;
      }
      if (ok && typeof country === "string") {
        shipTo = {
          country: country.toUpperCase(),
          ...(typeof region === "string" ? { region: region.trim().toUpperCase() } : {}),
        };
      }
    }
  }

  // Unknown fields last, so the message names a field the site meant to send first.
  only(
    raw,
    [
      "orderId",
      "placedAt",
      "updatedAt",
      "status",
      "currency",
      "total",
      "discount",
      "lines",
      "shipping",
      "fees",
      "taxes",
      "payments",
      "refunds",
      "shipTo",
      "dryRun",
    ],
    "",
    problems,
  );

  if (problems.any || !orderId || !placedAt || !currency || total === undefined) {
    return { ok: false, status: 400, fields: problems.fields };
  }

  const order: WebsiteOrder = {
    orderId,
    placedAt,
    updatedAt: sentUpdatedAt ?? opts.now.toISOString(),
    status: status as WebsiteOrderStatus,
    currency,
    total,
    ...(discount !== undefined ? { discount } : {}),
    lines,
    ...(shipping ? { shipping } : {}),
    ...(fees.length ? { fees } : {}),
    ...(taxes.length ? { taxes } : {}),
    ...(payments.length ? { payments } : {}),
    ...(refunds.length ? { refunds } : {}),
    ...(shipTo ? { shipTo } : {}),
  };

  // The numbers have to agree.
  const rules = new Problems();
  const ahead = opts.now.getTime() + WEBSITE_ORDER_CLOCK_SKEW_MS;
  if (sentUpdatedAt && new Date(sentUpdatedAt).getTime() > ahead) {
    rules.add(
      "updatedAt",
      "This is more than 10 minutes ahead of Bookalyze's clock. Check the server's time.",
    );
  }
  if (new Date(placedAt).getTime() > ahead) {
    rules.add(
      "placedAt",
      "This is more than 10 minutes ahead of Bookalyze's clock. Check the server's time.",
    );
  }
  if (sentUpdatedAt && sentUpdatedAt < placedAt) {
    rules.add("updatedAt", "An order can't change before it's placed.");
  }
  let afterLineDiscounts = 0n;
  lines.forEach((l, i) => {
    const sub = units(l.subtotal);
    if (units(l.discount) > sub) {
      rules.add(`lines.${i}.discount`, "The discount is more than the line's subtotal.");
    }
    afterLineDiscounts += sub - units(l.discount);
    if (l.quantityShipped !== undefined && l.quantityShipped > l.quantity) {
      rules.add(`lines.${i}.quantityShipped`, `More than the ${l.quantity} ordered.`);
    }
  });
  if (units(discount) > afterLineDiscounts) {
    rules.add("discount", "The order's discount is more than its lines are worth.");
  }
  if (order.status === "partially_shipped" && lines.every((l) => !l.quantityShipped)) {
    rules.add("status", "Nothing has shipped yet: use paid.");
  }
  if (
    order.status === "partially_shipped" &&
    lines.every((l) => l.quantityShipped === l.quantity)
  ) {
    rules.add("status", "Every unit has shipped: use shipped.");
  }

  const parts = websiteOrderParts(order);
  const given = units(total);
  const decimals = getCurrency(currency)?.minorUnits ?? 2;
  const tolerance = BigInt(WEBSITE_ORDER_ROUNDING_UNITS) * 10n ** BigInt(Math.max(0, 4 - decimals));
  const off = parts.total - given;
  const warnings: WebsiteOrderWarning[] = [];
  if ((off < 0n ? -off : off) > tolerance) {
    rules.add(
      "total",
      `The parts add up to ${displayAmount(parts.total, currency)}, not ${total}. subtotal is for the whole line (price × quantity).`,
    );
  } else if (off !== 0n) {
    warnings.push({
      code: "total_rounded",
      field: "total",
      message: `The parts add up to ${displayAmount(parts.total, currency)}. ${total} was kept, as rounding.`,
    });
  }
  if (taxes.length) {
    const sum = taxes.reduce((n, t) => n + units(t.amount), 0n);
    if (sum !== parts.tax) {
      rules.add(
        "taxes",
        `The rates add up to ${displayAmount(sum, currency)}, but the lines, shipping and fees have ${displayAmount(parts.tax, currency)} of tax.`,
      );
    }
  }

  const byLine = new Map(lines.map((l) => [l.id, l]));
  const refundedUnits = new Map<string, number>();
  let refunded = 0n;
  refunds.forEach((r, i) => {
    refunded += units(r.amount);
    let lineSum = 0n;
    r.lines?.forEach((rl, j) => {
      const line = byLine.get(rl.lineId);
      if (!line) {
        rules.add(`refunds.${i}.lines.${j}.lineId`, `The order has no line ${rl.lineId}.`);
        return;
      }
      lineSum += units(rl.amount);
      refundedUnits.set(rl.lineId, (refundedUnits.get(rl.lineId) ?? 0) + rl.quantity);
    });
    if (lineSum > units(r.amount)) {
      rules.add(`refunds.${i}.lines`, "The refunded lines add up to more than the refund.");
    }
    if (r.refundedAt < placedAt) {
      rules.add(`refunds.${i}.refundedAt`, "A refund can't be before the order was placed.");
    }
  });
  for (const [lineId, n] of refundedUnits) {
    const line = byLine.get(lineId);
    if (line && n > line.quantity) {
      rules.add(
        "refunds",
        `Line ${lineId} has ${n} units refunded, but only ${line.quantity} were ordered.`,
      );
    }
  }
  if (refunded > given) {
    rules.add(
      "refunds",
      `The refunds add up to ${displayAmount(refunded, currency)}, more than the order's total of ${total}.`,
    );
  }

  if (rules.any) return { ok: false, status: 422, fields: rules.fields };

  lines.forEach((l, i) => {
    if (!l.sku) {
      warnings.push({
        code: "missing_sku",
        field: `lines.${i}.sku`,
        message: `Line ${i + 1} has no SKU, so it can't count toward stock or cost of goods sold.`,
      });
    }
  });
  if (opts.channelCurrency && opts.channelCurrency !== currency) {
    warnings.push({
      code: "currency_differs",
      field: "currency",
      message: `This order is in ${currency} and the channel is in ${opts.channelCurrency}. It's kept in ${currency}.`,
    });
  }
  return { ok: true, order, dryRun, warnings };
}

/** The Orders screen's words for a website order's status. */
export function websiteOrderStatusCode(status: WebsiteOrderStatus): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "paid":
      return "Unshipped";
    case "partially_shipped":
      return "PartiallyShipped";
    case "shipped":
      return "Shipped";
    case "cancelled":
      return "Canceled";
  }
}

/**
 * The order's discount spread over its lines by what each line is worth after its own discount,
 * exactly: the remainder from rounding goes on the last line that has a value.
 */
export function spreadOrderDiscount(order: Pick<WebsiteOrder, "lines" | "discount">): bigint[] {
  const discount = units(order.discount);
  const worth = order.lines.map((l) => units(l.subtotal) - units(l.discount));
  const sum = worth.reduce((n, w) => n + w, 0n);
  if (!discount || !sum) return worth.map(() => 0n);
  const shares = worth.map((w) => (discount * w) / sum);
  const last = worth.reduce((at, w, i) => (w > 0n ? i : at), -1);
  if (last >= 0) {
    const given = shares.reduce((n, s) => n + s, 0n);
    shares[last] = (shares[last] ?? 0n) + discount - given;
  }
  return shares;
}

const amount = (n: bigint) => formatDecimal(n);
const orNull = (s: string | undefined) => (s === undefined ? null : amount(units(s)));

/**
 * The order in the shapes every channel keeps. Lines keep their own ids ("line:<id>"); fees are
 * lines with no units ("fee:<id>"), and shipping goes on the first line, as WooCommerce's do.
 * Refunds give one row a refunded line, plus one for whatever else they gave back.
 */
export function websiteOrderRows(order: WebsiteOrder): {
  order: AmazonOrder;
  items: AmazonOrderItem[];
  refunds: AmazonRefund[];
} {
  const status = websiteOrderStatusCode(order.status);
  const shares = spreadOrderDiscount(order);
  const shipped = (l: WebsiteOrderLine) =>
    order.status === "shipped"
      ? l.quantity
      : order.status === "partially_shipped"
        ? (l.quantityShipped ?? 0)
        : 0;
  const items: AmazonOrderItem[] = order.lines.map((l, i) => {
    const off = units(l.discount) + (shares[i] ?? 0n);
    return {
      itemId: `line:${l.id}`,
      asin: "",
      sku: l.sku ?? null,
      title: l.name,
      quantityOrdered: l.quantity,
      quantityShipped: shipped(l),
      itemPrice: amount(units(l.subtotal)),
      itemTax: orNull(l.tax),
      shippingPrice: null,
      shippingTax: null,
      promotionDiscount: off ? amount(off) : null,
    };
  });
  const first = items[0];
  if (first && order.shipping) {
    first.shippingPrice = amount(units(order.shipping.amount));
    first.shippingTax = orNull(order.shipping.tax);
  }
  for (const f of order.fees ?? []) {
    items.push({
      itemId: `fee:${f.id}`,
      asin: "",
      sku: null,
      title: f.name,
      quantityOrdered: 0,
      quantityShipped: 0,
      itemPrice: amount(units(f.amount)),
      itemTax: orNull(f.tax),
      shippingPrice: null,
      shippingTax: null,
      promotionDiscount: null,
    });
  }
  const ordered = order.lines.reduce((n, l) => n + l.quantity, 0);
  const sent = order.lines.reduce((n, l) => n + shipped(l), 0);
  const bySku = new Map(order.lines.map((l) => [l.id, l.sku ?? null]));
  const refunds: AmazonRefund[] = (order.refunds ?? []).flatMap((r) => {
    const rows: AmazonRefund[] = (r.lines ?? []).map((rl) => ({
      orderId: order.orderId,
      adjustmentId: `${r.id}:${rl.lineId}`,
      postedAt: r.refundedAt,
      sku: bySku.get(rl.lineId) ?? null,
      quantity: rl.quantity,
      amount: amount(units(rl.amount)),
      currency: order.currency,
    }));
    const rest = units(r.amount) - (r.lines ?? []).reduce((n, rl) => n + units(rl.amount), 0n);
    if (rest > 0n || !rows.length) {
      rows.push({
        orderId: order.orderId,
        adjustmentId: r.id,
        postedAt: r.refundedAt,
        sku: null,
        quantity: 0,
        amount: amount(rest),
        currency: order.currency,
      });
    }
    return rows;
  });
  return {
    order: {
      orderId: order.orderId,
      marketplaceId: "",
      purchasedAt: order.placedAt,
      lastUpdatedAt: order.updatedAt,
      status,
      fulfillment: "merchant",
      currency: order.currency,
      total: amount(units(order.total)),
      itemsShipped: sent,
      itemsUnshipped: order.status === "cancelled" ? 0 : ordered - sent,
      shipCountry: order.shipTo?.country ?? null,
      shipRegion: order.shipTo?.region ?? null,
      isBusiness: false,
      isPrime: false,
      isReplacement: false,
      earliestDelivery: null,
      latestDelivery: null,
    },
    items,
    refunds,
  };
}

/** Whether two checked copies of an order say exactly the same thing. */
export function sameWebsiteOrder(a: WebsiteOrder, b: WebsiteOrder): boolean {
  return stable(a) === stable(b);
}

/** JSON with keys sorted, so the same order is the same text however it was stored. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Raw)
      .filter(([, v]) => v !== undefined)
      .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Refunds an earlier copy had that this one doesn't (they're removed when it's saved). */
export function removedRefunds(before: WebsiteOrder | null, after: WebsiteOrder): string[] {
  const kept = new Set((after.refunds ?? []).map((r) => r.id));
  return (before?.refunds ?? []).map((r) => r.id).filter((id) => !kept.has(id));
}

const ORDER_KEYS = [
  "orderId",
  "placedAt",
  "updatedAt",
  "status",
  "currency",
  "total",
  "discount",
  "lines",
  "shipping",
  "fees",
  "taxes",
  "payments",
  "refunds",
  "shipTo",
] as const;
const PART_KEYS = [
  "id",
  "lineId",
  "method",
  "sku",
  "name",
  "rate",
  "quantity",
  "quantityShipped",
  "subtotal",
  "refundedAt",
  "amount",
  "paidAt",
  "reference",
  "discount",
  "tax",
  "lines",
  "country",
  "region",
];

function ordered(value: unknown, keys: readonly string[]): unknown {
  if (Array.isArray(value)) return value.map((v) => ordered(v, PART_KEYS));
  if (!value || typeof value !== "object") return value;
  const raw = value as Raw;
  const known = keys.filter((k) => k in raw);
  const rest = Object.keys(raw).filter((k) => !keys.includes(k));
  return Object.fromEntries([...known, ...rest].map((k) => [k, ordered(raw[k], PART_KEYS)]));
}

/**
 * The order with its fields in the documented order. A copy read back from the database
 * (`jsonb` sorts keys its own way) reads like the one the site sent.
 */
export function websiteOrderOut(order: WebsiteOrder): WebsiteOrder {
  return ordered(order, ORDER_KEYS) as WebsiteOrder;
}

import { readCsvTable } from "../import/csv";
import { zonedInstant } from "./reviews";
import {
  WEBSITE_ORDER_LIMITS,
  WEBSITE_ORDER_STATUSES,
  WEBSITE_PAYMENT_METHODS,
} from "./website-orders";

/**
 * An orders file: a spreadsheet a site's owner uploads on the channel's page when no developer can
 * connect the Orders API. One row per order line, with the API's field names as column headers.
 * Each order is turned into the API's JSON here and then checked by `checkWebsiteOrder`, so the
 * file and the API accept exactly the same orders.
 *
 * The order's own columns go on its first row; later rows of the same order may repeat them or
 * leave them empty. A spreadsheet's dates ("2026-12-01", "2026-12-01 14:30") are read in the
 * company's time zone; a time with an offset is kept as it is.
 */

export type OrdersFileColumn = {
  name: string;
  /** Required on every order (or every line, for line columns). */
  required: boolean;
  /** Per line (a row) or per order (its first row). */
  per: "order" | "line";
  description: string;
  example: string;
};

/** The columns, in the template's order. */
export const ORDERS_FILE_COLUMNS: readonly OrdersFileColumn[] = [
  {
    name: "orderId",
    required: true,
    per: "order",
    description: "Your order number. Every row of the order has it.",
    example: "1042",
  },
  {
    name: "placedAt",
    required: true,
    per: "order",
    description: "When it was placed: 2026-12-01, or 2026-12-01 14:30 (your company's time zone).",
    example: "2026-12-01 14:30",
  },
  {
    name: "status",
    required: true,
    per: "order",
    description: "pending, paid, partially shipped, shipped or cancelled.",
    example: "shipped",
  },
  {
    name: "currency",
    required: false,
    per: "order",
    description: "Three letters, like CAD. Empty: the channel's currency.",
    example: "CAD",
  },
  {
    name: "total",
    required: true,
    per: "order",
    description: "What the customer was charged, with tax, shipping and fees, before refunds.",
    example: "84.75",
  },
  {
    name: "discount",
    required: false,
    per: "order",
    description: "A discount on the whole order, such as a coupon.",
    example: "",
  },
  {
    name: "shipping",
    required: false,
    per: "order",
    description: "Shipping charged, before tax.",
    example: "9.00",
  },
  {
    name: "shippingTax",
    required: false,
    per: "order",
    description: "Tax on shipping.",
    example: "1.17",
  },
  {
    name: "fee",
    required: false,
    per: "order",
    description: "Any other charge, such as a cash on delivery fee, before tax.",
    example: "",
  },
  { name: "feeTax", required: false, per: "order", description: "Tax on the fee.", example: "" },
  {
    name: "paymentMethod",
    required: false,
    per: "order",
    description: "stripe, paypal, card, cash on delivery, cash, bank transfer or other.",
    example: "stripe",
  },
  {
    name: "paidAt",
    required: false,
    per: "order",
    description: "When it was paid.",
    example: "2026-12-01 14:31",
  },
  {
    name: "paymentReference",
    required: false,
    per: "order",
    description: "The processor's ID, such as Stripe's pi_…. Never a card number.",
    example: "",
  },
  {
    name: "refunded",
    required: false,
    per: "order",
    description: "Everything refunded so far, with tax.",
    example: "",
  },
  {
    name: "refundedAt",
    required: false,
    per: "order",
    description: "When the money went back. Needed with refunded.",
    example: "",
  },
  {
    name: "shipToCountry",
    required: false,
    per: "order",
    description: "Two letters, like CA.",
    example: "CA",
  },
  {
    name: "shipToRegion",
    required: false,
    per: "order",
    description: "Province or state, like ON.",
    example: "ON",
  },
  {
    name: "lineId",
    required: false,
    per: "line",
    description: "The line's ID within the order. Empty: its place in the order (1, 2, 3…).",
    example: "1",
  },
  {
    name: "sku",
    required: false,
    per: "line",
    description: "Links the line to a product, for stock and cost of goods sold.",
    example: "MUG-BLUE",
  },
  {
    name: "name",
    required: true,
    per: "line",
    description: "The product's name.",
    example: "Blue mug",
  },
  { name: "quantity", required: true, per: "line", description: "Units ordered.", example: "2" },
  {
    name: "quantityShipped",
    required: false,
    per: "line",
    description: "Units sent so far. Only for partially shipped.",
    example: "",
  },
  {
    name: "subtotal",
    required: true,
    per: "line",
    description: "Price × quantity for the whole line, before tax and discounts.",
    example: "46.00",
  },
  {
    name: "lineDiscount",
    required: false,
    per: "line",
    description: "Taken off this line only.",
    example: "",
  },
  {
    name: "lineTax",
    required: false,
    per: "line",
    description: "Tax on the whole line, after discounts.",
    example: "5.98",
  },
];

/** At most this many data rows, and orders, in one file. */
export const ORDERS_FILE_LIMITS = { rows: 5_000, orders: 1_000, bytes: 4 * 1024 * 1024 } as const;

/** The template: the headers and one example order of two lines. */
export function ordersFileTemplate(): string {
  const header = ORDERS_FILE_COLUMNS.map((c) => c.name);
  const first = ORDERS_FILE_COLUMNS.map((c) => c.example);
  const second = ORDERS_FILE_COLUMNS.map((c) => {
    if (c.name === "orderId") return "1042";
    if (c.per === "order") return "";
    return (
      {
        lineId: "2",
        sku: "TEE-M",
        name: "T-shirt, medium",
        quantity: "1",
        subtotal: "20.00",
        lineTax: "2.60",
      }[c.name] ?? ""
    );
  });
  const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
  return `${[header, first, second].map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}

export type OrdersFileOrder = {
  orderId: string;
  /** The file's line numbers of the order's rows (counting the header as 1). */
  rows: number[];
  /** The order as the API takes it, for `checkWebsiteOrder`. */
  order: Record<string, unknown>;
  /** `lines.0` → the file's line number of that row, to point problems at a row. */
  lineRows: number[];
};

export type OrdersFileRead =
  | { ok: true; orders: OrdersFileOrder[]; ignoredColumns: string[] }
  | { ok: false; message: string };

/** "Order ID", "order_id" and "orderid" are the same column. */
const key = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, "");
const COLUMN_BY_KEY = new Map(ORDERS_FILE_COLUMNS.map((c) => [key(c.name), c.name]));
const ORDER_COLUMNS = ORDERS_FILE_COLUMNS.filter((c) => c.per === "order").map((c) => c.name);

/** "1,234.50", "$12.00", " 12 " → "1234.50", "12.00", "12". Anything else is left for the check. */
export function fileAmount(value: string): string {
  const v = value
    .trim()
    .replace(/^[^\d.-]{1,4}(?=[\d.])/, "")
    .trim();
  return /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(v) ? v.replaceAll(",", "") : v;
}

/** "Partially shipped" → "partially_shipped". */
function word(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

const DATE = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;
const WITH_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/i;

/**
 * A spreadsheet's date or time as the API's time: with an offset, as it is; without one, in the
 * company's time zone ("2026-12-01" is its midnight). Anything else is left for the check.
 */
export function fileTime(value: string, timeZone: string): string {
  const v = value.trim();
  if (WITH_OFFSET.test(v)) return v.replace(" ", "T");
  const m = DATE.exec(v);
  if (!m) return v;
  const [, day = "", hour = "0", minute = "0", second = "0"] = m;
  const at =
    zonedInstant(day, Number(hour), timeZone).getTime() +
    (Number(minute) * 60 + Number(second)) * 1000;
  return new Date(at).toISOString().replace(".000Z", "Z");
}

/**
 * Reads an orders file into orders the API would take. Refuses a file that isn't one (no
 * orderId column, too many rows) or whose rows of one order disagree; each order's own problems
 * come later, from `checkWebsiteOrder`.
 */
export function readOrdersFile(
  text: string,
  opts: { timeZone: string; channelCurrency: string },
): OrdersFileRead {
  const table = readCsvTable(text);
  const columns = table.headers.map((h) => COLUMN_BY_KEY.get(key(h)) ?? null);
  const ignoredColumns = table.headers.filter((h, i) => h && !columns[i]);
  const missing = ORDERS_FILE_COLUMNS.filter((c) => c.required && !columns.includes(c.name));
  if (missing.length) {
    return {
      ok: false,
      message: `This file has no ${missing.map((c) => c.name).join(", ")} column${missing.length > 1 ? "s" : ""}. Start from the template, which has every column.`,
    };
  }
  if (!table.rows.length) return { ok: false, message: "This file has no orders in it." };
  if (table.rows.length > ORDERS_FILE_LIMITS.rows) {
    return {
      ok: false,
      message: `This file has ${table.rows.length.toLocaleString("en")} rows. Upload at most ${ORDERS_FILE_LIMITS.rows.toLocaleString("en")} at a time.`,
    };
  }

  type Group = { rows: number[]; cells: Record<string, string>[] };
  const groups = new Map<string, Group>();
  for (const [i, row] of table.rows.entries()) {
    const cells: Record<string, string> = {};
    columns.forEach((name, c) => {
      if (name && row[c]) cells[name] = row[c] ?? "";
    });
    const line = table.lineNumbers[i] ?? i + 2;
    const orderId = cells.orderId;
    if (!orderId)
      return {
        ok: false,
        message: `Row ${line} has no orderId. Every row needs its order's number.`,
      };
    const group = groups.get(orderId) ?? { rows: [], cells: [] };
    group.rows.push(line);
    group.cells.push(cells);
    groups.set(orderId, group);
  }
  if (groups.size > ORDERS_FILE_LIMITS.orders) {
    return {
      ok: false,
      message: `This file has ${groups.size.toLocaleString("en")} orders. Upload at most ${ORDERS_FILE_LIMITS.orders.toLocaleString("en")} at a time.`,
    };
  }

  const orders: OrdersFileOrder[] = [];
  for (const [orderId, group] of groups) {
    // The order's own columns: from its first row that has each, and the same on every row.
    const own: Record<string, string> = {};
    for (const name of ORDER_COLUMNS) {
      for (const [r, cells] of group.cells.entries()) {
        const value = cells[name];
        if (value === undefined) continue;
        if (own[name] === undefined) own[name] = value;
        else if (own[name] !== value) {
          return {
            ok: false,
            message: `Order ${orderId} has ${name} ${own[name]} on row ${group.rows[0]} and ${value} on row ${group.rows[r]}. Give each order one ${name}, or leave it empty after the first row.`,
          };
        }
      }
    }
    if (group.cells.length > WEBSITE_ORDER_LIMITS.lines) {
      return {
        ok: false,
        message: `Order ${orderId} has ${group.cells.length} lines; at most ${WEBSITE_ORDER_LIMITS.lines}.`,
      };
    }
    orders.push({
      orderId,
      rows: group.rows,
      lineRows: group.rows,
      order: buildOrder(orderId, own, group.cells, opts),
    });
  }
  return { ok: true, orders, ignoredColumns };
}

function buildOrder(
  orderId: string,
  own: Record<string, string>,
  rows: Record<string, string>[],
  opts: { timeZone: string; channelCurrency: string },
): Record<string, unknown> {
  const time = (v: string) => fileTime(v, opts.timeZone);
  const amount = (v: string | undefined) => (v === undefined ? undefined : fileAmount(v));
  const integer = (v: string | undefined) => {
    if (v === undefined) return undefined;
    const t = v.trim().replace(/\.0+$/, "");
    return /^-?\d+$/.test(t) ? Number(t) : t;
  };
  const status = own.status ? word(own.status) : undefined;
  const order: Record<string, unknown> = {
    orderId,
    placedAt: own.placedAt !== undefined ? time(own.placedAt) : undefined,
    status:
      status && (WEBSITE_ORDER_STATUSES as readonly string[]).includes(status)
        ? status
        : own.status,
    currency: (own.currency ?? opts.channelCurrency).trim().toUpperCase(),
    total: amount(own.total),
    lines: rows.map((r, i) => {
      const line: Record<string, unknown> = {
        id: r.lineId?.trim() || String(i + 1),
        name: r.name,
        quantity: integer(r.quantity),
        subtotal: amount(r.subtotal),
      };
      if (r.sku) line.sku = r.sku.trim();
      if (r.quantityShipped !== undefined) line.quantityShipped = integer(r.quantityShipped);
      if (r.lineDiscount !== undefined) line.discount = amount(r.lineDiscount);
      if (r.lineTax !== undefined) line.tax = amount(r.lineTax);
      return line;
    }),
  };
  if (own.discount !== undefined) order.discount = amount(own.discount);
  if (own.shipping !== undefined || own.shippingTax !== undefined) {
    order.shipping = {
      amount: amount(own.shipping ?? "0"),
      ...(own.shippingTax !== undefined ? { tax: amount(own.shippingTax) } : {}),
    };
  }
  if (own.fee !== undefined) {
    order.fees = [
      {
        id: "fee",
        name: "Fee",
        amount: amount(own.fee),
        ...(own.feeTax !== undefined ? { tax: amount(own.feeTax) } : {}),
      },
    ];
  }
  if (own.paymentMethod !== undefined) {
    const method = word(own.paymentMethod);
    order.payments = [
      {
        method: (WEBSITE_PAYMENT_METHODS as readonly string[]).includes(method)
          ? method
          : own.paymentMethod,
        amount: amount(own.total),
        ...(own.paidAt !== undefined ? { paidAt: time(own.paidAt) } : {}),
        ...(own.paymentReference !== undefined ? { reference: own.paymentReference.trim() } : {}),
      },
    ];
  }
  if (own.refunded !== undefined || own.refundedAt !== undefined) {
    order.refunds = [
      {
        id: "refund",
        amount: amount(own.refunded),
        refundedAt: own.refundedAt !== undefined ? time(own.refundedAt) : undefined,
      },
    ];
  }
  if (own.shipToCountry !== undefined) {
    order.shipTo = {
      country: own.shipToCountry.trim().toUpperCase(),
      ...(own.shipToRegion !== undefined ? { region: own.shipToRegion.trim() } : {}),
    };
  }
  return order;
}

/**
 * Where an API field's problem is in the file: `lines.1.subtotal` → the row of line 2 and the
 * column `subtotal`; order fields → the order's first row and the column that fills it.
 */
export function fileProblem(
  field: string,
  order: Pick<OrdersFileOrder, "rows" | "lineRows">,
): { row: number; column: string | null } {
  const parts = field.split(".");
  if (parts[0] === "lines" && parts[1] !== undefined) {
    const row = order.lineRows[Number(parts[1])] ?? order.rows[0] ?? 0;
    const map: Record<string, string> = { id: "lineId", discount: "lineDiscount", tax: "lineTax" };
    const column = parts[2] ? (map[parts[2]] ?? parts[2]) : null;
    return { row, column };
  }
  const columnOf: Record<string, string> = {
    "shipping.amount": "shipping",
    "shipping.tax": "shippingTax",
    "fees.0.amount": "fee",
    "fees.0.tax": "feeTax",
    "payments.0.method": "paymentMethod",
    "payments.0.paidAt": "paidAt",
    "payments.0.reference": "paymentReference",
    "refunds.0.amount": "refunded",
    "refunds.0.refundedAt": "refundedAt",
    refunds: "refunded",
    "shipTo.country": "shipToCountry",
    "shipTo.region": "shipToRegion",
  };
  return {
    row: order.rows[0] ?? 0,
    column: columnOf[field] ?? (ORDER_COLUMNS.includes(field) ? field : null),
  };
}

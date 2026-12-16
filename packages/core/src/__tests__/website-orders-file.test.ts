import { describe, expect, it } from "vitest";
import { checkWebsiteOrder } from "../commerce/website-orders";
import {
  fileAmount,
  fileProblem,
  fileTime,
  ORDERS_FILE_COLUMNS,
  ordersFileTemplate,
  readOrdersFile,
} from "../commerce/website-orders-file";

const opts = { timeZone: "America/Toronto", channelCurrency: "CAD" };
const now = new Date("2026-12-17T12:00:00Z");

function read(text: string) {
  const file = readOrdersFile(text, opts);
  if (!file.ok) throw new Error(file.message);
  return file;
}

describe("orders file", () => {
  it("reads the template into an order the API accepts", () => {
    const file = read(ordersFileTemplate());
    expect(file.orders).toHaveLength(1);
    const [only] = file.orders;
    expect(only?.rows).toEqual([2, 3]);
    const check = checkWebsiteOrder(only?.order, { now, channelCurrency: "CAD" });
    if (!check.ok) throw new Error(JSON.stringify(check.fields));
    expect(check.order).toMatchObject({
      orderId: "1042",
      placedAt: "2026-12-01T19:30:00.000Z",
      status: "shipped",
      currency: "CAD",
      total: "84.75",
      shipping: { amount: "9.00", tax: "1.17" },
      payments: [{ method: "stripe", amount: "84.75", paidAt: "2026-12-01T19:31:00.000Z" }],
      shipTo: { country: "CA", region: "ON" },
    });
    expect(check.order.lines.map((l) => [l.id, l.sku, l.quantity, l.subtotal, l.tax])).toEqual([
      ["1", "MUG-BLUE", 2, "46.00", "5.98"],
      ["2", "TEE-M", 1, "20.00", "2.60"],
    ]);
    expect(check.warnings).toEqual([]);
  });

  it("documents every column in the template, in order", () => {
    const header = ordersFileTemplate().split("\r\n")[0];
    expect(header).toBe(ORDERS_FILE_COLUMNS.map((c) => c.name).join(","));
  });

  it("takes headers the way spreadsheets write them, and ignores other columns", () => {
    const file = read(
      [
        "Order ID;Placed at;Status;Total;Name;Quantity;Subtotal;Customer email",
        "A-1;2026-12-02;Partially Shipped;10.00;Mug;2;10.00;someone@example.test",
      ].join("\n"),
    );
    expect(file.ignoredColumns).toEqual(["Customer email"]);
    expect(file.orders[0]?.order).toMatchObject({
      orderId: "A-1",
      placedAt: "2026-12-02T05:00:00Z",
      status: "partially_shipped",
      currency: "CAD",
      lines: [{ id: "1", name: "Mug", quantity: 2, subtotal: "10.00" }],
    });
    // No customer details reach the order.
    expect(JSON.stringify(file.orders[0]?.order)).not.toContain("example.test");
  });

  it("groups an order's rows wherever they are, and refuses rows that disagree", () => {
    const head = "orderId,placedAt,status,total,name,quantity,subtotal";
    const file = read(
      [head, "1,2026-12-01,paid,5,A,1,5", "2,2026-12-01,paid,3,B,1,3", "1,,,,C,1,0"].join("\n"),
    );
    expect(file.orders.map((o) => [o.orderId, o.rows])).toEqual([
      ["1", [2, 4]],
      ["2", [3]],
    ]);
    const clash = readOrdersFile(
      [head, "1,2026-12-01,paid,5,A,1,5", "1,2026-12-01,shipped,5,B,1,0"].join("\n"),
      opts,
    );
    expect(clash).toMatchObject({ ok: false });
    expect(!clash.ok && clash.message).toContain("status paid on row 2 and shipped on row 3");
  });

  it("refuses a file without the required columns, or without an order number on a row", () => {
    const noTotal = readOrdersFile(
      "orderId,placedAt,status,name,quantity,subtotal\n1,2026-12-01,paid,A,1,5",
      opts,
    );
    expect(!noTotal.ok && noTotal.message).toContain("no total column");
    const blank = readOrdersFile(
      "orderId,placedAt,status,total,name,quantity,subtotal\n,2026-12-01,paid,5,A,1,5",
      opts,
    );
    expect(!blank.ok && blank.message).toContain("Row 2 has no orderId");
  });

  it("turns one refund, fee and payment into the API's lists", () => {
    const file = read(
      [
        "orderId,placedAt,status,total,fee,paymentMethod,refunded,refundedAt,name,quantity,subtotal",
        '7,2026-12-01 09:05,shipped,"1,012.00",12.00,Cash on delivery,100,2026-12-03,Desk,1,"1,000.00"',
      ].join("\n"),
    );
    const check = checkWebsiteOrder(file.orders[0]?.order, { now });
    if (!check.ok) throw new Error(JSON.stringify(check.fields));
    expect(check.order.fees).toEqual([{ id: "fee", name: "Fee", amount: "12.00" }]);
    expect(check.order.payments).toEqual([{ method: "cash_on_delivery", amount: "1012.00" }]);
    expect(check.order.refunds).toEqual([
      { id: "refund", amount: "100", refundedAt: "2026-12-03T05:00:00.000Z" },
    ]);
  });

  it("points the API's problems at the file's rows and columns", () => {
    const file = read(
      [
        "orderId,placedAt,status,total,name,quantity,subtotal,lineDiscount",
        "9,2026-12-01,paid,30,A,1,10,",
        "9,,,,B,1,10,15",
      ].join("\n"),
    );
    const order = file.orders[0];
    if (!order) throw new Error("no order");
    const check = checkWebsiteOrder(order.order, { now });
    expect(check.ok).toBe(false);
    const fields = check.ok ? {} : check.fields;
    expect(Object.keys(fields)).toContain("lines.1.discount");
    expect(fileProblem("lines.1.discount", order)).toEqual({ row: 3, column: "lineDiscount" });
    expect(fileProblem("total", order)).toEqual({ row: 2, column: "total" });
    expect(fileProblem("refunds.0.refundedAt", order)).toEqual({ row: 2, column: "refundedAt" });
  });

  it("reads spreadsheet times in the company's time zone, and amounts with separators", () => {
    expect(fileTime("2026-07-01", "America/Toronto")).toBe("2026-07-01T04:00:00Z");
    expect(fileTime("2026-12-01 14:30", "America/Toronto")).toBe("2026-12-01T19:30:00Z");
    expect(fileTime("2026-12-01T14:30:05", "Asia/Dubai")).toBe("2026-12-01T10:30:05Z");
    expect(fileTime("2026-12-01T14:30:00+02:00", "America/Toronto")).toBe(
      "2026-12-01T14:30:00+02:00",
    );
    expect(fileTime("01/12/2026", "America/Toronto")).toBe("01/12/2026");
    expect(fileAmount("$1,234.50")).toBe("1234.50");
    expect(fileAmount(" 12 ")).toBe("12");
    expect(fileAmount("12,5")).toBe("12,5");
  });
});

import { describe, expect, it } from "vitest";
import {
  crc32,
  documentEarlyPayAmount,
  documentListCsv,
  storedZip,
  uniqueFileNames,
} from "../invoicing";

describe("document list CSV", () => {
  it("writes one row per document with what's owed", () => {
    const csv = documentListCsv([
      {
        kind: "invoice",
        numberText: "INV-0001",
        status: "partly_paid",
        contactName: "Atlas, Inc.",
        currency: "AED",
        issueDate: "2026-11-01",
        dueDate: "2026-12-01",
        expiryDate: null,
        total: "1050.0000",
        amountPaid: "50.0000",
      },
      {
        kind: "quote",
        numberText: null,
        status: "draft",
        contactName: "=cmd",
        currency: "JPY",
        issueDate: "2026-11-02",
        dueDate: null,
        expiryDate: "2026-12-02",
        total: "1200.0000",
        amountPaid: "0",
      },
    ]);
    const lines = csv.replace(/^﻿/, "").trimEnd().split("\r\n");
    expect(lines[0]).toBe(
      "Number,Kind,Customer,Issue date,Due or valid until,Status,Currency,Total,Paid,Balance due",
    );
    expect(lines[1]).toBe(
      'INV-0001,Invoice,"Atlas, Inc.",2026-11-01,2026-12-01,Partly paid,AED,1050.00,50.00,1000.00',
    );
    // A draft owes nothing yet; text that looks like a formula is defused.
    expect(lines[2]).toBe("Draft,Quote,'=cmd,2026-11-02,2026-12-02,Draft,JPY,1200,0,");
  });
});

describe("stored zip", () => {
  it("computes CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("writes a zip whose entries read back", () => {
    const a = new TextEncoder().encode("%PDF-1.7 first");
    const b = new TextEncoder().encode("second file, ünïcode");
    const zip = storedZip([
      { name: "INV-0001.pdf", bytes: a, modified: new Date("2026-11-29T10:00:00Z") },
      { name: "Facture é.pdf", bytes: b },
    ]);
    const view = new DataView(zip.buffer);
    // End of central directory: two entries.
    const end = zip.byteLength - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    // Walk the local headers.
    const read = (at: number) => {
      expect(view.getUint32(at, true)).toBe(0x04034b50);
      const size = view.getUint32(at + 18, true);
      const nameLen = view.getUint16(at + 26, true);
      const name = new TextDecoder().decode(zip.subarray(at + 30, at + 30 + nameLen));
      const data = zip.subarray(at + 30 + nameLen, at + 30 + nameLen + size);
      expect(view.getUint32(at + 14, true)).toBe(crc32(data));
      return { name, data, next: at + 30 + nameLen + size };
    };
    const first = read(0);
    const second = read(first.next);
    expect(first.name).toBe("INV-0001.pdf");
    expect([...first.data]).toEqual([...a]);
    expect(second.name).toBe("Facture é.pdf");
    expect(new TextDecoder().decode(second.data)).toBe("second file, ünïcode");
  });

  it("keeps names unique and safe", () => {
    expect(uniqueFileNames(["INV-1.pdf", "inv-1.pdf", "a/b.pdf", ""])).toEqual([
      "INV-1.pdf",
      "inv-1 (2).pdf",
      "a-b.pdf",
      "document.pdf",
    ]);
  });
});

describe("Pay now within the early-payment window", () => {
  const doc = {
    data: { earlyDiscount: { percent: "2", days: 10 } },
    total: "1000.0000",
    amountPaid: "0",
    currency: "AED",
    issueDate: "2026-11-01",
  };

  it("asks for what's left less the discount until the deadline", () => {
    expect(documentEarlyPayAmount({ ...doc, today: "2026-11-11" })).toBe("980.0000");
    expect(documentEarlyPayAmount({ ...doc, today: "2026-11-12" })).toBeNull();
  });

  it("not after the discount was taken, nor with a schedule, nor when off", () => {
    expect(
      documentEarlyPayAmount({
        ...doc,
        today: "2026-11-05",
        payments: [{ method: "discount", voidedAt: null }],
      }),
    ).toBeNull();
    expect(
      documentEarlyPayAmount({
        ...doc,
        today: "2026-11-05",
        payments: [{ method: "discount", voidedAt: new Date() }],
      }),
    ).toBe("980.0000");
    expect(
      documentEarlyPayAmount({
        ...doc,
        data: { ...doc.data, schedule: [{ label: "Deposit" }] },
        today: "2026-11-05",
      }),
    ).toBeNull();
    expect(
      documentEarlyPayAmount({
        ...doc,
        data: { earlyDiscount: { off: true } },
        today: "2026-11-05",
      }),
    ).toBeNull();
  });

  it("applies to what's left after a part payment", () => {
    expect(documentEarlyPayAmount({ ...doc, amountPaid: "300", today: "2026-11-05" })).toBe(
      "680.0000",
    );
  });
});

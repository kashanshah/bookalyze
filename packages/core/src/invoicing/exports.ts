import { csvAmount, toCsv } from "../accounting/export";
import { formatDecimal, parseDecimal } from "../money";
import { INVOICE_DOCUMENT_KIND_INFO, type InvoiceDocumentKind } from "./kinds";

/**
 * Document lists out of Bookalyze: a CSV of what a list shows (with its filters), and the PDFs of
 * up to `PDF_ZIP_LIMIT` documents in one zip. The zip is "stored" (PDFs barely compress), written
 * here so no dependency is needed.
 */

/** At most this many PDFs in one zip: printing each can take a second or two. */
export const PDF_ZIP_LIMIT = 50;
/** At most this many rows in one CSV. */
export const CSV_EXPORT_LIMIT = 5000;

export type ExportDocumentRow = {
  kind: string;
  numberText: string | null;
  status: string;
  contactName: string | null;
  currency: string;
  issueDate: string;
  dueDate: string | null;
  expiryDate: string | null;
  total: string;
  amountPaid: string;
  reference?: string | null;
};

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  issued: "Issued",
  sent: "Sent",
  viewed: "Viewed",
  partly_paid: "Partly paid",
  paid: "Paid",
  void: "Void",
  accepted: "Accepted",
  declined: "Declined",
  converted: "Converted",
};

/** One row per document: number, kind, customer, dates, status, total, paid and what's owed. */
export function documentListCsv(rows: readonly ExportDocumentRow[]): string {
  return toCsv([
    [
      "Number",
      "Kind",
      "Customer",
      "Issue date",
      "Due or valid until",
      "Status",
      "Currency",
      "Total",
      "Paid",
      "Balance due",
    ],
    ...rows.map((r) => {
      const balance = formatDecimal(parseDecimal(r.total) - parseDecimal(r.amountPaid));
      const owes = !["draft", "void"].includes(r.status);
      return [
        r.numberText ?? "Draft",
        INVOICE_DOCUMENT_KIND_INFO[r.kind as InvoiceDocumentKind]?.label ?? r.kind,
        r.contactName ?? "",
        r.issueDate,
        r.dueDate ?? r.expiryDate ?? "",
        STATUS_LABELS[r.status] ?? r.status,
        r.currency,
        csvAmount(r.total, r.currency),
        csvAmount(r.amountPaid, r.currency),
        owes ? csvAmount(balance, r.currency) : "",
      ];
    }),
  ]);
}

let crcTable: Uint32Array | null = null;

/** CRC-32 (IEEE), as zip files need. */
export function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const b of bytes) crc = (crcTable[(crc ^ b) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Names unique within the zip: "INV-0001.pdf", "INV-0001 (2).pdf". */
export function uniqueFileNames(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((raw) => {
    const name =
      [...raw]
        .map((c) => (c.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(c) ? "-" : c))
        .join("")
        .trim() || "document.pdf";
    const key = name.toLowerCase();
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    if (n === 1) return name;
    const dot = name.lastIndexOf(".");
    return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`;
  });
}

/**
 * A zip of files stored without compression (method 0), with UTF-8 names. Fine for PDFs, which
 * are compressed already. Files and the archive must stay under 4 GB (no zip64).
 */
export function storedZip(
  files: readonly { name: string; bytes: Uint8Array; modified?: Date }[],
): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(file.bytes);
    const size = file.bytes.byteLength;
    const { time, date } = dosTime(file.modified ?? new Date());
    const local = new Uint8Array(30 + name.byteLength);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, name.byteLength, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.byteLength);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, name.byteLength, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local, file.bytes);
    centrals.push(central);
    offset += local.byteLength + size;
  }
  const centralSize = centrals.reduce((s, c) => s + c.byteLength, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let at = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, at);
    at += part.byteLength;
  }
  return out;
}

function dosTime(d: Date): { time: number; date: number } {
  const year = Math.max(1980, d.getUTCFullYear());
  return {
    time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
  };
}

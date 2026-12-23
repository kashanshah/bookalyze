import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Transaction, withOrg } from "../client";
import {
  archiveVoidDocuments,
  countPresets,
  createDocument,
  type DocumentWrite,
  deleteDraftDocument,
  documentByToken,
  documentPaidTotal,
  documentStatusCounts,
  getDocument,
  getInvoicingSettings,
  getSeries,
  InvoicingError,
  insertDocumentPayment,
  invoicingDueOrgs,
  listDocuments,
  listInvoiceItems,
  markDocumentIssued,
  nextDocumentNumber,
  saveInvoiceItem,
  saveInvoicingSettings,
  savePreset,
  saveSeries,
  setDocumentArchived,
  updateDraftDocument,
  voidDocumentPayment,
} from "../invoicing";
import * as schema from "../schema";

const ownerUrl =
  process.env.TEST_DATABASE_URL_MIGRATOR ??
  "postgres://bookalyze_owner:bookalyze_owner@localhost:5432/bookalyze_test";
const appUrl =
  process.env.TEST_DATABASE_URL ??
  "postgres://bookalyze_app:bookalyze_app@localhost:5432/bookalyze_test";
const owner = createDb(ownerUrl, { max: 1 });
const app = createDb(appUrl, { max: 2 });

let orgId: string;
let otherOrgId: string;
let customerId: string;
const scoped = <T>(fn: (tx: Transaction) => Promise<T>, org = orgId) =>
  withOrg(app.db, { orgId: org }, fn);

const TOKEN = "shareTokenForInvoicingTests_000000000001";

const draft = (over: Partial<DocumentWrite> = {}): DocumentWrite => ({
  kind: "invoice",
  contactId: customerId,
  currency: "CAD",
  issueDate: "2026-11-29",
  dueDate: "2026-12-29",
  terms: "net_30",
  subtotal: "200.0000",
  taxTotal: "26.0000",
  total: "226.0000",
  lines: [
    {
      type: "service",
      description: "Bookkeeping, November",
      quantity: "2",
      unitPrice: "100",
      amount: "200.0000",
      net: "200.0000",
    },
  ],
  ...over,
});

beforeAll(async () => {
  await owner.db
    .insert(schema.currencies)
    .values({ code: "CAD", name: "Canadian Dollar", minorUnits: 2 })
    .onConflictDoNothing();
  const orgs = await owner.db
    .insert(schema.organization)
    .values([
      { name: "Invoicing Org", slug: "invoicing-org", createdAt: new Date() },
      { name: "Other Invoicing Org", slug: "other-invoicing-org", createdAt: new Date() },
    ])
    .returning({ id: schema.organization.id });
  orgId = orgs[0]?.id ?? "";
  otherOrgId = orgs[1]?.id ?? "";
  const [customer] = await scoped((tx) =>
    tx
      .insert(schema.contacts)
      .values({ organizationId: orgId, type: "customer", name: "Northwind Studio" })
      .returning({ id: schema.contacts.id }),
  );
  customerId = customer?.id ?? "";
});

afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
});

describe("number series", () => {
  it("starts each kind at 1 with its own prefix and never hands a number out twice", async () => {
    const numbers = await scoped(async (tx) => [
      await nextDocumentNumber(tx, orgId, "quote"),
      await nextDocumentNumber(tx, orgId, "quote"),
      await nextDocumentNumber(tx, orgId, "credit_note"),
    ]);
    expect(numbers.map((n) => [n.prefix, n.number])).toEqual([
      ["QUO-", 1],
      ["QUO-", 2],
      ["CN-", 1],
    ]);
    expect((await scoped((tx) => getSeries(tx, "quote"))).nextNumber).toBe(3);
  });

  it("keeps the prefix and suffix the company sets", async () => {
    await scoped((tx) => saveSeries(tx, { orgId, kind: "quote", prefix: "Q{YY}-", suffix: "/A" }));
    const n = await scoped((tx) => nextDocumentNumber(tx, orgId, "quote"));
    expect(n).toEqual({ number: 3, prefix: "Q{YY}-", suffix: "/A" });
  });

  it("gives two people issuing at once different numbers", async () => {
    const both = await Promise.all([
      scoped((tx) => nextDocumentNumber(tx, orgId, "debit_note")),
      scoped((tx) => nextDocumentNumber(tx, orgId, "debit_note")),
    ]);
    expect(both.map((b) => b.number).sort()).toEqual([1, 2]);
  });
});

describe("documents", () => {
  let id: string;

  it("saves a draft with its lines and a 'created' event", async () => {
    const doc = await scoped((tx) =>
      createDocument(tx, { orgId, userId: null, document: draft() }),
    );
    id = doc.id;
    const detail = await scoped((tx) => getDocument(tx, id));
    expect(detail).toMatchObject({ status: "draft", number: null, total: "226.0000" });
    expect(detail?.lines).toHaveLength(1);
    expect(detail?.contact?.name).toBe("Northwind Studio");
    expect(detail?.events.map((e) => e.type)).toEqual(["created"]);
  });

  it("replaces a draft's lines when edited", async () => {
    await scoped((tx) =>
      updateDraftDocument(tx, {
        orgId,
        userId: null,
        id,
        document: draft({
          lines: [
            { type: "heading", description: "Monthly work" },
            {
              type: "service",
              description: "Bookkeeping",
              quantity: "3",
              unitPrice: "100",
              amount: "300.0000",
              net: "300.0000",
            },
          ],
          subtotal: "300.0000",
          taxTotal: "39.0000",
          total: "339.0000",
        }),
      }),
    );
    const detail = await scoped((tx) => getDocument(tx, id));
    expect(detail?.lines.map((l) => [l.position, l.type])).toEqual([
      [0, "heading"],
      [1, "service"],
    ]);
    expect(detail?.total).toBe("339.0000");
  });

  it("can't be issued without a number, and is found by its link once issued", async () => {
    await expect(
      owner.db.execute(`update documents set status = 'issued' where id = '${id}'`),
    ).rejects.toMatchObject({ cause: { constraint: "documents_numbered_when_issued" } });
    expect(await documentByToken(app.db, TOKEN)).toBeNull();
    await scoped(async (tx) => {
      const n = await nextDocumentNumber(tx, orgId, "invoice");
      return markDocumentIssued(tx, {
        id,
        userId: null,
        number: n.number,
        numberText: `INV-${String(n.number).padStart(4, "0")}`,
        data: { seller: { legalName: "Invoicing Org" } },
        fxRate: null,
        shareToken: TOKEN,
      });
    });
    expect(await documentByToken(app.db, TOKEN)).toEqual({ orgId, documentId: id });
    expect(await documentByToken(app.db, "not-a-token")).toBeNull();
    await expect(
      scoped((tx) => updateDraftDocument(tx, { orgId, userId: null, id, document: draft() })),
    ).rejects.toBeInstanceOf(InvoicingError);
    await expect(scoped((tx) => deleteDraftDocument(tx, id))).rejects.toBeInstanceOf(
      InvoicingError,
    );
  });

  it("adds up payments, leaving out removed ones", async () => {
    const first = await scoped((tx) =>
      insertDocumentPayment(tx, {
        orgId,
        userId: null,
        documentId: id,
        amount: "100.0000",
        paidOn: "2026-12-01",
        method: "bank_transfer",
      }),
    );
    await scoped((tx) =>
      insertDocumentPayment(tx, {
        orgId,
        userId: null,
        documentId: id,
        amount: "50.0000",
        paidOn: "2026-12-02",
        method: "cash",
      }),
    );
    expect(await scoped((tx) => documentPaidTotal(tx, id))).toBe("150.0000");
    await scoped((tx) => voidDocumentPayment(tx, first.id));
    expect(await scoped((tx) => documentPaidTotal(tx, id))).toBe("50.0000");
  });

  it("lists, searches and counts", async () => {
    const { rows, total } = await scoped((tx) => listDocuments(tx, { search: "northwind" }));
    expect(total).toBe(1);
    expect(rows[0]).toMatchObject({ id, contactName: "Northwind Studio", status: "issued" });
    const overdue = await scoped((tx) => listDocuments(tx, { overdueOn: "2027-01-15" }));
    expect(overdue.total).toBe(1);
    const counts = await scoped((tx) => documentStatusCounts(tx, ["invoice"], "2027-01-15"));
    expect(counts).toMatchObject({ issued: 1, overdue: 1 });
    // Reminders look a week ahead of today, so move the due date into that window.
    await owner.db.execute(
      `update documents set issue_date = current_date, due_date = current_date where id = '${id}'`,
    );
    expect(await invoicingDueOrgs(app.db)).toContain(orgId);
  });

  it("deletes a draft, and the number it would have had isn't reused", async () => {
    const doc = await scoped((tx) =>
      createDocument(tx, { orgId, userId: null, document: draft() }),
    );
    await scoped((tx) => deleteDraftDocument(tx, doc.id));
    const before = (await scoped((tx) => getSeries(tx, "invoice"))).nextNumber;
    const n = await scoped((tx) => nextDocumentNumber(tx, orgId, "invoice"));
    expect(n.number).toBe(before);
  });

  // After the listing tests: it issues a second invoice to the same customer.
  it("an edit racing an issue waits for it, then refuses instead of overwriting", async () => {
    const doc = await scoped((tx) =>
      createDocument(tx, { orgId, userId: null, document: draft() }),
    );
    let release: () => void = () => {};
    const held = new Promise<void>((r) => {
      release = r;
    });
    let signalLocked: () => void = () => {};
    const locked = new Promise<void>((r) => {
      signalLocked = r;
    });
    const issuing = scoped(async (tx) => {
      await tx.select().from(schema.documents).where(eq(schema.documents.id, doc.id)).for("update");
      signalLocked();
      await held;
      const n = await nextDocumentNumber(tx, orgId, "invoice");
      await markDocumentIssued(tx, {
        id: doc.id,
        userId: null,
        number: n.number,
        numberText: `INV-${String(n.number).padStart(4, "0")}`,
        data: {},
        fxRate: null,
        shareToken: "shareTokenForInvoicingTests_000000000002",
      });
    });
    await locked;
    const editing = scoped((tx) =>
      updateDraftDocument(tx, { orgId, userId: null, id: doc.id, document: draft() }),
    );
    const outcome = editing.then(
      () => "saved",
      (e: unknown) => e,
    );
    await new Promise((r) => setTimeout(r, 100));
    release();
    await issuing;
    expect(await outcome).toBeInstanceOf(InvoicingError);
    const detail = await scoped((tx) => getDocument(tx, doc.id));
    expect(detail?.status).toBe("issued");
  });

  it("is invisible to another company", async () => {
    expect(await scoped((tx) => getDocument(tx, id), otherOrgId)).toBeNull();
    expect((await scoped((tx) => listDocuments(tx), otherOrgId)).total).toBe(0);
  });
});

// Proformas, so the invoice counts and series above aren't touched.
describe("archiving void documents", () => {
  const issueProforma = async (token: string) => {
    const doc = await scoped((tx) =>
      createDocument(tx, { orgId, userId: null, document: draft({ kind: "proforma" }) }),
    );
    await scoped(async (tx) => {
      const n = await nextDocumentNumber(tx, orgId, "proforma");
      await markDocumentIssued(tx, {
        id: doc.id,
        userId: null,
        number: n.number,
        numberText: `PRO-${String(n.number).padStart(4, "0")}`,
        data: {},
        fxRate: null,
        shareToken: token,
      });
    });
    return doc.id;
  };
  const archive = (id: string, archived: boolean) =>
    scoped((tx) => setDocumentArchived(tx, { orgId, userId: null, id, archived }));
  const listed = async (archived?: boolean) =>
    (await scoped((tx) => listDocuments(tx, { kinds: ["proforma"], archived }))).rows.map(
      (r) => r.id,
    );

  it("archives only void documents, and the database holds to it", async () => {
    const id = await issueProforma("shareTokenForInvoicingTests_archive_0001");
    await expect(archive(id, true)).rejects.toBeInstanceOf(InvoicingError);
    await expect(
      owner.db.execute(`update documents set archived_at = now() where id = '${id}'`),
    ).rejects.toMatchObject({ cause: { constraint: "documents_archived_when_void" } });
  });

  it("takes an archived document out of the lists and counts, and brings it back", async () => {
    const id = await issueProforma("shareTokenForInvoicingTests_archive_0002");
    await owner.db.execute(`update documents set status = 'void' where id = '${id}'`);
    expect(await listed()).toContain(id);

    expect(await archive(id, true)).toBe(true);
    expect(await archive(id, true)).toBe(false);
    expect(await listed()).not.toContain(id);
    expect(await listed(true)).toEqual([id]);
    const counts = await scoped((tx) => documentStatusCounts(tx, ["proforma"], "2026-12-01"));
    expect(counts.archived).toBe(1);
    expect(counts.void ?? 0).toBe(0);
    // The document itself still opens, by id and by its link.
    expect((await scoped((tx) => getDocument(tx, id)))?.archivedAt).toBeInstanceOf(Date);
    expect(await documentByToken(app.db, "shareTokenForInvoicingTests_archive_0002")).toEqual({
      orgId,
      documentId: id,
    });

    expect(await archive(id, false)).toBe(true);
    expect(await listed()).toContain(id);
    expect(await listed(true)).toEqual([]);
  });

  it("archives every listed void document of the given kinds at once", async () => {
    const ids = await scoped((tx) =>
      archiveVoidDocuments(tx, { orgId, userId: null, kinds: ["proforma"] }),
    );
    expect(ids).toHaveLength(1);
    expect(await listed(true)).toEqual(ids);
    const events = await owner.db
      .select()
      .from(schema.documentEvents)
      .where(eq(schema.documentEvents.documentId, ids[0] ?? ""));
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(["archived", "unarchived"]));
    expect(
      await scoped((tx) => archiveVoidDocuments(tx, { orgId, userId: null, kinds: ["proforma"] })),
    ).toEqual([]);
  });
});

describe("items, presets and settings", () => {
  it("keeps items unique by name and finds them by search", async () => {
    await scoped((tx) =>
      saveInvoiceItem(tx, {
        orgId,
        userId: null,
        item: { name: "Hourly consulting", kind: "service", unit: "hour", unitPrice: "120" },
      }),
    );
    await expect(
      scoped((tx) =>
        saveInvoiceItem(tx, {
          orgId,
          userId: null,
          item: { name: "hourly CONSULTING", kind: "service", unitPrice: "1" },
        }),
      ),
    ).rejects.toThrow(/already an item/);
    expect((await scoped((tx) => listInvoiceItems(tx, { search: "consult" }))).length).toBe(1);
    expect((await scoped((tx) => listInvoiceItems(tx), otherOrgId)).length).toBe(0);
  });

  it("saves presets and counts them", async () => {
    await scoped((tx) =>
      savePreset(tx, { orgId, userId: null, name: "Monthly retainer", kind: "invoice", data: {} }),
    );
    expect(await scoped((tx) => countPresets(tx))).toBe(1);
  });

  it("saves settings once per company", async () => {
    await scoped((tx) =>
      saveInvoicingSettings(tx, { orgId, userId: null, patch: { defaultTerms: "net_15" } }),
    );
    await scoped((tx) =>
      saveInvoicingSettings(tx, { orgId, userId: null, patch: { paymentInstructions: "IBAN …" } }),
    );
    const s = await scoped((tx) => getInvoicingSettings(tx));
    expect(s).toMatchObject({ defaultTerms: "net_15", paymentInstructions: "IBAN …" });
    expect(s?.reminders).toEqual({ enabled: true, days: [-3, 1, 7, 14] });
    expect(await scoped((tx) => getInvoicingSettings(tx), otherOrgId)).toBeNull();
  });
});

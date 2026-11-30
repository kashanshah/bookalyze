"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { InvoicePaymentDialog } from "../../o/[slug]/accounting/transactions/invoice-payment-dialog";
import type { TxFormContext, TxRow } from "../../o/[slug]/accounting/transactions/types";

const ctx: TxFormContext = {
  slug: "preview",
  today: "2026-11-29",
  baseCurrency: "CAD",
  locale: "en-CA",
  lockedThrough: null,
  moneyAccounts: [],
  categories: [],
  accountNames: {},
  contacts: [],
  taxRates: [],
  canMakeRules: true,
  invoicingOn: true,
};

const row: TxRow = {
  id: "00000000-0000-4000-8000-0000000000d1",
  number: "JE-0412",
  date: "2026-11-27",
  memo: "E-TRANSFER ATLAS STUDIO INV-0042",
  notes: null,
  currency: "CAD",
  fxRate: "1",
  reviewed: false,
  reconciledThrough: null,
  contactId: null,
  attachments: 0,
  kind: "deposit",
  amount: "4651.08",
  moneyAccountIds: [],
  splits: [],
};

/** The Transactions dialog that records a deposit as an invoice payment. */
export function BankingPreview() {
  const [open, setOpen] = useState(true);
  return (
    <div className="grid justify-items-start gap-3">
      <p className="text-muted-foreground text-sm">
        A deposit on the Transactions page shows “Looks like payment for INV-0042 · Record”.
      </p>
      <Button onClick={() => setOpen(true)}>Record as invoice payment…</Button>
      <InvoicePaymentDialog
        row={open ? row : null}
        ctx={ctx}
        onClose={() => setOpen(false)}
        preview={[
          {
            documentId: "00000000-0000-4000-8000-000000000001",
            numberText: "INV-0042",
            contactName: "Atlas Studio",
            currency: "CAD",
            balance: "4746.0000",
            dueDate: "2026-12-25",
            discount: "94.92",
            score: 2,
          },
          {
            documentId: "00000000-0000-4000-8000-000000000002",
            numberText: "INV-0039",
            contactName: "Northwind Ltd",
            currency: "CAD",
            balance: "6200.0000",
            dueDate: "2026-12-10",
            discount: "0",
            score: 0,
          },
        ]}
      />
    </div>
  );
}

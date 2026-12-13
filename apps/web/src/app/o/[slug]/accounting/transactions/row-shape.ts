import { formatEntryNumber, type TransactionRow } from "@bookalyze/db";
import type { TxRow } from "./types";

/** A transaction from the database, shaped for the list and its dialog. */
export function toTxRow(r: TransactionRow): TxRow {
  return {
    id: r.id,
    number: formatEntryNumber(r.entryNumber),
    date: r.date,
    memo: r.memo,
    notes: r.notes,
    currency: r.currency,
    fxRate: r.fxRate,
    reviewed: r.reviewed,
    reconciledThrough: r.reconciledThrough,
    contactId: r.contactId,
    attachments: r.attachments,
    kind: r.view.kind,
    amount: r.view.amount,
    moneyAccountIds: r.view.moneyAccountIds,
    fromAccountId: r.view.fromAccountId,
    toAccountId: r.view.toAccountId,
    receivedAmount: r.view.receivedAmount,
    receivedCurrency: r.view.receivedCurrency,
    ...(r.view.needsAccount ? { needsAccount: true } : {}),
    splits: r.view.splits.map((s) => ({
      accountId: s.accountId,
      amount: s.amount,
      ...(s.description ? { description: s.description } : {}),
      ...(s.taxRateId ? { taxRateId: s.taxRateId } : {}),
    })),
  };
}

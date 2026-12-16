"use client";

import {
  divideDecimals,
  formatDecimal,
  formatMoney,
  minorUnits,
  parseDecimal,
  splitTaxIncluded,
  type TransactionKind,
} from "@bookalyze/core";
import {
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  ExternalLink,
  Lock,
  Plus,
  Split as SplitIcon,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { CategoryPicker, type NewCategory } from "@/components/accounting/category-picker";
import { RateField } from "@/components/accounting/rate-field";
import { ReceiptsPanel } from "@/components/accounting/receipts-panel";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import type { AttachmentSummary } from "@/lib/attachments";
import { formatDate, nextDay } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { entryAttachmentsAction } from "../receipts/actions";
import {
  deleteTransactionAction,
  saveTransactionAction,
  setNotesAction,
  type TransactionErrors,
  unmatchTransferAction,
} from "./actions";
import { ContactPicker } from "./contact-picker";
import { toInput } from "./row-input";
import { offerRule } from "./rule-prompt";
import type { TxFormContext, TxRow } from "./types";

const KINDS: { key: TransactionKind; label: string; icon: typeof ArrowDownLeft }[] = [
  { key: "deposit", label: "Money in", icon: ArrowDownLeft },
  { key: "withdrawal", label: "Money out", icon: ArrowUpRight },
  { key: "transfer", label: "Transfer", icon: ArrowRightLeft },
];

const PLACEHOLDERS: Record<TransactionKind, string> = {
  deposit: "e.g. Amazon payout, client payment",
  withdrawal: "e.g. Office rent, Shopify subscription",
  transfer: "e.g. Pay off credit card",
};

type Split = {
  key: number;
  accountId: string;
  amount: string;
  description: string;
  taxRateId: string;
};
let nextKey = 0;
const newSplit = (accountId = "", amount = "", taxRateId = ""): Split => ({
  key: nextKey++,
  accountId,
  amount,
  description: "",
  taxRateId,
});

export type DialogState =
  | { mode: "create"; kind: TransactionKind; moneyAccountId?: string }
  | { mode: "edit"; row: TxRow }
  /** A new transaction filled in from an existing one (today's date), to check and add. */
  | { mode: "copy"; row: TxRow }
  | null;

export function TransactionDialog({
  state,
  onClose,
  onSaved,
  ctx,
  onCategoryCreated,
}: {
  state: DialogState;
  onClose: () => void;
  /** After an edit is saved: the entry now holding the transaction (an edit replaces it). */
  onSaved?: (id: string) => void;
  ctx: TxFormContext;
  onCategoryCreated?: (category: NewCategory) => void;
}) {
  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        {state ? (
          <TransactionForm
            key={state.mode === "create" ? `new-${state.kind}` : `${state.mode}-${state.row.id}`}
            state={state}
            ctx={ctx}
            onDone={onClose}
            onSaved={onSaved}
            onCategoryCreated={onCategoryCreated}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function TransactionForm({
  state,
  ctx,
  onDone,
  onSaved,
  onCategoryCreated,
}: {
  state: NonNullable<DialogState>;
  ctx: TxFormContext;
  onDone: () => void;
  onSaved?: (id: string) => void;
  onCategoryCreated?: (category: NewCategory) => void;
}) {
  const row = state.mode === "edit" ? state.row : null;
  // What the fields start from: the transaction being edited or copied.
  const source = state.mode === "create" ? null : state.row;
  const firstMoney = ctx.moneyAccounts[0]?.id ?? "";
  const [kind, setKind] = useState<TransactionKind>(
    source?.kind ?? (state.mode === "create" ? state.kind : "deposit"),
  );
  const [date, setDate] = useState(row?.date ?? ctx.today);
  const [memo, setMemo] = useState(source?.memo ?? "");
  const [notes, setNotes] = useState(source?.notes ?? "");
  const [contactId, setContactId] = useState(source?.contactId ?? "");
  const [contacts, setContacts] = useState(ctx.contacts);
  const [moneyAccountId, setMoneyAccountId] = useState(
    (source?.needsAccount ? (row ? "" : undefined) : source?.moneyAccountIds[0]) ??
      (state.mode === "create" ? state.moneyAccountId : undefined) ??
      firstMoney,
  );
  const [fromAccountId, setFromAccountId] = useState(source?.fromAccountId ?? firstMoney);
  const [toAccountId, setToAccountId] = useState(
    source?.toAccountId ?? ctx.moneyAccounts.find((a) => a.id !== firstMoney)?.id ?? "",
  );
  const [amount, setAmount] = useState(
    source && source.kind === "transfer" ? toInput(source.amount) : "",
  );
  const [received, setReceived] = useState(
    source?.receivedAmount ? toInput(source.receivedAmount) : "",
  );
  const [splits, setSplits] = useState<Split[]>(() =>
    source && source.kind !== "transfer" && source.splits.length
      ? source.splits.map((s) => ({
          ...newSplit(s.accountId, toInput(s.amount), s.taxRateId ?? ""),
          description: s.description ?? "",
        }))
      : [newSplit()],
  );
  const [fxRate, setFxRate] = useState(
    row && row.currency !== ctx.baseCurrency ? row.fxRate.replace(/\.?0+$/, "") : "",
  );
  const [errors, setErrors] = useState<TransactionErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  // Receipts: loaded for an existing transaction; collected and attached on save for a new one.
  const [files, setFiles] = useState<AttachmentSummary[] | null>(row ? null : []);
  useEffect(() => {
    if (!row) return;
    let cancelled = false;
    entryAttachmentsAction(ctx.slug, row.id).then((loaded) => {
      if (!cancelled) setFiles(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [row, ctx.slug]);

  useEffect(() => {
    if (!confirmDelete) return;
    const t = setTimeout(() => setConfirmDelete(false), 3000);
    return () => clearTimeout(t);
  }, [confirmDelete]);

  const locked = ctx.lockedThrough;
  const rowInClosedPeriod = Boolean(row && locked && row.date <= locked);
  const reconciledThrough = row?.reconciledThrough ?? null;
  // Closed periods are shown but can't be changed. A reconciled transaction keeps what the
  // statement shows (kind, date, account, amount); its category, description and contact change.
  const readOnly = rowInClosedPeriod;
  const bankLocked = Boolean(reconciledThrough) && !rowInClosedPeriod;
  const dateInClosedPeriod = Boolean(locked && date && date <= locked);
  const moneyCurrency = (id: string) =>
    ctx.moneyAccounts.find((a) => a.id === id)?.currency ?? ctx.baseCurrency;
  const currency =
    kind === "transfer" ? moneyCurrency(fromAccountId) : moneyCurrency(moneyAccountId);
  const foreign = currency !== ctx.baseCurrency;
  const toCurrency = moneyCurrency(toAccountId);
  const crossCurrency = kind === "transfer" && Boolean(toAccountId) && currency !== toCurrency;
  // A rate is needed unless one side of a cross-currency transfer is already the main currency.
  const needsRate = crossCurrency
    ? currency !== ctx.baseCurrency && toCurrency !== ctx.baseCurrency
    : foreign;
  const impliedRate = useMemo(() => {
    if (!crossCurrency) return null;
    try {
      const sent = amount.replace(/,/g, "");
      const got = received.replace(/,/g, "");
      if (!sent || !got || parseDecimal(sent) <= 0n) return null;
      return divideDecimals(got, sent, 4).replace(/0+$/, "").replace(/\.$/, "");
    } catch {
      return null;
    }
  }, [crossCurrency, amount, received]);
  const split = splits.length > 1;
  // Sales tax: shown once the company has rates (or this transaction already uses one).
  const showTax =
    ctx.taxRates.some((r) => !r.isArchived) || splits.some((s) => Boolean(s.taxRateId));
  const decimals = minorUnits(currency);
  const taxOf = (s: Split) => {
    const rate = ctx.taxRates.find((r) => r.id === s.taxRateId);
    if (!rate) return null;
    try {
      const units = parseDecimal(s.amount.trim().replace(/,/g, "") || "0");
      return { rate, tax: splitTaxIncluded(units, rate.rate, decimals).tax };
    } catch {
      return { rate, tax: null };
    }
  };

  const total = useMemo(() => {
    let units = 0n;
    for (const s of splits) {
      try {
        if (s.amount.trim()) units += parseDecimal(s.amount);
      } catch {
        // Invalid amounts are flagged on save.
      }
    }
    return units;
  }, [splits]);

  function updateSplit(key: number, patch: Partial<Split>) {
    setSplits((current) => current.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  }

  function clearError(key: string) {
    if (errors[key]) setErrors(({ [key]: _, ...rest }) => rest);
  }

  // Everything the save sends but the notes, to tell a notes-only edit (which needn't repost the
  // entry) from a real one.
  function entryInput() {
    return {
      id: row?.id,
      kind,
      date,
      memo,
      fxRate: needsRate ? fxRate : undefined,
      received: crossCurrency ? received : undefined,
      attachmentIds: row ? undefined : (files ?? []).map((f) => f.id),
      contactId: kind === "transfer" ? "" : contactId,
      moneyAccountId,
      splits: splits.map(({ accountId, amount, description, taxRateId }) => ({
        accountId,
        amount,
        description,
        taxRateId: kind === "transfer" ? "" : taxRateId,
      })),
      fromAccountId,
      toAccountId,
      amount,
    };
  }
  const [startingInput] = useState(() => JSON.stringify(entryInput()));
  const notesChanged = notes.trim() !== (row?.notes ?? "").trim();

  function saveNotes() {
    if (!row) return;
    setFormError(null);
    startTransition(async () => {
      const result = await setNotesAction(ctx.slug, row.id, notes);
      if (result.ok) {
        toast.success("Notes saved");
        onDone();
      } else setFormError(result.message);
    });
  }

  function save() {
    if (row && JSON.stringify(entryInput()) === startingInput) {
      if (notesChanged) return saveNotes();
      return onDone();
    }
    setFormError(null);
    startTransition(async () => {
      const result = await saveTransactionAction(ctx.slug, {
        ...entryInput(),
        notes: row && !notesChanged ? undefined : notes,
      });
      if (result.ok) {
        toast.success(row ? "Transaction updated" : "Transaction added");
        offerRule(ctx.slug, result.data.rulePrompt, router.push);
        if (row) onSaved?.(result.data.id);
        onDone();
        return;
      }
      setErrors(result.errors ?? {});
      setFormError(result.message ?? null);
    });
  }

  function unmatch() {
    if (!row) return;
    startTransition(async () => {
      const result = await unmatchTransferAction(ctx.slug, row.id);
      if (result.ok) {
        toast.success("Unmatched", {
          description:
            "Both bank transactions are back, uncategorized, and won't be suggested together again.",
        });
        onDone();
      } else toast.error(result.message);
    });
  }

  function remove() {
    if (!row) return;
    if (!confirmDelete) return setConfirmDelete(true);
    startTransition(async () => {
      const result = await deleteTransactionAction(ctx.slug, row.id);
      if (result.ok) {
        toast.success("Transaction removed", {
          description: "It stays in the journal as a reversed entry, for your records.",
        });
        onDone();
      } else toast.error(result.message);
    });
  }

  const moneyOptions = (exclude?: string): ComboboxOption[] =>
    ctx.moneyAccounts.map((a) => ({
      value: a.id,
      label: a.currency !== ctx.baseCurrency ? `${a.label} (${a.currency})` : a.label,
      keywords: a.currency,
      disabled: a.id === exclude,
    }));
  const taxOptions = (current: string): ComboboxOption[] => [
    { value: "", label: "No tax" },
    ...ctx.taxRates
      .filter((r) => !r.isArchived || r.id === current)
      .map((r) => ({
        value: r.id,
        label: r.name,
        description: r.isRecoverable ? undefined : "Can't be claimed back",
      })),
  ];

  return (
    <form
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {row ? "Edit transaction" : source ? "Copy of a transaction" : "Add a transaction"}
        </DialogTitle>
        <DialogDescription>
          {source && !row
            ? `Filled in from ${source.number}, dated today. Check it, change what's different, then add it.`
            : row?.matchedTransfer
              ? "Matched from two bank transactions. If you make it income or an expense instead, the other account's transaction comes back on its own."
              : row
                ? `Saving replaces ${row.number} with a corrected entry. The original stays in the journal.`
                : "Record money that came in, went out, or moved between your accounts."}
        </DialogDescription>
      </DialogHeader>

      {reconciledThrough && !rowInClosedPeriod ? (
        <Alert>
          <Lock className="me-1.5 inline size-4 align-[-3px]" />
          This transaction is reconciled to your statement of{" "}
          {formatDate(reconciledThrough, ctx.locale, "long")}, so its date, amount and account stay
          as the statement shows them. You can still change its category, description and customer
          or vendor. To change the rest, undo that reconciliation first.
        </Alert>
      ) : null}
      {rowInClosedPeriod && locked ? (
        <Alert>
          <Lock className="me-1.5 inline size-4 align-[-3px]" />
          This transaction is in a closed period (books are closed through{" "}
          {formatDate(locked, ctx.locale, "long")}), so it can't be changed.
        </Alert>
      ) : null}

      <fieldset disabled={pending || readOnly} className="grid gap-5">
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-muted/60 p-1">
          {KINDS.map((k) => (
            <button
              key={k.key}
              type="button"
              aria-pressed={kind === k.key}
              disabled={bankLocked}
              onClick={() => {
                setKind(k.key);
                setErrors({});
              }}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 font-medium text-sm transition-all duration-150",
                kind === k.key
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <k.icon className="size-4" />
              {k.label}
            </button>
          ))}
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Date"
            htmlFor="tx-date"
            error={
              errors.date ??
              (dateInClosedPeriod && locked && !rowInClosedPeriod
                ? `Books are closed through ${formatDate(locked, ctx.locale)}. Choose a later date.`
                : undefined)
            }
          >
            <Input
              id="tx-date"
              type="date"
              required
              disabled={bankLocked}
              value={date}
              min={locked ? nextDay(locked) : undefined}
              onChange={(e) => {
                setDate(e.target.value);
                clearError("date");
              }}
            />
          </Field>
          {kind === "transfer" ? null : (
            <Field
              label={kind === "deposit" ? "Deposited into" : "Paid from"}
              htmlFor="tx-money"
              error={errors.moneyAccountId}
              hint={
                row?.needsAccount && !moneyAccountId
                  ? "This transaction never said which account the money went through. Choose it, and it becomes a normal transaction."
                  : undefined
              }
            >
              <Combobox
                id="tx-money"
                disabled={bankLocked}
                value={moneyAccountId}
                options={moneyOptions()}
                placeholder="Choose an account…"
                invalid={Boolean(errors.moneyAccountId)}
                onChange={(v) => {
                  setMoneyAccountId(v);
                  clearError("moneyAccountId");
                }}
              />
            </Field>
          )}
          {kind === "transfer" ? (
            <>
              <Field label="From" htmlFor="tx-from" error={errors.fromAccountId}>
                <Combobox
                  id="tx-from"
                  disabled={bankLocked}
                  value={fromAccountId}
                  options={moneyOptions(toAccountId)}
                  placeholder="Choose an account…"
                  invalid={Boolean(errors.fromAccountId)}
                  onChange={(v) => {
                    setFromAccountId(v);
                    clearError("fromAccountId");
                  }}
                />
              </Field>
              <Field label="To" htmlFor="tx-to" error={errors.toAccountId}>
                <Combobox
                  id="tx-to"
                  disabled={bankLocked}
                  value={toAccountId}
                  options={moneyOptions(fromAccountId)}
                  placeholder="Choose an account…"
                  invalid={Boolean(errors.toAccountId)}
                  onChange={(v) => {
                    setToAccountId(v);
                    clearError("toAccountId");
                  }}
                />
              </Field>
              <Field
                label={crossCurrency ? `Amount sent (${currency})` : `Amount (${currency})`}
                htmlFor="tx-amount"
                error={errors.amount}
              >
                <Input
                  id="tx-amount"
                  disabled={bankLocked}
                  inputMode="decimal"
                  value={amount}
                  placeholder="0.00"
                  className="tabular text-end"
                  onChange={(e) => {
                    setAmount(e.target.value);
                    clearError("amount");
                  }}
                />
              </Field>
              {crossCurrency ? (
                <Field
                  label={`Amount received (${toCurrency})`}
                  htmlFor="tx-received"
                  error={errors.received}
                  hint={
                    impliedRate
                      ? `Your bank's rate: 1 ${currency} = ${impliedRate} ${toCurrency}.`
                      : "Exactly what arrived, after the bank's conversion and fees."
                  }
                  className="fade-in-0 slide-in-from-top-1 animate-in duration-200"
                >
                  <Input
                    id="tx-received"
                    disabled={bankLocked}
                    inputMode="decimal"
                    value={received}
                    placeholder="0.00"
                    className="tabular text-end"
                    onChange={(e) => {
                      setReceived(e.target.value);
                      clearError("received");
                    }}
                  />
                </Field>
              ) : null}
            </>
          ) : null}
          <Field
            label="Description"
            htmlFor="tx-memo"
            error={errors.memo}
            className="sm:col-span-2"
          >
            <Input
              id="tx-memo"
              value={memo}
              maxLength={500}
              placeholder={PLACEHOLDERS[kind]}
              onChange={(e) => setMemo(e.target.value)}
            />
          </Field>
          {kind === "transfer" ? null : (
            <div className="sm:col-span-2">
              <ContactPicker
                slug={ctx.slug}
                kind={kind}
                value={contactId}
                onChange={(id) => {
                  setContactId(id);
                  clearError("contactId");
                }}
                contacts={contacts}
                onCreated={(c) =>
                  setContacts((list) => [...list, c].sort((a, b) => a.name.localeCompare(b.name)))
                }
                error={errors.contactId}
              />
            </div>
          )}
        </div>

        {kind === "transfer" ? null : (
          <div className="grid gap-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium text-sm">
                {split ? "Categories" : "Category and amount"}
              </span>
              {split ? (
                <span className="text-muted-foreground text-xs">
                  Use a minus sign for amounts that go the other way, like fees taken from a payout.
                </span>
              ) : null}
            </div>
            <ul className="grid gap-3">
              {splits.map((s, index) => {
                const error = errors[`splits.${index}`];
                const taxed = showTax ? taxOf(s) : null;
                return (
                  <li
                    key={s.key}
                    className="fade-in-0 slide-in-from-top-1 grid animate-in gap-1 duration-200"
                  >
                    <div
                      className={cn(
                        "grid grid-cols-[minmax(0,1fr)_8.5rem_auto] gap-2",
                        showTax && "sm:grid-cols-[minmax(0,1fr)_10rem_8.5rem_auto]",
                      )}
                    >
                      <label htmlFor={`split-account-${s.key}`} className="sr-only">
                        Category {index + 1}
                      </label>
                      <CategoryPicker
                        id={`split-account-${s.key}`}
                        slug={ctx.slug}
                        groups={ctx.categories}
                        value={s.accountId}
                        direction={kind === "deposit" ? "in" : "out"}
                        invalid={Boolean(error)}
                        wrapperClassName={cn(showTax && "col-span-3 sm:col-span-1")}
                        onCreated={onCategoryCreated}
                        onChange={(v) => {
                          updateSplit(s.key, { accountId: v });
                          clearError(`splits.${index}`);
                        }}
                      />
                      {showTax ? (
                        <>
                          <label htmlFor={`split-tax-${s.key}`} className="sr-only">
                            Sales tax {index + 1}
                          </label>
                          <Combobox
                            id={`split-tax-${s.key}`}
                            value={s.taxRateId}
                            options={taxOptions(s.taxRateId)}
                            className={cn(!s.taxRateId && "text-muted-foreground")}
                            onChange={(v) => {
                              updateSplit(s.key, { taxRateId: v });
                              clearError(`splits.${index}`);
                            }}
                          />
                        </>
                      ) : null}
                      <label htmlFor={`split-amount-${s.key}`} className="sr-only">
                        Amount {index + 1}
                      </label>
                      <Input
                        id={`split-amount-${s.key}`}
                        disabled={bankLocked && !split}
                        inputMode="decimal"
                        value={s.amount}
                        placeholder="0.00"
                        className="tabular text-end"
                        onChange={(e) => {
                          updateSplit(s.key, { amount: e.target.value });
                          clearError(`splits.${index}`);
                        }}
                      />
                      {split ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove category ${index + 1}`}
                          onClick={() =>
                            setSplits((current) => current.filter((x) => x.key !== s.key))
                          }
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <X />
                        </Button>
                      ) : (
                        <span className="w-0" />
                      )}
                    </div>
                    {error ? (
                      <p className="fade-in-0 animate-in text-destructive text-xs">{error}</p>
                    ) : taxed ? (
                      <TaxHint
                        name={taxed.rate.name}
                        tax={taxed.tax}
                        zero={parseDecimal(taxed.rate.rate) === 0n}
                        collected={kind === "deposit"}
                        recoverable={taxed.rate.isRecoverable}
                        currency={currency}
                        locale={ctx.locale}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  // A new category starts with the previous one's tax, the usual case on a receipt.
                  setSplits((c) => [...c, newSplit("", "", c[c.length - 1]?.taxRateId ?? "")])
                }
              >
                <Plus />
                {split ? "Add category" : "Split into categories"}
              </Button>
              {split ? (
                <span className="text-sm">
                  <span className="text-muted-foreground">Total </span>
                  <span className="tabular font-semibold">
                    {formatMoney(formatDecimal(total), currency, ctx.locale)}
                  </span>
                </span>
              ) : null}
            </div>
          </div>
        )}

        {needsRate ? (
          <RateField
            slug={ctx.slug}
            id="tx-rate"
            currency={currency}
            baseCurrency={ctx.baseCurrency}
            date={date}
            value={fxRate}
            onChange={(v) => {
              setFxRate(v);
              clearError("fxRate");
            }}
            error={errors.fxRate}
            locale={ctx.locale}
            className="fade-in-0 slide-in-from-top-1 max-w-xs animate-in duration-200"
          />
        ) : null}

        {formError ? <Alert variant="destructive">{formError}</Alert> : null}
      </fieldset>

      <Field
        label="Notes"
        htmlFor="tx-notes"
        hint={
          readOnly || bankLocked
            ? "Notes can still be added here: they don't change the transaction."
            : "What it was for, who it was for, anything the receipt doesn't say. Only your team sees these."
        }
      >
        <Textarea
          id="tx-notes"
          value={notes}
          maxLength={5000}
          rows={3}
          disabled={pending}
          placeholder="e.g. Test device for the fitness app client's watch sync"
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>

      <div className="grid gap-2">
        <span className="font-medium text-sm">Receipts and files</span>
        {files === null ? (
          <div className="flex h-20 items-center justify-center rounded-xl border border-dashed">
            <Spinner className="text-muted-foreground" />
          </div>
        ) : (
          <ReceiptsPanel
            slug={ctx.slug}
            entryId={row?.id}
            files={files}
            onChange={setFiles}
            compact
          />
        )}
      </div>

      <DialogFooter className="sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {row && !readOnly && !bankLocked ? (
            <Button
              type="button"
              variant={confirmDelete ? "destructive" : "ghost"}
              onClick={remove}
              disabled={pending}
            >
              <Trash2 />
              {confirmDelete ? "Click again to remove" : "Remove"}
            </Button>
          ) : null}
          {row?.matchedTransfer && !readOnly && !bankLocked ? (
            <Button type="button" variant="ghost" onClick={unmatch} disabled={pending}>
              <SplitIcon />
              Unmatch
            </Button>
          ) : null}
          {row && ctx.canMakeRules && kind !== "transfer" && !split && splits[0]?.accountId ? (
            <Button asChild type="button" variant="ghost">
              <Link
                href={`/o/${ctx.slug}/banking/rules?${new URLSearchParams({
                  text: (row.memo ?? "").slice(0, 60),
                  category: splits[0].accountId,
                })}`}
              >
                <Wand2 />
                Make a rule
              </Link>
            </Button>
          ) : null}
          {row ? (
            <Button asChild type="button" variant="ghost">
              <Link href={`/o/${ctx.slug}/accounting/journal/${row.id}`}>
                <ExternalLink />
                {row.number}
              </Link>
            </Button>
          ) : null}
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="outline" onClick={onDone} disabled={pending}>
            {readOnly ? "Close" : "Cancel"}
          </Button>
          {readOnly && notesChanged ? (
            <Button type="button" onClick={saveNotes} disabled={pending}>
              {pending ? <Spinner /> : null}
              Save notes
            </Button>
          ) : null}
          {readOnly ? null : (
            <Button type="submit" disabled={pending || (dateInClosedPeriod && !row)}>
              {pending ? <Spinner /> : null}
              {row ? "Save changes" : "Add transaction"}
            </Button>
          )}
        </div>
      </DialogFooter>
    </form>
  );
}

/** "Includes $13.00 HST 13% (Ontario) you collected", under a taxed category. */
function TaxHint({
  name,
  tax,
  zero,
  collected,
  recoverable,
  currency,
  locale,
}: {
  name: string;
  tax: bigint | null;
  zero: boolean;
  collected: boolean;
  recoverable: boolean;
  currency: string;
  locale: string;
}) {
  let text: string;
  if (zero) text = `${name}: no tax charged, still reported on your return.`;
  else if (tax === null || tax === 0n) text = `Enter the amount including ${name}.`;
  else {
    const money = formatMoney(formatDecimal(tax < 0n ? -tax : tax), currency, locale);
    text = collected
      ? `Includes ${money} ${name} you collected.`
      : recoverable
        ? `Includes ${money} ${name} you can claim back.`
        : `Includes ${money} ${name}, kept in the cost because it can't be claimed back.`;
  }
  return <p className="fade-in-0 animate-in text-muted-foreground text-xs">{text}</p>;
}

"use client";

import { accountTypes, formatMoney } from "@bookalyze/core";
import {
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  Copy,
  Landmark,
  Lightbulb,
  Search,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { useCategoryList } from "@/components/accounting/category-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { MultiCombobox } from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { deleteTransactionAction, loadTransactionAction, setReviewedAction } from "./actions";
import { DuplicateReviewDialog, SelectionBar } from "./duplicate-dialogs";
import { InvoicePaymentDialog } from "./invoice-payment-dialog";
import { type DialogState, TransactionDialog } from "./transaction-dialog";
import { ROW_GRID, TransactionRow } from "./transaction-row";
import { TransferReviewDialog } from "./transfer-dialogs";
import type { TxFormContext, TxRow } from "./types";

/** Each filter is one value or several joined by commas (any of them matches). */
type Filters = {
  /** One transaction, opened from elsewhere (a journal entry, a purchase order's payment). */
  entry: string;
  account: string;
  category: string;
  contact: string;
  kind: string;
  status: string;
  q: string;
  per: string;
};

/** The open transaction lives in the address as `#tx-<id>`, so a refresh or a shared link reopens it. */
const HASH_PREFIX = "#tx-";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function hashTransactionId(): string | null {
  const hash = window.location.hash;
  const id = hash.startsWith(HASH_PREFIX) ? hash.slice(HASH_PREFIX.length) : "";
  return UUID.test(id) ? id.toLowerCase() : null;
}

/** Puts the open transaction in the address, or takes it out, without moving through history. */
function writeHash(id: string | null) {
  if (hashTransactionId() === id) return;
  const { pathname, search } = window.location;
  window.history.replaceState(null, "", `${pathname}${search}${id ? HASH_PREFIX + id : ""}`);
}

function useFilterNavigation() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const set = (patch: Partial<Filters>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.delete("page");
    startTransition(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };
  return { set, pending };
}

/** Filters, the transaction list and the add/edit dialog. */
export function TransactionList({
  rows,
  filters,
  hasAny,
  duplicateCount,
  needsAccountCount,
  transferCount,
  ruleSuggestionCount,
  footer,
  ctx: pageCtx,
}: {
  rows: TxRow[];
  filters: Filters;
  ctx: TxFormContext;
  hasAny: boolean;
  /** Possible duplicates waiting for a decision, across all pages. */
  duplicateCount: number;
  /** Transactions that never said which bank, card or cash account they went through. */
  needsAccountCount: number;
  /** Suggested transfers waiting for a decision, across all pages. */
  transferCount: number;
  /** Rules worth making, from how transactions were categorized by hand. */
  ruleSuggestionCount: number;
  /** Page count and paging buttons, shown beside the per-page choice. */
  footer?: React.ReactNode;
}) {
  // Categories added from any picker on this screen show in all of them straight away.
  const { groups, added, add: addCategory } = useCategoryList(pageCtx.categories);
  const ctx = useMemo<TxFormContext>(
    () => ({
      ...pageCtx,
      categories: groups,
      accountNames: {
        ...pageCtx.accountNames,
        ...Object.fromEntries(added.map((c) => [c.id, c.name])),
      },
    }),
    [pageCtx, groups, added],
  );
  const [removing, setRemoving] = useState<TxRow | null>(null);
  const [reviewing, setReviewing] = useState<TxRow | null>(null);
  const [transferring, setTransferring] = useState<TxRow | null>(null);
  const [invoicing, setInvoicing] = useState<TxRow | null>(null);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const togglePicked = (id: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  // Opened from a link to one transaction: its dialog starts open.
  const [dialog, setDialogState] = useState<DialogState>(() => {
    const row = filters.entry ? rows.find((r) => r.id === filters.entry) : undefined;
    return row ? { mode: "edit", row } : null;
  });
  // A fresh dialog per opening, so one can open while the previous one is still animating out.
  const [dialogKey, setDialogKey] = useState(0);
  const setDialog = (next: DialogState) => {
    if (next) setDialogKey((k) => k + 1);
    setDialogState(next);
    writeHash(next?.mode === "edit" ? next.row.id : null);
  };
  // The address names a transaction (a refresh, a shared link, Back): open it, even when it
  // isn't among the ones listed. No transaction named closes the one that was opened this way.
  const syncFromHash = useEffectEvent(async () => {
    const id = hashTransactionId();
    const openId = dialog?.mode === "edit" ? dialog.row.id : null;
    if (id === openId) return;
    if (!id) {
      if (openId) setDialog(null);
      return;
    }
    const row = rows.find((r) => r.id === id) ?? (await loadTransactionAction(pageCtx.slug, id));
    // Moved on while it loaded.
    if (hashTransactionId() !== id) return;
    if (row) setDialog({ mode: "edit", row });
    else {
      writeHash(null);
      toast.error("That transaction isn't in your books any more.");
    }
  });
  const openFromAddress = useEffectEvent(() => {
    // Opened by `?entry=`: its dialog is already showing, so the address only needs its name.
    if (dialog?.mode === "edit" && !hashTransactionId()) writeHash(dialog.row.id);
    else void syncFromHash();
  });
  useEffect(() => {
    openFromAddress();
    const onHashChange = () => void syncFromHash();
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  const { set, pending } = useFilterNavigation();
  const [search, setSearch] = useState(filters.q);
  const [, startTransition] = useTransition();
  const [optimisticRows, setOptimistic] = useOptimistic(
    rows,
    (current, change: { id: string; reviewed: boolean }) =>
      current.map((r) => (r.id === change.id ? { ...r, reviewed: change.reviewed } : r)),
  );

  // Debounced search.
  useEffect(() => {
    if (search === filters.q) return;
    const t = setTimeout(() => set({ q: search }), 350);
    return () => clearTimeout(t);
  });

  const list = (value: string) => value.split(",").filter(Boolean);
  const statuses = list(filters.status);
  // New transactions start on the account the list is filtered to, when it's just one.
  const filterAccount = list(filters.account).length === 1 ? filters.account : null;
  const contactNames = new Map(ctx.contacts.map((c) => [c.id, c.name]));
  const filterContact = filters.contact ? contactNames.get(filters.contact) : undefined;
  const allPicked = optimisticRows.length > 0 && optimisticRows.every((r) => picked.has(r.id));
  const selectAll = (
    <Checkbox
      checked={allPicked}
      onChange={() => setPicked(allPicked ? new Set() : new Set(optimisticRows.map((r) => r.id)))}
      label={allPicked ? "Clear selection" : "Select all on this page"}
    />
  );

  function toggleReviewed(row: TxRow) {
    startTransition(async () => {
      setOptimistic({ id: row.id, reviewed: !row.reviewed });
      const result = await setReviewedAction(ctx.slug, row.id, !row.reviewed);
      if (!result.ok) toast.error(result.message);
    });
  }

  const addButtons = (
    <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
      <Button
        className="max-sm:px-2"
        onClick={() =>
          setDialog({ mode: "create", kind: "deposit", moneyAccountId: filterAccount ?? undefined })
        }
      >
        <ArrowDownLeft />
        <span className="sm:hidden">Income</span>
        <span className="max-sm:hidden">Add income</span>
      </Button>
      <Button
        variant="outline"
        className="max-sm:px-2"
        onClick={() =>
          setDialog({
            mode: "create",
            kind: "withdrawal",
            moneyAccountId: filterAccount ?? undefined,
          })
        }
      >
        <ArrowUpRight />
        <span className="sm:hidden">Expense</span>
        <span className="max-sm:hidden">Add expense</span>
      </Button>
      <Button
        variant="ghost"
        className="max-sm:border max-sm:px-2"
        onClick={() => setDialog({ mode: "create", kind: "transfer" })}
      >
        <ArrowRightLeft />
        Transfer
      </Button>
    </div>
  );

  return (
    <div className="grid gap-5">
      {addButtons}

      {filters.entry ? (
        <div className="fade-in-0 flex animate-in items-center gap-2 text-sm">
          <span className="text-muted-foreground">Showing one transaction</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-1 ps-3 pe-1 font-medium text-primary">
            {rows[0]?.number ?? "Not in the books any more"}
            <button
              type="button"
              onClick={() => set({ entry: "" })}
              aria-label="Show all transactions"
              className="flex size-5 items-center justify-center rounded-full hover:bg-primary/15"
            >
              <X className="size-3.5" />
            </button>
          </span>
        </div>
      ) : null}

      {filterContact ? (
        <div className="fade-in-0 flex animate-in items-center gap-2 text-sm">
          <span className="text-muted-foreground">Showing transactions with</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-1 ps-3 pe-1 font-medium text-primary">
            {filterContact}
            <button
              type="button"
              onClick={() => set({ contact: "" })}
              aria-label={`Stop filtering by ${filterContact}`}
              className="flex size-5 items-center justify-center rounded-full hover:bg-primary/15"
            >
              <X className="size-3.5" />
            </button>
          </span>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)]">
        <MultiCombobox
          aria-label="Account"
          allLabel="All accounts"
          values={list(filters.account)}
          onChange={(v) => set({ account: v.join(",") })}
          options={ctx.moneyAccounts.map((a) => ({
            value: a.id,
            label: a.label,
            keywords: a.currency,
          }))}
          searchPlaceholder="Search accounts"
        />
        <MultiCombobox
          aria-label="Category"
          allLabel="All categories"
          values={list(filters.category)}
          onChange={(v) => set({ category: v.join(",") })}
          options={ctx.categories.flatMap((g) =>
            g.options.map((o) => ({
              value: o.id,
              label: o.label,
              group: accountTypes[g.type].label,
            })),
          )}
          searchPlaceholder="Search categories"
        />
        <MultiCombobox
          aria-label="Type"
          allLabel="Money in and out"
          values={list(filters.kind)}
          onChange={(v) => set({ kind: v.join(",") })}
          options={[
            { value: "deposit", label: "Money in" },
            { value: "withdrawal", label: "Money out" },
            { value: "transfer", label: "Transfers" },
          ]}
        />
        <MultiCombobox
          aria-label="Status"
          allLabel="Any status"
          values={statuses}
          onChange={(v) => set({ status: v.join(",") })}
          options={[
            { value: "unreviewed", label: "Not reviewed", group: "Review" },
            { value: "reviewed", label: "Reviewed", group: "Review" },
            { value: "has_receipt", label: "Has a receipt", group: "Receipts" },
            { value: "no_receipt", label: "No receipt", group: "Receipts" },
            { value: "duplicates", label: "Possible duplicates", group: "To sort out" },
            { value: "no_account", label: "Account not chosen", group: "To sort out" },
            { value: "transfers", label: "Possible transfers", group: "To sort out" },
          ]}
        />
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search descriptions"
            placeholder="Search descriptions"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="ps-9"
          />
          {pending ? (
            <Spinner className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          ) : null}
        </div>
      </div>

      {duplicateCount > 0 && !statuses.includes("duplicates") ? (
        <div className="fade-in-0 flex animate-in flex-wrap items-center gap-3 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3 sm:px-5">
          <Copy className="size-4 shrink-0 text-warning" />
          <p className="min-w-0 flex-1 text-sm">
            <span className="font-medium">
              {duplicateCount === 1
                ? "1 possible duplicate"
                : `${duplicateCount} possible duplicates`}
            </span>
            <span className="text-muted-foreground">
              {" "}
              from your bank. They're highlighted below: open one to merge it or keep both.
            </span>
          </p>
          <Button size="sm" variant="outline" onClick={() => set({ status: "duplicates" })}>
            Show only these
          </Button>
        </div>
      ) : null}

      {ruleSuggestionCount > 0 ? (
        <div className="fade-in-0 flex animate-in flex-wrap items-center gap-3 rounded-2xl border bg-card px-4 py-3 shadow-xs sm:px-5">
          <Lightbulb className="size-4 shrink-0 text-primary" />
          <p className="min-w-0 flex-1 text-sm">
            <span className="font-medium">
              {ruleSuggestionCount === 1
                ? "1 rule suggested"
                : `${ruleSuggestionCount} rules suggested`}
            </span>
            <span className="text-muted-foreground">
              {" "}
              for payees you keep categorizing the same way.
            </span>
          </p>
          <Button asChild size="sm" variant="outline">
            <Link href={`/o/${ctx.slug}/banking/rules`}>See suggestions</Link>
          </Button>
        </div>
      ) : null}

      {transferCount > 0 && !statuses.includes("transfers") ? (
        <div className="fade-in-0 flex animate-in flex-wrap items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3 sm:px-5">
          <ArrowRightLeft className="size-4 shrink-0 text-primary" />
          <p className="min-w-0 flex-1 text-sm">
            <span className="font-medium">
              {transferCount === 1 ? "1 possible transfer" : `${transferCount} possible transfers`}
            </span>
            <span className="text-muted-foreground">
              {" "}
              between your accounts. Match them so the money isn't counted as spent and earned.
            </span>
          </p>
          <Button size="sm" variant="outline" onClick={() => set({ status: "transfers" })}>
            Show only these
          </Button>
        </div>
      ) : null}

      {needsAccountCount > 0 && !statuses.includes("no_account") ? (
        <div className="fade-in-0 flex animate-in flex-wrap items-center gap-3 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3 sm:px-5">
          <Landmark className="size-4 shrink-0 text-warning" />
          <p className="min-w-0 flex-1 text-sm">
            <span className="font-medium">
              {needsAccountCount === 1
                ? "1 transaction doesn't say which account paid"
                : `${needsAccountCount} transactions don't say which account paid`}
            </span>
            <span className="text-muted-foreground">
              {" "}
              (usually from an import). Open one and choose the bank or card account.
            </span>
          </p>
          <Button size="sm" variant="outline" onClick={() => set({ status: "no_account" })}>
            Show only these
          </Button>
        </div>
      ) : null}

      {optimisticRows.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-10 text-center">
          <p className="font-medium">
            {hasAny ? "No transactions match these filters." : "No transactions yet."}
          </p>
          <p className="mt-1 text-muted-foreground text-sm">
            {hasAny
              ? "Try another account, type or search."
              : "Add money that came in or went out, and it'll appear here. Bank imports will add them automatically later."}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
          <div
            className={cn(
              "hidden gap-4 border-b bg-muted/30 px-5 py-2.5 font-medium text-muted-foreground text-xs uppercase tracking-wider lg:grid",
              ROW_GRID,
            )}
          >
            {selectAll}
            <span>Date</span>
            <span>Description</span>
            <span>Account</span>
            <span>Category</span>
            <span className="text-end">Amount</span>
            <span className="text-end">Status</span>
          </div>
          <div className="flex items-center gap-3 border-b bg-muted/30 px-4 py-2.5 text-muted-foreground text-xs sm:px-5 lg:hidden">
            {selectAll}
            Select all on this page
          </div>
          <ul className="divide-y">
            {optimisticRows.map((row, i) => (
              <TransactionRow
                key={row.id}
                row={row}
                index={i}
                ctx={ctx}
                filterAccount={filterAccount}
                contactName={row.contactId ? contactNames.get(row.contactId) : undefined}
                picked={picked.has(row.id)}
                onTogglePicked={() => togglePicked(row.id)}
                onEdit={(r) => setDialog({ mode: "edit", row: r })}
                onCopy={() => setDialog({ mode: "copy", row })}
                onRemove={() => setRemoving(row)}
                onToggleReviewed={() => toggleReviewed(row)}
                onReviewDuplicate={() => setReviewing(row)}
                onReviewTransfer={() => setTransferring(row)}
                onRecordInvoicePayment={() => setInvoicing(row)}
                onCategoryCreated={addCategory}
              />
            ))}
          </ul>
        </div>
      )}

      {optimisticRows.length ? footer : null}

      <DuplicateReviewDialog row={reviewing} ctx={ctx} onClose={() => setReviewing(null)} />
      <TransferReviewDialog row={transferring} ctx={ctx} onClose={() => setTransferring(null)} />
      {ctx.invoicingOn ? (
        <InvoicePaymentDialog row={invoicing} ctx={ctx} onClose={() => setInvoicing(null)} />
      ) : null}
      <SelectionBar
        selected={optimisticRows.filter((r) => picked.has(r.id))}
        ctx={ctx}
        onClear={() => setPicked(new Set())}
      />

      <TransactionDialog
        key={dialogKey}
        state={dialog}
        onClose={() => setDialog(null)}
        // Showing one transaction: follow it to the entry that replaced it.
        onSaved={(id) => {
          if (filters.entry) set({ entry: id });
        }}
        ctx={ctx}
        onCategoryCreated={addCategory}
      />
      <RemoveDialog row={removing} ctx={ctx} onClose={() => setRemoving(null)} />
    </div>
  );
}

/** "Remove this transaction?" from a row's menu. It's reversed, so the journal keeps a record. */
function RemoveDialog({
  row,
  ctx,
  onClose,
}: {
  row: TxRow | null;
  ctx: TxFormContext;
  onClose: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const name = (id?: string) => (id ? (ctx.accountNames[id] ?? "Unknown account") : "");

  function remove() {
    if (!row) return;
    startTransition(async () => {
      const result = await deleteTransactionAction(ctx.slug, row.id);
      if (result.ok) {
        toast.success("Transaction removed", {
          description: "It stays in the journal as a reversed entry, for your records.",
        });
        onClose();
      } else toast.error(result.message);
    });
  }

  return (
    <Dialog open={row !== null} onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent>
        {row ? (
          <>
            <DialogHeader>
              <DialogTitle>Remove this transaction?</DialogTitle>
              <DialogDescription>
                <span className="font-medium text-foreground">
                  {row.memo || name(row.splits[0]?.accountId) || row.number}
                </span>
                , {formatDate(row.date, ctx.locale, "long")},{" "}
                {formatMoney(row.amount, row.currency, ctx.locale)}. It comes off your reports and
                stays in the journal as a reversed entry, for your records.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
                Cancel
              </Button>
              <Button type="button" variant="destructive" onClick={remove} disabled={pending}>
                {pending ? <Spinner /> : <Trash2 />}
                Remove transaction
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

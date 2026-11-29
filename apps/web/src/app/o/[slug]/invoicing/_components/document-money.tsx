"use client";

import { Landmark, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Amount } from "@/components/accounting/amount";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  depositCandidatesAction,
  matchDepositAction,
  recordRefundAction,
  refundOptionsAction,
} from "../money-actions";

const METHODS = [
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "card", label: "Card" },
  { value: "cash", label: "Cash" },
  { value: "cheque", label: "Cheque" },
  { value: "other", label: "Other" },
];

type MoneyAccount = { id: string; name: string; code: string | null; currency: string | null };

type Props = {
  slug: string;
  documentId: string;
  numberText: string;
  currency: string;
  locale: string;
  today: string;
  moneyAccounts: MoneyAccount[];
  /** Open and payable: a bank deposit can be recorded against it. */
  canMatchDeposit: boolean;
  /** Issued with payments to refund, or a credit note with credit left. */
  canRefund: boolean;
  isCreditNote: boolean;
  /** Development previews: data instead of asking the server, and a dialog open to start. */
  preview?: {
    deposits?: Candidate[];
    refund?: Options;
    open?: "deposit" | "refund";
  };
};

/** "Match a bank deposit" and "Record a refund" for a document's sidebar. */
export function DocumentMoney(props: Props) {
  const [dialog, setDialog] = useState<"deposit" | "refund" | null>(props.preview?.open ?? null);
  if (!props.canMatchDeposit && !props.canRefund) return null;
  return (
    <section className="grid gap-2">
      <h2 className="font-semibold text-sm">Money</h2>
      {props.canMatchDeposit ? (
        <Button variant="outline" className="justify-start" onClick={() => setDialog("deposit")}>
          <Landmark />
          Match a bank deposit
        </Button>
      ) : null}
      {props.canRefund ? (
        <Button variant="outline" className="justify-start" onClick={() => setDialog("refund")}>
          <Undo2 />
          {props.isCreditNote ? "Pay out unused credit" : "Record a refund"}
        </Button>
      ) : null}
      {dialog === "deposit" ? <DepositDialog {...props} onClose={() => setDialog(null)} /> : null}
      {dialog === "refund" ? <RefundDialog {...props} onClose={() => setDialog(null)} /> : null}
    </section>
  );
}

type Candidate = Awaited<ReturnType<typeof depositCandidatesAction>>[number];

/** Bank deposits that could be this invoice's payment; picking one records it, no new entry. */
function DepositDialog(props: Props & { onClose: () => void }) {
  const router = useRouter();
  const [anyAmount, setAnyAmount] = useState(false);
  const [rows, setRows] = useState<Candidate[] | null>(null);
  const [chosen, setChosen] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    const sample = props.preview?.deposits;
    if (sample) {
      const shown = anyAmount ? sample : sample.slice(0, 1);
      setRows(shown);
      setChosen(shown[0]?.entryId ?? "");
      return;
    }
    setRows(null);
    depositCandidatesAction(props.slug, props.documentId, anyAmount)
      .then((r) => {
        if (!live) return;
        setRows(r);
        setChosen((c) => (r.some((x) => x.entryId === c) ? c : (r[0]?.entryId ?? "")));
      })
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [props.slug, props.documentId, anyAmount, props.preview?.deposits]);

  return (
    <Dialog open onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Match a bank deposit</DialogTitle>
          <DialogDescription>
            Already in Banking? Record it as the payment for {props.numberText}. The deposit stays
            where it is and nothing is counted twice.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {rows === null ? (
            <div className="grid gap-2">
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
          ) : rows.length === 0 ? (
            <p className="rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground text-sm">
              {anyAmount
                ? `No ${props.currency} deposits on or after the invoice date that aren't already matched.`
                : `No deposit of exactly what's owed yet. Import or sync your bank, or show smaller deposits for a part payment.`}
            </p>
          ) : (
            <div
              role="radiogroup"
              aria-label="Deposits"
              className="-m-1 grid max-h-80 grid-cols-[minmax(0,1fr)] gap-2 overflow-y-auto p-1"
            >
              {rows.map((r) => (
                <label
                  key={r.entryId}
                  className={cn(
                    "flex cursor-pointer items-start justify-between gap-3 rounded-xl border px-4 py-3 transition-colors hover:border-foreground/30",
                    chosen === r.entryId && "border-primary bg-primary/5 ring-1 ring-primary",
                  )}
                >
                  <input
                    type="radio"
                    name="deposit"
                    value={r.entryId}
                    checked={chosen === r.entryId}
                    onChange={() => setChosen(r.entryId)}
                    className="sr-only"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{r.description || "Deposit"}</span>
                    <span className="block text-muted-foreground text-xs">
                      {r.date} · {r.accountName}
                      {r.categories.length ? ` · now in ${r.categories.join(", ")}` : ""}
                    </span>
                    {r.discount && r.discount !== "0" && !/^0(\.0+)?$/.test(r.discount) ? (
                      <span className="mt-1 block text-primary text-xs">
                        Paid early: settles it with a discount of{" "}
                        <Amount
                          value={r.discount}
                          currency={props.currency}
                          locale={props.locale}
                        />
                      </span>
                    ) : null}
                  </span>
                  <Amount
                    value={r.amount}
                    currency={r.currency}
                    locale={props.locale}
                    className="shrink-0 text-sm"
                  />
                </label>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <span id="deposit-any" className="text-muted-foreground text-sm">
              Show smaller deposits too (a part payment)
            </span>
            <Switch
              aria-labelledby="deposit-any"
              checked={anyAmount}
              onCheckedChange={setAnyAmount}
            />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={props.onClose}>
            Cancel
          </Button>
          <Button
            disabled={pending || !chosen}
            onClick={() =>
              start(async () => {
                const result = await matchDepositAction(props.slug, props.documentId, chosen);
                if (!result.ok) {
                  toast.error(result.message);
                  return;
                }
                toast.success(
                  result.status === "paid"
                    ? `${props.numberText} is paid`
                    : "Deposit recorded as a payment",
                );
                props.onClose();
                router.refresh();
              })
            }
          >
            {pending ? "Recording…" : "Record as payment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Options = Awaited<ReturnType<typeof refundOptionsAction>>;

/** Money paid back outside Stripe: a payment refunded, or a credit note's unused credit. */
function RefundDialog(props: Props & { onClose: () => void }) {
  const router = useRouter();
  const [options, setOptions] = useState<Options | null>(null);
  const [values, setValues] = useState({
    paymentId: "",
    amount: "",
    paidOn: props.today,
    method: "bank_transfer",
    accountId: "",
    reference: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = (key: keyof typeof values, value: string) =>
    setValues((v) => ({ ...v, [key]: value }));
  const accounts = props.moneyAccounts.filter((a) => !a.currency || a.currency === props.currency);

  useEffect(() => {
    let live = true;
    const sample = props.preview?.refund;
    (sample ? Promise.resolve(sample) : refundOptionsAction(props.slug, props.documentId)).then(
      (o) => {
        if (!live) return;
        setOptions(o);
        if (o.kind === "payments" && o.payments[0]) {
          const p = o.payments[0];
          setValues((v) => ({ ...v, paymentId: p.id, amount: trim(p.refundable) }));
        } else if (o.kind === "credit") {
          setValues((v) => ({ ...v, amount: trim(o.left) }));
        }
      },
    );
    return () => {
      live = false;
    };
  }, [props.slug, props.documentId, props.preview?.refund]);

  const payment =
    options?.kind === "payments" ? options.payments.find((p) => p.id === values.paymentId) : null;
  const left = options?.kind === "credit" ? options.left : (payment?.refundable ?? null);

  return (
    <Dialog open onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {props.isCreditNote ? "Pay out unused credit" : "Record a refund"}
          </DialogTitle>
          <DialogDescription>
            {props.isCreditNote
              ? `Money you paid back to the customer for credit on ${props.numberText} they won't use.`
              : `Money you paid back outside Stripe for ${props.numberText}. The invoice owes that amount again: issue a credit note first if the customer shouldn't owe it.`}
          </DialogDescription>
        </DialogHeader>
        {options === null ? (
          <div className="grid gap-2">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : options.kind === "none" ? (
          <p className="text-muted-foreground text-sm">{options.reason}</p>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const result = await recordRefundAction(props.slug, props.documentId, {
                  ...values,
                  paymentId: values.paymentId || null,
                });
                if (!result.ok) {
                  setErrors(result.errors ?? {});
                  if (!result.errors) toast.error(result.message);
                  return;
                }
                setErrors({});
                toast.success("Refund recorded");
                props.onClose();
                router.refresh();
              });
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              {options.kind === "payments" ? (
                <Field
                  label="Payment refunded"
                  htmlFor="refund-payment"
                  error={errors.paymentId}
                  className="sm:col-span-2"
                >
                  <Combobox
                    id="refund-payment"
                    options={options.payments.map((p) => ({
                      value: p.id,
                      label: `${p.paidOn} · ${trim(p.amount)} ${props.currency}`,
                      description: `${trim(p.refundable)} can be refunded`,
                    }))}
                    value={values.paymentId}
                    onChange={(v) => {
                      const p = options.payments.find((x) => x.id === v);
                      setValues((s) => ({
                        ...s,
                        paymentId: v,
                        amount: p ? trim(p.refundable) : s.amount,
                      }));
                    }}
                    searchable={false}
                  />
                </Field>
              ) : null}
              <Field
                label={`Amount (${props.currency})`}
                htmlFor="refund-amount"
                error={errors.amount}
                hint={left ? `Up to ${trim(left)}.` : undefined}
              >
                <Input
                  id="refund-amount"
                  inputMode="decimal"
                  value={values.amount}
                  onChange={(e) => set("amount", e.target.value)}
                  className="tabular"
                />
              </Field>
              <Field label="Date paid back" htmlFor="refund-date" error={errors.paidOn}>
                <Input
                  id="refund-date"
                  type="date"
                  value={values.paidOn}
                  onChange={(e) => set("paidOn", e.target.value)}
                />
              </Field>
              <Field
                label="From"
                htmlFor="refund-account"
                error={errors.accountId}
                hint={
                  accounts.length
                    ? undefined
                    : `Add a ${props.currency} bank or cash account under Accounting first.`
                }
              >
                <Combobox
                  id="refund-account"
                  options={accounts.map((a) => ({
                    value: a.id,
                    label: a.name,
                    description: a.currency ?? undefined,
                  }))}
                  value={values.accountId}
                  onChange={(v) => set("accountId", v)}
                  placeholder="Bank or cash account"
                  invalid={Boolean(errors.accountId)}
                />
              </Field>
              <Field label="Paid by" htmlFor="refund-method" error={errors.method}>
                <Combobox
                  id="refund-method"
                  options={METHODS}
                  value={values.method}
                  onChange={(v) => set("method", v)}
                  searchable={false}
                />
              </Field>
              <Field
                label="Reference"
                htmlFor="refund-ref"
                hint="Optional: the transfer or cheque number."
                className="sm:col-span-2"
              >
                <Input
                  id="refund-ref"
                  value={values.reference}
                  onChange={(e) => set("reference", e.target.value)}
                />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={props.onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Recording…" : "Record refund"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** "120.5000" → "120.50". */
function trim(value: string): string {
  const [whole, frac = ""] = value.split(".");
  const kept = frac.replace(/0+$/, "");
  return kept.length ? `${whole}.${kept.padEnd(2, "0")}` : (whole ?? "0");
}

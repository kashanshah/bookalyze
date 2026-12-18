"use client";

import {
  type CancelPolicy,
  firstRecurringOn,
  formatMoney,
  type RecurringCollection,
  type RecurringFrequency,
  recurringLabel,
  recurringPreview,
  subscriptionConsentText,
} from "@bookalyze/core";
import {
  ArrowUpRight,
  CalendarClock,
  CalendarX,
  FileText,
  MoreHorizontal,
  Pause,
  PencilLine,
  Play,
  Plus,
  Repeat,
  Trash2,
  Infinity as Unlimited,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-card";
import { Combobox } from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { formatDate } from "@/lib/dates";
import { saveRecurringAction, setRecurringStateAction } from "../actions";

export type RecurringListRow = {
  id: string;
  name: string;
  contactId: string;
  contactName: string | null;
  frequency: string;
  every: number;
  startsOn: string;
  nextOn: string | null;
  endsOn: string | null;
  remaining: number | null;
  autoSend: boolean;
  status: string;
  preview: string[];
  runs: number;
  currency: string;
  lineCount: number;
  lastInvoice: { id: string; numberText: string | null; total: string; currency: string } | null;
  /** `subscription`: the customer subscribes once and each invoice is paid with their card. */
  collection: RecurringCollection;
  cancelPolicy: CancelPolicy;
  subscriptionStatus: string | null;
  cardLabel: string | null;
  /** YYYY-MM-DD. */
  cancelledAt: string | null;
  cancelledBy: string | null;
};

type Customer = { id: string; name: string; email: string | null };
type InvoiceOption = {
  id: string;
  label: string;
  contactId: string | null;
  contactName: string | null;
  total: string;
  currency: string;
  /** YYYY-MM-DD. */
  issueDate?: string | null;
  /** Issued and unpaid: a subscription can start with it. */
  canStart?: boolean;
};

const SUBSCRIPTIONS_GUIDE = "https://bookalyze.com/guides/invoicing-subscriptions";

export const FREQUENCIES: { value: RecurringFrequency; label: string }[] = [
  { value: "week", label: "Weeks" },
  { value: "month", label: "Months" },
  { value: "quarter", label: "Quarters" },
  { value: "year", label: "Years" },
];

/** The schedules, with what each makes next, and the dialog to set one up or change it. */
export function RecurringList({
  slug,
  locale,
  today,
  startFrom,
  startAsSubscription = false,
  cardPayments,
  companyName,
  rows,
  customers,
  invoices,
  presets,
}: {
  slug: string;
  locale: string;
  today: string;
  /** An invoice to start a new schedule from (the document's "Repeat on a schedule"). */
  startFrom: string | null;
  /** The invoice's "Make it a subscription": the new schedule starts as one. */
  startAsSubscription?: boolean;
  /** Stripe takes card payments, so schedules can be subscriptions. */
  cardPayments: boolean;
  /** How the company is named on its invoices, for the terms the customer sees. */
  companyName: string;
  rows: RecurringListRow[];
  customers: Customer[];
  invoices: InvoiceOption[];
  presets: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const fromInvoice = startFrom ? invoices.find((i) => i.id === startFrom) : undefined;
  const [editing, setEditing] = useState<RecurringListRow | "new" | null>(
    fromInvoice ? "new" : null,
  );
  const [deleting, setDeleting] = useState<RecurringListRow | null>(null);
  const base = `/o/${slug}/invoicing`;

  const act = (row: RecurringListRow, state: "pause" | "resume" | "delete") =>
    start(async () => {
      const result = await setRecurringStateAction(slug, row.id, state);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(
        state === "pause"
          ? `${row.name} paused`
          : state === "resume"
            ? `${row.name} resumed${"nextOn" in result && result.nextOn ? `; next on ${formatDate(result.nextOn, locale)}` : ""}`
            : isRunningSubscription(row)
              ? `${row.name} cancelled. The customer's card won't be charged again.`
              : row.runs > 0
                ? `${row.name} stopped. The invoices it made are kept.`
                : `${row.name} deleted`,
      );
      setDeleting(null);
      router.refresh();
    });

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          {rows.length === 0
            ? "No schedules yet."
            : `${rows.filter((r) => r.status === "active").length} running`}
        </p>
        <Button onClick={() => setEditing("new")} disabled={pending}>
          <Plus />
          New schedule
        </Button>
      </div>

      {rows.length === 0 ? (
        <div className="grid justify-items-center gap-3 rounded-2xl border border-dashed px-6 py-14 text-center">
          <span className="grid size-11 place-items-center rounded-full bg-primary/10 text-primary">
            <CalendarClock className="size-5" />
          </span>
          <p className="font-medium">Repeat an invoice on a schedule, or bill a subscription</p>
          <p className="max-w-md text-muted-foreground text-sm">
            Pick an invoice you&apos;ve already made (or a preset), choose how often, and whether
            each one is emailed straight away or kept as a draft for you to check. Or make it a
            subscription: your customer subscribes once by card and every invoice pays itself.
          </p>
          <Button variant="outline" onClick={() => setEditing("new")}>
            Set one up
          </Button>
        </div>
      ) : (
        <ul className="divide-y rounded-2xl border bg-card">
          {rows.map((row) => (
            <li key={row.id} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:p-5">
              <div className="grid min-w-0 gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-medium">{row.name}</p>
                  <StatusBadge
                    status={row.subscriptionStatus === "cancelled" ? "cancelled" : row.status}
                  />
                  {row.collection === "subscription" ? (
                    <Badge variant="primary">
                      <Repeat /> Subscription
                    </Badge>
                  ) : null}
                </div>
                <p className="text-muted-foreground text-sm">
                  {row.contactName ?? "A customer"} ·{" "}
                  {recurringLabel(row.frequency as RecurringFrequency, row.every)}
                  {row.collection === "subscription"
                    ? row.cancelPolicy === "anytime"
                      ? " · customer can cancel any time"
                      : " · fixed term, customer can't cancel"
                    : row.autoSend
                      ? " · emailed"
                      : " · kept as drafts"}
                </p>
                {row.collection === "subscription" ? (
                  <p className="text-sm">{subscriptionLine(row, locale)}</p>
                ) : null}
                <p className="text-sm">
                  {row.status === "active" && row.nextOn ? (
                    <>
                      Next on <span className="font-medium">{formatDate(row.nextOn, locale)}</span>
                      {row.preview.length > 1 ? (
                        <span className="text-muted-foreground">
                          , then{" "}
                          {row.preview
                            .slice(1)
                            .map((d) => formatDate(d, locale))
                            .join(", ")}
                        </span>
                      ) : null}
                    </>
                  ) : row.status === "paused" ? (
                    <span className="text-muted-foreground">
                      Paused. Resume it to carry on from the next date.
                    </span>
                  ) : row.subscriptionStatus === "cancelled" ? null : (
                    <span className="text-muted-foreground">Finished.</span>
                  )}
                </p>
                <p className="text-muted-foreground text-xs">
                  {row.runs === 0
                    ? "No invoices made yet"
                    : `${row.runs} ${row.runs === 1 ? "invoice" : "invoices"} made`}
                  {row.lastInvoice ? (
                    <>
                      {" · last "}
                      <Link
                        href={`${base}/documents/${row.lastInvoice.id}`}
                        className="text-foreground hover:underline"
                      >
                        {row.lastInvoice.numberText ?? "draft"}
                      </Link>{" "}
                      for {formatMoney(row.lastInvoice.total, row.lastInvoice.currency, locale)}
                    </>
                  ) : null}
                  {row.remaining !== null && row.status !== "ended"
                    ? ` · ${row.remaining} to go`
                    : row.endsOn && row.status !== "ended"
                      ? ` · until ${formatDate(row.endsOn, locale)}`
                      : ""}
                </p>
              </div>
              <div className="flex items-start gap-1 sm:justify-end">
                {row.status !== "ended" ? (
                  <Button variant="outline" size="sm" onClick={() => setEditing(row)}>
                    <PencilLine />
                    Edit
                  </Button>
                ) : null}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`More for ${row.name}`}
                      disabled={pending}
                    >
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    {row.status === "active" ? (
                      <DropdownMenuItem onSelect={() => act(row, "pause")}>
                        <Pause /> Pause
                      </DropdownMenuItem>
                    ) : null}
                    {row.status === "paused" ? (
                      <DropdownMenuItem onSelect={() => act(row, "resume")}>
                        <Play /> Resume
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onSelect={() => setDeleting(row)}
                    >
                      <Trash2 />{" "}
                      {isRunningSubscription(row)
                        ? "Cancel subscription…"
                        : row.runs > 0
                          ? "Stop for good…"
                          : "Delete…"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing ? (
        <ScheduleDialog
          key={editing === "new" ? "new" : editing.id}
          slug={slug}
          locale={locale}
          today={today}
          row={editing === "new" ? null : editing}
          fromInvoice={editing === "new" ? (fromInvoice ?? null) : null}
          customers={customers}
          invoices={invoices}
          presets={presets}
          cardPayments={cardPayments}
          companyName={companyName}
          asSubscription={editing === "new" && startAsSubscription}
          onClose={() => {
            setEditing(null);
            if (startFrom) router.replace(`${base}/recurring`);
          }}
        />
      ) : null}

      <Dialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {deleting && isRunningSubscription(deleting)
                ? `Cancel ${deleting.name}?`
                : deleting && deleting.runs > 0
                  ? `Stop ${deleting.name}?`
                  : `Delete ${deleting?.name}?`}
            </DialogTitle>
            <DialogDescription>
              {deleting && isRunningSubscription(deleting)
                ? `${deleting.contactName ?? "The customer"}'s card won't be charged again and no more invoices will be made. Invoices already made stay as they are. Their invoice pages will say you ended it; let them know too. This can't be undone.`
                : deleting && deleting.runs > 0
                  ? "No more invoices will be made. The ones it already made stay as they are, and the schedule stays listed as finished."
                  : "No invoices will be made. This can't be undone."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Keep it
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => deleting && act(deleting, "delete")}
            >
              {deleting && isRunningSubscription(deleting)
                ? "Cancel subscription"
                : deleting && deleting.runs > 0
                  ? "Stop it"
                  : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function isRunningSubscription(row: RecurringListRow): boolean {
  return (
    row.collection === "subscription" &&
    row.subscriptionStatus === "active" &&
    row.status !== "ended"
  );
}

/** Where a subscription stands, for the company. */
function subscriptionLine(row: RecurringListRow, locale: string): string {
  if (row.subscriptionStatus === "cancelled") {
    const on = row.cancelledAt ? ` on ${formatDate(row.cancelledAt, locale)}` : "";
    return row.cancelledBy === "customer"
      ? `Cancelled by the customer${on}.`
      : `Cancelled by you${on}.`;
  }
  if (row.subscriptionStatus === "active") {
    return `Subscribed${row.cardLabel ? `, paying with ${row.cardLabel}` : ""}. Each invoice is paid automatically.`;
  }
  if (row.status === "ended") return "Finished before the customer subscribed.";
  return row.runs > 0
    ? "Waiting for the customer to subscribe on their invoice page."
    : "The customer subscribes on the first invoice's page.";
}

function StatusBadge({ status }: { status: string }) {
  if (status === "active") return <Badge variant="success">Running</Badge>;
  if (status === "paused") return <Badge variant="warning">Paused</Badge>;
  if (status === "cancelled") return <Badge variant="secondary">Cancelled</Badge>;
  return <Badge variant="secondary">Finished</Badge>;
}

/** Setting up a schedule, or changing one. */
function ScheduleDialog({
  slug,
  locale,
  today,
  row,
  fromInvoice,
  customers,
  invoices,
  presets,
  cardPayments,
  companyName,
  asSubscription = false,
  onClose,
}: {
  slug: string;
  locale: string;
  today: string;
  row: RecurringListRow | null;
  fromInvoice: InvoiceOption | null;
  customers: Customer[];
  invoices: InvoiceOption[];
  presets: { id: string; name: string }[];
  cardPayments: boolean;
  companyName: string;
  asSubscription?: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [values, setValues] = useState(() => ({
    name: row?.name ?? (fromInvoice ? `${fromInvoice.contactName ?? "Customer"} monthly` : ""),
    contactId: row?.contactId ?? fromInvoice?.contactId ?? "",
    // "" keeps what an existing schedule bills; "doc:…" or "preset:…" picks something new.
    source: row ? "" : fromInvoice ? `doc:${fromInvoice.id}` : "",
    frequency: (row?.frequency ?? "month") as RecurringFrequency,
    every: String(row?.every ?? 1),
    startsOn: row?.startsOn ?? today,
    end: (row?.remaining !== null && row?.remaining !== undefined
      ? "after"
      : row?.endsOn
        ? "on"
        : "never") as "never" | "after" | "on",
    count: row?.remaining !== null && row?.remaining !== undefined ? String(row.remaining) : "12",
    endsOn: row?.endsOn ?? "",
    autoSend: row?.autoSend ?? true,
    collection: (row?.collection ??
      (asSubscription ? "subscription" : "invoice")) as RecurringCollection,
    cancelPolicy: (row?.cancelPolicy ?? "anytime") as CancelPolicy,
    // From an invoice's "Make it a subscription": that invoice is the first one.
    firstInvoice: !row && asSubscription && Boolean(fromInvoice?.canStart),
  }));
  const subscribed = row?.collection === "subscription" && row.subscriptionStatus === "active";
  const set = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const every = Math.max(1, Math.min(52, Number.parseInt(values.every, 10) || 1));
  // The invoice a new subscription can start with: the one it copies, if it's issued and unpaid.
  const sourceInvoice = values.source.startsWith("doc:")
    ? invoices.find((i) => `doc:${i.id}` === values.source)
    : undefined;
  const startInvoice =
    !row &&
    values.collection === "subscription" &&
    sourceInvoice?.canStart &&
    sourceInvoice.issueDate
      ? sourceInvoice
      : null;
  const firstInvoice = Boolean(startInvoice && values.firstInvoice);
  const startsOn =
    firstInvoice && startInvoice?.issueDate ? startInvoice.issueDate : values.startsOn;
  const validStart = /^\d{4}-\d{2}-\d{2}$/.test(startsOn);
  // Where the dates start: that invoice's own date (it's the first), or the first run from today.
  const firstOn = firstInvoice
    ? startsOn
    : firstRecurringOn({ startsOn, frequency: values.frequency, every }, today);
  const scheduleNow = {
    startsOn,
    frequency: values.frequency,
    every,
    endsOn: values.end === "on" && values.endsOn ? values.endsOn : null,
    remaining: values.end === "after" ? Math.max(0, Number.parseInt(values.count, 10) || 0) : null,
  };
  // The invoices still to be made (after the first, when an existing invoice is the first).
  const preview = validStart
    ? recurringPreview(scheduleNow, firstOn, firstInvoice ? 5 : 4).slice(firstInvoice ? 1 : 0)
    : [];
  // Every run, for a subscription's terms ("until 1 Oct 2027 (11 more payments)").
  const allDates =
    validStart && values.collection === "subscription"
      ? recurringPreview(scheduleNow, firstOn, values.end === "never" ? 2 : 2000)
      : [];

  const sourceOptions = [
    ...(row ? [{ value: "", label: "Keep what it bills now" }] : []),
    ...invoices
      .filter((i) => !values.contactId || !i.contactId || i.contactId === values.contactId)
      .map((i) => ({
        value: `doc:${i.id}`,
        label: `${i.label} · ${formatMoney(i.total, i.currency, locale)}`,
        description: i.contactName ?? undefined,
      })),
    ...presets.map((p) => ({ value: `preset:${p.id}`, label: p.name, description: "Preset" })),
  ];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{row ? `Change ${row.name}` : "New recurring schedule"}</DialogTitle>
          <DialogDescription>
            Each invoice copies the lines, terms and notes of the one you pick, dated the day
            it&apos;s made.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const [kind, sourceId] = values.source.split(":");
              const result = await saveRecurringAction(
                slug,
                {
                  name: values.name,
                  contactId: values.contactId,
                  sourceDocumentId: kind === "doc" ? sourceId : null,
                  presetId: kind === "preset" ? sourceId : null,
                  frequency: values.frequency,
                  every,
                  startsOn,
                  end: values.end,
                  // The server counts the invoices already made against the total.
                  count:
                    values.end === "after"
                      ? row
                        ? (Number.parseInt(values.count, 10) || 0) + row.runs
                        : values.count
                      : null,
                  endsOn: values.end === "on" ? values.endsOn : null,
                  autoSend: values.autoSend,
                  collection: values.collection,
                  cancelPolicy: values.cancelPolicy,
                  firstInvoice,
                },
                row?.id ?? null,
              );
              if (!result.ok) {
                setErrors(result.errors ?? {});
                if (!result.errors) toast.error(result.message);
                return;
              }
              if (firstInvoice && startInvoice) {
                const doc = startInvoice;
                toast.success(`${doc.label} now asks the customer to subscribe`, {
                  description: `Send it again so they see it.${result.nextOn ? ` The next invoice is made on ${formatDate(result.nextOn, locale)}.` : ""}`,
                  action: {
                    label: `Open ${doc.label}`,
                    onClick: () => router.push(`/o/${slug}/invoicing/documents/${doc.id}`),
                  },
                });
              } else {
                toast.success(
                  result.nextOn
                    ? `Saved. The next invoice is made on ${formatDate(result.nextOn, locale)}.`
                    : "Saved.",
                );
              }
              onClose();
              router.refresh();
            });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Customer" htmlFor="rec-customer" error={errors.contactId}>
              <Combobox
                id="rec-customer"
                options={customers.map((c) => ({
                  value: c.id,
                  label: c.name,
                  description: c.email ?? undefined,
                }))}
                value={values.contactId}
                onChange={(v) => set("contactId", v)}
                placeholder="Choose a customer"
                invalid={Boolean(errors.contactId)}
              />
            </Field>
            <Field
              label="Name"
              htmlFor="rec-name"
              error={errors.name}
              hint="For you, e.g. Monthly retainer."
            >
              <Input
                id="rec-name"
                value={values.name}
                onChange={(e) => set("name", e.target.value)}
                aria-invalid={Boolean(errors.name)}
              />
            </Field>
            <Field
              label="Bill the same as"
              htmlFor="rec-source"
              className="sm:col-span-2"
              error={errors.sourceDocumentId ?? errors.presetId}
              hint={
                sourceOptions.length === 0
                  ? "Make an invoice or save a preset first."
                  : "An invoice you've made, or a preset."
              }
            >
              <Combobox
                id="rec-source"
                options={sourceOptions}
                value={values.source}
                onChange={(v) => set("source", v)}
                placeholder="Choose an invoice or preset"
                invalid={Boolean(errors.sourceDocumentId ?? errors.presetId)}
              />
            </Field>
            <Field label="Every" htmlFor="rec-every" error={errors.every}>
              <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
                <Input
                  id="rec-every"
                  inputMode="numeric"
                  className="tabular"
                  value={values.every}
                  onChange={(e) => set("every", e.target.value)}
                />
                <Combobox
                  id="rec-frequency"
                  options={FREQUENCIES}
                  value={values.frequency}
                  onChange={(v) => set("frequency", v as RecurringFrequency)}
                  searchable={false}
                />
              </div>
            </Field>
            <Field
              label="First invoice on"
              htmlFor="rec-start"
              error={errors.startsOn}
              hint={
                firstInvoice && startInvoice
                  ? `${startInvoice.label}'s date. Later ones fall on the same day.`
                  : "Later ones fall on the same day of the month (or the last day, in shorter months)."
              }
            >
              <Input
                id="rec-start"
                type="date"
                value={startsOn}
                disabled={firstInvoice}
                onChange={(e) => set("startsOn", e.target.value)}
              />
            </Field>
            <Field label="Ends" htmlFor="rec-end" error={errors.end}>
              <Combobox
                id="rec-end"
                options={[
                  { value: "never", label: "When I stop it" },
                  { value: "after", label: "After a number of invoices" },
                  { value: "on", label: "On a date" },
                ]}
                value={values.end}
                onChange={(v) => set("end", v as "never" | "after" | "on")}
                searchable={false}
              />
            </Field>
            {values.end === "after" ? (
              <Field
                label={row ? "Invoices still to make" : "How many invoices"}
                htmlFor="rec-count"
                error={errors.count}
              >
                <Input
                  id="rec-count"
                  inputMode="numeric"
                  className="tabular"
                  value={values.count}
                  onChange={(e) => set("count", e.target.value)}
                />
              </Field>
            ) : values.end === "on" ? (
              <Field label="Last day" htmlFor="rec-ends" error={errors.endsOn}>
                <Input
                  id="rec-ends"
                  type="date"
                  value={values.endsOn}
                  onChange={(e) => set("endsOn", e.target.value)}
                />
              </Field>
            ) : (
              <div className="hidden sm:block" />
            )}
          </div>

          <div className="grid gap-2">
            <p className="font-medium text-sm">How does the customer pay?</p>
            <ChoiceCards
              name="rec-collection"
              value={values.collection}
              onChange={(v) => set("collection", v as RecurringCollection)}
              choices={[
                {
                  value: "invoice",
                  label: "They pay each invoice",
                  description:
                    "Each invoice goes out with your payment details (and a Pay now button if you take cards).",
                  icon: <FileText />,
                },
                {
                  value: "subscription",
                  label: "Subscription",
                  description: cardPayments
                    ? "They subscribe once on the first invoice, by card. After that each invoice is paid automatically and they get a receipt."
                    : "Paid by card automatically. Connect Stripe in Settings → Payments to offer it.",
                  icon: <Repeat />,
                },
              ]}
            />
            {errors.collection ? (
              <p className="text-destructive text-sm">{errors.collection}</p>
            ) : null}
            <a
              href={SUBSCRIPTIONS_GUIDE}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 justify-self-start text-muted-foreground text-xs hover:text-foreground"
            >
              How subscriptions work
              <ArrowUpRight className="size-3" />
            </a>
          </div>

          {startInvoice ? (
            <div className="flex items-center justify-between gap-4 rounded-xl border p-3">
              <Label htmlFor="rec-first" className="grid gap-0.5 font-normal">
                <span>Start with {startInvoice.label}</span>
                <span className="text-muted-foreground text-xs">
                  {firstInvoice
                    ? `${startInvoice.label} becomes the first invoice: its page asks the customer to subscribe and pay it${preview[0] ? `, and the next one is made on ${formatDate(preview[0], locale)}` : ""}. Send it again afterwards so they see it.`
                    : `${startInvoice.label} stays a one-off invoice; the subscription starts with the first invoice the schedule makes.`}
                </span>
              </Label>
              <Switch
                id="rec-first"
                checked={values.firstInvoice}
                onCheckedChange={(on) => set("firstInvoice", on)}
              />
            </div>
          ) : null}

          {values.collection === "subscription" ? (
            <SubscriptionTermsFields
              values={values}
              locale={locale}
              dates={allDates}
              companyName={companyName}
              amount={amountFor(values.source, row, invoices, locale)}
              subscribed={subscribed}
              errors={errors}
              onPolicy={(p) => set("cancelPolicy", p)}
            />
          ) : null}

          <div className="flex items-center justify-between gap-4 rounded-xl border p-3">
            <Label htmlFor="rec-send" className="grid gap-0.5 font-normal">
              <span>Email each invoice to the customer</span>
              <span className="text-muted-foreground text-xs">
                {values.collection === "subscription"
                  ? "Until they subscribe. After that they get a receipt for each payment instead; if a payment doesn't go through, the invoice is emailed so they can pay it."
                  : "Otherwise it's issued and waits for you to send it."}
              </span>
            </Label>
            <Switch
              id="rec-send"
              checked={values.autoSend}
              onCheckedChange={(on) => set("autoSend", on)}
            />
          </div>

          <div className="grid gap-1 rounded-xl bg-muted/50 p-3 text-sm" aria-live="polite">
            <p className="font-medium">
              {firstInvoice && startInvoice
                ? `${recurringLabel(values.frequency, every)}: ${startInvoice.label} first, then ${preview[0] ? formatDate(preview[0], locale) : "no more"}`
                : `${recurringLabel(values.frequency, every)}${preview[0] ? `, starting ${formatDate(preview[0], locale)}` : ""}`}
            </p>
            <p className="text-muted-foreground">
              {preview.length === 0
                ? "No invoices would be made with these dates."
                : preview.length > 1
                  ? `Then ${preview
                      .slice(1)
                      .map((d) => formatDate(d, locale))
                      .join(", ")}${preview.length === 4 ? "…" : "."}`
                  : "Just the one."}
            </p>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : row ? "Save changes" : "Start schedule"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** What each payment is: the invoice or schedule it copies, or the invoice's total in words. */
function amountFor(
  source: string,
  row: RecurringListRow | null,
  invoices: InvoiceOption[],
  locale: string,
): string {
  const [kind, id] = source.split(":");
  const doc = kind === "doc" ? invoices.find((i) => i.id === id) : null;
  if (doc) return formatMoney(doc.total, doc.currency, locale);
  if (!source && row?.lastInvoice) {
    return formatMoney(row.lastInvoice.total, row.lastInvoice.currency, locale);
  }
  return "the invoice total";
}

/**
 * A subscription's terms: whether the customer may cancel, and the exact words they'll agree to
 * on the first invoice's page, so the company sees what its customer sees.
 */
export function SubscriptionTermsFields({
  values,
  locale,
  dates,
  companyName,
  amount,
  subscribed,
  errors,
  onPolicy,
}: {
  values: {
    frequency: RecurringFrequency;
    every: string;
    end: "never" | "after" | "on";
    cancelPolicy: CancelPolicy;
  };
  locale: string;
  /** Every date the schedule runs on (just the first two when it never ends). */
  dates: string[];
  companyName: string;
  amount: string;
  /** The customer already agreed: their terms can't be made stricter. */
  subscribed: boolean;
  errors: Record<string, string>;
  onPolicy: (policy: CancelPolicy) => void;
}) {
  const every = Math.max(1, Math.min(52, Number.parseInt(values.every, 10) || 1));
  // After the first invoice (paid when they subscribe): how many more, and the last one's date.
  const last = dates.at(-1);
  const shown = subscriptionConsentText({
    company: companyName,
    amount,
    frequency: values.frequency,
    every,
    policy: values.cancelPolicy,
    end:
      values.end !== "never" && last && dates.length > 1
        ? { lastOn: formatDate(last, locale), payments: dates.length - 1 }
        : null,
  });
  return (
    <div className="grid gap-3">
      <div className="grid gap-2">
        <p className="font-medium text-sm">Can the customer cancel?</p>
        <ChoiceCards
          name="rec-cancel"
          value={values.cancelPolicy}
          onChange={(v) => {
            if (!(subscribed && v === "end_of_term" && values.cancelPolicy === "anytime")) {
              onPolicy(v as CancelPolicy);
            }
          }}
          choices={[
            {
              value: "anytime",
              label: "Yes, any time",
              description:
                "Every invoice page has a Cancel subscription button. Cancelling stops future payments; nothing already paid is refunded.",
              icon: <Unlimited />,
            },
            {
              value: "end_of_term",
              label: "No, not before it ends",
              description: subscribed
                ? "They subscribed on terms that let them cancel any time, so this can't change now."
                : "A fixed term: choose when it ends above. Their invoice pages say it can't be cancelled before then and to contact you.",
              icon: <CalendarX />,
            },
          ]}
        />
        {errors.cancelPolicy ? (
          <p className="text-destructive text-sm">{errors.cancelPolicy}</p>
        ) : null}
      </div>
      <div className="grid gap-1 rounded-xl bg-muted/50 p-3 text-sm">
        <p className="font-medium">What your customer agrees to</p>
        <p className="text-muted-foreground leading-relaxed">“{shown}”</p>
        <p className="text-muted-foreground text-xs">
          They tick this on the first invoice&apos;s page, then pay it by card. Bookalyze keeps it
          as the record of their agreement.
        </p>
      </div>
    </div>
  );
}

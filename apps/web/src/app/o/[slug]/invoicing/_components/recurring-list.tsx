"use client";

import {
  firstRecurringOn,
  formatMoney,
  type RecurringFrequency,
  recurringLabel,
  recurringPreview,
} from "@bookalyze/core";
import { CalendarClock, MoreHorizontal, Pause, PencilLine, Play, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
};

type Customer = { id: string; name: string; email: string | null };
type InvoiceOption = {
  id: string;
  label: string;
  contactId: string | null;
  contactName: string | null;
  total: string;
  currency: string;
};

const FREQUENCIES: { value: RecurringFrequency; label: string }[] = [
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
          <p className="font-medium">Repeat an invoice on a schedule</p>
          <p className="max-w-md text-muted-foreground text-sm">
            Pick an invoice you&apos;ve already made (or a preset), choose how often, and whether
            each one is emailed straight away or kept as a draft for you to check.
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
                  <StatusBadge status={row.status} />
                </div>
                <p className="text-muted-foreground text-sm">
                  {row.contactName ?? "A customer"} ·{" "}
                  {recurringLabel(row.frequency as RecurringFrequency, row.every)}
                  {row.autoSend ? " · emailed" : " · kept as drafts"}
                </p>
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
                  ) : (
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
                      <Trash2 /> {row.runs > 0 ? "Stop for good…" : "Delete…"}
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
              {deleting && deleting.runs > 0
                ? `Stop ${deleting.name}?`
                : `Delete ${deleting?.name}?`}
            </DialogTitle>
            <DialogDescription>
              {deleting && deleting.runs > 0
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
              {deleting && deleting.runs > 0 ? "Stop it" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  if (status === "active") return <Badge variant="success">Running</Badge>;
  if (status === "paused") return <Badge variant="warning">Paused</Badge>;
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
  }));
  const set = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const every = Math.max(1, Math.min(52, Number.parseInt(values.every, 10) || 1));
  const validStart = /^\d{4}-\d{2}-\d{2}$/.test(values.startsOn);
  const preview = validStart
    ? recurringPreview(
        {
          startsOn: values.startsOn,
          frequency: values.frequency,
          every,
          endsOn: values.end === "on" && values.endsOn ? values.endsOn : null,
          remaining:
            values.end === "after" ? Math.max(0, Number.parseInt(values.count, 10) || 0) : null,
        },
        firstRecurringOn({ startsOn: values.startsOn, frequency: values.frequency, every }, today),
        4,
      )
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
                  startsOn: values.startsOn,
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
                },
                row?.id ?? null,
              );
              if (!result.ok) {
                setErrors(result.errors ?? {});
                if (!result.errors) toast.error(result.message);
                return;
              }
              toast.success(
                result.nextOn
                  ? `Saved. The next invoice is made on ${formatDate(result.nextOn, locale)}.`
                  : "Saved.",
              );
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
              hint="Later ones fall on the same day of the month (or the last day, in shorter months)."
            >
              <Input
                id="rec-start"
                type="date"
                value={values.startsOn}
                onChange={(e) => set("startsOn", e.target.value)}
              />
            </Field>
            <Field label="Ends" htmlFor="rec-end">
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

          <div className="flex items-center justify-between gap-4 rounded-xl border p-3">
            <Label htmlFor="rec-send" className="grid gap-0.5 font-normal">
              <span>Email each invoice to the customer</span>
              <span className="text-muted-foreground text-xs">
                Otherwise it&apos;s issued and waits for you to send it.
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
              {recurringLabel(values.frequency, every)}
              {preview.length ? ", starting " : ""}
              {preview[0] ? formatDate(preview[0], locale) : ""}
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

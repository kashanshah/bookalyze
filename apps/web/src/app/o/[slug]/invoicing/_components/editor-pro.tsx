"use client";

import {
  addDaysToDate,
  CUSTOM_FIELD_LIMITS,
  type CustomFieldDef,
  depositSchedule,
  formatMoney,
  resolveSchedule,
} from "@bookalyze/core";
import { Plus, Trash2 } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { EditorMilestone } from "./editor-types";

const SELECT =
  "h-10 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-base shadow-xs sm:text-sm";

/** One custom field's input, shaped by its type. */
export function CustomFieldInput({
  def,
  id,
  value,
  onChange,
  invalid,
  className,
}: {
  def: CustomFieldDef;
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  className?: string;
}) {
  if (def.type === "select") {
    return (
      <select
        id={id}
        className={cn(SELECT, className)}
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Not set</option>
        {def.options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  }
  if (def.type === "textarea") {
    return (
      <Textarea
        id={id}
        rows={3}
        value={value}
        maxLength={CUSTOM_FIELD_LIMITS.longValue}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
        className={className}
      />
    );
  }
  return (
    <Input
      id={id}
      type={def.type === "date" ? "date" : "text"}
      inputMode={def.type === "number" ? "decimal" : undefined}
      value={value}
      maxLength={CUSTOM_FIELD_LIMITS.value}
      aria-invalid={invalid || undefined}
      onChange={(e) => onChange(e.target.value)}
      className={className}
    />
  );
}

/** The document's own custom fields, as Settings defines them. */
export function DocumentCustomFields({
  defs,
  values,
  onChange,
  errors,
}: {
  defs: CustomFieldDef[];
  values: Record<string, string>;
  onChange: (values: Record<string, string>) => void;
  errors: Record<string, string>;
}) {
  const id = useId();
  if (defs.length === 0) return null;
  return (
    <fieldset className="grid gap-4 border-t pt-5 sm:col-span-2 sm:grid-cols-2">
      <legend className="float-start mb-1 font-medium text-sm sm:col-span-2">Your fields</legend>
      {defs.map((d) => (
        <Field
          key={d.key}
          label={d.label}
          htmlFor={`${id}-${d.key}`}
          hint={d.showOnPdf ? undefined : "Not printed: for your records."}
          error={errors[`customFields.${d.key}`]}
        >
          <CustomFieldInput
            def={d}
            id={`${id}-${d.key}`}
            value={values[d.key] ?? ""}
            invalid={Boolean(errors[`customFields.${d.key}`])}
            onChange={(v) => onChange({ ...values, [d.key]: v })}
          />
        </Field>
      ))}
    </fieldset>
  );
}

/**
 * Deposits and milestones: split what's owed into payments, each a percent or an amount with its
 * own due date. Amounts are worked out as you type, with the same code the server uses; the last
 * payment takes the rounding.
 */
export function ScheduleEditor({
  schedule,
  onChange,
  total,
  currency,
  locale,
  issueDate,
  dueDate,
  error,
}: {
  schedule: EditorMilestone[];
  onChange: (schedule: EditorMilestone[]) => void;
  total: string;
  currency: string;
  locale: string;
  issueDate: string;
  dueDate: string;
  error?: string;
}) {
  const id = useId();
  const resolved = schedule.length
    ? resolveSchedule({ total, currency, milestones: schedule, issueDate })
    : null;
  const amounts = resolved?.ok ? resolved.milestones.map((m) => m.amount) : [];
  const set = (i: number, patch: Partial<EditorMilestone>) =>
    onChange(schedule.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  const balanceDue = dueDate || addDaysToDate(issueDate, 30);

  if (schedule.length === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3">
        <p className="min-w-0 text-muted-foreground text-sm">
          Take a deposit now and the rest later, or split it into milestones.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              onChange(
                depositSchedule({
                  depositPercent: "50",
                  depositDue: issueDate,
                  balanceDue,
                }),
              )
            }
          >
            50% deposit
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              onChange([
                { label: "Deposit", kind: "percent", value: "30", dueDate: issueDate },
                {
                  label: "Midway",
                  kind: "percent",
                  value: "40",
                  dueDate: addDaysToDate(issueDate, 14),
                },
                { label: "On completion", kind: "percent", value: "30", dueDate: balanceDue },
              ])
            }
          >
            Milestones
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <ol className="grid gap-2">
        {schedule.map((m, i) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: milestones have no id of their own.
            key={i}
            className="fade-in-0 grid animate-in grid-cols-2 items-center gap-2 rounded-xl border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_9rem_9.5rem_8rem_auto]"
          >
            <Input
              aria-label={`Payment ${i + 1} name`}
              value={m.label}
              maxLength={80}
              placeholder="Deposit"
              onChange={(e) => set(i, { label: e.target.value })}
              className="col-span-2 sm:col-span-1"
            />
            <div className="flex gap-1.5">
              <Input
                aria-label={`Payment ${i + 1} ${m.kind === "percent" ? "percent" : "amount"}`}
                inputMode="decimal"
                value={m.value}
                onChange={(e) => set(i, { value: e.target.value })}
                className="text-end tabular-nums"
              />
              <select
                aria-label={`Payment ${i + 1} as`}
                className={cn(SELECT, "w-20 shrink-0 px-2")}
                value={m.kind}
                onChange={(e) => set(i, { kind: e.target.value as EditorMilestone["kind"] })}
              >
                <option value="percent">%</option>
                <option value="amount">{currency}</option>
              </select>
            </div>
            <Input
              id={`${id}-due-${i}`}
              aria-label={`Payment ${i + 1} due`}
              type="date"
              value={m.dueDate}
              onChange={(e) => set(i, { dueDate: e.target.value })}
            />
            <span className="ps-1 font-medium text-sm tabular-nums sm:ps-0 sm:text-end">
              {amounts[i] ? formatMoney(amounts[i], currency, locale) : "—"}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Remove payment ${i + 1}`}
              className="justify-self-end"
              onClick={() => onChange(schedule.filter((_, j) => j !== i))}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ol>
      {resolved && !resolved.ok ? (
        <p className="fade-in-0 animate-in text-destructive text-sm">{resolved.message}</p>
      ) : error ? (
        <p className="text-destructive text-sm">{error}</p>
      ) : (
        <p className="text-muted-foreground text-xs">
          Reminders follow each payment&apos;s date. Payments are applied in order.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={schedule.length >= 12}
          onClick={() =>
            onChange([
              ...schedule,
              {
                label: "",
                kind: "amount",
                value: "",
                dueDate: schedule.at(-1)?.dueDate ?? balanceDue,
              },
            ])
          }
        >
          <Plus />
          Add a payment
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onChange([])}>
          Remove the schedule
        </Button>
      </div>
    </div>
  );
}

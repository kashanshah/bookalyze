"use client";

import {
  type CancelPolicy,
  formatMoney,
  type RecurringFrequency,
  recurringLabel,
  recurringPreview,
} from "@bookalyze/core";
import { FileText, Repeat } from "lucide-react";
import Link from "next/link";
import { ChoiceCards } from "@/components/ui/choice-card";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { formatDate } from "@/lib/dates";
import type { EditorRepeat } from "./editor-types";
import { FREQUENCIES, SubscriptionTermsFields } from "./recurring-list";

/**
 * "Repeat this invoice" in the editor: when it's issued, Bookalyze makes a recurring schedule
 * (or a subscription the customer starts on this invoice's page) with this invoice as the first.
 */
export function RepeatField({
  slug,
  value,
  onChange,
  issueDate,
  total,
  currency,
  locale,
  companyName,
  cardPayments,
  payNow,
  errors,
}: {
  slug: string;
  value: EditorRepeat;
  onChange: (value: EditorRepeat) => void;
  issueDate: string;
  total: string;
  currency: string;
  locale: string;
  companyName: string;
  /** Card payments (Stripe) are connected, so it can be a subscription. */
  cardPayments: boolean;
  payNow: boolean;
  errors: Record<string, string>;
}) {
  const set = <K extends keyof EditorRepeat>(key: K, v: EditorRepeat[K]) =>
    onChange({ ...value, [key]: v });
  const every = Math.max(1, Math.min(52, Number.parseInt(value.every, 10) || 1));
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(issueDate);
  const schedule = {
    startsOn: issueDate,
    frequency: value.frequency,
    every,
    endsOn: value.end === "on" && value.endsOn ? value.endsOn : null,
    remaining: value.end === "after" ? Math.max(0, Number.parseInt(value.count, 10) || 0) : null,
  };
  // This invoice is the first; the dates after it, for the summary and the customer's terms.
  const all = validDate
    ? recurringPreview(
        schedule,
        issueDate,
        value.collection === "subscription" && value.end !== "never" ? 2000 : 5,
      )
    : [];
  const next = all.slice(1, 4);
  const err = (k: string) => errors[`repeat.${k}`];

  return (
    <section className="grid gap-3 border-t pt-6" aria-labelledby="repeat-heading">
      <div className="flex items-center gap-3">
        <Switch id="repeat-on" checked={value.on} onCheckedChange={(on) => set("on", on)} />
        <Label htmlFor="repeat-on" id="repeat-heading" className="font-normal">
          Repeat this invoice, or make it a subscription
        </Label>
      </div>
      {!value.on ? (
        <p className="text-muted-foreground text-xs">
          Bill the customer again on a schedule. When you issue this invoice, Bookalyze makes the
          next ones for you.
        </p>
      ) : (
        <div className="fade-in-0 grid animate-in gap-4">
          <ChoiceCards
            name="repeat-collection"
            value={value.collection}
            onChange={(v) => set("collection", v as EditorRepeat["collection"])}
            choices={[
              {
                value: "invoice",
                label: "Recurring invoice",
                description: "Each invoice is emailed for the customer to pay.",
                icon: <FileText />,
              },
              {
                value: "subscription",
                label: "Subscription",
                description: cardPayments
                  ? "They subscribe on this invoice by card; the next ones are paid automatically."
                  : "Paid by card automatically. Connect card payments first.",
                icon: <Repeat />,
              },
            ]}
          />
          {err("collection") ? (
            <p className="text-destructive text-sm">{err("collection")}</p>
          ) : null}
          {value.collection === "subscription" && !cardPayments ? (
            <p className="text-muted-foreground text-xs">
              <Link
                href={`/o/${slug}/invoicing/settings?tab=payments`}
                className="underline underline-offset-2"
              >
                Connect card payments
              </Link>{" "}
              to offer subscriptions.
            </p>
          ) : null}
          {value.collection === "subscription" && cardPayments && !payNow ? (
            <p className="text-destructive text-xs">
              Subscriptions are paid by card: turn on Pay now above.
            </p>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Every" htmlFor="repeat-every" error={err("every")}>
              <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
                <Input
                  id="repeat-every"
                  inputMode="numeric"
                  className="tabular"
                  value={value.every}
                  onChange={(e) => set("every", e.target.value)}
                />
                <Combobox
                  id="repeat-frequency"
                  options={FREQUENCIES}
                  value={value.frequency}
                  onChange={(v) => set("frequency", v as RecurringFrequency)}
                  searchable={false}
                />
              </div>
            </Field>
            <Field label="Ends" htmlFor="repeat-end" error={err("end")}>
              <Combobox
                id="repeat-end"
                options={[
                  { value: "never", label: "When I stop it" },
                  { value: "after", label: "After a number of invoices" },
                  { value: "on", label: "On a date" },
                ]}
                value={value.end}
                onChange={(v) => set("end", v as EditorRepeat["end"])}
                searchable={false}
              />
            </Field>
            {value.end === "after" ? (
              <Field
                label="How many invoices"
                htmlFor="repeat-count"
                error={err("count")}
                hint="This one included."
              >
                <Input
                  id="repeat-count"
                  inputMode="numeric"
                  className="tabular"
                  value={value.count}
                  onChange={(e) => set("count", e.target.value)}
                />
              </Field>
            ) : value.end === "on" ? (
              <Field label="Last day" htmlFor="repeat-ends" error={err("endsOn")}>
                <Input
                  id="repeat-ends"
                  type="date"
                  value={value.endsOn}
                  onChange={(e) => set("endsOn", e.target.value)}
                />
              </Field>
            ) : null}
          </div>

          {value.collection === "subscription" ? (
            <SubscriptionTermsFields
              values={{
                frequency: value.frequency,
                every: value.every,
                end: value.end,
                cancelPolicy: value.cancelPolicy,
              }}
              locale={locale}
              dates={all}
              companyName={companyName}
              amount={formatMoney(total, currency, locale)}
              subscribed={false}
              errors={{ cancelPolicy: err("cancelPolicy") ?? "", end: err("end") ?? "" }}
              onPolicy={(p: CancelPolicy) => set("cancelPolicy", p)}
            />
          ) : null}

          <div className="grid gap-1 rounded-xl bg-muted/50 p-3 text-sm" aria-live="polite">
            <p className="font-medium">
              {recurringLabel(value.frequency, every)}: this invoice first
              {next[0] ? `, then ${formatDate(next[0], locale)}` : ""}
            </p>
            <p className="text-muted-foreground">
              {next.length > 1
                ? `Then ${next
                    .slice(1)
                    .map((d) => formatDate(d, locale))
                    .join(", ")}${all.length > 4 ? "…" : "."}`
                : next.length
                  ? "That's the last one."
                  : "No more invoices with these dates."}{" "}
              It starts when you issue this invoice; change or stop it any time in Invoicing →
              Recurring.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

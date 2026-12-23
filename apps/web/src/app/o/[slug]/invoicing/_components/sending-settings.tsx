"use client";

import {
  DEFAULT_INVOICING_EMAILS,
  DEFAULT_REMINDER_DAYS,
  EMAIL_PLACEHOLDERS,
  INVOICING_EMAIL_KINDS,
  INVOICING_EMAIL_LABELS,
  type InvoicingEmailKind,
  REMINDER_REPEAT_CHOICES,
  reminderDayLabel,
  reminderRepeatLabel,
} from "@bookalyze/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { saveSendingSettingsAction } from "../actions";

export type SendingValues = {
  remindersEnabled: boolean;
  reminderDays: number[];
  /** After the last reminder, every so many days until it's paid (Pro); null stops. */
  reminderRepeatDays: number | null;
  copyMe: boolean;
  lateFee: {
    kind: "percent" | "amount";
    value: string;
    afterDays: string;
    repeat: "once" | "monthly";
  } | null;
  emailTemplates: Record<string, { subject: string; body: string }>;
};

/** The reminder days to pick from (days from the due date; negative is before). */
const DAY_CHOICES = [-7, -3, -1, 0, 1, 3, 7, 14, 21, 30, 45, 60];

const PRO_HREF = (slug: string) => `/o/${slug}/settings/billing?upgrade=invoicing_pro`;

/**
 * Settings → Sending: payment reminders, late fees, the emails customers get, and a copy for the
 * sender. Free invoicing sends reminders on the standard schedule; Invoicing Pro chooses the days,
 * adds late fees and saves its own words.
 */
export function SendingSettingsForm({
  slug,
  initial,
  canManage,
  pro,
  currency,
}: {
  slug: string;
  initial: SendingValues;
  canManage: boolean;
  pro: { schedule: boolean; lateFees: boolean; emails: boolean };
  currency: string;
}) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const [emailKind, setEmailKind] = useState<InvoicingEmailKind>("invoice");
  const set = <K extends keyof SendingValues>(key: K, value: SendingValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  const days = pro.schedule ? values.reminderDays : [...DEFAULT_REMINDER_DAYS];
  const template = values.emailTemplates[emailKind] ?? { subject: "", body: "" };
  const setTemplate = (patch: Partial<{ subject: string; body: string }>) =>
    set("emailTemplates", {
      ...values.emailTemplates,
      [emailKind]: { ...template, ...patch },
    });

  return (
    <form
      className="grid gap-10"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await saveSendingSettingsAction(slug, {
            ...values,
            reminderDays: days,
            reminderRepeatDays: pro.schedule ? values.reminderRepeatDays : null,
            lateFee: pro.lateFees ? values.lateFee : null,
            emailTemplates: pro.emails ? values.emailTemplates : {},
          });
          if (!result.ok) {
            setErrors(result.errors ?? {});
            toast.error(result.message);
            return;
          }
          setErrors({});
          toast.success("Sending settings saved");
          router.refresh();
        });
      }}
    >
      <fieldset disabled={!canManage} className="grid gap-10">
        <Section
          title="Payment reminders"
          hint="Emailed to the customer with a link to the invoice, at most once a day, after 8 in the morning your time. Paid and void invoices are never chased."
        >
          <div className="grid gap-4">
            <div className="flex items-center gap-3">
              <Switch
                id="remindersEnabled"
                checked={values.remindersEnabled}
                onCheckedChange={(on) => set("remindersEnabled", on)}
              />
              <Label htmlFor="remindersEnabled" className="font-normal">
                Remind customers about invoices that are due or overdue
              </Label>
            </div>
            {values.remindersEnabled ? (
              <div className="grid gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium text-sm">When</p>
                  {pro.schedule ? null : <ProBadge slug={slug} what="Choose your own days" />}
                </div>
                <div className="flex flex-wrap gap-2">
                  {(pro.schedule ? DAY_CHOICES : DEFAULT_REMINDER_DAYS).map((day) => {
                    const on = days.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={on}
                        disabled={!pro.schedule}
                        onClick={() =>
                          set(
                            "reminderDays",
                            on
                              ? values.reminderDays.filter((d) => d !== day)
                              : [...values.reminderDays, day].sort((a, b) => a - b),
                          )
                        }
                        className={cn(
                          "rounded-full border px-3 py-1.5 text-sm transition-colors",
                          on
                            ? "border-primary bg-primary/10 text-foreground"
                            : "text-muted-foreground hover:bg-accent/40 hover:text-foreground",
                          !pro.schedule && "cursor-default",
                        )}
                      >
                        {capitalise(reminderDayLabel(day))}
                      </button>
                    );
                  })}
                </div>
                {errors.reminderDays ? (
                  <p className="text-destructive text-xs">{errors.reminderDays}</p>
                ) : (
                  <p className="text-muted-foreground text-xs">
                    {pro.schedule
                      ? "Pick up to 8. Reminders before the due date go at most 7 days early."
                      : "3 days before it's due, then 1, 7 and 14 days after."}
                  </p>
                )}
              </div>
            ) : null}
            {values.remindersEnabled ? (
              <div className="grid gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Label htmlFor="reminderRepeat" className="font-medium text-sm">
                    After the last reminder
                  </Label>
                  {pro.schedule ? null : <ProBadge slug={slug} what="Reminders until it's paid" />}
                </div>
                <Combobox
                  id="reminderRepeat"
                  searchable={false}
                  disabled={!pro.schedule}
                  className="sm:max-w-xs"
                  options={[
                    { value: "stop", label: "Stop reminding" },
                    ...REMINDER_REPEAT_CHOICES.map((n) => ({
                      value: String(n),
                      label: capitalise(reminderRepeatLabel(n)),
                    })),
                  ]}
                  value={
                    pro.schedule && values.reminderRepeatDays
                      ? String(values.reminderRepeatDays)
                      : "stop"
                  }
                  onChange={(v) => set("reminderRepeatDays", v && v !== "stop" ? Number(v) : null)}
                />
                {errors.reminderRepeatDays ? (
                  <p className="text-destructive text-xs">{errors.reminderRepeatDays}</p>
                ) : (
                  <p className="text-muted-foreground text-xs">
                    Keeps emailing overdue invoices until they're paid or voided, for up to a year
                    after the due date.
                  </p>
                )}
              </div>
            ) : null}
          </div>
        </Section>

        <Section
          title="Late fees"
          hint="Added as a separate debit note referring to the invoice, so the invoice itself never changes and the fee is easy to waive (void the debit note)."
        >
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <Switch
                id="lateFeeOn"
                checked={Boolean(values.lateFee)}
                disabled={!pro.lateFees}
                onCheckedChange={(on) =>
                  set(
                    "lateFee",
                    on ? { kind: "percent", value: "1.5", afterDays: "30", repeat: "once" } : null,
                  )
                }
              />
              <Label htmlFor="lateFeeOn" className="font-normal">
                Charge a fee on overdue invoices
              </Label>
              {pro.lateFees ? null : <ProBadge slug={slug} what="Late fees" />}
            </div>
            {values.lateFee && pro.lateFees ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Fee" htmlFor="lateFeeKind">
                  <Combobox
                    id="lateFeeKind"
                    searchable={false}
                    options={[
                      { value: "percent", label: "A percentage of what's owed" },
                      { value: "amount", label: `A fixed amount (in the invoice's currency)` },
                    ]}
                    value={values.lateFee.kind}
                    onChange={(v) =>
                      values.lateFee &&
                      set("lateFee", { ...values.lateFee, kind: v as "percent" | "amount" })
                    }
                  />
                </Field>
                <Field
                  label={
                    values.lateFee.kind === "percent" ? "Percent" : `Amount (e.g. ${currency})`
                  }
                  htmlFor="lateFeeValue"
                  error={errors["lateFee.value"]}
                >
                  <Input
                    id="lateFeeValue"
                    inputMode="decimal"
                    className="tabular"
                    value={values.lateFee.value}
                    onChange={(e) =>
                      values.lateFee && set("lateFee", { ...values.lateFee, value: e.target.value })
                    }
                  />
                </Field>
                <Field
                  label="Days after the due date"
                  htmlFor="lateFeeAfter"
                  error={errors["lateFee.afterDays"]}
                >
                  <Input
                    id="lateFeeAfter"
                    inputMode="numeric"
                    className="tabular"
                    value={values.lateFee.afterDays}
                    onChange={(e) =>
                      values.lateFee &&
                      set("lateFee", { ...values.lateFee, afterDays: e.target.value })
                    }
                  />
                </Field>
                <Field
                  label="How often"
                  htmlFor="lateFeeRepeat"
                  hint="Monthly stops after 12 fees."
                >
                  <Combobox
                    id="lateFeeRepeat"
                    searchable={false}
                    options={[
                      { value: "once", label: "Once" },
                      { value: "monthly", label: "Every 30 days while unpaid" },
                    ]}
                    value={values.lateFee.repeat}
                    onChange={(v) =>
                      values.lateFee &&
                      set("lateFee", { ...values.lateFee, repeat: v as "once" | "monthly" })
                    }
                  />
                </Field>
              </div>
            ) : null}
            {errors.lateFee ? <p className="text-destructive text-xs">{errors.lateFee}</p> : null}
          </div>
        </Section>

        <Section
          title="Emails"
          hint="The words customers see. You can still change them each time you send."
        >
          <div className="grid gap-4">
            <div className="flex items-center gap-3">
              <Switch
                id="copyMe"
                checked={values.copyMe}
                onCheckedChange={(on) => set("copyMe", on)}
              />
              <Label htmlFor="copyMe" className="font-normal">
                Send me a copy of every email I send (ticked in the Send dialog)
              </Label>
            </div>
            <div className="grid gap-4 rounded-2xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-sm">Your own words</p>
                {pro.emails ? null : <ProBadge slug={slug} what="Saved emails" />}
              </div>
              <Field label="Email" htmlFor="emailKind">
                <Combobox
                  id="emailKind"
                  searchable={false}
                  options={INVOICING_EMAIL_KINDS.map((k) => ({
                    value: k,
                    label: INVOICING_EMAIL_LABELS[k],
                  }))}
                  value={emailKind}
                  onChange={(v) => setEmailKind(v as InvoicingEmailKind)}
                />
              </Field>
              <Field
                label="Subject"
                htmlFor="emailSubject"
                error={errors[`emailTemplates.${emailKind}.subject`]}
              >
                <Input
                  id="emailSubject"
                  disabled={!pro.emails}
                  value={template.subject}
                  placeholder={DEFAULT_INVOICING_EMAILS[emailKind].subject}
                  onChange={(e) => setTemplate({ subject: e.target.value })}
                />
              </Field>
              <Field
                label="Message"
                htmlFor="emailBody"
                error={errors[`emailTemplates.${emailKind}.body`]}
                hint={`Leave blank for the standard words. Fill-ins: ${EMAIL_PLACEHOLDERS.map((p) => `{${p}}`).join(" ")}`}
              >
                <Textarea
                  id="emailBody"
                  rows={6}
                  disabled={!pro.emails}
                  value={template.body}
                  placeholder={DEFAULT_INVOICING_EMAILS[emailKind].body}
                  onChange={(e) => setTemplate({ body: e.target.value })}
                />
              </Field>
            </div>
          </div>
        </Section>
      </fieldset>
      {canManage ? (
        <div>
          <Button type="submit" disabled={pending || !dirty}>
            {pending ? "Saving…" : "Save sending settings"}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

function ProBadge({ slug, what }: { slug: string; what: string }) {
  return (
    <Link href={PRO_HREF(slug)} title={`${what} is part of Invoicing Pro`}>
      <Badge variant="secondary">Invoicing Pro</Badge>
    </Link>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10">
      <div>
        <h2 className="font-semibold text-base">{title}</h2>
        <p className="mt-1 text-muted-foreground text-sm">{hint}</p>
      </div>
      <div>{children}</div>
    </section>
  );
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

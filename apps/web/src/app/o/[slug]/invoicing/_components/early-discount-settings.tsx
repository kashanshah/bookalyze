"use client";

import { earlyDiscountSummary } from "@bookalyze/core";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { saveEarlyDiscountSettingsAction } from "../money-actions";

/** The company's default early-payment discount (Invoicing Pro). */
export function EarlyDiscountSettings({
  slug,
  canManage,
  initial,
}: {
  slug: string;
  canManage: boolean;
  initial: { percent: string; days: number } | null;
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(Boolean(initial));
  const [percent, setPercent] = useState(initial?.percent ?? "2");
  const [days, setDays] = useState(String(initial?.days ?? 10));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const dayCount = Number(days);
  const summary =
    enabled && percent && Number.isInteger(dayCount) && dayCount > 0
      ? earlyDiscountSummary({ percent, days: dayCount })
      : null;

  return (
    <form
      className="grid max-w-2xl gap-5 rounded-2xl border bg-card p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await saveEarlyDiscountSettingsAction(slug, { enabled, percent, days });
          if (!result.ok) {
            setErrors(result.errors ?? {});
            toast.error(result.message);
            return;
          }
          setErrors({});
          toast.success(enabled ? "Early-payment discount saved" : "Early-payment discount off");
          router.refresh();
        });
      }}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="grid gap-1">
          <Label htmlFor="earlyDiscountEnabled">Offer a discount for paying early</Label>
          <p className="text-muted-foreground text-sm">
            New invoices show “Pay by … and save …”. Each invoice can set its own or none.
          </p>
        </div>
        <Switch
          id="earlyDiscountEnabled"
          checked={enabled}
          disabled={!canManage}
          onCheckedChange={setEnabled}
        />
      </div>
      {enabled ? (
        <div className="fade-in-0 grid animate-in grid-cols-2 gap-4 sm:max-w-sm">
          <Field label="Discount (%)" htmlFor="earlyPercent" error={errors.percent}>
            <Input
              id="earlyPercent"
              inputMode="decimal"
              value={percent}
              disabled={!canManage}
              onChange={(e) => setPercent(e.target.value)}
            />
          </Field>
          <Field label="If paid within (days)" htmlFor="earlyDays" error={errors.days}>
            <Input
              id="earlyDays"
              inputMode="numeric"
              value={days}
              disabled={!canManage}
              onChange={(e) => setDays(e.target.value)}
            />
          </Field>
        </div>
      ) : null}
      <p className="text-muted-foreground text-xs">
        {summary ? `${summary}, counted from the issue date. ` : ""}
        When the customer pays the rest within the window (by Pay now, a payment you record, or a
        bank deposit you match), the discount is booked to Sales discounts and the invoice is paid
        in full. Invoices already sent keep the terms they were issued with.
      </p>
      {canManage ? (
        <div>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

"use client";

import { earlyDiscountSummary } from "@bookalyze/core";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { EditorValues } from "./editor-types";

type Value = EditorValues["earlyDiscount"];

/**
 * The early-payment discount on one document (Invoicing Pro): the company's default, none, or
 * its own "x% off if paid within n days". On free it shows what Pro adds and asks to upgrade.
 */
export function EarlyDiscountField({
  value,
  onChange,
  allowed,
  companyDefault,
  onUpsell,
  errors,
}: {
  value: Value;
  onChange: (value: Value) => void;
  allowed: boolean;
  companyDefault: { percent: string; days: number } | null;
  onUpsell: () => void;
  errors: Record<string, string>;
}) {
  const options: { mode: Value["mode"]; label: string }[] = [
    {
      mode: "default",
      label: companyDefault ? `Default: ${earlyDiscountSummary(companyDefault)}` : "None (default)",
    },
    { mode: "custom", label: "Its own discount" },
    ...(companyDefault ? [{ mode: "off" as const, label: "No discount" }] : []),
  ];
  return (
    <div className="grid gap-3">
      <fieldset aria-label="Early-payment discount" className="flex flex-wrap gap-2">
        {options.map((o) => {
          const selected = value.mode === o.mode;
          return (
            <button
              key={o.mode}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                if (!allowed && o.mode !== value.mode) return onUpsell();
                onChange({ ...value, mode: o.mode });
              }}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm transition-colors hover:border-foreground/30",
                selected && "border-primary bg-primary/5 text-foreground",
                !selected && "text-muted-foreground",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </fieldset>
      {value.mode === "custom" ? (
        <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
          <Field
            label="Discount (%)"
            htmlFor="earlyDiscountPercent"
            error={errors["earlyDiscount.percent"]}
          >
            <Input
              id="earlyDiscountPercent"
              inputMode="decimal"
              placeholder="2"
              value={value.percent}
              disabled={!allowed}
              onChange={(e) => onChange({ ...value, percent: e.target.value })}
            />
          </Field>
          <Field
            label="If paid within (days)"
            htmlFor="earlyDiscountDays"
            error={errors["earlyDiscount.days"]}
          >
            <Input
              id="earlyDiscountDays"
              inputMode="numeric"
              placeholder="10"
              value={value.days}
              disabled={!allowed}
              onChange={(e) => onChange({ ...value, days: e.target.value })}
            />
          </Field>
        </div>
      ) : null}
      <p className="text-muted-foreground text-xs">
        The invoice shows "Pay by … and save …". When the customer pays the rest within the window,
        the discount is booked as a sales discount and the invoice is paid in full.
      </p>
      {errors.earlyDiscount ? (
        <p className="text-destructive text-xs">{errors.earlyDiscount}</p>
      ) : null}
    </div>
  );
}

"use client";

import type { AnalyticsThresholds } from "@bookalyze/core";
import { SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { saveAnalyticsSettingsAction } from "./actions";

type Key = keyof AnalyticsThresholds;

const FIELDS: { key: Key; label: string; hint: string; signed?: boolean }[] = [
  {
    key: "minMarginPct",
    label: "Lowest margin after ads (%)",
    hint: "What's left after the marketplace's fees, product cost and ads, as a share of sales. Below this is a low margin.",
    signed: true,
  },
  {
    key: "minRoiPct",
    label: "Lowest return on cost (%)",
    hint: "Profit after ads as a share of what the units cost you. Below this, the money tied up in stock earns too little.",
    signed: true,
  },
  {
    key: "maxDaysOfStock",
    label: "Most days of stock",
    hint: "More stock than this many days of sales at the current pace makes it a slow mover.",
  },
  {
    key: "maxStockAgeDays",
    label: "Oldest stock (days)",
    hint: "Stock received longer ago than this and still unsold is old. Amazon charges long-term storage from 181 days.",
  },
  {
    key: "minUnits",
    label: "Units sold before judging profit",
    hint: "With fewer sales in the period, its profit isn't judged yet.",
  },
];

const clean = (v: string, signed?: boolean) =>
  signed ? v.replace(/(?!^-)[^\d]/g, "") : v.replace(/[^\d]/g, "");

/** The company's thresholds for each warning sign. */
export function ThresholdsDialog({
  slug,
  thresholds,
}: {
  slug: string;
  thresholds: AnalyticsThresholds;
}) {
  const router = useRouter();
  const formId = useId();
  const initial = () =>
    Object.fromEntries(FIELDS.map((f) => [f.key, String(thresholds[f.key])])) as Record<
      Key,
      string
    >;
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const submit = () =>
    start(async () => {
      const result = await saveAnalyticsSettingsAction(slug, values);
      if (!result.ok) {
        setErrors(result.errors ?? {});
        toast.error(result.message);
        return;
      }
      setOpen(false);
      toast.success("Thresholds saved", {
        description: "Every product's suggestion now uses them.",
      });
      router.refresh();
    });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setValues(initial());
          setErrors({});
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <SlidersHorizontal />
          Thresholds
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>When to flag a product</DialogTitle>
          <DialogDescription>
            Each product is checked against these. Set them to what's normal for your business.
          </DialogDescription>
        </DialogHeader>
        <form
          id={formId}
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          {FIELDS.map((f) => (
            <Field
              key={f.key}
              label={f.label}
              htmlFor={`${formId}-${f.key}`}
              error={errors[f.key]}
              hint={f.hint}
            >
              <Input
                id={`${formId}-${f.key}`}
                inputMode={f.signed ? "text" : "numeric"}
                value={values[f.key]}
                onChange={(e) =>
                  setValues((v) => ({ ...v, [f.key]: clean(e.target.value, f.signed) }))
                }
                aria-invalid={Boolean(errors[f.key])}
                className="tabular-nums"
              />
            </Field>
          ))}
        </form>
        <DialogFooter>
          <Button type="submit" form={formId} disabled={pending}>
            {pending ? <Spinner /> : null}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

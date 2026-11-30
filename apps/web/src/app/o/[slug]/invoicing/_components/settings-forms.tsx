"use client";

import {
  formatDocumentNumber,
  INVOICE_DOCUMENT_KIND_INFO,
  type InvoiceDocumentKind,
  PAYMENT_TERMS,
  PAYMENT_TERMS_LABELS,
  seriesProblem,
} from "@bookalyze/core";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { saveInvoiceSeriesAction, saveInvoicingSettingsAction } from "../actions";

export type SettingsValues = {
  defaultTerms: string;
  taxMode: "exclusive" | "inclusive";
  defaultNotes: string;
  defaultFooter: string;
  paymentInstructions: string;
  incomeAccountId: string;
  sellerEmail: string;
  sellerPhone: string;
  sellerWebsite: string;
};

/** The defaults every new document starts with, and the details printed under the company name. */
export function SettingsForm({
  slug,
  initial,
  incomeAccounts,
  canManage,
}: {
  slug: string;
  initial: SettingsValues;
  incomeAccounts: { id: string; name: string; code: string | null }[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = <K extends keyof SettingsValues>(key: K, value: SettingsValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  return (
    <form
      className="grid gap-10"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await saveInvoicingSettingsAction(slug, values);
          if (!result.ok) {
            setErrors(result.errors ?? {});
            toast.error(result.message);
            return;
          }
          setErrors({});
          toast.success("Invoicing settings saved");
          router.refresh();
        });
      }}
    >
      <fieldset disabled={!canManage} className="grid gap-10">
        <Section
          title="Your contact details"
          hint="Printed under your company name, so customers know how to reach you about a bill."
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Billing email" htmlFor="sellerEmail" error={errors.sellerEmail}>
              <Input
                id="sellerEmail"
                type="email"
                value={values.sellerEmail}
                placeholder="billing@yourcompany.com"
                onChange={(e) => set("sellerEmail", e.target.value)}
              />
            </Field>
            <Field label="Phone" htmlFor="sellerPhone" error={errors.sellerPhone}>
              <Input
                id="sellerPhone"
                value={values.sellerPhone}
                onChange={(e) => set("sellerPhone", e.target.value)}
              />
            </Field>
            <Field label="Website" htmlFor="sellerWebsite" error={errors.sellerWebsite}>
              <Input
                id="sellerWebsite"
                value={values.sellerWebsite}
                placeholder="yourcompany.com"
                onChange={(e) => set("sellerWebsite", e.target.value)}
              />
            </Field>
          </div>
        </Section>

        <Section title="New documents start with" hint="Each document can change any of these.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Payment terms"
              htmlFor="defaultTerms"
              hint="Works out the due date from the invoice date."
            >
              <Combobox
                id="defaultTerms"
                options={PAYMENT_TERMS.filter((t) => t !== "custom").map((t) => ({
                  value: t,
                  label: PAYMENT_TERMS_LABELS[t],
                }))}
                value={values.defaultTerms}
                onChange={(v) => set("defaultTerms", v)}
                searchable={false}
              />
            </Field>
            <Field
              label="Sales are counted in"
              htmlFor="incomeAccountId"
              hint="The income account for lines with no item or account of their own."
            >
              <Combobox
                id="incomeAccountId"
                options={[
                  { value: "", label: "Sales (your first income account)" },
                  ...incomeAccounts.map((a) => ({
                    value: a.id,
                    label: a.code ? `${a.code} · ${a.name}` : a.name,
                  })),
                ]}
                value={values.incomeAccountId}
                onChange={(v) => set("incomeAccountId", v)}
              />
            </Field>
            <div className="flex items-center gap-3 sm:col-span-2">
              <Switch
                id="taxModeDefault"
                checked={values.taxMode === "inclusive"}
                onCheckedChange={(on) => set("taxMode", on ? "inclusive" : "exclusive")}
              />
              <Label htmlFor="taxModeDefault" className="font-normal">
                My prices already include tax
              </Label>
            </div>
            <Field label="Notes to the customer" htmlFor="defaultNotes" error={errors.defaultNotes}>
              <Textarea
                id="defaultNotes"
                rows={3}
                value={values.defaultNotes}
                placeholder="Thanks for your business."
                onChange={(e) => set("defaultNotes", e.target.value)}
              />
            </Field>
            <Field
              label="Footer"
              htmlFor="defaultFooter"
              hint="Small print at the bottom of every page."
              error={errors.defaultFooter}
            >
              <Textarea
                id="defaultFooter"
                rows={3}
                value={values.defaultFooter}
                onChange={(e) => set("defaultFooter", e.target.value)}
              />
            </Field>
            <Field
              label="How to pay you"
              htmlFor="paymentInstructions"
              className="sm:col-span-2"
              hint="Bank details, IBAN or e-Transfer address, printed on invoices."
              error={errors.paymentInstructions}
            >
              <Textarea
                id="paymentInstructions"
                rows={3}
                value={values.paymentInstructions}
                onChange={(e) => set("paymentInstructions", e.target.value)}
              />
            </Field>
          </div>
        </Section>
      </fieldset>
      {canManage ? (
        <div>
          <Button type="submit" disabled={pending || !dirty}>
            {pending ? "Saving…" : "Save settings"}
          </Button>
        </div>
      ) : null}
    </form>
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

/** One kind's numbering: prefix, suffix, and where the count goes on from. */
export function SeriesRow({
  slug,
  kind,
  prefix,
  suffix,
  nextNumber,
  today,
  canManage,
}: {
  slug: string;
  kind: InvoiceDocumentKind;
  prefix: string;
  suffix: string;
  nextNumber: number;
  today: string;
  canManage: boolean;
}) {
  const router = useRouter();
  const [values, setValues] = useState({ prefix, suffix, nextNumber: String(nextNumber) });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const problem = seriesProblem(values);
  const n = Number.parseInt(values.nextNumber, 10);
  const sample = problem
    ? null
    : formatDocumentNumber(Number.isFinite(n) && n > 0 ? n : nextNumber, values, today);
  const dirty =
    values.prefix !== prefix ||
    values.suffix !== suffix ||
    values.nextNumber !== String(nextNumber);
  return (
    <li className="grid gap-3 px-4 py-4 sm:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)_7rem_8rem_auto] sm:items-start sm:px-5">
      <div className="sm:pt-2">
        <p className="font-medium text-sm">{INVOICE_DOCUMENT_KIND_INFO[kind].plural}</p>
      </div>
      <Field
        label="Prefix"
        htmlFor={`${kind}-prefix`}
        error={errors.prefix ?? (problem && values.prefix ? problem : undefined)}
      >
        <Input
          id={`${kind}-prefix`}
          value={values.prefix}
          disabled={!canManage}
          onChange={(e) => setValues((v) => ({ ...v, prefix: e.target.value }))}
        />
      </Field>
      <Field label="Suffix" htmlFor={`${kind}-suffix`} error={errors.suffix}>
        <Input
          id={`${kind}-suffix`}
          value={values.suffix}
          disabled={!canManage}
          placeholder="Optional"
          onChange={(e) => setValues((v) => ({ ...v, suffix: e.target.value }))}
        />
      </Field>
      <Field label="Next number" htmlFor={`${kind}-next`} error={errors.nextNumber}>
        <Input
          id={`${kind}-next`}
          inputMode="numeric"
          value={values.nextNumber}
          disabled={!canManage}
          onChange={(e) => setValues((v) => ({ ...v, nextNumber: e.target.value }))}
          className="tabular"
        />
      </Field>
      <div className="grid gap-2 sm:pt-0">
        <span className="font-medium text-sm">Next one</span>
        <span className="tabular flex h-10 items-center font-medium text-sm">{sample ?? "—"}</span>
      </div>
      {canManage ? (
        <div className="sm:pt-7">
          <Button
            size="sm"
            variant="outline"
            disabled={!dirty || pending || Boolean(problem)}
            onClick={() =>
              start(async () => {
                const result = await saveInvoiceSeriesAction(slug, {
                  kind,
                  prefix: values.prefix,
                  suffix: values.suffix,
                  nextNumber: values.nextNumber === String(nextNumber) ? null : values.nextNumber,
                });
                if (!result.ok) {
                  setErrors(result.errors ?? {});
                  if (!result.errors) toast.error(result.message);
                  return;
                }
                setErrors({});
                toast.success(`${INVOICE_DOCUMENT_KIND_INFO[kind].plural} numbering saved`);
                router.refresh();
              })
            }
          >
            Save
          </Button>
        </div>
      ) : null}
    </li>
  );
}

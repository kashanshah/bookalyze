"use client";

import {
  addDaysToDate,
  DEFAULT_QUOTE_VALID_DAYS,
  documentKindInfo,
  dueDateFor,
  formatMoney,
  INVOICE_DOCUMENT_KIND_INFO,
  INVOICE_DOCUMENT_KINDS,
  type InvoiceDocumentKind,
  isPaymentTerms,
  lineNaColumns,
  PAYMENT_TERMS,
  PAYMENT_TERMS_LABELS,
} from "@bookalyze/core";
import { ArrowLeft, Bookmark, ChevronDown, Eye, PencilLine, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Amount } from "@/components/accounting/amount";
import { Button } from "@/components/ui/button";
import { Combobox, MultiCombobox } from "@/components/ui/combobox";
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
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { RepeatOutcome } from "@/server/invoicing";
import {
  deleteInvoicePresetAction,
  saveAndIssueAction,
  saveDocumentAction,
  saveInvoicePresetAction,
  suggestInvoiceRateAction,
} from "../actions";
import { CustomerDialog } from "./customer-dialog";
import { EarlyDiscountField } from "./early-discount-field";
import { EditorLines, newLine } from "./editor-lines";
import { DocumentCustomFields, ScheduleEditor } from "./editor-pro";
import { RepeatField } from "./editor-repeat";
import {
  type EditorData,
  type EditorItem,
  type EditorValues,
  toDocumentInput,
} from "./editor-types";
import { IssueButton, SEND_AFTER_ISSUE } from "./issue-button";
import { editorPreviewHtml, editorTotals } from "./live-preview";
import { PreviewFrame } from "./preview-frame";
import { PRO_PRICE, proUpgradeHref } from "./pro-upgrade";

const METHODS = [
  { value: "card", label: "Card" },
  { value: "cash", label: "Cash" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
  { value: "other", label: "Other" },
];

type Upsell = { message: string; url: string } | null;

/**
 * The document editor: who it's for, what they're paying for and when, with the document taking
 * shape beside it as it will print. On a phone the preview is a tab.
 */
export function DocumentEditor({ slug, data }: { slug: string; data: EditorData }) {
  const router = useRouter();
  const [values, setValues] = useState<EditorValues>(data.initial);
  const [documentId, setDocumentId] = useState(data.documentId);
  const [customers, setCustomers] = useState(data.customers);
  const [items, setItems] = useState<EditorItem[]>(data.items);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [newCustomer, setNewCustomer] = useState<string | null>(null);
  const [presetOpen, setPresetOpen] = useState(false);
  const [managePresets, setManagePresets] = useState(false);
  const [upsell, setUpsell] = useState<Upsell>(null);
  const [rateHint, setRateHint] = useState<{ rate: string; asOf: string | null } | null>(null);
  const [pending, start] = useTransition();

  const info = documentKindInfo(values.kind);
  const set = <K extends keyof EditorValues>(key: K, value: EditorValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));
  const totals = useMemo(() => editorTotals(values, data.taxRates), [values, data.taxRates]);
  const deferred = useDeferredValue(values);
  const previewData = useMemo(() => ({ ...data, customers }), [data, customers]);
  const html = useMemo(
    // A path, not this page's origin: the frame's HTML must be the same from the first render, or
    // the frame gets new HTML while it's still loading the first and can stay blank.
    () => editorPreviewHtml(deferred, previewData, "/invoice-fonts/"),
    [deferred, previewData],
  );
  const foreign = values.currency !== data.baseCurrency;

  // The day's published rate, as the hint under the rate field.
  useEffect(() => {
    if (!foreign || !/^\d{4}-\d{2}-\d{2}$/.test(values.issueDate)) {
      setRateHint(null);
      return;
    }
    let live = true;
    suggestInvoiceRateAction(slug, values.currency, values.issueDate)
      .then((r) => live && setRateHint(r ? { rate: r.rate, asOf: r.asOf } : null))
      .catch(() => live && setRateHint(null));
    return () => {
      live = false;
    };
  }, [slug, foreign, values.currency, values.issueDate]);

  const changeKind = (kind: InvoiceDocumentKind) =>
    setValues((v) => {
      const next = documentKindInfo(kind);
      const terms = v.terms || data.defaultTerms;
      return {
        ...v,
        kind,
        terms: next.hasDueDate ? terms : "",
        dueDate: next.hasDueDate
          ? v.dueDate ||
            (isPaymentTerms(terms) && terms !== "custom" ? dueDateFor(v.issueDate, terms) : "")
          : "",
        expiryDate: next.hasExpiry
          ? v.expiryDate || addDaysToDate(v.issueDate, DEFAULT_QUOTE_VALID_DAYS)
          : "",
        exportDetails:
          kind === "commercial_invoice"
            ? (v.exportDetails ?? {
                incoterms: "",
                originCountry: "",
                exportReason: "",
                grossWeight: "",
                packages: "",
              })
            : v.exportDetails,
      };
    });

  const changeIssueDate = (issueDate: string) =>
    setValues((v) => ({
      ...v,
      issueDate,
      dueDate:
        info.hasDueDate && isPaymentTerms(v.terms) && v.terms !== "custom" && issueDate
          ? dueDateFor(issueDate, v.terms)
          : v.dueDate,
      expiryDate:
        info.hasExpiry && v.expiryDate && issueDate && v.expiryDate < issueDate
          ? addDaysToDate(issueDate, DEFAULT_QUOTE_VALID_DAYS)
          : v.expiryDate,
    }));

  const changeTerms = (terms: string) =>
    setValues((v) => ({
      ...v,
      terms,
      dueDate:
        isPaymentTerms(terms) && terms !== "custom" && v.issueDate
          ? dueDateFor(v.issueDate, terms)
          : v.dueDate,
    }));

  const applyPreset = (preset: EditorData["presets"][number]) => {
    const p = preset.data as Record<string, unknown>;
    const str = (key: string) => (typeof p[key] === "string" ? (p[key] as string) : undefined);
    setValues((v) => {
      const lines = Array.isArray(p.lines)
        ? (p.lines as Record<string, unknown>[]).map((l) => ({
            ...newLine(),
            type: (l.type as EditorValues["lines"][number]["type"]) ?? "item",
            itemId: (l.itemId as string) ?? "",
            description: (l.description as string) ?? "",
            quantity: String(l.quantity ?? "1"),
            unit: (l.unit as string) ?? "",
            unitPrice: String(l.unitPrice ?? ""),
            discount: (l.discount as EditorValues["discount"]) ?? null,
            taxRateIds: (l.taxRateIds as string[]) ?? [],
            accountId: (l.accountId as string) ?? "",
            na: lineNaColumns(l.data),
          }))
        : v.lines;
      const terms = str("terms") ?? v.terms;
      return {
        ...v,
        contactId: str("contactId") ?? v.contactId,
        currency: str("currency") ?? v.currency,
        terms: info.hasDueDate ? terms : v.terms,
        dueDate:
          info.hasDueDate && isPaymentTerms(terms) && terms !== "custom"
            ? dueDateFor(v.issueDate, terms)
            : v.dueDate,
        taxMode:
          str("taxMode") === "inclusive" ? "inclusive" : str("taxMode") ? "exclusive" : v.taxMode,
        title: str("title") ?? v.title,
        reference: str("reference") ?? v.reference,
        notes: str("notes") ?? v.notes,
        footer: str("footer") ?? v.footer,
        discount: (p.discount as EditorValues["discount"]) ?? v.discount,
        shipping: str("shipping") ?? v.shipping,
        shippingTaxRateIds: (p.shippingTaxRateIds as string[]) ?? v.shippingTaxRateIds,
        template: str("templateId") ?? str("builtinTemplate") ?? v.template,
        lines,
      };
    });
    toast.success(`${preset.name} applied`);
  };

  const save = (issue: boolean, thenEmail = false) =>
    start(async () => {
      const input = toDocumentInput(values);
      const result = issue
        ? await saveAndIssueAction(slug, input, documentId ?? undefined, {
            fxRate: foreign ? values.fxRate || null : null,
            paidInto:
              values.kind === "sales_receipt" && values.paidIntoAccountId
                ? { accountId: values.paidIntoAccountId, method: values.paidMethod }
                : null,
          })
        : await saveDocumentAction(slug, input, documentId ?? undefined);
      const savedId = "id" in result && typeof result.id === "string" ? result.id : null;
      if (savedId && savedId !== documentId) {
        setDocumentId(savedId);
        window.history.replaceState(null, "", `/o/${slug}/invoicing/documents/${savedId}/edit`);
      }
      if (!result.ok) {
        setErrors(result.errors ?? {});
        if (result.upgradeUrl) {
          setUpsell({
            message: result.message.split(" Upgrade at")[0] ?? result.message,
            url: result.upgradeUrl,
          });
        } else {
          toast.error(result.message);
        }
        if (result.errors && Object.keys(result.errors).some((k) => k !== "form")) setTab("edit");
        return;
      }
      setErrors({});
      const repeat = "repeat" in result ? ((result.repeat ?? null) as RepeatOutcome | null) : null;
      if (issue && "numberText" in result && repeat?.ok) {
        toast.success(
          repeat.collection === "subscription"
            ? `${result.numberText} issued as a subscription`
            : `${result.numberText} issued, repeating`,
          {
            description:
              repeat.collection === "subscription"
                ? "Its page asks the customer to subscribe and pay it."
                : repeat.nextOn
                  ? `The next one is made on ${formatDate(repeat.nextOn, data.locale)}.`
                  : undefined,
          },
        );
      } else if (issue && "numberText" in result) {
        toast.success(`${result.numberText} issued`, {
          description: info.posting === "none" ? undefined : "It's in your books.",
        });
        if (repeat && !repeat.ok) toast.warning(repeat.message);
      } else {
        toast.success("Draft saved");
      }
      const page = `/o/${slug}/invoicing/documents/${savedId ?? documentId}`;
      router.push(issue && thenEmail ? `${page}?${SEND_AFTER_ISSUE}=1` : page);
      router.refresh();
    });

  const customerOptions = [
    ...customers.map((c) => ({
      value: c.id,
      label: c.name,
      keywords: c.email ?? "",
      group: "Customers",
    })),
    ...data.vendors.map((c) => ({ value: c.id, label: c.name, group: "Vendors (also bill them)" })),
  ];
  const kindOptions = INVOICE_DOCUMENT_KINDS.map((k) => ({
    value: k,
    label: INVOICE_DOCUMENT_KIND_INFO[k].label,
    description: INVOICE_DOCUMENT_KIND_INFO[k].hint,
  }));
  const taxOptions = data.taxRates.map((r) => ({ value: r.id, label: r.name }));
  const presets = data.presets.filter((p) => p.kind === values.kind);
  const otherPresets = data.presets.filter((p) => p.kind !== values.kind);
  const atPresetLimit = data.presetLimit !== null && data.presetCount >= data.presetLimit;
  const backHref = documentId
    ? `/o/${slug}/invoicing/documents/${documentId}`
    : `/o/${slug}/invoicing/${values.kind === "quote" ? "quotes" : values.kind === "invoice" ? "invoices" : "documents"}`;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 pb-24 xl:pb-0">
      {/* The bar: what it is, what it will be numbered, and the two ways to finish. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Button asChild variant="ghost" size="icon" aria-label="Back">
            <Link href={backHref}>
              <ArrowLeft className="rtl:rotate-180" />
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="truncate font-semibold text-[22px] leading-tight tracking-tight">
              {documentId ? "Edit" : "New"} {info.label.toLowerCase()}
            </h1>
            <p className="text-muted-foreground text-sm">
              {values.kind === data.initial.kind ? (
                <>
                  Becomes <span className="font-medium text-foreground">{data.numberPreview}</span>{" "}
                  when issued
                </>
              ) : (
                "Numbered when issued"
              )}
              {info.posting === "none" ? " · paperwork only, not in your books" : ""}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost">
                <Bookmark />
                Presets
                <ChevronDown className="opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              {presets.length + otherPresets.length === 0 ? (
                <DropdownMenuLabel className="font-normal text-muted-foreground text-xs leading-snug">
                  A preset remembers a customer, currency, terms and lines, so a repeat bill starts
                  filled in.
                </DropdownMenuLabel>
              ) : null}
              {presets.map((p) => (
                <DropdownMenuItem key={p.id} onSelect={() => applyPreset(p)}>
                  {p.name}
                </DropdownMenuItem>
              ))}
              {otherPresets.length ? (
                <>
                  {presets.length ? <DropdownMenuSeparator /> : null}
                  <DropdownMenuLabel className="text-muted-foreground text-xs">
                    From other kinds
                  </DropdownMenuLabel>
                  {otherPresets.map((p) => (
                    <DropdownMenuItem key={p.id} onSelect={() => applyPreset(p)}>
                      {p.name}
                      <span className="ms-auto text-muted-foreground text-xs">
                        {INVOICE_DOCUMENT_KIND_INFO[p.kind as InvoiceDocumentKind]?.label}
                      </span>
                    </DropdownMenuItem>
                  ))}
                </>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() =>
                  atPresetLimit && data.presets.length === 0
                    ? setUpsell({
                        message: `Free invoicing keeps ${data.presetLimit} presets. Invoicing Pro keeps as many as you like.`,
                        url: `/o/${slug}/settings/billing?upgrade=invoicing_pro`,
                      })
                    : setPresetOpen(true)
                }
              >
                Save these details as a preset…
                {data.presetLimit !== null ? (
                  <span className="tabular ms-auto text-muted-foreground text-xs">
                    {data.presetCount}/{data.presetLimit}
                  </span>
                ) : null}
              </DropdownMenuItem>
              {data.presets.length ? (
                <DropdownMenuItem onSelect={() => setManagePresets(true)}>
                  Manage presets…
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" disabled={pending} onClick={() => save(false)}>
            Save draft
          </Button>
          <IssueButton
            label={info.label.toLowerCase()}
            disabled={pending}
            onIssue={(thenEmail) => save(true, thenEmail)}
            className="hidden xl:inline-flex"
          />
        </div>
      </div>

      {/* Phones and tablets: one column, with the preview a tab away. */}
      <div className="flex gap-1 rounded-lg bg-muted p-1 xl:hidden" role="tablist">
        {(
          [
            ["edit", "Details", PencilLine],
            ["preview", "Preview", Eye],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-md py-2 font-medium text-sm transition-colors",
              tab === key ? "bg-background text-foreground shadow-xs" : "text-muted-foreground",
            )}
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
        <div
          className={cn(
            "grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-8",
            tab === "preview" && "hidden xl:grid",
          )}
        >
          {data.missingAddress ? (
            <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
              Your address isn&apos;t set, so it won&apos;t print.{" "}
              <Link
                href={`/o/${slug}/company`}
                className="font-medium underline underline-offset-4"
              >
                Add it on the Profile page
              </Link>
              .
            </p>
          ) : null}

          {/* Who and what kind */}
          <section className="grid gap-4 sm:grid-cols-2">
            <Field label="Customer" htmlFor="contact" error={errors.contactId}>
              <Combobox
                id="contact"
                options={customerOptions}
                value={values.contactId}
                onChange={(v) => set("contactId", v)}
                placeholder="Choose or add a customer"
                searchPlaceholder="Type a name…"
                emptyText="No customer by that name."
                searchable
                invalid={Boolean(errors.contactId)}
                footer={(query, close) => (
                  <button
                    type="button"
                    className="w-full rounded-md px-2 py-2 text-start text-primary text-sm hover:bg-accent"
                    onClick={() => {
                      close();
                      setNewCustomer(query.trim());
                    }}
                  >
                    {query.trim()
                      ? `Add “${query.trim()}” as a new customer`
                      : "Add a new customer"}
                  </button>
                )}
              />
            </Field>
            <Field label="Document" htmlFor="kind" hint={info.hint}>
              <Combobox
                id="kind"
                options={kindOptions}
                value={values.kind}
                onChange={(v) => changeKind(v as InvoiceDocumentKind)}
                searchable={false}
              />
            </Field>
          </section>

          {/* When and in what money */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Date" htmlFor="issueDate" error={errors.issueDate}>
              <Input
                id="issueDate"
                type="date"
                value={values.issueDate}
                onChange={(e) => changeIssueDate(e.target.value)}
                aria-invalid={Boolean(errors.issueDate)}
              />
            </Field>
            {info.hasDueDate ? (
              <>
                <Field label="Payment terms" htmlFor="terms">
                  <Combobox
                    id="terms"
                    options={PAYMENT_TERMS.map((t) => ({
                      value: t,
                      label: PAYMENT_TERMS_LABELS[t],
                    }))}
                    value={values.terms}
                    onChange={changeTerms}
                    searchable={false}
                  />
                </Field>
                <Field label="Due" htmlFor="dueDate" error={errors.dueDate}>
                  <Input
                    id="dueDate"
                    type="date"
                    value={values.dueDate}
                    onChange={(e) =>
                      setValues((v) => ({ ...v, dueDate: e.target.value, terms: "custom" }))
                    }
                    aria-invalid={Boolean(errors.dueDate)}
                  />
                </Field>
              </>
            ) : null}
            {info.hasExpiry ? (
              <Field
                label="Valid until"
                htmlFor="expiryDate"
                error={errors.expiryDate}
                hint="After this the quote shows as expired."
              >
                <Input
                  id="expiryDate"
                  type="date"
                  value={values.expiryDate}
                  onChange={(e) => set("expiryDate", e.target.value)}
                />
              </Field>
            ) : null}
            <Field label="Currency" htmlFor="currency" error={errors.currency}>
              <Combobox
                id="currency"
                options={data.currencies.map((c) => ({
                  value: c.code,
                  label: `${c.code} · ${c.name}`,
                  keywords: c.name,
                }))}
                value={values.currency}
                onChange={(v) => set("currency", v)}
                searchable
              />
            </Field>
            {foreign ? (
              <Field
                label={`Rate: ${data.baseCurrency} per ${values.currency}`}
                htmlFor="fxRate"
                error={errors.fxRate}
                hint={
                  rateHint
                    ? `Leave blank to use ${rateHint.rate}, the published rate${rateHint.asOf ? ` on ${rateHint.asOf}` : ""}.`
                    : "Used to put it in your books in your main currency."
                }
              >
                <Input
                  id="fxRate"
                  inputMode="decimal"
                  value={values.fxRate}
                  placeholder={rateHint?.rate ?? "1.3650"}
                  onChange={(e) => set("fxRate", e.target.value)}
                />
              </Field>
            ) : null}
            {values.kind === "sales_receipt" ? (
              <>
                <Field
                  label="Paid into"
                  htmlFor="paidInto"
                  error={errors.paidInto ?? errors["paidInto.accountId"] ?? errors.accountId}
                  hint="The bank or cash account the money went into."
                >
                  <Combobox
                    id="paidInto"
                    options={data.moneyAccounts.map((a) => ({
                      value: a.id,
                      label: a.name,
                      description: a.currency ?? undefined,
                    }))}
                    value={values.paidIntoAccountId}
                    onChange={(v) => set("paidIntoAccountId", v)}
                    placeholder="Choose an account"
                  />
                </Field>
                <Field label="Paid by" htmlFor="paidMethod">
                  <Combobox
                    id="paidMethod"
                    options={METHODS}
                    value={values.paidMethod}
                    onChange={(v) => set("paidMethod", v as EditorValues["paidMethod"])}
                    searchable={false}
                  />
                </Field>
              </>
            ) : null}
          </section>

          {/* What they're paying for */}
          <EditorLines
            slug={slug}
            values={values}
            setValues={setValues}
            totals={totals}
            items={items}
            onItemSaved={(item) =>
              setItems((list) => [...list, item].sort((a, b) => a.name.localeCompare(b.name)))
            }
            taxOptions={taxOptions}
            incomeAccounts={data.incomeAccounts}
            errors={errors}
            locale={data.locale}
            lineFieldDefs={data.customFieldDefs.filter((d) => d.on === "line")}
          />

          {/* Totals: laid out by the room the editor column has (the preview pane can sit beside it),
              not by the window. */}
          <section className="@container border-t pt-6">
            <div className="grid @xl:grid-cols-[minmax(0,1fr)_16rem] gap-6">
              <div className="@container/fields grid content-start gap-4">
                <div className="flex items-center gap-3">
                  <Switch
                    id="taxMode"
                    checked={values.taxMode === "inclusive"}
                    onCheckedChange={(on) => set("taxMode", on ? "inclusive" : "exclusive")}
                  />
                  <Label htmlFor="taxMode" className="font-normal">
                    Prices already include tax
                  </Label>
                </div>
                {info.showsPrices ? (
                  <div className="grid @md/fields:grid-cols-2 gap-4">
                    <Field
                      label="Discount on the whole document"
                      htmlFor="docDiscount"
                      error={errors["discount.value"] ?? errors.discount}
                    >
                      <div className="flex gap-2">
                        <Input
                          id="docDiscount"
                          inputMode="decimal"
                          placeholder="0"
                          value={values.discount?.value ?? ""}
                          onChange={(e) =>
                            set(
                              "discount",
                              e.target.value
                                ? {
                                    kind: values.discount?.kind ?? "percent",
                                    value: e.target.value,
                                  }
                                : null,
                            )
                          }
                        />
                        <Combobox
                          aria-label="Discount as"
                          options={[
                            { value: "percent", label: "%" },
                            { value: "amount", label: values.currency },
                          ]}
                          value={values.discount?.kind ?? "percent"}
                          onChange={(k) =>
                            set("discount", {
                              kind: k as "percent" | "amount",
                              value: values.discount?.value ?? "",
                            })
                          }
                          searchable={false}
                          wrapperClassName="w-24 shrink-0"
                        />
                      </div>
                    </Field>
                    <Field label="Shipping" htmlFor="shipping" error={errors.shipping}>
                      <div className="flex gap-2">
                        <Input
                          id="shipping"
                          inputMode="decimal"
                          placeholder="0.00"
                          value={values.shipping}
                          onChange={(e) => set("shipping", e.target.value)}
                        />
                        {values.shipping && taxOptions.length ? (
                          <MultiCombobox
                            aria-label="Tax on shipping"
                            options={taxOptions}
                            values={values.shippingTaxRateIds}
                            onChange={(ids) => set("shippingTaxRateIds", ids)}
                            allLabel="No tax"
                            wrapperClassName="w-32 shrink-0"
                          />
                        ) : null}
                      </div>
                    </Field>
                  </div>
                ) : null}
              </div>
              {info.showsPrices ? (
                <dl className="grid content-start gap-2 text-sm">
                  <Row
                    label="Subtotal"
                    value={totals.subtotal}
                    currency={values.currency}
                    locale={data.locale}
                  />
                  {totals.discount !== "0" && !/^0(\.0+)?$/.test(totals.discount) ? (
                    <Row
                      label="Discount"
                      value={`-${totals.discount}`}
                      currency={values.currency}
                      locale={data.locale}
                    />
                  ) : null}
                  {values.shipping ? (
                    <Row
                      label="Shipping"
                      value={totals.shipping}
                      currency={values.currency}
                      locale={data.locale}
                    />
                  ) : null}
                  {totals.taxes.map((t) => (
                    <Row
                      key={t.id}
                      label={`${t.name} ${t.rate.includes(".") ? t.rate.replace(/\.?0+$/, "") : t.rate}%`}
                      value={t.amount}
                      currency={values.currency}
                      locale={data.locale}
                    />
                  ))}
                  <div className="mt-1 flex items-baseline justify-between gap-4 border-t pt-3">
                    <dt className="font-medium">Total</dt>
                    <dd>
                      <Amount
                        value={totals.total}
                        currency={values.currency}
                        locale={data.locale}
                        className="font-semibold text-xl"
                      />
                    </dd>
                  </div>
                  {values.taxMode === "inclusive" && totals.taxTotal !== "0" ? (
                    <p className="text-end text-muted-foreground text-xs">
                      Includes {formatMoney(totals.taxTotal, values.currency, data.locale)} tax
                    </p>
                  ) : null}
                </dl>
              ) : null}
            </div>
          </section>

          {/* Deposits and milestones (Invoicing Pro) */}
          {info.payable && info.showsPrices ? (
            <section className="grid gap-3 border-t pt-6" aria-labelledby="schedule-heading">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="schedule-heading" className="font-medium text-sm">
                  Payment schedule
                </h2>
                {!data.schedulesAllowed ? (
                  <span className="text-muted-foreground text-xs">Invoicing Pro</span>
                ) : null}
              </div>
              {data.schedulesAllowed || values.schedule.length ? (
                <ScheduleEditor
                  schedule={values.schedule}
                  onChange={(schedule) =>
                    data.schedulesAllowed
                      ? set("schedule", schedule)
                      : setUpsell({
                          message:
                            "Deposits and payment schedules are part of Invoicing Pro. This one is kept as it is.",
                          url: proUpgradeHref(slug),
                        })
                  }
                  total={totals.total}
                  currency={values.currency}
                  locale={data.locale}
                  issueDate={values.issueDate}
                  dueDate={values.dueDate}
                  error={errors.schedule}
                />
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setUpsell({
                      message:
                        "Take a deposit and the rest later, or split a big job into milestones, each with its own due date and reminders.",
                      url: proUpgradeHref(slug),
                    })
                  }
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3 text-start text-sm transition-colors hover:border-foreground/30"
                >
                  <span className="text-muted-foreground">
                    Take a deposit now and the rest later, or split it into milestones.
                  </span>
                  <span className="font-medium">Upgrade · {PRO_PRICE}</span>
                </button>
              )}
            </section>
          ) : null}

          {/* Early-payment discount (Invoicing Pro) */}
          {info.payable && info.showsPrices ? (
            <section className="grid gap-3 border-t pt-6" aria-labelledby="early-heading">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="early-heading" className="font-medium text-sm">
                  Early-payment discount
                </h2>
                {!data.earlyDiscountAllowed ? (
                  <span className="text-muted-foreground text-xs">Invoicing Pro</span>
                ) : null}
              </div>
              <EarlyDiscountField
                value={values.earlyDiscount}
                onChange={(v) => set("earlyDiscount", v)}
                allowed={data.earlyDiscountAllowed}
                companyDefault={data.earlyDiscountDefault}
                errors={errors}
                onUpsell={() =>
                  setUpsell({
                    message:
                      "Offer a discount for paying early, like 2% off within 10 days. Bookalyze shows it on the invoice, charges the lower amount on Pay now, and books the discount for you.",
                    url: proUpgradeHref(slug),
                  })
                }
              />
            </section>
          ) : null}

          {/* Pay now: the online card payment link on the invoice, its page and its email */}
          {info.payable && info.showsPrices ? (
            <section className="grid gap-2 border-t pt-6">
              <div className="flex items-center gap-3">
                <Switch
                  id="payNow"
                  checked={values.payNow}
                  onCheckedChange={(on) => set("payNow", on)}
                />
                <Label htmlFor="payNow" className="font-normal">
                  Let the customer pay online (Pay now link)
                </Label>
              </div>
              <p className="text-muted-foreground text-xs">
                {data.payNowReady ? (
                  values.payNow ? (
                    "A Pay now button shows on the invoice, its page and the email, for card payment."
                  ) : (
                    "No Pay now button on this one. The customer pays you another way."
                  )
                ) : (
                  <>
                    Shows once you{" "}
                    <Link
                      href={`/o/${slug}/invoicing/settings?tab=payments`}
                      className="underline underline-offset-2"
                    >
                      connect card payments
                    </Link>
                    .
                  </>
                )}
              </p>
            </section>
          ) : null}

          {/* Repeat this invoice on a schedule, or as a subscription, once it's issued */}
          {values.kind === "invoice" ? (
            <RepeatField
              slug={slug}
              value={values.repeat}
              onChange={(v) => set("repeat", v)}
              issueDate={values.issueDate}
              total={totals.total}
              currency={values.currency}
              locale={data.locale}
              companyName={
                data.preview.seller.tradeName || data.preview.seller.legalName || "Your company"
              }
              cardPayments={data.payNowReady}
              payNow={values.payNow}
              errors={errors}
            />
          ) : null}

          {/* The rest of the page */}
          <section className="grid gap-4 border-t pt-6 sm:grid-cols-2">
            <Field label="Reference" htmlFor="reference" hint="Your own: a job or project number.">
              <Input
                id="reference"
                value={values.reference}
                onChange={(e) => set("reference", e.target.value)}
              />
            </Field>
            <Field label="Customer's PO number" htmlFor="poNumber" hint="If they gave you one.">
              <Input
                id="poNumber"
                value={values.poNumber}
                onChange={(e) => set("poNumber", e.target.value)}
              />
            </Field>
            <Field
              label="Notes to the customer"
              htmlFor="notes"
              className="sm:col-span-2"
              error={errors.notes}
            >
              <Textarea
                id="notes"
                rows={3}
                value={values.notes}
                placeholder="Thanks for your business."
                onChange={(e) => set("notes", e.target.value)}
              />
            </Field>
            <Field
              label="Footer"
              htmlFor="footer"
              hint="Small print at the bottom of the page."
              error={errors.footer}
            >
              <Textarea
                id="footer"
                rows={2}
                value={values.footer}
                onChange={(e) => set("footer", e.target.value)}
              />
            </Field>
            <Field
              label="Title"
              htmlFor="title"
              hint={`Printed instead of "${info.label}". Usually left blank.`}
            >
              <Input
                id="title"
                value={values.title}
                onChange={(e) => set("title", e.target.value)}
              />
            </Field>
            <Field label="Template" htmlFor="template" error={errors.templateId}>
              <Combobox
                id="template"
                options={[
                  {
                    value: "",
                    label: "The default for this kind",
                    description: "Set on the Templates page",
                  },
                  ...data.templates.map((t) => ({
                    value: t.value,
                    label: t.label,
                    description: t.description,
                    group: t.custom ? "Your templates" : "Built in",
                  })),
                ]}
                value={values.template}
                onChange={(v) => set("template", v)}
                searchable={false}
              />
            </Field>
            <div className="grid content-start gap-2">
              <div className="flex items-center gap-3">
                <Switch
                  id="shipToOn"
                  checked={values.shipTo !== null}
                  onCheckedChange={(on) => set("shipTo", on ? { name: "", address: "" } : null)}
                />
                <Label htmlFor="shipToOn" className="font-normal">
                  Ship to a different address
                </Label>
              </div>
              {values.shipTo ? (
                <div className="grid gap-2">
                  <Input
                    aria-label="Ship to name"
                    placeholder="Name"
                    value={values.shipTo.name}
                    onChange={(e) =>
                      set("shipTo", { name: e.target.value, address: values.shipTo?.address ?? "" })
                    }
                  />
                  <Textarea
                    aria-label="Ship to address"
                    placeholder="Address"
                    rows={3}
                    value={values.shipTo.address}
                    onChange={(e) =>
                      set("shipTo", { name: values.shipTo?.name ?? "", address: e.target.value })
                    }
                  />
                </div>
              ) : null}
            </div>
            <DocumentCustomFields
              defs={data.customFieldDefs.filter((d) => d.on === "document")}
              values={values.customFields}
              onChange={(customFields) => set("customFields", customFields)}
              errors={errors}
            />
            {values.kind === "commercial_invoice" && values.exportDetails ? (
              <fieldset className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
                <legend className="mb-2 font-medium text-sm">For customs</legend>
                {(
                  [
                    ["incoterms", "Incoterms", "e.g. DAP, EXW"],
                    ["originCountry", "Country of origin", ""],
                    ["exportReason", "Reason for export", "Sale"],
                    ["grossWeight", "Gross weight", "12.5 kg"],
                    ["packages", "Packages", "2"],
                  ] as const
                ).map(([key, label, placeholder]) => (
                  <Field key={key} label={label} htmlFor={`exp-${key}`}>
                    <Input
                      id={`exp-${key}`}
                      placeholder={placeholder}
                      value={values.exportDetails?.[key] ?? ""}
                      onChange={(e) =>
                        setValues((v) =>
                          v.exportDetails
                            ? { ...v, exportDetails: { ...v.exportDetails, [key]: e.target.value } }
                            : v,
                        )
                      }
                    />
                  </Field>
                ))}
              </fieldset>
            ) : null}
          </section>
        </div>

        <aside
          aria-label="Preview"
          className={cn("xl:sticky xl:top-6 xl:self-start", tab === "edit" && "hidden xl:block")}
        >
          <PreviewFrame html={html} title={`${info.label} preview`} pages={1.4} interactive />
          <p className="mt-2 text-muted-foreground text-xs">
            As it will print. Drafts carry a draft mark until issued.
          </p>
        </aside>
      </div>

      {/* Phones: the total and Issue always within reach. */}
      <div
        data-action-bar
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur xl:hidden"
      >
        <div className="grid">
          <span className="text-muted-foreground text-xs">Total</span>
          <Amount
            value={totals.total}
            currency={values.currency}
            locale={data.locale}
            className="font-semibold"
          />
        </div>
        <IssueButton
          label={info.label.toLowerCase()}
          disabled={pending}
          onIssue={(thenEmail) => save(true, thenEmail)}
        />
      </div>

      <CustomerDialog
        slug={slug}
        open={newCustomer !== null}
        onOpenChange={(open) => !open && setNewCustomer(null)}
        initialName={newCustomer ?? ""}
        onAdded={(c) => {
          setCustomers((list) =>
            list.some((x) => x.id === c.id)
              ? list
              : [...list, c].sort((a, b) => a.name.localeCompare(b.name)),
          );
          set("contactId", c.id);
        }}
      />

      <PresetDialog
        key={presetOpen ? "open" : "closed"}
        slug={slug}
        open={presetOpen}
        onOpenChange={setPresetOpen}
        values={values}
        onUpsell={setUpsell}
        presets={data.presets}
        atLimit={atPresetLimit}
        limit={data.presetLimit}
      />
      <ManagePresetsDialog
        slug={slug}
        open={managePresets}
        onOpenChange={setManagePresets}
        presets={data.presets}
      />

      <Dialog open={upsell !== null} onOpenChange={(open) => !open && setUpsell(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>That&apos;s part of Invoicing Pro</DialogTitle>
            <DialogDescription>{upsell?.message}</DialogDescription>
          </DialogHeader>
          <p className="text-muted-foreground text-sm">
            Pro adds your own templates and fields, unlimited presets, no Bookalyze badge and no
            card fee from us. Everything you&apos;ve made stays yours if you stop.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUpsell(null)}>
              Not now
            </Button>
            <Button asChild>
              <Link href={upsell?.url ?? proUpgradeHref(slug)}>
                Get Invoicing Pro · {PRO_PRICE}
              </Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({
  label,
  value,
  currency,
  locale,
}: {
  label: string;
  value: string;
  currency: string;
  locale: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>
        <Amount value={value} currency={currency} locale={locale} />
      </dd>
    </div>
  );
}

/** Names the editor's current details and keeps them as a preset. */
function PresetDialog({
  slug,
  open,
  onOpenChange,
  values,
  onUpsell,
  presets,
  atLimit,
  limit,
}: {
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  values: EditorValues;
  onUpsell: (upsell: Upsell) => void;
  presets: EditorData["presets"];
  /** Free invoicing's preset limit is reached: only replacing one is open. */
  atLimit: boolean;
  limit: number | null;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | undefined>();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<"new" | "replace">(
    atLimit && presets.length ? "replace" : "new",
  );
  const [replaceId, setReplaceId] = useState(presets[0]?.id ?? "");
  const [name, setName] = useState(atLimit ? (presets[0]?.name ?? "") : "");
  const replacing = mode === "replace" && Boolean(replaceId);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save as a preset</DialogTitle>
          <DialogDescription>
            Keeps the customer, currency, terms, notes, template and lines. Dates are always set
            fresh.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const input = toDocumentInput(values);
            start(async () => {
              const result = await saveInvoicePresetAction(
                slug,
                {
                  name,
                  kind: values.kind,
                  data: {
                    contactId: input.contactId,
                    currency: input.currency,
                    terms: input.terms,
                    taxMode: input.taxMode,
                    title: input.title,
                    reference: input.reference,
                    notes: input.notes,
                    footer: input.footer,
                    discount: input.discount,
                    shipping: input.shipping,
                    shippingTaxRateIds: input.shippingTaxRateIds,
                    builtinTemplate: input.builtinTemplate,
                    templateId: input.templateId,
                    lines: input.lines,
                  },
                },
                replacing ? replaceId : null,
              );
              if (!result.ok) {
                if (result.upgradeUrl) {
                  onOpenChange(false);
                  onUpsell({
                    message: result.errors?.name ?? result.message,
                    url: result.upgradeUrl,
                  });
                  return;
                }
                setError(result.errors?.name ?? result.message);
                return;
              }
              toast.success(
                replacing ? `${name.trim()} updated` : `${name.trim()} saved as a preset`,
              );
              onOpenChange(false);
              router.refresh();
            });
          }}
        >
          {presets.length ? (
            <fieldset className="grid gap-2">
              <legend className="mb-2 font-medium text-sm">Save as</legend>
              <label className="flex items-start gap-2.5 text-sm">
                <input
                  type="radio"
                  name="preset-mode"
                  className="mt-1 accent-primary"
                  checked={mode === "new"}
                  disabled={atLimit}
                  onChange={() => {
                    setMode("new");
                    setName("");
                  }}
                />
                <span className="grid gap-0.5">
                  A new preset
                  {atLimit && limit !== null ? (
                    <span className="text-muted-foreground text-xs">
                      Free invoicing keeps {limit}. Replace one, or get Invoicing Pro for more.
                    </span>
                  ) : null}
                </span>
              </label>
              <label className="flex items-start gap-2.5 text-sm">
                <input
                  type="radio"
                  name="preset-mode"
                  className="mt-1 accent-primary"
                  checked={mode === "replace"}
                  onChange={() => {
                    setMode("replace");
                    setName(presets.find((p) => p.id === replaceId)?.name ?? "");
                  }}
                />
                <span>Replace an existing one with these details</span>
              </label>
              {mode === "replace" ? (
                <Combobox
                  aria-label="Preset to replace"
                  options={presets.map((p) => ({
                    value: p.id,
                    label: p.name,
                    description:
                      INVOICE_DOCUMENT_KIND_INFO[p.kind as InvoiceDocumentKind]?.label ?? undefined,
                  }))}
                  value={replaceId}
                  onChange={(id) => {
                    setReplaceId(id);
                    setName(presets.find((p) => p.id === id)?.name ?? "");
                  }}
                  wrapperClassName="ms-6"
                />
              ) : null}
            </fieldset>
          ) : null}
          <Field
            label="Name"
            htmlFor="preset-name"
            error={error}
            hint="e.g. Monthly retainer, Acme"
          >
            <Input
              id="preset-name"
              name="name"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : replacing ? "Replace preset" : "Save preset"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Lists the company's presets, each with a way to delete it. */
function ManagePresetsDialog({
  slug,
  open,
  onOpenChange,
  presets,
}: {
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  presets: EditorData["presets"];
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const remove = (id: string, name: string) =>
    start(async () => {
      const result = await deleteInvoicePresetAction(slug, id);
      if (!result.ok) {
        toast.error(result.message ?? "That didn't work. Try again.");
        return;
      }
      setConfirming(null);
      toast.success(`${name} deleted`);
      router.refresh();
    });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setConfirming(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Presets</DialogTitle>
          <DialogDescription>
            Deleting a preset doesn&apos;t change any document made from it. To change one, fill in
            the editor and choose Save these details as a preset… → Replace.
          </DialogDescription>
        </DialogHeader>
        {presets.length ? (
          <ul className="max-h-[22rem] divide-y overflow-y-auto rounded-lg border">
            {presets.map((p) => (
              <li key={p.id} className="flex min-w-0 items-center gap-3 px-3 py-2.5 text-sm">
                <span className="grid min-w-0 flex-1">
                  <span className="truncate">{p.name}</span>
                  <span className="text-muted-foreground text-xs">
                    {INVOICE_DOCUMENT_KIND_INFO[p.kind as InvoiceDocumentKind]?.label}
                  </span>
                </span>
                {confirming === p.id ? (
                  <span className="flex shrink-0 items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={() => setConfirming(null)}
                    >
                      Keep
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={pending}
                      onClick={() => remove(p.id, p.name)}
                    >
                      {pending ? "Deleting…" : "Delete"}
                    </Button>
                  </span>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="shrink-0 text-muted-foreground"
                    aria-label={`Delete ${p.name}`}
                    disabled={pending}
                    onClick={() => setConfirming(p.id)}
                  >
                    <Trash2 />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">No presets yet.</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

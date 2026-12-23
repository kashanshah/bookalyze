import {
  CUSTOM_FIELD_LIMITS,
  DEFAULT_REMINDER_DAYS,
  documentKindInfo,
  INVOICE_DOCUMENT_KINDS,
  INVOICING_PRO_FEATURES,
  LABEL_MAX_LENGTH,
  parseCustomFieldDefs,
  parseEarlyDiscount,
  parseLabelOverrides,
  parseLateFeeRule,
  printedLabelTexts,
} from "@bookalyze/core";
import { getInvoicingSettings, getSeries, invoicingAccountOptions } from "@bookalyze/db";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { nowIn } from "@/lib/dates";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext, hasInvoicingPro } from "@/server/invoicing";
import { isOrgAdmin } from "@/server/org";
import { loadPaymentsPanel } from "@/server/stripe-connect";
import { BadgeSetting } from "../_components/badge-setting";
import { EarlyDiscountSettings } from "../_components/early-discount-settings";
import { PaymentsSettings } from "../_components/payments-settings";
import { paymentsView } from "../_components/payments-view";
import { CustomFieldsEditor, LabelsEditor } from "../_components/pro-settings";
import { ProUpgrade } from "../_components/pro-upgrade";
import { SendingSettingsForm, type SendingValues } from "../_components/sending-settings";
import { SeriesRow, SettingsForm } from "../_components/settings-forms";
import { SettingsTabs } from "../_components/settings-tabs";

export const metadata: Metadata = { title: "Invoicing settings" };

export default async function InvoicingSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ stripe?: string; message?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const ctx = await getInvoicingContext(slug);
  const canManage = isOrgAdmin(ctx);
  const today = nowIn(ctx.profile.timezone).date;
  const emailsPro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customEmails);
  const lateFeesPro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.lateFees);
  const payments = await loadPaymentsPanel(ctx);
  const fieldsPro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customFields);
  const labelsPro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates);
  const earlyPro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.earlyDiscounts);
  const { settings, accounts, series } = await inOrg(ctx, async (tx) => ({
    settings: await getInvoicingSettings(tx),
    accounts: await invoicingAccountOptions(tx),
    series: await Promise.all(
      INVOICE_DOCUMENT_KINDS.map(async (kind) => ({ kind, ...(await getSeries(tx, kind)) })),
    ),
  }));

  return (
    <div className="grid gap-8">
      <PageHeader
        title="Invoicing settings"
        description={
          canManage
            ? "What new documents start with, how they're numbered, and the details printed on them."
            : "Only the company's owners and admins can change these."
        }
      />
      <SettingsTabs
        tabs={[
          {
            value: "general",
            label: "General",
            content: (
              <div className="grid gap-10">
                <SettingsForm
                  slug={slug}
                  canManage={canManage}
                  incomeAccounts={accounts.income}
                  initial={{
                    defaultTerms: settings?.defaultTerms ?? "net_30",
                    taxMode: settings?.taxMode === "inclusive" ? "inclusive" : "exclusive",
                    defaultNotes: settings?.defaultNotes ?? "",
                    defaultFooter: settings?.defaultFooter ?? "",
                    paymentInstructions: settings?.paymentInstructions ?? "",
                    incomeAccountId: settings?.incomeAccountId ?? "",
                    sellerEmail: settings?.sellerEmail ?? "",
                    sellerPhone: settings?.sellerPhone ?? "",
                    sellerWebsite: settings?.sellerWebsite ?? "",
                  }}
                />
                <BadgeSetting
                  slug={slug}
                  canManage={canManage}
                  pro={hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.noBadge)}
                  initial={settings?.showBadge ?? false}
                />
                <p className="border-t pt-6 text-muted-foreground text-sm">
                  Your logo, colour and Arabic name are on the{" "}
                  <Link href={`/o/${slug}/company/brand`} className="text-primary hover:underline">
                    Brand page
                  </Link>
                  ; templates are on{" "}
                  <Link
                    href={`/o/${slug}/invoicing/templates`}
                    className="text-primary hover:underline"
                  >
                    Templates
                  </Link>
                  .
                </p>
              </div>
            ),
          },
          {
            value: "numbering",
            label: "Numbering",
            content: (
              <section id="numbering" className="grid gap-6">
                <SectionHeading title="Numbering">
                  Each kind counts on its own. Use {"{YYYY}"}, {"{YY}"} or {"{MM}"} in a prefix or
                  suffix for the year or month. Numbers only go forward, so none is ever used twice.
                  Invoices share their numbers with marketplace order invoices.
                </SectionHeading>
                <ul className="divide-y rounded-2xl border bg-card">
                  {series.map((s) => (
                    <SeriesRow
                      key={s.kind}
                      slug={slug}
                      kind={s.kind}
                      prefix={s.prefix}
                      suffix={s.suffix}
                      nextNumber={s.nextNumber}
                      today={today}
                      canManage={canManage}
                    />
                  ))}
                </ul>
              </section>
            ),
          },
          {
            value: "payments",
            label: "Payments",
            content: (
              <div className="grid gap-10">
                <section id="payments" className="grid scroll-mt-24 gap-6">
                  <SectionHeading title="Card payments">
                    Let customers pay invoices online with Stripe. Payments land in your own Stripe
                    account and are recorded against the invoice by themselves. Bank details for
                    other ways to pay are under General.
                  </SectionHeading>
                  <PaymentsSettings
                    slug={slug}
                    canManage={canManage}
                    view={paymentsView(payments, query.stripe, query.message)}
                  />
                </section>
                <section id="early-discount" className="grid scroll-mt-24 gap-6 border-t pt-10">
                  <SectionHeading title="Early-payment discount">
                    Get paid sooner: offer a small discount when an invoice is paid within a few
                    days.
                  </SectionHeading>
                  {earlyPro ? (
                    <EarlyDiscountSettings
                      slug={slug}
                      canManage={canManage}
                      initial={parseEarlyDiscount(settings?.earlyDiscount)}
                    />
                  ) : (
                    <ProUpgrade slug={slug} feature={INVOICING_PRO_FEATURES.earlyDiscounts} />
                  )}
                </section>
              </div>
            ),
          },
          {
            value: "reminders",
            label: "Reminders and emails",
            content: (
              <section id="sending" className="grid scroll-mt-24 gap-6">
                <SectionHeading title="Sending and reminders">
                  How documents reach your customers, and how Bookalyze chases what&apos;s owed.
                </SectionHeading>
                <SendingSettingsForm
                  slug={slug}
                  canManage={canManage}
                  currency={ctx.profile.baseCurrency}
                  pro={{ schedule: emailsPro, lateFees: lateFeesPro, emails: emailsPro }}
                  initial={sendingInitial(settings)}
                />
              </section>
            ),
          },
          {
            value: "fields",
            label: "Fields and labels",
            content: (
              <div className="grid gap-10">
                <section id="custom-fields" className="grid scroll-mt-24 gap-6">
                  <SectionHeading title="Custom fields">
                    Extra details for each document, each line or each customer. They show in the
                    editor, print on the PDF if you choose, and can be filled in from a CSV or the
                    API.
                  </SectionHeading>
                  {fieldsPro ? (
                    <CustomFieldsEditor
                      slug={slug}
                      canManage={canManage}
                      initial={parseCustomFieldDefs(settings?.customFields)}
                      max={CUSTOM_FIELD_LIMITS.fields}
                    />
                  ) : (
                    <ProUpgrade
                      slug={slug}
                      feature={INVOICING_PRO_FEATURES.customFields}
                      preview={<FieldsPreview />}
                    />
                  )}
                </section>
                <section id="labels" className="grid scroll-mt-24 gap-6 border-t pt-10">
                  <SectionHeading title="Labels and language">
                    Rename or translate what prints, for every document or one kind: “Invoice” →
                    “Facture”, “Bill to” → “Client”. Each customer can have their own too, on their
                    page.
                  </SectionHeading>
                  {labelsPro ? (
                    <LabelsEditor
                      slug={slug}
                      canManage={canManage}
                      texts={printedLabelTexts()}
                      kinds={INVOICE_DOCUMENT_KINDS.map((k) => ({
                        value: k,
                        label: documentKindInfo(k).label,
                      }))}
                      initial={parseLabelOverrides(settings?.labels)}
                      maxLength={LABEL_MAX_LENGTH}
                    />
                  ) : (
                    <ProUpgrade
                      slug={slug}
                      feature={INVOICING_PRO_FEATURES.customTemplates}
                      title="Your words on every document"
                      body="Rename any printed label or translate the whole document, for every customer or just one."
                      preview={<LabelsPreview />}
                    />
                  )}
                </section>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}

function SectionHeading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="font-semibold text-lg">{title}</h2>
      <p className="mt-1 max-w-2xl text-muted-foreground text-sm">{children}</p>
    </div>
  );
}

/** A small picture of custom fields on a document, for the upgrade prompt. */
function FieldsPreview() {
  const rows = [
    ["Project code", "PRJ-118"],
    ["Site", "Unit 4, Harbour Rd"],
    ["Vehicle", "KX-204-LM"],
  ];
  return (
    <dl className="grid gap-1.5">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 border-b pb-1.5 last:border-0">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function LabelsPreview() {
  const rows = [
    ["Invoice", "Facture"],
    ["Bill to", "Facturer à"],
    ["Amount due", "Montant dû"],
  ];
  return (
    <ul className="grid gap-1.5">
      {rows.map(([from, to]) => (
        <li key={from} className="flex justify-between gap-3 border-b pb-1.5 last:border-0">
          <span className="text-muted-foreground line-through">{from}</span>
          <span className="font-medium">{to}</span>
        </li>
      ))}
    </ul>
  );
}

function sendingInitial(settings: Awaited<ReturnType<typeof getInvoicingSettings>>): SendingValues {
  const rule = parseLateFeeRule(settings?.lateFee);
  return {
    remindersEnabled: settings?.reminders?.enabled ?? true,
    reminderDays: settings?.reminders?.days?.length
      ? [...settings.reminders.days]
      : [...DEFAULT_REMINDER_DAYS],
    reminderRepeatDays: settings?.reminders?.repeatDays ?? null,
    copyMe: settings?.copyMe ?? false,
    lateFee: rule
      ? {
          kind: rule.kind,
          value: rule.value,
          afterDays: String(rule.afterDays),
          repeat: rule.repeat,
        }
      : null,
    emailTemplates: settings?.emailTemplates ?? {},
  };
}

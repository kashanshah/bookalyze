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
import { PageHeader } from "@/components/shell/page-header";
import { nowIn } from "@/lib/dates";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext, hasInvoicingPro } from "@/server/invoicing";
import { isOrgAdmin } from "@/server/org";
import { loadPaymentsPanel } from "@/server/stripe-connect";
import { EarlyDiscountSettings } from "../_components/early-discount-settings";
import { PaymentsSettings } from "../_components/payments-settings";
import { paymentsView } from "../_components/payments-view";
import { CustomFieldsEditor, LabelsEditor } from "../_components/pro-settings";
import { ProUpgrade } from "../_components/pro-upgrade";
import { SendingSettingsForm, type SendingValues } from "../_components/sending-settings";
import { SeriesRow, SettingsForm } from "../_components/settings-forms";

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
    <div className="grid gap-10">
      <PageHeader
        title="Invoicing settings"
        description={
          canManage
            ? "What new documents start with, how they're numbered, and the details printed on them."
            : "Only the company's owners and admins can change these."
        }
      />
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

      <section id="sending" className="grid scroll-mt-24 gap-6 border-t pt-10">
        <div>
          <h2 className="font-semibold text-lg">Sending and reminders</h2>
          <p className="mt-1 max-w-2xl text-muted-foreground text-sm">
            How documents reach your customers, and how Bookalyze chases what&apos;s owed.
          </p>
        </div>
        <SendingSettingsForm
          slug={slug}
          canManage={canManage}
          currency={ctx.profile.baseCurrency}
          pro={{ schedule: emailsPro, lateFees: lateFeesPro, emails: emailsPro }}
          initial={sendingInitial(settings)}
        />
      </section>

      <section id="payments" className="grid scroll-mt-24 gap-6 border-t pt-10">
        <div>
          <h2 className="font-semibold text-lg">Card payments</h2>
          <p className="mt-1 max-w-2xl text-muted-foreground text-sm">
            Let customers pay invoices online with Stripe. Payments land in your own Stripe account
            and are recorded against the invoice by themselves.
          </p>
        </div>
        <PaymentsSettings
          slug={slug}
          canManage={canManage}
          view={paymentsView(payments, query.stripe, query.message)}
        />
      </section>

      <section id="early-discount" className="grid scroll-mt-24 gap-6 border-t pt-10">
        <div>
          <h2 className="font-semibold text-lg">Early-payment discount</h2>
          <p className="mt-1 max-w-2xl text-muted-foreground text-sm">
            Get paid sooner: offer a small discount when an invoice is paid within a few days.
          </p>
        </div>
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

      <section id="custom-fields" className="grid scroll-mt-24 gap-6 border-t pt-10">
        <div>
          <h2 className="font-semibold text-lg">Custom fields</h2>
          <p className="mt-1 max-w-2xl text-muted-foreground text-sm">
            Extra details for each document, each line or each customer. They show in the editor,
            print on the PDF if you choose, and can be filled in from a CSV or the API.
          </p>
        </div>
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
        <div>
          <h2 className="font-semibold text-lg">Labels and language</h2>
          <p className="mt-1 max-w-2xl text-muted-foreground text-sm">
            Rename or translate what prints, for every document or one kind: “Invoice” → “Facture”,
            “Bill to” → “Client”. Each customer can have their own too, on their page.
          </p>
        </div>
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

      <section className="grid gap-4">
        <div>
          <h2 className="font-semibold text-base">Numbering</h2>
          <p className="mt-1 max-w-2xl text-muted-foreground text-sm">
            Each kind counts on its own. Use {"{YYYY}"}, {"{YY}"} or {"{MM}"} in a prefix or suffix
            for the year or month. Numbers only go forward, so none is ever used twice. Invoices
            share their numbers with marketplace order invoices.
          </p>
        </div>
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

      <p className="text-muted-foreground text-sm">
        Your logo, colour and Arabic name are on the{" "}
        <Link href={`/o/${slug}/company/brand`} className="text-primary hover:underline">
          Brand page
        </Link>
        ; templates are on{" "}
        <Link href={`/o/${slug}/invoicing/templates`} className="text-primary hover:underline">
          Templates
        </Link>
        .
      </p>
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

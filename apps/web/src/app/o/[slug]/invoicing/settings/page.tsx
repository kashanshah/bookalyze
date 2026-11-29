import {
  DEFAULT_REMINDER_DAYS,
  INVOICE_DOCUMENT_KINDS,
  INVOICING_PRO_FEATURES,
  parseLateFeeRule,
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
import { PaymentsSettings } from "../_components/payments-settings";
import { paymentsView } from "../_components/payments-view";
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

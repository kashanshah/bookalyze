import {
  BUILTIN_TEMPLATE_INFO,
  BUILTIN_TEMPLATE_NAMES,
  customFieldsFor,
  INVOICING_PRO_FEATURES,
  isBuiltinTemplateName,
  LABEL_MAX_LENGTH,
  parseCustomFieldDefs,
  parseLabelOverrides,
  printedLabelTexts,
  readCustomFieldValues,
} from "@bookalyze/core";
import { getInvoicingCustomer, getInvoicingSettings, listTemplates } from "@bookalyze/db";
import { formatDate } from "@/lib/dates";
import { inOrg } from "@/server/accounting";
import { env } from "@/server/env";
import { hasInvoicingPro, type InvoicingContext } from "@/server/invoicing";
import { ProUpgrade } from "../../../_components/pro-upgrade";
import {
  CustomerFieldsCard,
  CustomerLabelsCard,
  CustomerTemplateCard,
  PortalLinkCard,
} from "./customer-pro-settings";

/**
 * The Invoicing Pro part of a customer's page: their portal link, the template and labels their
 * documents print with, and their custom field values. A free company sees one upgrade prompt.
 */
export async function CustomerProSection({
  ctx,
  contactId,
  customerName,
}: {
  ctx: InvoicingContext;
  contactId: string;
  customerName: string;
}) {
  const slug = ctx.org.slug;
  const pro = {
    portal: hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.portal),
    templates: hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates),
    fields: hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customFields),
  };
  const heading = <h2 className="font-semibold text-base">Settings for {customerName}</h2>;
  if (!pro.portal && !pro.templates && !pro.fields) {
    return (
      <section className="grid gap-3">
        {heading}
        <ProUpgrade
          slug={slug}
          feature={INVOICING_PRO_FEATURES.portal}
          title="A portal, template and labels for each customer"
          body={`Give ${customerName} one private link with every document and their statement, print their invoices with their own template or in their language, and keep custom details like an account number.`}
        />
      </section>
    );
  }

  const { row, settings, templates } = await inOrg(ctx, async (tx) => {
    const [row, settings, templates] = await Promise.all([
      getInvoicingCustomer(tx, contactId),
      getInvoicingSettings(tx),
      listTemplates(tx),
    ]);
    return { row, settings, templates };
  });
  const defs = customFieldsFor(parseCustomFieldDefs(settings?.customFields), "customer");
  const fallback = settings?.defaultTemplates?.invoice ?? "classic";
  const defaultName = isBuiltinTemplateName(fallback)
    ? BUILTIN_TEMPLATE_INFO[fallback].label
    : (templates.find((t) => t.id === fallback)?.name ?? "Classic");
  const current = row?.templateId ?? row?.builtinTemplate ?? "";

  return (
    <section className="grid gap-3">
      {heading}
      {pro.portal ? (
        <PortalLinkCard
          slug={slug}
          contactId={contactId}
          origin={new URL(env().BETTER_AUTH_URL).origin}
          initialPath={row?.portalToken ? `/p/${row.portalToken}` : null}
          createdOn={
            row?.portalTokenCreatedAt
              ? formatDate(row.portalTokenCreatedAt.toISOString().slice(0, 10), ctx.profile.locale)
              : null
          }
          customerName={customerName}
        />
      ) : (
        <ProUpgrade slug={slug} feature={INVOICING_PRO_FEATURES.portal} compact />
      )}
      {pro.templates ? (
        <>
          <CustomerTemplateCard
            slug={slug}
            contactId={contactId}
            current={current}
            defaultName={defaultName}
            builtins={BUILTIN_TEMPLATE_NAMES.map((n) => ({
              value: n,
              label: BUILTIN_TEMPLATE_INFO[n].label,
            }))}
            saved={templates.map((t) => ({ value: t.id, label: t.name }))}
          />
          <CustomerLabelsCard
            slug={slug}
            contactId={contactId}
            texts={printedLabelTexts()}
            initial={parseLabelOverrides(row?.labels)}
            companyLabels={parseLabelOverrides(settings?.labels)}
            maxLength={LABEL_MAX_LENGTH}
          />
        </>
      ) : (
        <ProUpgrade slug={slug} feature={INVOICING_PRO_FEATURES.customTemplates} compact />
      )}
      {defs.length ? (
        pro.fields ? (
          <CustomerFieldsCard
            slug={slug}
            contactId={contactId}
            defs={defs}
            initial={readCustomFieldValues(row?.customFields)}
          />
        ) : (
          <ProUpgrade slug={slug} feature={INVOICING_PRO_FEATURES.customFields} compact />
        )
      ) : null}
    </section>
  );
}

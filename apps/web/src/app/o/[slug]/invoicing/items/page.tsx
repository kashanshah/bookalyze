import {
  invoicingAccountOptions,
  listInvoiceItems,
  listProducts,
  listTaxRates,
} from "@bookalyze/db";
import type { Metadata } from "next";
import Link from "next/link";
import { Amount } from "@/components/accounting/amount";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext } from "@/server/invoicing";
import { ArchiveItemButton, ItemDialog } from "../_components/item-dialog";

export const metadata: Metadata = { title: "Items" };

/** The catalog of things sold often, so a line fills itself in from the name. */
export default async function ItemsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ show?: string }>;
}) {
  const { slug } = await params;
  const archived = (await searchParams).show === "archived";
  const ctx = await getInvoicingContext(slug);
  const { locale, baseCurrency } = ctx.profile;
  const inventory = ctx.activeModules.includes("inventory");
  const { items, rates, accounts, products } = await inOrg(ctx, async (tx) => ({
    items: await listInvoiceItems(tx, { includeArchived: true }),
    rates: await listTaxRates(tx),
    accounts: await invoicingAccountOptions(tx),
    products: inventory ? await listProducts(tx) : null,
  }));
  const shown = items.filter((i) => i.isArchived === archived);
  const rateName = new Map(rates.map((r) => [r.id, r.name]));
  const productName = new Map((products ?? []).map((p) => [p.id, p.name]));
  const accountName = new Map(accounts.income.map((a) => [a.id, a.name]));
  const archivedCount = items.filter((i) => i.isArchived).length;
  const dialogProps = {
    slug,
    taxRates: rates.map((r) => ({ id: r.id, name: r.name })),
    incomeAccounts: accounts.income,
    products: products ? products.map((p) => ({ id: p.id, name: p.name, sku: p.sku })) : null,
    currency: baseCurrency,
  };
  const base = `/o/${slug}/invoicing/items`;

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Items"
        description="Products and services you sell often. Start typing one on an invoice line and its price, tax and account fill in."
        actions={<ItemDialog {...dialogProps} />}
      />
      {archivedCount > 0 ? (
        <nav aria-label="Which items" className="flex gap-1">
          {[
            { on: false, label: "In use", href: base },
            { on: true, label: `Archived (${archivedCount})`, href: `${base}?show=archived` },
          ].map((t) => (
            <Link
              key={t.label}
              href={t.href}
              aria-current={t.on === archived ? "page" : undefined}
              className={cn(
                "rounded-lg px-3 py-2 font-medium text-sm transition-colors",
                t.on === archived
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>
      ) : null}
      {shown.length === 0 ? (
        <div className="grid justify-items-start gap-2 rounded-2xl border border-dashed p-8 sm:p-10">
          <p className="font-medium text-lg">{archived ? "Nothing archived" : "No items yet"}</p>
          <p className="max-w-md text-muted-foreground text-sm leading-relaxed">
            {archived
              ? "Archived items stay on the documents that used them."
              : "Add the things you bill for again and again. You can also save any invoice line as an item from its menu."}
          </p>
        </div>
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {shown.map((item) => (
            <li
              key={item.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_8rem_auto] sm:px-5"
            >
              <div className="min-w-0">
                <p className="flex items-center gap-2 truncate font-medium text-sm">
                  {item.name}
                  {item.sku ? (
                    <span className="font-normal text-muted-foreground text-xs">{item.sku}</span>
                  ) : null}
                </p>
                <p className="truncate text-muted-foreground text-xs">
                  {[
                    item.kind === "product" ? "Product" : "Service",
                    item.unit ? `per ${item.unit}` : null,
                    item.productId && productName.get(item.productId)
                      ? `stocked as ${productName.get(item.productId)}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="col-span-2 row-start-2 flex flex-wrap gap-1 sm:col-span-1 sm:row-start-auto">
                {item.taxRateIds.map((id) =>
                  rateName.get(id) ? (
                    <Badge key={id} variant="secondary">
                      {rateName.get(id)}
                    </Badge>
                  ) : null,
                )}
                {item.incomeAccountId && accountName.get(item.incomeAccountId) ? (
                  <span className="text-muted-foreground text-xs">
                    {accountName.get(item.incomeAccountId)}
                  </span>
                ) : null}
              </div>
              <Amount
                value={String(item.unitPrice)}
                currency={item.currency ?? baseCurrency}
                locale={locale}
                className="text-end text-sm"
              />
              <div className="col-span-2 flex justify-end gap-1 sm:col-span-1">
                <ItemDialog
                  {...dialogProps}
                  item={{
                    id: item.id,
                    name: item.name,
                    description: item.description ?? "",
                    kind: item.kind === "product" ? "product" : "service",
                    sku: item.sku ?? "",
                    unit: item.unit ?? "",
                    unitPrice: String(item.unitPrice).includes(".")
                      ? String(item.unitPrice).replace(/\.?0+$/, "")
                      : String(item.unitPrice),
                    taxRateIds: item.taxRateIds,
                    incomeAccountId: item.incomeAccountId ?? "",
                    productId: item.productId ?? "",
                  }}
                />
                <ArchiveItemButton
                  slug={slug}
                  id={item.id}
                  name={item.name}
                  archived={item.isArchived}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

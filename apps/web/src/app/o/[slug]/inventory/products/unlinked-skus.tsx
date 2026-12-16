"use client";

import { PackagePlus, Truck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Spinner } from "@/components/ui/spinner";
import {
  createProductFromSkuAction,
  linkSkuFromOrdersAction,
  setSkuDropshipAction,
} from "./actions";
import { AmazonSkusButton } from "./amazon-skus-button";
import { BundleDialog } from "./bundle-dialog";

export type UnlinkedSkuView = {
  channelId: string;
  channelName: string;
  sku: string;
  title: string | null;
  orders: number;
  /** Units the marketplace holds that can be sold, if its SKUs were brought in. */
  fulfillable: number | null;
  /** Whose warehouse holds them: "Amazon" (FBA) or "WFS" (Walmart). */
  heldBy: string;
};

export function UnlinkedSkus({
  slug,
  amazon,
  rows,
  total,
  products,
}: {
  slug: string;
  /** The company sells on Amazon: its inventory is a source too, and can be checked. */
  amazon: boolean;
  rows: UnlinkedSkuView[];
  total: number;
  products: { id: string; name: string }[];
}) {
  return (
    <section
      aria-labelledby="unlinked-title"
      className="fade-in-0 slide-in-from-bottom-1 min-w-0 animate-in rounded-2xl border border-primary/20 bg-primary/[0.03] p-4 shadow-xs sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="unlinked-title" className="font-semibold tracking-tight">
            SKUs that aren't linked to a product yet
          </h2>
          <p className="mt-1 max-w-2xl text-muted-foreground text-sm leading-relaxed">
            {amazon
              ? "From your orders and your Amazon inventory, so variations that haven't sold yet but have stock at Amazon or on its way are here too (listings with no orders and nothing in stock aren't). "
              : "From your orders. "}
            Make a new product from one in one click, link it to one you already have, or mark it as
            dropship if a partner ships it.
          </p>
        </div>
        {amazon ? <AmazonSkusButton slug={slug} /> : null}
      </div>
      <ul className="mt-4 divide-y rounded-xl border bg-card">
        {rows.map((row) => (
          <UnlinkedRow
            key={`${row.channelId}:${row.sku}`}
            slug={slug}
            row={row}
            products={products}
          />
        ))}
      </ul>
      {total > rows.length ? (
        <p className="mt-3 text-muted-foreground text-xs">
          Showing the {rows.length} most recently ordered of {total}. The rest appear as you link
          these.
        </p>
      ) : null}
    </section>
  );
}

function UnlinkedRow({
  slug,
  row,
  products,
}: {
  slug: string;
  row: UnlinkedSkuView;
  products: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [chosen, setChosen] = useState("");
  const input = { channelId: row.channelId, sku: row.sku };

  return (
    <li
      aria-label={row.sku}
      className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-sm">{row.sku}</p>
        <p className="truncate text-muted-foreground text-xs" title={row.title ?? undefined}>
          {row.channelName}
          {row.title ? ` · ${row.title}` : ""}
        </p>
        <p className="text-muted-foreground text-xs">
          {row.orders ? `${row.orders} ${row.orders === 1 ? "order" : "orders"}` : "No orders yet"}
          {row.fulfillable !== null ? ` · ${row.fulfillable} at ${row.heldBy}` : ""}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await createProductFromSkuAction(slug, input);
              if (result.ok) {
                toast.success(`${result.name} added`, {
                  description: `${row.sku} is linked to it.`,
                });
                router.refresh();
              } else toast.error(result.message);
            })
          }
        >
          {pending ? <Spinner /> : <PackagePlus />}
          Create product
        </Button>
        {products.length ? (
          <Combobox
            value={chosen}
            onChange={(productId) => {
              setChosen(productId);
              const name = products.find((p) => p.id === productId)?.name ?? "the product";
              startTransition(async () => {
                const result = await linkSkuFromOrdersAction(slug, input, productId);
                if (result.ok) {
                  toast.success(`${row.sku} linked to ${name}`);
                  router.refresh();
                } else {
                  setChosen("");
                  toast.error(result.message);
                }
              });
            }}
            options={products.map((p) => ({ value: p.id, label: p.name }))}
            placeholder="Link to…"
            searchPlaceholder="Find a product"
            disabled={pending}
            aria-label={`Link ${row.sku} to a product`}
            wrapperClassName="min-w-0 flex-1 sm:w-48 sm:flex-none"
          />
        ) : null}
        <Button
          variant="ghost"
          disabled={pending}
          title="A partner ships it: leave it out of stock and cost of goods sold"
          onClick={() =>
            startTransition(async () => {
              const result = await setSkuDropshipAction(slug, input, true);
              if (result.ok) {
                toast.success(`${row.sku} marked as dropship`, {
                  description: "It's left out of stock and cost of goods sold.",
                  action: {
                    label: "Undo",
                    onClick: async () => {
                      const undone = await setSkuDropshipAction(slug, input, false);
                      if (undone.ok) router.refresh();
                      else toast.error(undone.message);
                    },
                  },
                });
                router.refresh();
              } else toast.error(result.message);
            })
          }
        >
          <Truck />
          Dropship
        </Button>
        {products.length >= 2 ? (
          <BundleDialog
            slug={slug}
            channelId={row.channelId}
            sku={row.sku}
            title={row.title}
            products={products}
          />
        ) : null}
      </div>
    </li>
  );
}

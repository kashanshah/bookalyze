"use client";

import { PencilLine, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-card";
import { Combobox, MultiCombobox } from "@/components/ui/combobox";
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
import { Textarea } from "@/components/ui/textarea";
import { archiveInvoiceItemAction, saveInvoiceItemAction } from "../actions";

export type ItemFormValues = {
  id?: string;
  name: string;
  description: string;
  kind: "product" | "service";
  sku: string;
  unit: string;
  unitPrice: string;
  taxRateIds: string[];
  incomeAccountId: string;
  productId: string;
  isArchived?: boolean;
};

const EMPTY: ItemFormValues = {
  name: "",
  description: "",
  kind: "service",
  sku: "",
  unit: "",
  unitPrice: "",
  taxRateIds: [],
  incomeAccountId: "",
  productId: "",
};

/** Adds an item to the catalog, or changes one. */
export function ItemDialog({
  slug,
  item,
  taxRates,
  incomeAccounts,
  products,
  currency,
}: {
  slug: string;
  item?: ItemFormValues;
  taxRates: { id: string; name: string }[];
  incomeAccounts: { id: string; name: string; code: string | null }[];
  /** Inventory products to link to; null when Inventory is off. */
  products: { id: string; name: string; sku: string | null }[] | null;
  currency: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<ItemFormValues>(item ?? EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = <K extends keyof ItemFormValues>(key: K, value: ItemFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setValues(item ?? EMPTY);
          setErrors({});
        }
      }}
    >
      <DialogTrigger asChild>
        {item ? (
          <Button variant="ghost" size="icon" aria-label={`Edit ${item.name}`}>
            <PencilLine />
          </Button>
        ) : (
          <Button>
            <Plus />
            New item
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{item ? "Edit item" : "New item"}</DialogTitle>
          <DialogDescription>
            Something you sell often. Type its name on a line and the price, tax and account fill
            in. Changing it here doesn&apos;t change documents already made.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const result = await saveInvoiceItemAction(
                slug,
                { ...values, currency: null },
                item?.id ?? null,
              );
              if (!result.ok) {
                setErrors(result.errors ?? {});
                if (!result.errors) toast.error(result.message);
                return;
              }
              toast.success(item ? `${result.name} saved` : `${result.name} added`);
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <ChoiceCards
            name="kind"
            value={values.kind}
            onChange={(v) => set("kind", v as ItemFormValues["kind"])}
            choices={[
              { value: "service", label: "A service", description: "Work, hours, a subscription" },
              { value: "product", label: "A product", description: "Goods you ship or hand over" },
            ]}
          />
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <Field label="Name" htmlFor="item-name" error={errors.name}>
              <Input
                id="item-name"
                value={values.name}
                onChange={(e) => set("name", e.target.value)}
                required
              />
            </Field>
            <Field label={`Price (${currency})`} htmlFor="item-price" error={errors.unitPrice}>
              <Input
                id="item-price"
                inputMode="decimal"
                className="tabular text-end"
                value={values.unitPrice}
                placeholder="0.00"
                onChange={(e) => set("unitPrice", e.target.value)}
                required
              />
            </Field>
          </div>
          <Field
            label="Description"
            htmlFor="item-description"
            hint="Printed under the name. Optional."
          >
            <Textarea
              id="item-description"
              rows={2}
              value={values.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Unit" htmlFor="item-unit" hint="hrs, pcs, kg…">
              <Input
                id="item-unit"
                value={values.unit}
                onChange={(e) => set("unit", e.target.value)}
              />
            </Field>
            <Field label="SKU" htmlFor="item-sku" hint="Your code for it. Optional.">
              <Input
                id="item-sku"
                value={values.sku}
                onChange={(e) => set("sku", e.target.value)}
              />
            </Field>
            <Field label="Tax" htmlFor="item-tax" error={errors.taxRateIds}>
              <MultiCombobox
                id="item-tax"
                options={taxRates.map((r) => ({ value: r.id, label: r.name }))}
                values={values.taxRateIds}
                onChange={(ids) => set("taxRateIds", ids)}
                allLabel={taxRates.length ? "No tax" : "No tax rates yet"}
                disabled={taxRates.length === 0}
              />
            </Field>
            <Field
              label="Income account"
              htmlFor="item-account"
              hint="Where its sales are counted."
            >
              <Combobox
                id="item-account"
                options={[
                  { value: "", label: "The default from Settings" },
                  ...incomeAccounts.map((a) => ({
                    value: a.id,
                    label: a.code ? `${a.code} · ${a.name}` : a.name,
                  })),
                ]}
                value={values.incomeAccountId}
                onChange={(v) => set("incomeAccountId", v)}
              />
            </Field>
            {products && values.kind === "product" ? (
              <Field
                label="Inventory product"
                htmlFor="item-product"
                hint="Links it to the product you stock."
                className="sm:col-span-2"
              >
                <Combobox
                  id="item-product"
                  options={[
                    { value: "", label: "Not linked" },
                    ...products.map((p) => ({
                      value: p.id,
                      label: p.name,
                      description: p.sku ?? undefined,
                      keywords: p.sku ?? "",
                    })),
                  ]}
                  value={values.productId}
                  onChange={(v) => set("productId", v)}
                />
              </Field>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : item ? "Save item" : "Add item"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Archives an item (old documents keep it), or brings it back. */
export function ArchiveItemButton({
  slug,
  id,
  name,
  archived,
}: {
  slug: string;
  id: string;
  name: string;
  archived: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await archiveInvoiceItemAction(slug, id, !archived);
          if (!result.ok) {
            toast.error(result.message);
            return;
          }
          toast.success(archived ? `${name} is back` : `${name} archived`);
          router.refresh();
        })
      }
    >
      {archived ? "Restore" : "Archive"}
    </Button>
  );
}

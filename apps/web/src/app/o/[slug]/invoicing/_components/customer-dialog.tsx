"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { type ContactKind, KindChoice } from "@/components/contact-kind";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addInvoiceCustomerAction } from "../actions";

export type NewCustomer = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  taxNumber: string | null;
  contactName: string | null;
};

/** Adds a customer without leaving the editor: the name is all it needs. */
export function CustomerDialog({
  slug,
  open,
  onOpenChange,
  initialName,
  onAdded,
}: {
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialName: string;
  onAdded: (customer: NewCustomer) => void;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [kind, setKind] = useState<ContactKind>("business");
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New customer</DialogTitle>
          <DialogDescription>
            Only the name is needed. The address and tax number print on the document; the email is
            where it&apos;s sent.
          </DialogDescription>
        </DialogHeader>
        <form
          key={initialName}
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const input = {
              kind,
              name: String(form.get("name") ?? ""),
              contactName: kind === "business" ? String(form.get("contactName") ?? "") : "",
              email: String(form.get("email") ?? ""),
              address: String(form.get("address") ?? ""),
              taxNumber: String(form.get("taxNumber") ?? ""),
            };
            start(async () => {
              const result = await addInvoiceCustomerAction(slug, input);
              if (!result.ok) {
                setErrors(result.errors ?? {});
                if (!result.errors) toast.error(result.message);
                return;
              }
              setErrors({});
              onAdded({
                id: result.id,
                name: result.name,
                email: input.email || null,
                phone: null,
                address: input.address || null,
                taxNumber: input.taxNumber || null,
                contactName: input.contactName.trim() || null,
              });
              toast.success(result.created ? `${result.name} added` : `${result.name} chosen`);
              onOpenChange(false);
            });
          }}
        >
          <KindChoice kind={kind} onChange={setKind} />
          <Field
            label={kind === "business" ? "Business name" : "Full name"}
            htmlFor="customer-name"
            error={errors.name}
          >
            <Input id="customer-name" name="name" defaultValue={initialName} required autoFocus />
          </Field>
          {kind === "business" ? (
            <Field
              label="Contact person"
              htmlFor="customer-person"
              error={errors.contactName}
              hint="Optional. Printed as “Attn:” under the business name."
            >
              <Input id="customer-person" name="contactName" autoComplete="off" />
            </Field>
          ) : null}
          <Field label="Email" htmlFor="customer-email" error={errors.email} hint="Optional">
            <Input id="customer-email" name="email" type="email" autoComplete="off" />
          </Field>
          <Field label="Billing address" htmlFor="customer-address" error={errors.address}>
            <Textarea id="customer-address" name="address" rows={3} />
          </Field>
          <Field
            label="Their tax number"
            htmlFor="customer-tax"
            error={errors.taxNumber}
            hint="Printed when a business customer needs it on the invoice."
          >
            <Input id="customer-tax" name="taxNumber" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Adding…" : "Add customer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

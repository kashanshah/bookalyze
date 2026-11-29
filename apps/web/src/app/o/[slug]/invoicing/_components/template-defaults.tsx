"use client";

import { INVOICE_DOCUMENT_KIND_INFO, type InvoiceDocumentKind } from "@bookalyze/core";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { setDefaultInvoiceTemplateAction } from "../actions";

/** "Use for invoices": makes a template the default for one kind (or all of the main ones). */
export function UseTemplateButton({
  slug,
  template,
  kinds,
  label,
  disabled,
}: {
  slug: string;
  template: string;
  kinds: InvoiceDocumentKind[];
  label: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending || disabled}
      onClick={() =>
        start(async () => {
          for (const kind of kinds) {
            const result = await setDefaultInvoiceTemplateAction(slug, { kind, template });
            if (!result.ok) {
              toast.error(result.message);
              return;
            }
          }
          toast.success(`${label}: done`);
          router.refresh();
        })
      }
    >
      {label}
    </Button>
  );
}

/** One row per kind: which template its documents print with unless one is chosen. */
export function TemplateDefaults({
  slug,
  kinds,
  defaults,
  options,
  canManage,
}: {
  slug: string;
  kinds: InvoiceDocumentKind[];
  defaults: Record<string, string>;
  options: { value: string; label: string; group?: string }[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <ul className="divide-y rounded-2xl border bg-card">
      {kinds.map((kind) => (
        <li
          key={kind}
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,13rem)] items-center gap-4 px-4 py-2.5 sm:px-5"
        >
          <span className="text-sm">{INVOICE_DOCUMENT_KIND_INFO[kind].plural}</span>
          <Combobox
            aria-label={`Template for ${INVOICE_DOCUMENT_KIND_INFO[kind].plural.toLowerCase()}`}
            options={options}
            value={defaults[kind] ?? "classic"}
            disabled={!canManage || pending}
            searchable={false}
            onChange={(template) =>
              start(async () => {
                const result = await setDefaultInvoiceTemplateAction(slug, { kind, template });
                if (!result.ok) {
                  toast.error(result.message);
                  return;
                }
                toast.success(`${INVOICE_DOCUMENT_KIND_INFO[kind].plural} will use it`);
                router.refresh();
              })
            }
          />
        </li>
      ))}
    </ul>
  );
}

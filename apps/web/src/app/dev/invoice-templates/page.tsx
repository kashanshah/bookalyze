import { BUILTIN_TEMPLATE_INFO, BUILTIN_TEMPLATE_NAMES } from "@bookalyze/core";
import { notFound } from "next/navigation";

export const metadata = { title: "Invoice templates" };

const VARIANTS = [
  { key: "", label: "Invoice" },
  { key: "?kind=quote", label: "Quote" },
  { key: "?kind=delivery_note", label: "Delivery note" },
  { key: "?kind=credit_note", label: "Credit note" },
  { key: "?kind=commercial_invoice", label: "Commercial invoice" },
  { key: "?status=draft&currency=JPY", label: "Draft, JPY" },
];

/** Development-only gallery of the built-in invoice templates, with sample data. */
export default function InvoiceTemplatesPage() {
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_DEV_LOG !== "true") notFound();
  return (
    <div className="mx-auto grid max-w-7xl gap-8 px-6 py-10">
      <div>
        <h1 className="font-semibold text-2xl tracking-tight">Invoice templates</h1>
        <p className="mt-1 text-muted-foreground text-sm">
          Built-in templates rendered with sample data. Add <code>format=pdf</code> to a template
          link&apos;s query to print it with the local Chrome. Development only.
        </p>
      </div>
      <div className="grid gap-10 xl:grid-cols-2">
        {BUILTIN_TEMPLATE_NAMES.map((name) => (
          <figure key={name} className="grid gap-3">
            <figcaption className="grid gap-1">
              <span className="font-medium text-sm">{BUILTIN_TEMPLATE_INFO[name].label}</span>
              <span className="text-muted-foreground text-xs">
                {BUILTIN_TEMPLATE_INFO[name].description}
              </span>
              <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                {VARIANTS.map((v) => (
                  <a
                    key={v.label}
                    href={`/dev/invoice-templates/${name}${v.key}`}
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    {v.label}
                  </a>
                ))}
              </span>
            </figcaption>
            <iframe
              title={BUILTIN_TEMPLATE_INFO[name].label}
              src={`/dev/invoice-templates/${name}`}
              sandbox=""
              className="h-[900px] w-full rounded-2xl border bg-white shadow-sm"
            />
          </figure>
        ))}
      </div>
    </div>
  );
}

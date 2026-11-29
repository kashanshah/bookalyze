"use client";

import {
  INVOICE_DOCUMENT_KIND_INFO,
  type InvoiceDocumentKind,
  type RenderTemplate,
} from "@bookalyze/core";
import { useId, useMemo } from "react";
import { Combobox } from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  renderSample,
  SAMPLE_CURRENCIES,
  SAMPLE_KINDS,
  type SampleOptions,
  type TemplatePreviewContext,
} from "./template-sample-render";

export {
  renderSample,
  SAMPLE_CURRENCIES,
  SAMPLE_KINDS,
  type SampleOptions,
  type TemplatePreviewContext,
};

export function useSampleHtml(
  template: RenderTemplate | null,
  context: TemplatePreviewContext,
  sample: SampleOptions,
): string {
  return useMemo(
    () => (template ? renderSample(template, context, sample) : ""),
    [template, context, sample],
  );
}

/** Which made-up document the preview shows: its kind, currency, and a long one for page breaks. */
export function SampleControls({
  value,
  onChange,
}: {
  value: SampleOptions;
  onChange: (next: SampleOptions) => void;
}) {
  const longId = useId();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="w-40">
        <Combobox
          aria-label="Sample document"
          searchable={false}
          options={SAMPLE_KINDS.map((k) => ({
            value: k,
            label: INVOICE_DOCUMENT_KIND_INFO[k].label,
          }))}
          value={value.kind}
          onChange={(kind) => onChange({ ...value, kind: kind as InvoiceDocumentKind })}
        />
      </div>
      <div className="w-24">
        <Combobox
          aria-label="Sample currency"
          searchable={false}
          options={SAMPLE_CURRENCIES.map((c) => ({ value: c, label: c }))}
          value={value.currency}
          onChange={(currency) => onChange({ ...value, currency })}
        />
      </div>
      <div className="flex items-center gap-2">
        <Switch
          id={longId}
          checked={value.long}
          onCheckedChange={(long) => onChange({ ...value, long })}
        />
        <Label htmlFor={longId} className="font-normal text-muted-foreground">
          Long document
        </Label>
      </div>
    </div>
  );
}

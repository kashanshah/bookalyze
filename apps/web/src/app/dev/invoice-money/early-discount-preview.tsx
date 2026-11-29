"use client";

import { useState } from "react";
import { toast } from "sonner";
import { EarlyDiscountField } from "../../o/[slug]/invoicing/_components/early-discount-field";
import type { EditorValues } from "../../o/[slug]/invoicing/_components/editor-types";

/** The editor's early-payment discount section, with local state. */
export function EarlyDiscountPreviewClient({ pro }: { pro: boolean }) {
  const [value, setValue] = useState<EditorValues["earlyDiscount"]>({
    mode: pro ? "custom" : "default",
    percent: "2",
    days: "10",
  });
  return (
    <EarlyDiscountField
      value={value}
      onChange={setValue}
      allowed={pro}
      companyDefault={pro ? { percent: "2", days: 10 } : null}
      errors={{}}
      onUpsell={() => toast("Early-payment discounts are part of Invoicing Pro.")}
    />
  );
}

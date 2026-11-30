"use client";

import { useNavigate } from "@/app/o/[slug]/accounting/reports/report-controls";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

/**
 * Counts documents made from marketplace orders (Amazon…) too. Off by default: their sales are
 * already in the books through the marketplace's settlements.
 */
export function MarketplaceToggle({ checked }: { checked: boolean }) {
  const { pending, go } = useNavigate();
  return (
    <div className="flex items-center gap-2.5 print:hidden">
      <Switch
        id="marketplace"
        checked={checked}
        disabled={pending}
        onCheckedChange={(on) => go({ marketplace: on ? "1" : null })}
      />
      <Label htmlFor="marketplace" className="font-normal text-sm">
        Include marketplace order invoices
      </Label>
    </div>
  );
}

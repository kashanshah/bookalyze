"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { saveBadgeAction } from "../actions";

/**
 * "Made with Bookalyze" on documents, their pages and emails. Always on without Invoicing Pro;
 * with it, off unless the company turns it on.
 */
export function BadgeSetting({
  slug,
  canManage,
  pro,
  initial,
}: {
  slug: string;
  canManage: boolean;
  pro: boolean;
  initial: boolean;
}) {
  const [show, setShow] = useState(pro ? initial : true);
  const [pending, start] = useTransition();
  return (
    <section className="grid gap-3 border-t pt-6">
      <div className="flex items-start gap-3">
        <Switch
          id="show-badge"
          checked={show}
          disabled={!pro || !canManage || pending}
          onCheckedChange={(on) => {
            setShow(on);
            start(async () => {
              const result = await saveBadgeAction(slug, { show: on });
              if (result.ok) {
                toast.success(on ? "“Made with Bookalyze” is on" : "“Made with Bookalyze” is off");
              } else {
                setShow(!on);
                toast.error(result.message);
              }
            });
          }}
        />
        <div className="grid gap-1">
          <Label htmlFor="show-badge" className="flex flex-wrap items-center gap-2">
            Show “Made with Bookalyze”
            {pro ? null : (
              <Link
                href={`/o/${slug}/settings/billing?upgrade=invoicing_pro`}
                title="Hiding it is part of Invoicing Pro"
              >
                <Badge variant="secondary">Invoicing Pro</Badge>
              </Link>
            )}
          </Label>
          <p className="text-muted-foreground text-sm">
            {pro
              ? "A small line at the foot of your documents, their online pages and emails. Turn it on to recommend Bookalyze to the people you bill."
              : "A small line at the foot of your documents, their online pages and emails. Invoicing Pro can turn it off."}
          </p>
        </div>
      </div>
    </section>
  );
}

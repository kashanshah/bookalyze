"use client";

import { Repeat } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { HostedSubscription } from "@/server/invoicing-subscriptions";
import { cancelSubscriptionFromLinkAction } from "../[token]/actions";

const STATUS: Record<
  HostedSubscription["status"],
  { label: string; variant: "success" | "secondary" | "primary" }
> = {
  pending: { label: "Not started yet", variant: "primary" },
  active: { label: "Active", variant: "success" },
  cancelled: { label: "Cancelled", variant: "secondary" },
  ended: { label: "Finished", variant: "secondary" },
};

/**
 * The subscription an invoice belongs to, on the customer's page: what it is, the card it's paid
 * with, the next payment, whether it can be cancelled (and, when it can, the button to do it).
 */
export function SubscriptionPanel({
  token,
  subscription: sub,
  companyName,
  preview = false,
}: {
  token: string;
  subscription: HostedSubscription;
  companyName: string;
  preview?: boolean;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const status = STATUS[sub.status];

  const cancel = () => {
    if (preview) return;
    setMessage(null);
    start(async () => {
      const result = await cancelSubscriptionFromLinkAction(token);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setConfirming(false);
      router.refresh();
    });
  };

  return (
    <section aria-labelledby="subscription-title" className="grid gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="subscription-title" className="flex items-center gap-2 font-medium text-sm">
          <Repeat className="size-4 text-muted-foreground" />
          Subscription
        </h2>
        <Badge variant={status.variant}>{status.label}</Badge>
      </div>
      {sub.status === "active" || sub.status === "pending" ? (
        <p className="text-sm">{sub.summary}</p>
      ) : null}

      {sub.status === "active" || sub.status === "pending" ? (
        <dl className="grid gap-1.5 text-sm">
          {sub.card ? (
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">Paid with</dt>
              <dd className="text-end">{sub.card}</dd>
            </div>
          ) : null}
          {sub.nextOn ? (
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">
                {sub.status === "active" ? "Next payment" : "Next invoice"}
              </dt>
              <dd className="tabular text-end">{sub.nextOn}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      <p className="text-muted-foreground text-xs leading-relaxed">
        {sub.status === "pending"
          ? `Subscribe below to pay this invoice now and the next ones automatically with the same card. ${sub.cancelText}`
          : sub.status === "active"
            ? `Each invoice is paid automatically with this card, and you get a receipt by email. ${sub.cancelText}`
            : sub.status === "cancelled"
              ? sub.cancelledBy === "customer"
                ? `You cancelled this subscription${sub.cancelledOn ? ` on ${sub.cancelledOn}` : ""}. No more payments will be taken, and no more invoices will be sent for it.`
                : `${companyName} ended this subscription${sub.cancelledOn ? ` on ${sub.cancelledOn}` : ""}. No more payments will be taken.`
              : "This subscription has finished. No more payments will be taken."}
      </p>

      {sub.canCancel ? (
        confirming ? (
          <div className="grid gap-2 rounded-lg bg-muted/60 p-3 text-sm">
            <p className="font-medium">Cancel your subscription?</p>
            <p className="text-muted-foreground text-xs leading-relaxed">
              Your card won&apos;t be charged again and no more invoices will be made for it.
              Payments already made aren&apos;t refunded, and invoices already sent still need
              paying.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" size="sm" onClick={cancel} disabled={pending}>
                {pending ? "Cancelling…" : "Yes, cancel it"}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>
                Keep it
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="justify-self-start px-0 text-muted-foreground hover:bg-transparent hover:text-foreground"
            onClick={() => setConfirming(true)}
          >
            Cancel subscription
          </Button>
        )
      ) : null}
      {message ? (
        <p role="alert" className="text-destructive text-sm">
          {message}
        </p>
      ) : null}
    </section>
  );
}

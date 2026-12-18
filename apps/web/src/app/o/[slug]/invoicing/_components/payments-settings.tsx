"use client";

import { formatDocumentDate } from "@bookalyze/core";
import { ArrowUpRight, CreditCard, Landmark, Lock, RefreshCw, Repeat } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  disconnectStripeAction,
  matchStripePayoutsAction,
  refreshStripeAccountAction,
  unmatchStripePayoutAction,
} from "../settings/payment-actions";
import type { PaymentsView } from "./payments-view";

export type { PaymentsView };

const STATUS: Record<
  NonNullable<PaymentsView["account"]>["status"],
  { label: string; variant: "success" | "warning" | "secondary" }
> = {
  active: { label: "Taking payments", variant: "success" },
  restricted: { label: "Needs attention", variant: "warning" },
  pending: { label: "Finishing setup", variant: "secondary" },
};

/**
 * Settings → Payments: connect the company's own Stripe account so customers can pay invoices by
 * card (Pay now), see whether it can take payments and be paid out, and match Stripe's payouts
 * to bank deposits. Without Stripe Connect on the server it says it's coming, and nothing else.
 */
export function PaymentsSettings({
  slug,
  canManage,
  view,
}: {
  slug: string;
  canManage: boolean;
  view: PaymentsView;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);

  const run = (key: string, fn: () => Promise<{ ok: boolean; message?: string }>, done: string) =>
    start(async () => {
      setBusy(key);
      const result = await fn();
      setBusy(null);
      if (!result.ok) {
        toast.error(result.message ?? "That didn't work. Try again.");
        return;
      }
      toast.success(done);
      router.refresh();
    });

  const feeLine =
    view.feePercent === "0"
      ? "Stripe's usual card fees apply. Bookalyze adds nothing with Invoicing Pro."
      : `Stripe's usual card fees apply, plus a ${view.feePercent}% Bookalyze fee on free invoicing (none with Invoicing Pro).`;

  if (!view.available) {
    return (
      <div className="flex gap-4 rounded-2xl border border-dashed bg-card p-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
          <CreditCard className="size-5" />
        </span>
        <div className="grid gap-1">
          <p className="font-medium">Card payments are coming soon</p>
          <p className="max-w-xl text-muted-foreground text-sm">
            Soon you&apos;ll connect your own Stripe account and customers will pay invoices by card
            from the link you send. Until then, customers pay with the payment details on your
            invoices.
          </p>
        </div>
      </div>
    );
  }

  const account = view.account;
  return (
    <div className="grid gap-4">
      {view.returned ? (
        <Alert variant={view.returned.result === "connected" ? "success" : "default"}>
          {view.returned.result === "connected"
            ? "Stripe is connected."
            : view.returned.result === "declined"
              ? "Stripe wasn't connected. Connect it whenever you're ready."
              : (view.returned.message ?? "Stripe couldn't be connected. Try again.")}
        </Alert>
      ) : null}

      {!account ? (
        <div className="fade-in-0 grid animate-in gap-4 rounded-2xl border bg-card p-5 sm:flex sm:items-start sm:justify-between">
          <div className="flex gap-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <CreditCard className="size-5" />
            </span>
            <div className="grid gap-1">
              <p className="font-medium">Let customers pay by card</p>
              <p className="max-w-xl text-muted-foreground text-sm">
                Open invoices get a Pay now button on the page customers open from your emails.
                Money goes straight to your own Stripe account, and each payment is recorded in your
                books by itself. {feeLine}
              </p>
              <p className="text-muted-foreground text-xs">
                Use the Stripe account you have, or make one in a few minutes.
              </p>
            </div>
          </div>
          {canManage ? (
            <Button asChild className="shrink-0 max-sm:w-full">
              <a href={`/api/stripe/connect/start?company=${encodeURIComponent(slug)}`}>
                Connect Stripe
                <ArrowUpRight />
              </a>
            </Button>
          ) : (
            <p className="text-muted-foreground text-sm">An owner or admin can connect Stripe.</p>
          )}
        </div>
      ) : (
        <div className="fade-in-0 grid animate-in gap-4 rounded-2xl border bg-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 gap-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                <CreditCard className="size-5" />
              </span>
              <div className="grid min-w-0 gap-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-medium">{account.name ?? "Your Stripe account"}</p>
                  <Badge variant={STATUS[account.status].variant}>
                    {STATUS[account.status].label}
                  </Badge>
                  {account.livemode ? null : <Badge variant="outline">Test mode</Badge>}
                </div>
                <p className="break-words text-muted-foreground text-sm">
                  {[account.email, account.country, account.currency].filter(Boolean).join(" · ") ||
                    "Stripe"}
                  {account.connectedOn
                    ? ` · connected ${formatDocumentDate(account.connectedOn)}`
                    : ""}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() =>
                run(
                  "refresh",
                  () => refreshStripeAccountAction(slug),
                  "Status updated from Stripe.",
                )
              }
            >
              <RefreshCw className={cn(busy === "refresh" && "animate-spin")} />
              Refresh
            </Button>
          </div>

          <dl className="grid gap-2 border-y py-4 text-sm sm:grid-cols-2">
            <Fact label="Card payments" on={account.chargesEnabled} />
            <Fact label="Payouts to your bank" on={account.payoutsEnabled} />
          </dl>

          {account.requirements.length ? (
            <div className="grid gap-2 rounded-xl bg-warning/10 p-3 text-sm">
              <p className="font-medium">Stripe still needs:</p>
              <ul className="grid list-disc gap-0.5 ps-5 text-muted-foreground">
                {account.requirements.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <a
                href="https://dashboard.stripe.com/account/onboarding"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 justify-self-start font-medium text-primary hover:underline"
              >
                Finish in Stripe
                <ArrowUpRight className="size-3.5" />
              </a>
            </div>
          ) : null}

          {account.status === "active" ? (
            <Link
              href={`/o/${slug}/invoicing/recurring`}
              className="flex items-start gap-3 rounded-xl border p-3 text-sm transition-colors hover:bg-muted/50"
            >
              <Repeat className="mt-0.5 size-4 shrink-0 text-primary" />
              <span className="grid gap-0.5">
                <span className="font-medium">Now you can bill subscriptions</span>
                <span className="text-muted-foreground text-xs">
                  Make a recurring invoice a subscription: your customer subscribes once by card,
                  and every invoice after that is paid automatically. Invoicing → Recurring.
                </span>
              </span>
            </Link>
          ) : null}

          {!view.webhookReady ? (
            <p className="text-muted-foreground text-xs">
              Payments aren&apos;t coming back from Stripe yet on this server, so they won&apos;t be
              recorded by themselves. Bookalyze support is on it.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-1.5 text-muted-foreground text-xs">
              <Lock className="size-3" />
              {feeLine}
            </p>
            {canManage ? <DisconnectButton slug={slug} /> : null}
          </div>
        </div>
      )}

      {account || view.payouts.length ? (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="font-medium text-sm">Payouts to your bank</h3>
              <p className="mt-0.5 max-w-xl text-muted-foreground text-xs">
                Each payout is matched to its bank deposit by itself when exactly one deposit fits.
                If one isn&apos;t, categorize the deposit as Stripe clearing in Banking.
              </p>
            </div>
            {canManage && view.payouts.some((p) => p.status === "paid" && !p.matched) ? (
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() =>
                  run(
                    "match",
                    async () => {
                      const r = await matchStripePayoutsAction(slug);
                      if (r.ok && r.matched === 0) {
                        return {
                          ok: false,
                          message: "No deposit fits yet. Try after your bank syncs.",
                        };
                      }
                      return r;
                    },
                    "Payouts matched to their deposits.",
                  )
                }
              >
                <Landmark />
                Match deposits
              </Button>
            ) : null}
          </div>
          {view.payouts.length ? (
            <ul className="divide-y rounded-2xl border bg-card">
              {view.payouts.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm"
                >
                  <div className="grid">
                    <span className="tabular font-medium">{p.amount}</span>
                    <span className="text-muted-foreground text-xs">
                      Arrives {formatDocumentDate(p.arrivalDate)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {p.status !== "paid" ? (
                      <Badge variant="destructive">
                        {p.status === "failed" ? "Failed" : "Cancelled"}
                      </Badge>
                    ) : p.matched ? (
                      <>
                        <Badge variant="success">Matched · {p.matched.entryLabel}</Badge>
                        {canManage ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={pending}
                            onClick={() =>
                              run(
                                `unmatch-${p.id}`,
                                () => unmatchStripePayoutAction(slug, p.id),
                                "Match undone. The deposit is back as it was.",
                              )
                            }
                          >
                            Undo
                          </Button>
                        ) : null}
                      </>
                    ) : (
                      <Badge variant="secondary">Waiting for the deposit</Badge>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-2xl border border-dashed px-4 py-6 text-center text-muted-foreground text-sm">
              No payouts yet. They show here when Stripe sends money to your bank.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function Fact({ label, on }: { label: string; on: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 sm:justify-start">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("font-medium", on ? "text-success" : "text-muted-foreground")}>
        {on ? "On" : "Not yet"}
      </dd>
    </div>
  );
}

function DisconnectButton({ slug }: { slug: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive">
          Disconnect
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Disconnect Stripe?</DialogTitle>
          <DialogDescription>
            Pay now buttons disappear from your invoices. Payments already taken stay in your books
            and in Stripe. You can connect again any time.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Keep connected</Button>
          </DialogClose>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const result = await disconnectStripeAction(slug);
                if (!result.ok) {
                  toast.error(result.message);
                  return;
                }
                setOpen(false);
                toast.success("Stripe is disconnected.");
                router.refresh();
              })
            }
          >
            Disconnect
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

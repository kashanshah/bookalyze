"use client";

import { CreditCard, Lock, Repeat } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState, useTransition } from "react";
import { EmbeddedCheckout } from "@/components/stripe/embedded-checkout";
import { Button } from "@/components/ui/button";
import { startPaymentFromLinkAction } from "../[token]/actions";
import { PayNowForm } from "./pay-now-form";

type Form = {
  clientSecret: string;
  publishableKey: string;
  account: string;
  ui: "elements" | "page";
};

/**
 * Pay now on the document's page: the button opens our payment form right here (Apple Pay,
 * Google Pay and card, pay-now-form.tsx; Stripe's full embedded page if Stripe refused that), on the
 * company's own Stripe account. Paying sends the customer back to this page (`?paid=1`).
 * `open` shows the form straight away (the Pay now link from an email or the PDF).
 */
export function PayNow({
  token,
  amount,
  open = false,
  preview = false,
  subscribe = null,
}: {
  token: string;
  amount: string;
  open?: boolean;
  preview?: boolean;
  /**
   * The invoice belongs to a subscription: paying it keeps the card for the next invoices, so
   * the customer ticks the terms (`consentText`) first. `first` until they've subscribed.
   */
  subscribe?: { consentText: string; first: boolean } | null;
}) {
  const [form, setForm] = useState<Form | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const self = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  // The form follows the page's light or dark look, live.
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";

  const begin = () => {
    if (preview) return;
    if (subscribe && !agreed) {
      setMessage("Tick the box to agree to the subscription first.");
      return;
    }
    setMessage(null);
    start(async () => {
      const result = await startPaymentFromLinkAction(token, { agreed: Boolean(subscribe) });
      if (!result.ok) {
        setMessage(result.message);
      } else if ("embedded" in result) {
        setForm(result.embedded);
      } else {
        window.location.assign(result.url);
      }
    });
  };

  // Opened from the Pay now link: start once, then drop `?pay=open` so a reload doesn't repeat it.
  const opened = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, on arrival.
  useEffect(() => {
    if (!open || opened.current) return;
    opened.current = true;
    const url = new URL(window.location.href);
    url.searchParams.delete("pay");
    window.history.replaceState(null, "", url);
    // A subscription waits for the customer to read and tick the terms.
    if (subscribe) self.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    else begin();
  }, [open]);

  useEffect(() => {
    if (form) box.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [form]);

  if (form) {
    return (
      <div ref={box} className="grid scroll-mt-4 gap-2">
        <h2 className="font-medium text-sm">
          {subscribe?.first ? `Subscribe: pay ${amount} today` : `Pay ${amount}`}
        </h2>
        {form.ui === "elements" ? (
          <PayNowForm
            publishableKey={form.publishableKey}
            clientSecret={form.clientSecret}
            account={form.account}
            amount={amount}
            theme={theme}
          />
        ) : (
          <div className="overflow-hidden rounded-xl bg-white">
            <EmbeddedCheckout
              publishableKey={form.publishableKey}
              clientSecret={form.clientSecret}
              stripeAccount={form.account}
              ui="page"
              theme={theme}
              failedHint="reload the page"
            />
          </div>
        )}
        <p className="flex items-center justify-center gap-1.5 text-muted-foreground text-xs">
          <Lock className="size-3" />
          Payments are processed securely by Stripe
        </p>
      </div>
    );
  }

  return (
    <div ref={self} className="grid min-w-0 scroll-mt-4 gap-2">
      {subscribe ? (
        <label className="flex cursor-pointer gap-3 rounded-xl border p-3 text-sm leading-relaxed has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/30">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => {
              setAgreed(e.target.checked);
              if (e.target.checked) setMessage(null);
            }}
            className="mt-1 size-4 shrink-0 accent-primary"
          />
          <span className="min-w-0">{subscribe.consentText}</span>
        </label>
      ) : null}
      <Button
        size="lg"
        // Long labels ("Subscribe and pay CA$12,140.43") wrap instead of widening the card.
        className="h-auto min-h-10 w-full whitespace-normal text-balance py-2"
        onClick={begin}
        disabled={pending || (Boolean(subscribe) && !agreed && !preview)}
      >
        {subscribe ? <Repeat /> : <CreditCard />}
        {pending
          ? "Opening the card form…"
          : subscribe?.first
            ? `Subscribe and pay ${amount}`
            : subscribe
              ? `Pay ${amount} and keep this card`
              : `Pay ${amount}`}
      </Button>
      {message ? (
        <p role="alert" className="text-center text-destructive text-sm">
          {message}
        </p>
      ) : (
        <p className="flex items-center justify-center gap-1.5 text-muted-foreground text-xs">
          <Lock className="size-3" />
          Secure card payment with Stripe
        </p>
      )}
    </div>
  );
}

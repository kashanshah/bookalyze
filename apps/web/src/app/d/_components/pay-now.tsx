"use client";

import { CreditCard, Lock } from "lucide-react";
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
}: {
  token: string;
  amount: string;
  open?: boolean;
  preview?: boolean;
}) {
  const [form, setForm] = useState<Form | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  // The form follows the page's light or dark look, live.
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";

  const begin = () => {
    if (preview) return;
    setMessage(null);
    start(async () => {
      const result = await startPaymentFromLinkAction(token);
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
    begin();
  }, [open]);

  useEffect(() => {
    if (form) box.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [form]);

  if (form) {
    return (
      <div ref={box} className="grid scroll-mt-4 gap-2">
        <h2 className="font-medium text-sm">Pay {amount}</h2>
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
    <div className="grid gap-2">
      <Button size="lg" className="w-full" onClick={begin} disabled={pending}>
        <CreditCard />
        {pending ? "Opening the card form…" : `Pay ${amount}`}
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

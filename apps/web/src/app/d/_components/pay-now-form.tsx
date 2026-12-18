"use client";

import { CircleAlert, Lock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  type Appearance,
  type CheckoutTheme,
  FONTS,
  FORM_APPEARANCE,
  loadStripe,
  STRIPE_JS,
} from "@/components/stripe/embedded-checkout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";

/** What we use of Stripe.js "endive" for a `ui_mode: "elements"` Checkout Session. */
type ConfirmResult = { type: "success" } | { type: "error"; error: { message: string } };
type Session = { email?: string | null; total?: { total?: { amount?: string } } };
type Actions = {
  confirm(): Promise<ConfirmResult>;
  updateEmail(email: string): Promise<ConfirmResult>;
  getSession(): Session;
};
type Mounted = {
  mount(element: HTMLElement): void;
  destroy(): void;
  on(event: string, handler: (event: never) => void): void;
};
type ElementsSdk = {
  createPaymentElement(options?: Record<string, unknown>): Mounted;
  createExpressCheckoutElement(options?: Record<string, unknown>): Mounted;
  createCurrencySelectorElement?(): Mounted;
  loadActions(): Promise<
    { type: "success"; actions: Actions } | { type: "error"; error: { message: string } }
  >;
  changeAppearance?(appearance: Appearance): void;
  on(event: "change", handler: (session: Session) => void): void;
};
type ElementsStripe = (
  publishableKey: string,
  options: { stripeAccount: string },
) => {
  initCheckoutElementsSdk(options: {
    clientSecret: string;
    elementsOptions: { appearance: Appearance; fonts: { cssSrc: string }[] };
    adaptivePricing: { allowed: boolean };
  }): ElementsSdk | Promise<ElementsSdk>;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Our own card form on the document's page, for a Pay now session made with
 * `ui_mode: "elements"` on the company's Stripe account: Apple Pay and Google Pay buttons (where
 * the device has them), the currency choice (Stripe's Adaptive Pricing, when offered), Stripe's
 * card fields in the page's colours, and our Pay button. Stripe keeps the card number in its own
 * small frames (that's what keeps card data off our servers). Paying sends the browser to the
 * session's return URL (`?paid=1`); the webhook records the payment as before.
 */
export function PayNowForm({
  publishableKey,
  clientSecret,
  account,
  amount,
  theme,
}: {
  publishableKey: string;
  clientSecret: string;
  account: string;
  /** What's owed, formatted: the button's label until Stripe gives the session's total. */
  amount: string;
  theme: CheckoutTheme;
}) {
  const walletsRef = useRef<HTMLDivElement>(null);
  const currencyRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const sdk = useRef<ElementsSdk | null>(null);
  const actions = useRef<Actions | null>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;

  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [wallets, setWallets] = useState(false);
  const [total, setTotal] = useState(amount);
  const [askEmail, setAskEmail] = useState(false);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    let gone = false;
    const mounted: Mounted[] = [];
    (async () => {
      try {
        const Stripe = (await loadStripe(STRIPE_JS.form)) as unknown as ElementsStripe;
        if (gone) return;
        const checkout = await Promise.resolve(
          Stripe(publishableKey, { stripeAccount: account }).initCheckoutElementsSdk({
            clientSecret,
            elementsOptions: { appearance: FORM_APPEARANCE[themeRef.current], fonts: FONTS },
            adaptivePricing: { allowed: true },
          }),
        );
        if (gone) return;
        sdk.current = checkout;
        checkout.on("change", (session) => {
          const amount = session.total?.total?.amount;
          if (amount) setTotal(amount);
        });

        const loaded = await checkout.loadActions();
        if (gone) return;
        if (loaded.type === "error") throw new Error(loaded.error.message);
        actions.current = loaded.actions;
        const session = loaded.actions.getSession();
        if (session.total?.total?.amount) setTotal(session.total.total.amount);
        setAskEmail(!session.email);

        // Paying in their own currency, when Stripe offers it (shows nothing otherwise).
        if (checkout.createCurrencySelectorElement && currencyRef.current) {
          const currency = checkout.createCurrencySelectorElement();
          currency.mount(currencyRef.current);
          mounted.push(currency);
        }

        if (walletsRef.current) {
          const express = checkout.createExpressCheckoutElement({
            buttonHeight: 48,
            paymentMethods: { applePay: "auto", googlePay: "auto", link: "never" },
            layout: { maxColumns: 2, maxRows: 1, overflow: "never" },
          });
          express.on("ready", ((event: { availablePaymentMethods?: object | null }) => {
            if (!gone) setWallets(Boolean(event.availablePaymentMethods));
          }) as (event: never) => void);
          express.on("confirm", (async () => {
            setError(null);
            // The wallet button is the one confirming: Stripe takes its card from the sheet.
            const result = await actions.current?.confirm();
            if (result?.type === "error" && !gone) setError(result.error.message);
          }) as (event: never) => void);
          express.mount(walletsRef.current);
          mounted.push(express);
        }

        if (cardRef.current) {
          const card = checkout.createPaymentElement({ layout: "tabs" });
          card.on("ready", (() => {
            if (!gone) setState("ready");
          }) as (event: never) => void);
          card.on("loaderror", (() => {
            if (!gone) setState("failed");
          }) as (event: never) => void);
          card.mount(cardRef.current);
          mounted.push(card);
        }
      } catch {
        if (!gone) setState("failed");
      }
    })();
    return () => {
      gone = true;
      sdk.current = null;
      actions.current = null;
      for (const element of mounted) element.destroy();
    };
  }, [publishableKey, clientSecret, account]);

  // The fields follow a switch between light and dark.
  useEffect(() => {
    sdk.current?.changeAppearance?.(FORM_APPEARANCE[theme]);
  }, [theme]);

  const pay = async () => {
    if (!actions.current || paying) return;
    setError(null);
    if (askEmail && !EMAIL.test(email.trim())) {
      setEmailError("Enter the email for your receipt.");
      return;
    }
    setEmailError(null);
    setPaying(true);
    if (askEmail) {
      const saved = await actions.current.updateEmail(email.trim());
      if (saved.type === "error") {
        setEmailError(saved.error.message);
        setPaying(false);
        return;
      }
    }
    const result = await actions.current.confirm();
    // On success Stripe moves the browser to the return page; only errors come back here.
    if (result.type === "error") {
      setError(result.error.message);
      setPaying(false);
    }
  };

  if (state === "failed") {
    return (
      <p
        role="alert"
        className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-destructive text-sm"
      >
        <CircleAlert className="mt-0.5 size-4 shrink-0" />
        The card form didn't load. Check your connection, or turn off a blocker for this page, then
        reload the page.
      </p>
    );
  }

  return (
    <div className="grid gap-4">
      {state === "loading" ? (
        <div className="flex items-center justify-center gap-2 py-6 text-muted-foreground text-sm">
          <Spinner />
          Loading the payment form…
        </div>
      ) : null}
      <div
        className={
          state === "loading"
            ? "pointer-events-none invisible absolute"
            : "fade-in-0 grid animate-in gap-4 duration-300"
        }
      >
        <div ref={currencyRef} />
        <div ref={walletsRef} className={wallets ? undefined : "hidden"} />
        {wallets ? (
          <div className="flex items-center gap-3 text-muted-foreground text-xs">
            <span className="h-px flex-1 bg-border" />
            or pay by card
            <span className="h-px flex-1 bg-border" />
          </div>
        ) : null}
        {askEmail ? (
          <div className="grid gap-1.5">
            <Label htmlFor="pay-email">Email for your receipt</Label>
            <Input
              id="pay-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={emailError ? true : undefined}
            />
            {emailError ? <p className="text-destructive text-sm">{emailError}</p> : null}
          </div>
        ) : null}
        <div ref={cardRef} />
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
        <Button size="lg" className="w-full" onClick={pay} disabled={paying || state !== "ready"}>
          {paying ? <Spinner /> : <Lock />}
          {paying ? "Paying…" : `Pay ${total}`}
        </Button>
      </div>
    </div>
  );
}

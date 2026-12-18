"use client";

import { CircleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";

export type CheckoutTheme = "light" | "dark";

export type Appearance = {
  theme: "stripe" | "night";
  variables: Record<string, string>;
};

type ConfirmResult = { type: "success" } | { type: "error"; error: { message: string } };
type CheckoutSessionState = { total: { total: { amount: string } } };
type FormActions = {
  confirm(options: { formConfirmEvent: unknown }): Promise<ConfirmResult>;
  getSession(): CheckoutSessionState;
};
type CheckoutForm = {
  mount(element: HTMLElement): void;
  destroy(): void;
  on(event: "ready", handler: () => void): void;
  on(event: "loaderror", handler: () => void): void;
  on(event: "confirm", handler: (event: unknown) => void): void;
};
type CheckoutFormSdk = {
  createForm(options: { layout: "expanded" }): CheckoutForm;
  loadActions(): Promise<
    { type: "success"; actions: FormActions } | { type: "error"; error: { message: string } }
  >;
  changeAppearance(appearance: Appearance): void;
  on(event: "change", handler: (session: CheckoutSessionState) => void): void;
};
type EmbeddedPage = { mount(element: HTMLElement): void; destroy(): void };
type StripeFactory = (
  publishableKey: string,
  options?: { stripeAccount?: string },
) => {
  initCheckoutFormSdk(options: {
    clientSecret: string;
    appearance: Appearance;
    fonts: { cssSrc: string }[];
  }): CheckoutFormSdk;
  initEmbeddedCheckout(options: {
    fetchClientSecret: () => Promise<string>;
  }): Promise<EmbeddedPage>;
};

declare global {
  interface Window {
    Stripe?: StripeFactory;
  }
}

/** Stripe.js matching the API version each kind of session is created with (server/stripe.ts). */
export const STRIPE_JS = {
  form: "https://js.stripe.com/endive/stripe.js",
  page: "https://js.stripe.com/basil/stripe.js",
} as const;

/**
 * The embedded form in the app's colours: hex copies of globals.css (`--card`, `--foreground`,
 * `--primary`…; Stripe takes no oklch or CSS variables) and Geist, which Stripe loads itself.
 */
export const FORM_APPEARANCE: Record<CheckoutTheme, Appearance> = {
  light: {
    theme: "stripe",
    variables: {
      colorPrimary: "#4c55ca",
      colorBackground: "#ffffff",
      colorText: "#14151f",
      colorTextSecondary: "#696b78",
      colorTextPlaceholder: "#696b78",
      colorDanger: "#db2b33",
      fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif",
      borderRadius: "10px",
    },
  },
  dark: {
    theme: "night",
    variables: {
      colorPrimary: "#7e8ef4",
      colorBackground: "#16171e",
      colorText: "#f1f1f5",
      colorTextSecondary: "#9c9ea8",
      colorTextPlaceholder: "#9c9ea8",
      colorDanger: "#f05653",
      fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif",
      borderRadius: "10px",
    },
  },
};

export const FONTS = [
  { cssSrc: "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600" },
];

const stripeJs = new Map<string, Promise<StripeFactory>>();

/**
 * Stripe.js must come from js.stripe.com (PCI), so it's loaded here, once per version, not
 * bundled. Each version's `Stripe` is kept as it loads, in case the other one loads later.
 */
export function loadStripe(src: string): Promise<StripeFactory> {
  let loading = stripeJs.get(src);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () =>
      window.Stripe ? resolve(window.Stripe) : reject(new Error("Stripe.js didn't start"));
    script.onerror = () => {
      stripeJs.delete(src);
      script.remove();
      reject(new Error("Stripe.js didn't load"));
    };
    document.head.append(script);
  });
  stripeJs.set(src, loading);
  return loading;
}

// Stripe allows one embedded form on a page at a time: each waits for the one before to go.
let queue: Promise<unknown> = Promise.resolve();

/**
 * Stripe's card form, on our page, for a Checkout Session's client secret: the embedded form in
 * the app's theme (it follows a theme switch), or Stripe's full embedded page when the session was
 * made as one. Paying sends the browser to the session's return URL either way.
 */
export function EmbeddedCheckout({
  publishableKey,
  clientSecret,
  ui,
  theme,
  onDueToday,
  stripeAccount,
  failedHint = "choose the plan again",
}: {
  publishableKey: string;
  clientSecret: string;
  /** A connected account's id, for a session made on it (Pay now on a document). */
  stripeAccount?: string;
  /** What to do after a load failure, finishing "…if something blocks it, then …". */
  failedHint?: string;
  ui: "form" | "page";
  theme: CheckoutTheme;
  /** What Stripe will take today, e.g. "$0.00" during a trial (the embedded form only). */
  onDueToday?: (amount: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [error, setError] = useState<string | null>(null);
  const sdk = useRef<CheckoutFormSdk | null>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const dueRef = useRef(onDueToday);
  dueRef.current = onDueToday;

  useEffect(() => {
    let gone = false;
    let cleanup: (() => void) | null = null;
    setState("loading");
    setError(null);
    queue = queue.then(async () => {
      try {
        const Stripe = await loadStripe(STRIPE_JS[ui]);
        if (gone || !ref.current) return;
        const stripe = Stripe(publishableKey, stripeAccount ? { stripeAccount } : undefined);
        if (ui === "page") {
          const page = await stripe.initEmbeddedCheckout({
            fetchClientSecret: async () => clientSecret,
          });
          if (gone || !ref.current) {
            page.destroy();
            return;
          }
          cleanup = () => page.destroy();
          page.mount(ref.current);
          setState("ready");
          return;
        }
        const checkout = stripe.initCheckoutFormSdk({
          clientSecret,
          appearance: FORM_APPEARANCE[themeRef.current],
          fonts: FONTS,
        });
        const form = checkout.createForm({ layout: "expanded" });
        cleanup = () => {
          sdk.current = null;
          form.destroy();
        };
        form.on("ready", () => {
          if (!gone) setState("ready");
        });
        form.on("loaderror", () => {
          if (!gone) setState("failed");
        });
        form.mount(ref.current);
        sdk.current = checkout;
        const loaded = await checkout.loadActions();
        if (gone) return;
        if (loaded.type === "error") {
          setState("failed");
          return;
        }
        const { actions } = loaded;
        dueRef.current?.(actions.getSession().total.total.amount);
        checkout.on("change", (session) => dueRef.current?.(session.total.total.amount));
        // Stripe shows card problems (a decline, a wrong number) in the form itself; this is for
        // anything that stops it trying. Success goes on to the return URL.
        form.on("confirm", async (event) => {
          setError(null);
          try {
            await actions.confirm({ formConfirmEvent: event });
          } catch {
            setError("Stripe couldn't take the payment. Try again, or contact support.");
          }
        });
      } catch {
        if (!gone) setState("failed");
      }
    });
    return () => {
      gone = true;
      cleanup?.();
    };
  }, [publishableKey, clientSecret, ui, stripeAccount]);

  useEffect(() => {
    sdk.current?.changeAppearance(FORM_APPEARANCE[theme]);
  }, [theme]);

  return (
    <div className="grid gap-3">
      {state === "loading" ? (
        <p className="flex items-center gap-2.5 text-muted-foreground text-sm">
          <Spinner />
          Opening the secure card form…
        </p>
      ) : null}
      {state === "failed" || error ? (
        <p
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
          {error ??
            `The card form didn't load. Check your connection, or allow js.stripe.com if something blocks it, then ${failedHint}.`}
        </p>
      ) : null}
      <div
        ref={ref}
        className={
          ui === "form"
            ? "fade-in-0 mx-auto w-full max-w-lg animate-in duration-300"
            : "fade-in-0 min-h-0 animate-in overflow-hidden rounded-xl duration-300"
        }
      />
    </div>
  );
}

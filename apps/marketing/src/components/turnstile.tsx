"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

/**
 * Cloudflare Turnstile's check inside a form. It stays out of sight unless Cloudflare wants the
 * visitor to tick a box, and adds a hidden `cf-turnstile-response` field for the server to check
 * (`lib/turnstile.ts`). Renders nothing when NEXT_PUBLIC_TURNSTILE_SITE_KEY isn't set.
 */

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action?: string;
      theme?: "auto" | "light" | "dark";
      size?: "normal" | "flexible" | "compact";
      appearance?: "always" | "execute" | "interaction-only";
      "before-interactive-callback"?: () => void;
    },
  ) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export function Turnstile({
  action,
  resetOn,
  className,
}: {
  /** A name for this form in Cloudflare's analytics (letters, digits, `_` and `-`). */
  action: string;
  /** A token works once: when this value changes (a failed send), the widget makes a new one. */
  resetOn?: unknown;
  /** Applied only while the widget is showing (Cloudflare wants a click), e.g. spacing. */
  className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [showing, setShowing] = useState(false);
  const [loaded, setLoaded] = useState(() => typeof window !== "undefined" && !!window.turnstile);

  useEffect(() => {
    if (!SITE_KEY || !loaded || !container.current || !window.turnstile) return;
    const api = window.turnstile;
    const id = api.render(container.current, {
      sitekey: SITE_KEY,
      action,
      theme: "auto",
      size: "flexible",
      appearance: "interaction-only",
      "before-interactive-callback": () => setShowing(true),
    });
    widget.current = id;
    return () => {
      widget.current = null;
      api.remove(id);
    };
  }, [loaded, action]);

  const first = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: resetOn is the signal to run again.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
  }, [resetOn]);

  if (!SITE_KEY) return null;
  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={() => setLoaded(true)}
      />
      <div ref={container} className={showing ? className : undefined} />
    </>
  );
}

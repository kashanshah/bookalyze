"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

/**
 * Cloudflare Turnstile's "are you a person?" check for the sign-up form. It stays out of sight
 * unless Cloudflare wants a click, and hands over a one-time token that the server checks
 * (Better Auth's captcha plugin, `server/auth.ts`).
 */

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action?: string;
      theme?: "auto" | "light" | "dark";
      size?: "normal" | "flexible" | "compact";
      appearance?: "always" | "execute" | "interaction-only";
      callback?: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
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
  siteKey,
  action,
  onToken,
  resetOn,
}: {
  siteKey: string;
  /** A name for this form in Cloudflare's analytics (letters, digits, `_` and `-`). */
  action: string;
  /** The current token, or null while there isn't one (not ready yet, expired, or it failed). */
  onToken: (token: string | null) => void;
  /** A token works once: when this value changes (a failed attempt), the widget makes a new one. */
  resetOn?: unknown;
}) {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const handler = useRef(onToken);
  handler.current = onToken;
  const [showing, setShowing] = useState(false);
  const [loaded, setLoaded] = useState(() => typeof window !== "undefined" && !!window.turnstile);

  useEffect(() => {
    if (!loaded || !container.current || !window.turnstile) return;
    const api = window.turnstile;
    const id = api.render(container.current, {
      sitekey: siteKey,
      action,
      theme: "auto",
      size: "flexible",
      appearance: "interaction-only",
      callback: (token) => handler.current(token),
      "expired-callback": () => handler.current(null),
      "error-callback": () => handler.current(null),
      "before-interactive-callback": () => setShowing(true),
    });
    widget.current = id;
    return () => {
      widget.current = null;
      handler.current(null);
      api.remove(id);
    };
  }, [loaded, siteKey, action]);

  const first = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: resetOn is the signal to run again.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    handler.current(null);
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
  }, [resetOn]);

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={() => setLoaded(true)}
      />
      {/* Nothing to see until Cloudflare wants a click: until then, take back the form's gap. */}
      <div ref={container} className={showing ? undefined : "-mt-4 h-0 overflow-hidden"} />
    </>
  );
}

/**
 * Google Analytics 4 on the public site, next to PostHog (lib/posthog.ts). GA is what Search
 * Console, Google Ads and Merchant tools link to, so it's kept even though PostHog does the
 * detailed product work. The measurement ID is public (it ships in every page); the property
 * belongs to bookalyze.com@gmail.com.
 *
 * Consent mode: `remember` follows the same rule as the source cookie (`maySetSource`). Only then
 * may GA keep its `_ga` cookies; otherwise it sends cookieless pings, which count visits without
 * telling one visitor from another. Advertising storage and personalisation are always denied.
 */
const ID = process.env.NEXT_PUBLIC_GA_ID ?? "G-VJR5Q5V9QW";

type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

let started = false;

function consent(remember: boolean) {
  return {
    analytics_storage: remember ? "granted" : "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  };
}

export function startGoogleAnalytics(remember: boolean) {
  if (!ID || typeof window === "undefined") return;
  if (started) {
    window.gtag?.("consent", "update", consent(remember));
    return;
  }
  started = true;
  window.dataLayer = window.dataLayer ?? [];
  // gtag must push the `arguments` object itself, not an array: GA ignores arrays.
  window.gtag = function gtag() {
    // biome-ignore lint/complexity/noArguments: the gtag snippet's documented shape
    window.dataLayer?.push(arguments);
  };
  window.gtag("consent", "default", consent(remember));
  window.gtag("js", new Date());
  // Page views on client-side navigation come from GA's enhanced measurement (history changes).
  window.gtag("config", ID);
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${ID}`;
  document.head.appendChild(script);
}

export function googleEvent(name: string, properties: Record<string, string>) {
  if (started) window.gtag?.("event", name, properties);
}

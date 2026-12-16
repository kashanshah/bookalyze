import { type ModuleKey, type PlanPart, partForModule, planParam } from "@bookalyze/core";
import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** The app: where people sign up and sign in. */
export const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.bookalyze.com";
/** This site's own address, for canonical links, the sitemap and social cards. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://bookalyze.com";

/** Where the shared header and footer links (`@bookalyze/core` site) point from this site. */
export const LINK_URLS = { site: SITE_URL, app: APP_URL };

export const SIGN_UP_URL = `${APP_URL}/sign-up`;
/** Sign-up for Invoicing on its own: the free plan, no card required (the app reads `plan`, PR 6). */
export const INVOICING_SIGN_UP_URL = `${APP_URL}/sign-up?plan=invoicing`;

/**
 * Sign-up with parts of the plan already ticked in the app's plan picker (`?plan=reviews`,
 * `?plan=marketplaces,stock`; what they need is added there). No parts is free invoicing.
 */
export function signUpUrl(parts: readonly PlanPart[], interval?: "month" | "year"): string {
  const query = new URLSearchParams({ plan: planParam(parts) });
  if (interval === "year") query.set("billing", "year");
  return `${APP_URL}/sign-up?${query.toString().replace(/%2C/g, ",")}`;
}

/** Sign-up for a page about one feature: its module's part ticked, or free invoicing. */
export function moduleSignUpUrl(module: ModuleKey): string {
  const part = partForModule(module);
  return part ? signUpUrl([part]) : INVOICING_SIGN_UP_URL;
}

/** Sign-up from pages about selling on marketplaces and online stores. */
export const SELLER_SIGN_UP_URL = signUpUrl(["marketplaces"]);
/** Sign-up from the Invoicing Pro offers: Pro ticked, on its own. */
export const PRO_SIGN_UP_URL = signUpUrl(["invoicing_pro"]);
export const SIGN_IN_URL = `${APP_URL}/sign-in`;
export const PRIVACY_URL = `${APP_URL}/privacy-policy`;
export const TERMS_URL = `${APP_URL}/terms`;
export const CONTACT_EMAIL = "info@bookalyze.com";
/** Alt text of the shared social card (app/opengraph-image.png), for pages that name it themselves. */
export const OG_ALT = "Bookalyze: your marketplaces, straight into your books";

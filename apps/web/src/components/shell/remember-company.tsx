"use client";

import { useEffect } from "react";
import { LAST_COMPANY_COOKIE } from "@/lib/last-company";

/**
 * Remembers the company that's open, in a cookie on this browser, so opening Bookalyze again
 * (even after signing out and back in) starts in it. Read by `defaultUserOrg` on the server.
 */
export function RememberCompany({ slug }: { slug: string }) {
  useEffect(() => {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API isn't in every browser we support.
    document.cookie = `${LAST_COMPANY_COOKIE}=${encodeURIComponent(slug)}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  }, [slug]);
  return null;
}

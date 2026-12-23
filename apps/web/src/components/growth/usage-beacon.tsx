"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** Areas already counted in this tab, so moving around inside one sends nothing more. */
const sent = new Set<string>();

/**
 * The screen area of a company page: its first one or two path parts after /o/{slug}, keeping
 * only plain words ("accounting/reports"; IDs and dynamic parts are dropped). The overview is
 * "overview".
 */
export function usageArea(pathname: string, slug: string): string | null {
  const prefix = `/o/${slug}`;
  if (!pathname.startsWith(prefix)) return null;
  const parts = pathname
    .slice(prefix.length)
    .split("/")
    .filter(Boolean)
    .slice(0, 2)
    .filter((p) => /^[a-z][a-z-]{0,39}$/.test(p));
  return parts.length ? parts.join("/") : "overview";
}

/**
 * Tells our server which screen area was opened, once per area per tab, for the admin Companies
 * page. Only the area's name and the company: nothing on the screen, nothing kept in the browser.
 */
export function UsageBeacon({ slug, internal }: { slug: string; internal: boolean }) {
  const pathname = usePathname();
  useEffect(() => {
    if (internal || !pathname) return;
    const area = usageArea(pathname, slug);
    if (!area) return;
    const key = `${slug}:${area}`;
    if (sent.has(key)) return;
    sent.add(key);
    const url = `/api/o/${encodeURIComponent(slug)}/usage`;
    const body = JSON.stringify({ area });
    if (!navigator.sendBeacon?.(url, new Blob([body], { type: "application/json" }))) {
      fetch(url, {
        method: "POST",
        body,
        keepalive: true,
        headers: { "content-type": "application/json" },
      }).catch(() => {});
    }
  }, [pathname, slug, internal]);
  return null;
}

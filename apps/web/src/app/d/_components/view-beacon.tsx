"use client";

import { useEffect } from "react";

/**
 * Tells the server the customer opened the page, once per browser tab. It runs only in a real
 * browser after the page loads, so link scanners and previews (which never run scripts) don't
 * count as a view.
 */
export function ViewBeacon({ token }: { token: string }) {
  useEffect(() => {
    const key = `viewed:${token}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Storage blocked: record it anyway; the server keeps one per 12 hours.
    }
    const timer = setTimeout(() => {
      fetch(`/d/${token}/view`, { method: "POST", keepalive: true }).catch(() => {});
    }, 1200);
    return () => clearTimeout(timer);
  }, [token]);
  return null;
}

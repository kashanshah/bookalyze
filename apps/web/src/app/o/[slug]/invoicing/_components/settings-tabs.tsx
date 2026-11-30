"use client";

import { useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useRef } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const SETTINGS_TABS = ["general", "numbering", "payments", "reminders", "fields"] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

/** Old `#anchor` links into the one long page, and the tab each section now lives on. */
const HASH_TABS: Record<string, SettingsTab> = {
  sending: "reminders",
  payments: "payments",
  "early-discount": "payments",
  "custom-fields": "fields",
  labels: "fields",
};

const isTab = (value: string | null): value is SettingsTab =>
  (SETTINGS_TABS as readonly string[]).includes(value ?? "");

/**
 * Invoicing settings, one tab per group. The open tab is `?tab=` in the address, so a link can
 * open it and Back goes to the previous tab. Switching uses the History API, not a navigation: no
 * server round trip, and every tab stays mounted so unsaved edits survive a look at another tab.
 */
export function SettingsTabs({
  tabs,
}: {
  tabs: { value: SettingsTab; label: ReactNode; content: ReactNode }[];
}) {
  const searchParams = useSearchParams();
  const requested = searchParams.get("tab");
  const current: SettingsTab = isTab(requested) ? requested : "general";
  const root = useRef<HTMLDivElement>(null);

  // On a phone the row scrolls sideways: keep the open tab in sight (sideways only, never the page).
  useEffect(() => {
    const tab = root.current?.querySelector<HTMLElement>(`[role="tab"][id$="-trigger-${current}"]`);
    const row = tab?.closest<HTMLElement>("[data-tabs-scroller]");
    if (!tab || !row) return;
    const t = tab.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    if (t.left < r.left || t.right > r.right) {
      row.scrollLeft += t.left - r.left - (r.width - t.width) / 2;
    }
  }, [current]);

  // An old link such as …/settings#payments: open that section's tab, then scroll to it. Deferred
  // a tick, because the router syncs the address itself after the page's own effects have run.
  useEffect(() => {
    const anchor = window.location.hash.slice(1);
    const tab = HASH_TABS[anchor];
    if (!tab || isTab(new URLSearchParams(window.location.search).get("tab"))) return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      params.set("tab", tab);
      window.history.replaceState(null, "", `?${params.toString()}#${anchor}`);
      requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <Tabs
      ref={root}
      value={current}
      onValueChange={(value) => {
        const params = new URLSearchParams(searchParams.toString());
        // The Stripe return message belongs to the visit that brought it, not to later tabs.
        params.delete("stripe");
        params.delete("message");
        if (value === "general") params.delete("tab");
        else params.set("tab", value);
        const query = params.toString();
        window.history.pushState(null, "", query ? `?${query}` : window.location.pathname);
      }}
    >
      <TabsList aria-label="Invoicing settings">
        {tabs.map((t) => (
          <TabsTrigger key={t.value} value={t.value}>
            {t.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((t) => (
        <TabsContent key={t.value} value={t.value} forceMount>
          {t.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}

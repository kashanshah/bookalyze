"use client";

import { Tabs as TabsPrimitive } from "radix-ui";
import type * as React from "react";
import { cn } from "@/lib/utils";

export function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn("grid gap-8", className)} {...props} />;
}

/**
 * The row of tabs: a soft pill track. It scrolls sideways when the tabs don't fit (a phone), with
 * the scrollbar hidden; the track keeps its padding so the active tab's shadow isn't clipped.
 */
export function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <div
      data-tabs-scroller=""
      className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      <TabsPrimitive.List
        data-slot="tabs-list"
        className={cn("inline-flex min-w-max gap-1 rounded-xl bg-muted/60 p-1", className)}
        {...props}
      />
    </div>
  );
}

export function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-4 py-1.5 font-medium text-muted-foreground text-sm outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs",
        className,
      )}
      {...props}
    />
  );
}

/**
 * One tab's panel. `forceMount` keeps an inactive panel in the page (hidden), so a half-edited form
 * keeps its values while you look at another tab.
 */
export function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn(
        "data-[state=active]:fade-in-0 outline-none data-[state=inactive]:hidden data-[state=active]:animate-in",
        className,
      )}
      {...props}
    />
  );
}

"use client";

import { Check, Copy } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/site";

/** A code sample with what it is (a language or file name) and a Copy button. */
export function CodeBlock({ code, label }: { code: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "selected">("idle");
  const codeRef = useRef<HTMLElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setState("copied");
    } catch {
      // Clipboard refused (no permission, or an embedded browser): select the code instead, so
      // the reader can copy it themselves.
      const el = codeRef.current;
      const selection = window.getSelection();
      if (el && selection) {
        const range = document.createRange();
        range.selectNodeContents(el);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      setState("selected");
    }
    setTimeout(() => setState("idle"), 2000);
  };
  const copied = state === "copied";
  return (
    <figure className="grid min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs">
      <figcaption className="flex items-center justify-between gap-3 border-b bg-muted/40 px-4 py-1.5 text-muted-foreground text-xs">
        <span className="truncate font-mono">{label}</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 font-medium transition-colors hover:bg-background hover:text-foreground"
          aria-label={copied ? "Copied" : `Copy the ${label} sample`}
        >
          {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
          {copied ? "Copied" : state === "selected" ? "Selected: copy it" : "Copy"}
        </button>
      </figcaption>
      <pre
        dir="ltr"
        className="overflow-x-auto p-4 text-start font-mono text-[13px] leading-6"
        // A long sample scrolls inside the box; tabbing to it lets keyboards scroll too.
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be focusable
        tabIndex={0}
      >
        <code ref={codeRef}>{code}</code>
      </pre>
    </figure>
  );
}

/**
 * The same thing in several languages, one shown at a time. Every panel stays on the page
 * (hidden), so the browser's find and search engines still see them.
 */
export function LanguageTabs({ tabs }: { tabs: readonly { label: string; content: ReactNode }[] }) {
  const [active, setActive] = useState(0);
  const id = useId();
  const panels = useRef<(HTMLDivElement | null)[]>([]);

  // A link to a heading inside a hidden panel (#php-81-or-later) opens that panel and scrolls to it.
  useEffect(() => {
    const open = () => {
      const hash = decodeURIComponent(window.location.hash.slice(1));
      if (!hash) return;
      const i = panels.current.findIndex((p) => p?.querySelector(`#${CSS.escape(hash)}`));
      if (i < 0) return;
      setActive(i);
      requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView());
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  return (
    <div className="grid min-w-0 gap-5">
      <div
        role="tablist"
        aria-label="Language"
        className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl border bg-muted/40 p-1"
      >
        {tabs.map((tab, i) => (
          <button
            key={tab.label}
            type="button"
            role="tab"
            id={`${id}-tab-${i}`}
            aria-selected={i === active}
            aria-controls={`${id}-panel-${i}`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              const next = (active + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
              setActive(next);
              document.getElementById(`${id}-tab-${next}`)?.focus();
            }}
            className={cn(
              "shrink-0 rounded-lg px-3 py-1.5 font-medium text-sm transition-colors",
              i === active
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab, i) => (
        <div
          key={tab.label}
          role="tabpanel"
          id={`${id}-panel-${i}`}
          ref={(el) => {
            panels.current[i] = el;
          }}
          aria-labelledby={`${id}-tab-${i}`}
          hidden={i !== active}
          className="grid min-w-0 gap-5"
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}

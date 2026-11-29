"use client";

import { type Ref, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { cn } from "@/lib/site";

/** A4 at 96 dpi: the width the renderer lays a page out at. */
const PAGE_WIDTH = 794;
/** Narrower than this and the page reflows instead of shrinking (the renderer's own phone layout). */
const MIN_LAYOUT_WIDTH = 540;
/** On a phone the page shrinks to this much at most, so it stays readable. */
const MIN_SCALE = 0.6;

export type InvoiceFrameHandle = {
  /** Opens the browser's print window for the invoice alone ("Save as PDF"). */
  print: () => void;
};

/**
 * An invoice rendered by core `renderDocumentHtml`, shown as a page scaled to its column. The page
 * runs in a sandboxed frame with no scripts; `allow-same-origin` lets this page measure its height
 * and print it, and `allow-modals` lets the print window open. Paper stays white in dark mode,
 * like the PDF it stands for.
 */
export function InvoiceFrame({
  html,
  title,
  className,
  ref,
}: {
  html: string;
  title: string;
  className?: string;
  ref?: Ref<InvoiceFrameHandle>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [width, setWidth] = useState(0);
  // The page's height at its layout width; kept while a new version loads, so nothing jumps.
  const [contentHeight, setContentHeight] = useState(1123);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const layoutWidth = width
    ? Math.round(Math.max(MIN_LAYOUT_WIDTH, Math.min(PAGE_WIDTH, width / MIN_SCALE)))
    : PAGE_WIDTH;
  const scale = width ? Math.min(1, width / layoutWidth) : 0.5;

  const measure = useCallback(() => {
    const doc = frame.current?.contentDocument;
    // The body, not the root: the root is at least as tall as the frame, so it would never shrink.
    const height = doc?.body ? Math.ceil(doc.body.getBoundingClientRect().height) : 0;
    if (height > 0) setContentHeight(height);
  }, []);

  // A new layout width reflows the page: measure it again once it has.
  // biome-ignore lint/correctness/useExhaustiveDependencies: layoutWidth is the trigger
  useEffect(() => {
    const id = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(id);
  }, [layoutWidth, measure]);

  useImperativeHandle(
    ref,
    () => ({
      print: () => {
        const win = frame.current?.contentWindow;
        if (!win) return;
        win.focus();
        win.print();
      },
    }),
    [],
  );

  return (
    <div
      ref={box}
      className={cn("relative w-full overflow-hidden bg-white", className)}
      style={{ height: Math.ceil(contentHeight * scale) }}
    >
      <iframe
        ref={frame}
        title={title}
        srcDoc={html}
        sandbox="allow-same-origin allow-modals"
        tabIndex={-1}
        onLoad={() => {
          measure();
          // Fonts arrive after the first layout and can change the height.
          frame.current?.contentDocument?.fonts?.ready.then(measure).catch(() => {});
        }}
        className="pointer-events-none absolute start-0 top-0 origin-top-left border-0 bg-white rtl:origin-top-right"
        style={{ width: layoutWidth, height: contentHeight, transform: `scale(${scale})` }}
      />
    </div>
  );
}

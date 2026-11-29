"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** A4 at 96 dpi: the width the renderer lays a page out at. */
const PAGE_WIDTH = 794;
const PAGE_HEIGHT = 1123;

/**
 * A rendered document shown as a page, scaled to fit its column. The HTML runs in a sandboxed
 * frame with no scripts and no access to the app (`sandbox=""`), so a template can't do anything
 * but draw.
 */
export function PreviewFrame({
  html,
  title,
  className,
  pages = 1,
  interactive = false,
}: {
  html: string;
  title: string;
  className?: string;
  /** How many pages tall the frame is before it scrolls. */
  pages?: number;
  /** Lets the reader scroll a long document inside the frame. */
  interactive?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setScale(Math.min(1, entry.contentRect.width / PAGE_WIDTH));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={box}
      className={cn("relative w-full overflow-hidden rounded-xl border bg-white", className)}
      style={{ height: PAGE_HEIGHT * pages * scale }}
    >
      <iframe
        title={title}
        srcDoc={html}
        sandbox=""
        tabIndex={interactive ? 0 : -1}
        className={cn(
          "absolute start-0 top-0 origin-top-left border-0 bg-white rtl:origin-top-right",
          !interactive && "pointer-events-none",
        )}
        style={{
          width: PAGE_WIDTH,
          height: PAGE_HEIGHT * pages,
          transform: `scale(${scale})`,
        }}
      />
    </div>
  );
}

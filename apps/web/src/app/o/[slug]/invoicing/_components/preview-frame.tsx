"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** A4 at 96 dpi, for documents that don't say their page size. */
const A4 = { width: 794, height: 1123 };
const PX_PER_MM = 96 / 25.4;

/** The page the renderer laid the document out on (`<meta name="page-size">`, in mm), in px. */
function pageOf(html: string): { width: number; height: number } {
  const m = /<meta name="page-size" content="([\d.]+)x([\d.]+)">/.exec(html);
  if (!m) return A4;
  return {
    width: Math.ceil(Number(m[1]) * PX_PER_MM),
    height: Math.ceil(Number(m[2]) * PX_PER_MM),
  };
}

/** Shows the page alone, as it prints: no grey backdrop, gap or shadow around it. */
const FRAME_CSS =
  "<style>html{background:#fff!important}body{padding:0!important}.sheet{margin:0!important;box-shadow:none!important;border-radius:0!important}</style>";

function framed(html: string): string {
  return html.includes("</head>") ? html.replace("</head>", `${FRAME_CSS}</head>`) : html;
}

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
  const page = pageOf(html);
  const pageWidth = page.width;
  // A frame given new HTML before it finished loading the first can stay blank (Chrome), so
  // start a fresh frame instead. Once it has loaded, new HTML just reloads it in place.
  const loaded = useRef(false);
  const firstHtml = useRef(html);
  const [frameKey, setFrameKey] = useState(0);
  useEffect(() => {
    if (html === firstHtml.current || loaded.current) return;
    firstHtml.current = html;
    setFrameKey((k) => k + 1);
  }, [html]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setScale(Math.min(1, entry.contentRect.width / pageWidth));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [pageWidth]);
  return (
    <div
      ref={box}
      className={cn("relative w-full overflow-hidden rounded-xl border bg-white", className)}
      style={{ height: page.height * pages * scale }}
    >
      <iframe
        key={frameKey}
        onLoad={() => {
          loaded.current = true;
        }}
        title={title}
        srcDoc={framed(html)}
        sandbox=""
        tabIndex={interactive ? 0 : -1}
        className={cn(
          "absolute start-0 top-0 origin-top-left border-0 bg-white rtl:origin-top-right",
          !interactive && "pointer-events-none",
        )}
        style={{
          width: page.width,
          height: page.height * pages,
          transform: `scale(${scale})`,
        }}
      />
    </div>
  );
}

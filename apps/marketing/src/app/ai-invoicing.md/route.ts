import { aiInvoicingMarkdown } from "@/lib/markdown";

// Built once at build time, like the rest of the site.
export const dynamic = "force-static";

/** The AI invoicing page as Markdown, for AI assistants and plain-text readers (/llms.txt). */
export function GET() {
  return new Response(aiInvoicingMarkdown(), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}

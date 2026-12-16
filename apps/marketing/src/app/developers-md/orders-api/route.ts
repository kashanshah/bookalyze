import { ordersApiMarkdownCopy } from "@/lib/orders-api-doc";
import { SITE_URL } from "@/lib/site";

// /developers/orders-api.md is rewritten here (next.config.ts).
export const dynamic = "force-static";

/** The Orders API guide as Markdown, to hand to an AI assistant or read as plain text. */
export function GET() {
  return new Response(ordersApiMarkdownCopy(SITE_URL), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}

import { COMPARISONS, comparison } from "@/content/comparisons";
import { comparisonMarkdown } from "@/lib/markdown";

// /compare/<slug>.md is rewritten here (next.config.ts).
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return COMPARISONS.map((c) => ({ slug: c.slug }));
}

/** A comparison page as Markdown, for AI assistants and plain-text readers. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const c = comparison((await params).slug);
  if (!c) return new Response("Not found", { status: 404 });
  return new Response(comparisonMarkdown(c), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}

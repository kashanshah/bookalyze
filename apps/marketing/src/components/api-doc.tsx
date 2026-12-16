import { Link2 } from "lucide-react";
import { marked, type Token, type Tokens } from "marked";
import type { ReactNode } from "react";
import { CodeBlock, LanguageTabs } from "@/components/code-block";
import { codeInfo, headingId } from "@/lib/orders-api-doc";

/**
 * Markdown tokens as the page's own elements: headings with anchors, code samples with Copy,
 * and Markdown's HTML for the rest (paragraphs, tables, lists), styled by `PROSE`. The guide is
 * our own file, so its HTML is trusted.
 */

const LANGUAGES: Record<string, string> = {
  bash: "cURL",
  http: "HTTP",
  json: "JSON",
  typescript: "TypeScript",
  php: "PHP",
  python: "Python",
  sql: "SQL",
  text: "Text",
};

/** How Markdown's HTML looks: inline code, links, tables, lists and quotes. */
export const PROSE = [
  "text-pretty leading-7 text-foreground/90",
  "[&_a]:font-medium [&_a]:text-primary [&_a]:underline-offset-4 hover:[&_a]:underline",
  "[&_strong]:font-semibold [&_strong]:text-foreground",
  "[&_:not(pre)>code]:rounded-md [&_:not(pre)>code]:bg-muted [&_:not(pre)>code]:px-1.5 [&_:not(pre)>code]:py-0.5 [&_:not(pre)>code]:font-mono [&_:not(pre)>code]:text-[0.85em] [&_:not(pre)>code]:[overflow-wrap:anywhere]",
  "[&_ul]:grid [&_ul]:list-disc [&_ul]:gap-1.5 [&_ul]:ps-5 [&_ol]:grid [&_ol]:list-decimal [&_ol]:gap-1.5 [&_ol]:ps-5 [&_li]:ps-1",
  "[&_input[type=checkbox]]:me-2 [&_input[type=checkbox]]:align-middle [&_li:has(>input)]:list-none [&_ul:has(>li>input)]:ps-0",
  "[&_blockquote]:border-primary/40 [&_blockquote]:border-s-2 [&_blockquote]:ps-4 [&_blockquote]:text-muted-foreground",
  "[&_table]:w-full [&_table]:text-sm [&_thead]:bg-muted/50 [&_th]:px-4 [&_th]:py-2.5 [&_th]:text-start [&_th]:font-medium [&_td]:px-4 [&_td]:py-2.5 [&_td]:align-top [&_tbody_tr]:border-t",
].join(" ");

function Html({ html, className }: { html: string; className?: string }) {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: our own guide, rendered by marked
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

function Heading({ token }: { token: Tokens.Heading }) {
  const id = headingId(token.text);
  const inner = (
    <a href={`#${id}`} className="group inline-flex items-center gap-2">
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: our own guide */}
      <span dangerouslySetInnerHTML={{ __html: marked.parseInline(token.text) as string }} />
      <Link2
        className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
        aria-hidden="true"
      />
    </a>
  );
  return token.depth <= 3 ? (
    <h3 id={id} className="mt-4 scroll-mt-24 font-semibold text-lg tracking-tight">
      {inner}
    </h3>
  ) : (
    <h4 id={id} className="mt-2 scroll-mt-24 font-semibold">
      {inner}
    </h4>
  );
}

function Block({ token }: { token: Token }) {
  if (token.type === "heading") return <Heading token={token as Tokens.Heading} />;
  if (token.type === "code") {
    const t = token as Tokens.Code;
    const { lang, file } = codeInfo(t.lang);
    return <CodeBlock code={t.text} label={file ?? LANGUAGES[lang] ?? (lang || "Code")} />;
  }
  if (token.type === "table") {
    return (
      <Html
        html={marked.parser([token])}
        className={`${PROSE} overflow-x-auto rounded-xl border`}
      />
    );
  }
  return <Html html={marked.parser([token])} className={PROSE} />;
}

/** Tokens in order; H3 subsections whose headings are languages become a language switch. */
export function DocBlocks({ tokens }: { tokens: readonly Token[] }): ReactNode {
  const groups: { heading: Tokens.Heading | null; tokens: Token[] }[] = [
    { heading: null, tokens: [] },
  ];
  for (const token of tokens) {
    if (token.type === "heading" && (token as Tokens.Heading).depth === 3) {
      groups.push({ heading: token as Tokens.Heading, tokens: [] });
    } else {
      groups.at(-1)?.tokens.push(token);
    }
  }
  const language = (h: Tokens.Heading | null) =>
    h ? (/^(TypeScript|PHP|Python)\b/.exec(h.text)?.[0] ?? null) : null;
  const tabbed = groups.filter((g) => language(g.heading));
  const plain = groups.filter((g) => !language(g.heading));
  return (
    <>
      {plain.map((g, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the guide's order never changes
        <div key={i} className="grid min-w-0 gap-5">
          {g.heading ? <Heading token={g.heading} /> : null}
          {g.tokens.map((t, j) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the guide's order never changes
            <Block key={j} token={t} />
          ))}
        </div>
      ))}
      {tabbed.length ? (
        <LanguageTabs
          tabs={tabbed.map((g) => ({
            label: language(g.heading) ?? "",
            content: (
              <>
                {g.heading ? <Heading token={g.heading} /> : null}
                {g.tokens.map((t, j) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: the guide's order never changes
                  <Block key={j} token={t} />
                ))}
              </>
            ),
          }))}
        />
      ) : null}
    </>
  );
}

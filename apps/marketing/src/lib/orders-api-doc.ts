import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Lexer, type Token, type Tokens } from "marked";

/**
 * The Orders API guide (src/content/developers/orders-api.md), the one source for its page
 * (/developers/orders-api), its Markdown copy (/developers/orders-api.md) and docs/ORDERS-API.md's
 * pointer. Read at build time: both routes are static.
 */

export const ORDERS_API_PATH = "/developers/orders-api";

export function ordersApiMarkdown(): string {
  return readFileSync(join(process.cwd(), "src/content/developers/orders-api.md"), "utf8");
}

/**
 * A heading's anchor, as GitHub makes it, so the guide's own links (`#2-check-the-connection`)
 * work on the page too: lower case, punctuation dropped, spaces to dashes.
 */
export function headingId(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`*_]/g, "")
    .replace(/[^\p{L}\p{N} -]/gu, "")
    .trim()
    .replace(/ /g, "-");
}

export type DocSection = { id: string; title: string; tokens: Token[] };

export type OrdersApiDoc = {
  title: string;
  /** What comes before the first section, without the hand-written "On this page" list. */
  intro: Token[];
  sections: DocSection[];
};

/** The guide split into its H2 sections, for the page and its contents list. */
export function ordersApiDoc(markdown = ordersApiMarkdown()): OrdersApiDoc {
  const tokens = new Lexer().lex(markdown).filter((t) => t.type !== "space");
  let title = "";
  const intro: Token[] = [];
  const sections: DocSection[] = [];
  let skipList = false;
  for (const token of tokens) {
    if (token.type === "heading" && (token as Tokens.Heading).depth === 1) {
      title = (token as Tokens.Heading).text;
      continue;
    }
    if (token.type === "heading" && (token as Tokens.Heading).depth === 2) {
      const text = (token as Tokens.Heading).text;
      sections.push({ id: headingId(text), title: text, tokens: [] });
      continue;
    }
    const current = sections.at(-1);
    if (current) {
      current.tokens.push(token);
      continue;
    }
    // The page draws its own contents list from the sections.
    if (token.type === "paragraph" && token.raw.trim() === "**On this page**") {
      skipList = true;
      continue;
    }
    if (skipList && token.type === "list") {
      skipList = false;
      continue;
    }
    intro.push(token);
  }
  return { title, intro, sections };
}

/** Every heading id on the page, in order (sections and the headings inside them). */
export function headingIds(doc: OrdersApiDoc): string[] {
  return doc.sections.flatMap((s) => [
    s.id,
    ...s.tokens
      .filter((t): t is Tokens.Heading => t.type === "heading")
      .map((t) => headingId(t.text)),
  ]);
}

/** The code block's info string: `typescript file=bookalyze.ts` → its language and file name. */
export function codeInfo(lang: string | undefined): { lang: string; file: string | null } {
  const [language = "", ...rest] = (lang ?? "").trim().split(/\s+/);
  const file = rest.find((r) => r.startsWith("file="))?.slice(5) ?? null;
  return { lang: language, file };
}

/** The Markdown copy: the guide as it is, with a line saying where its page is. */
export function ordersApiMarkdownCopy(siteUrl: string): string {
  const markdown = ordersApiMarkdown();
  const [first, ...rest] = markdown.split("\n");
  return [first, "", `> The web page: ${siteUrl}${ORDERS_API_PATH}`, ...rest].join("\n");
}

/**
 * Escaping for the HTML the renderer writes. Everything printed on a document passes through
 * `escapeHtml` (text and attribute values alike), so a customer called `<script>` prints as text.
 */

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
  "`": "&#96;",
  "=": "&#61;",
};

/** Text or an attribute value, safe anywhere in HTML outside <script> and <style>. */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/[&<>"'`=]/g, (c) => HTML_ESCAPES[c] ?? c);
}

/** Escaped text with line breaks kept as <br>. */
export function escapeMultiline(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => escapeHtml(line))
    .join("<br>");
}

/**
 * A string for CSS `content: "…"`: quotes, backslashes and line breaks escaped, and `<` written
 * as a CSS escape so it can never close the <style> element.
 */
export function cssString(value: string): string {
  const body = value
    .replace(/[\\"]/g, (c) => `\\${c}`)
    .replace(/\r\n?|\n/g, "\\A ")
    .replace(/</g, "\\3C ")
    .replace(/>/g, "\\3E ");
  return `"${body}"`;
}

/** Decodes the HTML character references an attacker might use to hide a URL scheme. */
export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);?/gi, (match, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1] === "x" || body[1] === "X"
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return "";
      try {
        return String.fromCodePoint(code);
      } catch {
        return "";
      }
    }
    const named: Record<string, string> = {
      amp: "&",
      lt: "<",
      gt: ">",
      quot: '"',
      apos: "'",
      colon: ":",
      tab: "\t",
      newline: "\n",
      nbsp: "\u00a0",
      lpar: "(",
      rpar: ")",
      sol: "/",
      bsol: "\\",
      period: ".",
      comma: ",",
      num: "#",
    };
    return named[body.toLowerCase()] ?? match;
  });
}

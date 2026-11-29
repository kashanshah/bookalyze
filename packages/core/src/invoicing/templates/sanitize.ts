import { decodeEntities, escapeHtml } from "./escape";

/**
 * The sanitizer for uploaded HTML and CSS templates (Invoicing Pro). Pure TypeScript with no DOM,
 * so it runs in core, in tests, in the browser and on the server alike.
 *
 * It parses the markup and writes it out again from an allow-list: only known-safe elements and
 * attributes survive, every attribute is re-quoted and escaped, and URLs may only point at
 * `data:` images or our own asset URLs (`assetPrefixes`). Scripts, event handlers, frames,
 * plugins, forms, `<base>`, `<link>`, `<meta>`, SVG and MathML are removed, as are `@import`,
 * `expression()`, `url()` to anywhere else, and `javascript:` in any disguise.
 *
 * Because the output is rebuilt rather than patched, malformed input can't smuggle anything
 * through: whatever isn't understood is dropped. Chromium's request interception and disabled
 * JavaScript (server/pdf-render.ts) are the second line of defence.
 */

export type SanitizeOptions = {
  /**
   * URL prefixes images and fonts may load from, besides `data:` images, e.g.
   * "https://app.bookalyze.com/invoice-assets/". Each is treated as ending in "/".
   */
  assetPrefixes?: readonly string[];
  /**
   * Keep a whole-value `{{placeholder}}` in `src` and `href`, for sanitizing a template before
   * it's filled in. The filled-in output is sanitized again without this.
   */
  allowPlaceholders?: boolean;
};

export type SanitizeResult = {
  html: string;
  /** What was taken out, in plain words, for the template editor to show. */
  removed: string[];
};

const ALLOWED_TAGS = new Set([
  "a",
  "abbr",
  "address",
  "article",
  "aside",
  "b",
  "bdi",
  "bdo",
  "blockquote",
  "br",
  "caption",
  "cite",
  "code",
  "col",
  "colgroup",
  "dd",
  "del",
  "dfn",
  "div",
  "dl",
  "dt",
  "em",
  "figcaption",
  "figure",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "i",
  "img",
  "ins",
  "kbd",
  "li",
  "main",
  "mark",
  "ol",
  "p",
  "pre",
  "q",
  "s",
  "section",
  "small",
  "span",
  "strong",
  "style",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "time",
  "tr",
  "u",
  "ul",
  "wbr",
]);

const VOID_TAGS = new Set(["br", "col", "hr", "img", "wbr"]);

/** Elements whose content is raw text to the browser: dropped whole (style is cleaned instead). */
const RAW_TEXT_TAGS = new Set([
  "script",
  "style",
  "textarea",
  "title",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "noscript",
  "plaintext",
]);

/** Elements removed together with everything inside them. */
const DROP_WITH_CONTENT = new Set([
  "applet",
  "audio",
  "button",
  "canvas",
  "datalist",
  "dialog",
  "form",
  "frameset",
  "map",
  "math",
  "object",
  "option",
  "select",
  "svg",
  "template",
  "video",
]);

/** Void elements that are dangerous or useless here, removed silently. */
const DROP_VOID = new Set([
  "area",
  "base",
  "embed",
  "frame",
  "input",
  "keygen",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "image",
  "portal",
]);

const GLOBAL_ATTRIBUTES = new Set(["class", "id", "style", "dir", "lang", "title", "role"]);

const TAG_ATTRIBUTES: Record<string, readonly string[]> = {
  a: ["href"],
  img: ["src", "alt", "width", "height"],
  td: ["colspan", "rowspan", "align", "valign", "width", "headers"],
  th: ["colspan", "rowspan", "align", "valign", "width", "scope", "headers"],
  col: ["span", "width"],
  colgroup: ["span", "width"],
  table: ["width", "border", "cellpadding", "cellspacing", "align"],
  tr: ["align", "valign"],
  ol: ["start", "reversed", "type"],
  li: ["value"],
  time: ["datetime"],
  bdo: ["dir"],
  p: ["align"],
  div: ["align"],
  h1: ["align"],
  h2: ["align"],
  h3: ["align"],
};

const SIZE_ATTRIBUTES = new Set([
  "width",
  "height",
  "colspan",
  "rowspan",
  "span",
  "border",
  "cellpadding",
  "cellspacing",
  "start",
  "value",
]);

const PLACEHOLDER_VALUE = /^\{\{\s*[A-Za-z_][\w.]*\s*\}\}$/;

// ---------------------------------------------------------------------------------------------
// URLs

function normalizePrefixes(prefixes: readonly string[] | undefined): string[] {
  return (prefixes ?? [])
    .map((p) => p.trim())
    .filter((p) => p.length > 1 && !p.startsWith("//") && !/^(data|javascript|vbscript):/i.test(p))
    .map((p) => (p.endsWith("/") ? p : `${p}/`));
}

/** Removes characters browsers ignore inside a URL's scheme (tabs, newlines, NULs, zero-widths). */
function compact(value: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what's removed.
  return value.replace(/[\u0000-\u0020\u007f-\u009f\u00ad\u200b-\u200f\u2028\u2029\ufeff]/g, "");
}

const DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$/i;
const DATA_FONT =
  /^data:(font\/(woff2?|ttf|otf)|application\/(font-woff2?|x-font-ttf|x-font-woff|octet-stream));base64,[a-z0-9+/=]+$/i;

function fromAssets(url: string, prefixes: readonly string[]): boolean {
  if (/\\|\.\.|%2e%2e|%5c/i.test(url)) return false;
  return prefixes.some((p) => url.startsWith(p));
}

/** A safe resource URL (image or font), or null. */
export function safeResourceUrl(
  raw: string,
  kind: "image" | "font",
  options: SanitizeOptions = {},
): string | null {
  const decoded = decodeEntities(raw).trim();
  if (options.allowPlaceholders && PLACEHOLDER_VALUE.test(decoded)) return decoded;
  const url = compact(decoded);
  if (kind === "image" && DATA_IMAGE.test(url)) return url;
  if (kind === "font" && (DATA_FONT.test(url) || DATA_IMAGE.test(url))) return url;
  if (fromAssets(url, normalizePrefixes(options.assetPrefixes))) return url;
  return null;
}

/** A safe link target for `<a href>`: https, mailto, tel, a #fragment or our assets, or null. */
export function safeLinkUrl(raw: string, options: SanitizeOptions = {}): string | null {
  const decoded = decodeEntities(raw).trim();
  if (options.allowPlaceholders && PLACEHOLDER_VALUE.test(decoded)) return decoded;
  const url = compact(decoded);
  if (/^#[\w-]*$/.test(url)) return url;
  if (/^(https:\/\/|mailto:|tel:)/i.test(url) && !/[<>"'`\s]/.test(url)) return url;
  if (fromAssets(url, normalizePrefixes(options.assetPrefixes))) return url;
  return null;
}

// ---------------------------------------------------------------------------------------------
// CSS

/** Decodes CSS escapes (`\75`, `\u`), so `\75 rl(` is seen as `url(`. */
function decodeCssEscapes(value: string): string {
  return value.replace(/\\([0-9a-f]{1,6})[ \t\n\r\f]?|\\([^\n0-9a-f])/gi, (_m, hex, ch) => {
    if (hex) {
      const code = Number.parseInt(hex, 16);
      if (!code || code > 0x10ffff) return "�";
      try {
        return String.fromCodePoint(code);
      } catch {
        return "�";
      }
    }
    return ch;
  });
}

const BANNED_CSS =
  /expression\s*\(|javascript:|vbscript:|livescript:|-moz-binding|behavior\s*:|@import|<\/?\s*style/i;
const URL_FUNCTION = /(?:url|image|image-set|-webkit-image-set|cross-fade|element|src)\s*\(/gi;

/** Checks one declaration's value; returns it (possibly unchanged) or null to drop it. */
function safeDeclarationValue(value: string, kind: "image" | "font", options: SanitizeOptions) {
  const decoded = decodeCssEscapes(value);
  if (BANNED_CSS.test(decoded) || BANNED_CSS.test(value)) return null;
  URL_FUNCTION.lastIndex = 0;
  if (!URL_FUNCTION.test(decoded)) return value;
  // Escapes around a URL function are a known way to confuse filters: refuse them outright.
  if (value.includes("\\")) return null;
  // Only url("…") with an allowed target; any other function that loads something is dropped.
  const functions = decoded.match(URL_FUNCTION) ?? [];
  if (functions.some((f) => !/^url\s*\($/i.test(f))) return null;
  const urls = [...decoded.matchAll(/url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']*))\s*\)/gi)];
  if (urls.length !== functions.length) return null;
  for (const m of urls) {
    const target = (m[1] ?? m[2] ?? m[3] ?? "").trim();
    if (!safeResourceUrl(target, kind, { ...options, allowPlaceholders: false })) return null;
  }
  return value;
}

/** Splits on `sep` outside strings, brackets and parentheses. */
function splitTopLevel(text: string, sep: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if ((c === ")" || c === "]") && depth > 0) depth--;
    else if (c === sep && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

function sanitizeDeclarations(
  text: string,
  kind: "image" | "font",
  options: SanitizeOptions,
  removed: Set<string>,
): string {
  const out: string[] = [];
  for (const part of splitTopLevel(text, ";")) {
    const colon = part.indexOf(":");
    if (colon === -1) {
      if (part.trim()) removed.add("CSS it couldn't read");
      continue;
    }
    const prop = part.slice(0, colon).trim().toLowerCase();
    let value = part.slice(colon + 1).trim();
    if (!/^(--[a-z0-9_-]+|-?[a-z][a-z0-9-]*)$/.test(prop)) {
      removed.add("CSS it couldn't read");
      continue;
    }
    if (prop === "behavior" || prop === "-moz-binding" || prop === "binding") {
      removed.add("CSS behaviours");
      continue;
    }
    const important = /!\s*important\s*$/i.test(value);
    if (important) value = value.replace(/!\s*important\s*$/i, "").trim();
    const safe = safeDeclarationValue(value, kind, options);
    if (safe === null) {
      removed.add("CSS that loads from other sites or runs code");
      continue;
    }
    if (!safe) continue;
    out.push(`${prop}: ${safe}${important ? " !important" : ""}`);
  }
  return out.join("; ");
}

/** Finds the `}` that closes the block opened at `open` (outside strings). */
function closingBrace(text: string, open: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Index of the first `{` or `;` outside strings and parentheses, from `from`. */
function nextStop(text: string, from: number): number {
  let quote: string | null = null;
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth++;
    else if (c === ")" && depth > 0) depth--;
    else if ((c === "{" || c === ";") && depth === 0) return i;
  }
  return -1;
}

const NESTING_AT_RULES = new Set(["media", "supports", "layer", "container"]);
const PAGE_MARGIN_BOXES =
  /^@(top|bottom|left|right)(-(left|center|right|top|middle|bottom))?(-corner)?$|^@(top-left|top-right|bottom-left|bottom-right)-corner$/i;

function sanitizeRules(
  text: string,
  options: SanitizeOptions,
  removed: Set<string>,
  depth: number,
): string {
  if (depth > 6) {
    removed.add("CSS nested too deeply");
    return "";
  }
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    while (i < text.length && /[\s;]/.test(text[i] ?? "")) i++;
    if (i >= text.length) break;
    const stop = nextStop(text, i);
    if (stop === -1) {
      if (text.slice(i).trim()) removed.add("CSS it couldn't read");
      break;
    }
    const prelude = text.slice(i, stop).trim();
    if (text[stop] === ";") {
      // A statement at-rule (@import, @charset, @namespace…) or stray text: all dropped.
      if (/^@import/i.test(prelude)) removed.add("@import");
      else if (prelude) removed.add("CSS it couldn't read");
      i = stop + 1;
      continue;
    }
    const close = closingBrace(text, stop);
    if (close === -1) {
      removed.add("CSS it couldn't read");
      break;
    }
    const body = text.slice(stop + 1, close);
    i = close + 1;
    if (prelude.startsWith("@")) {
      const name = (/^@([a-z-]+)/i.exec(prelude)?.[1] ?? "").toLowerCase();
      const rest = prelude.slice(name.length + 1).trim();
      if (/[<>{}\\]|url\s*\(|expression/i.test(rest)) {
        removed.add("CSS it couldn't read");
        continue;
      }
      if (NESTING_AT_RULES.has(name)) {
        out.push(`@${name} ${rest} { ${sanitizeRules(body, options, removed, depth + 1)} }`);
      } else if (name === "font-face") {
        out.push(`@font-face { ${sanitizeDeclarations(body, "font", options, removed)} }`);
      } else if (name === "page") {
        out.push(`@page ${rest} { ${sanitizePageBody(body, options, removed)} }`);
      } else {
        removed.add(`@${name || "unknown"} rules`);
      }
      continue;
    }
    if (/[<>\\]|expression|javascript:/i.test(prelude)) {
      removed.add("CSS it couldn't read");
      continue;
    }
    out.push(`${prelude} { ${sanitizeDeclarations(body, "image", options, removed)} }`);
  }
  return out.join("\n");
}

/** An @page body: declarations plus margin boxes (@top-center { … }). */
function sanitizePageBody(body: string, options: SanitizeOptions, removed: Set<string>): string {
  const out: string[] = [];
  let decls = "";
  let i = 0;
  while (i < body.length) {
    const at = body.indexOf("@", i);
    if (at === -1) {
      decls += body.slice(i);
      break;
    }
    decls += body.slice(i, at);
    const open = body.indexOf("{", at);
    const close = open === -1 ? -1 : closingBrace(body, open);
    if (open === -1 || close === -1) break;
    const name = body.slice(at, open).trim();
    if (PAGE_MARGIN_BOXES.test(name)) {
      out.push(
        `${name.toLowerCase()} { ${sanitizeDeclarations(body.slice(open + 1, close), "image", options, removed)} }`,
      );
    } else {
      removed.add("CSS it couldn't read");
    }
    i = close + 1;
  }
  const declarations = sanitizeDeclarations(decls, "image", options, removed);
  return [declarations, ...out].filter(Boolean).join("; ");
}

/** Protects `{{placeholders}}` from the CSS parser (they contain braces). */
function protectPlaceholders(css: string): { css: string; restore: (s: string) => string } {
  const saved: string[] = [];
  const out = css.replace(/\{\{[\s\S]*?\}\}/g, (m) => {
    saved.push(m);
    return `__bkph${saved.length - 1}__`;
  });
  return {
    css: out,
    restore: (s) =>
      s.replace(/__bkph(\d+)__/g, (_m, n) => {
        const value = saved[Number(n)] ?? "";
        // A placeholder can't carry markup into a stylesheet.
        return /^\{\{\s*[#^/]?\s*[\w. ]*\}\}$/.test(value) ? value : "";
      }),
  };
}

/** Never let a stylesheet close its own <style> element. */
function sealCss(css: string): string {
  return css.replace(/</g, "\\3C ").replace(/>/g, "\\3E ");
}

/** Sanitizes a stylesheet. */
export function sanitizeCss(
  input: string,
  options: SanitizeOptions = {},
): { css: string; removed: string[] } {
  const removed = new Set<string>();
  let css = input.replace(/\/\*[\s\S]*?(\*\/|$)/g, "");
  css = css.replace(/<!--|-->/g, "");
  const { css: protectedCss, restore } = protectPlaceholders(css);
  const out = restore(sanitizeRules(protectedCss, options, removed, 0));
  return { css: sealCss(out), removed: [...removed] };
}

/** Sanitizes a `style="…"` attribute's declarations. */
export function sanitizeStyleAttribute(input: string, options: SanitizeOptions = {}): string {
  const removed = new Set<string>();
  const { css, restore } = protectPlaceholders(input.replace(/\/\*[\s\S]*?(\*\/|$)/g, ""));
  return sealCss(restore(sanitizeDeclarations(css, "image", options, removed)));
}

// ---------------------------------------------------------------------------------------------
// HTML

type Attribute = { name: string; value: string | null };
type Tag = { name: string; attributes: Attribute[]; end: number; selfClosing: boolean };

/** Reads an opening tag starting at `<` (index `start`). Null when it never closes. */
function readTag(input: string, start: number): Tag | null {
  let i = start + 1;
  const nameMatch = /^[a-zA-Z][^\s/>]*/.exec(input.slice(i, i + 64));
  if (!nameMatch) return null;
  const name = nameMatch[0].toLowerCase();
  i += nameMatch[0].length;
  const attributes: Attribute[] = [];
  let selfClosing = false;
  while (i < input.length) {
    const c = input[i] ?? "";
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === ">") return { name, attributes, end: i + 1, selfClosing };
    if (c === "/") {
      selfClosing = input[i + 1] === ">";
      i++;
      continue;
    }
    // Attribute name: up to whitespace, /, > or =.
    let j = i;
    if (input[j] === "=") j++; // A leading "=" is part of the name in HTML.
    while (j < input.length && !/[\s/>=]/.test(input[j] ?? "")) j++;
    const attrName = input.slice(i, j).toLowerCase();
    i = j;
    while (i < input.length && /\s/.test(input[i] ?? "")) i++;
    let value: string | null = null;
    if (input[i] === "=") {
      i++;
      while (i < input.length && /\s/.test(input[i] ?? "")) i++;
      const q = input[i];
      if (q === '"' || q === "'") {
        const endQuote = input.indexOf(q, i + 1);
        if (endQuote === -1) return null;
        value = input.slice(i + 1, endQuote);
        i = endQuote + 1;
      } else {
        let k = i;
        while (k < input.length && !/[\s>]/.test(input[k] ?? "")) k++;
        value = input.slice(i, k);
        i = k;
      }
    }
    if (attrName) attributes.push({ name: attrName, value });
  }
  return null;
}

function cleanAttributes(
  tag: string,
  attributes: Attribute[],
  options: SanitizeOptions,
  removed: Set<string>,
): string {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const { name, value } of attributes) {
    if (seen.has(name)) continue;
    seen.add(name);
    if (name.startsWith("on")) {
      removed.add("event handlers (on… attributes)");
      continue;
    }
    const allowed =
      GLOBAL_ATTRIBUTES.has(name) ||
      /^aria-[a-z-]+$/.test(name) ||
      /^data-[a-z0-9-]+$/.test(name) ||
      (TAG_ATTRIBUTES[tag] ?? []).includes(name);
    if (!allowed) {
      removed.add(`the ${name} attribute`);
      continue;
    }
    const raw = decodeEntities(value ?? "");
    let clean: string | null = raw;
    if (name === "src") {
      clean = safeResourceUrl(value ?? "", "image", options);
      if (clean === null) removed.add("images from other sites");
    } else if (name === "href") {
      clean = safeLinkUrl(value ?? "", options);
      if (clean === null) removed.add("links that aren't https, email or phone");
    } else if (name === "style") {
      clean = sanitizeStyleAttribute(raw, options);
    } else if (SIZE_ATTRIBUTES.has(name)) {
      clean = /^[\d.]{1,8}(%|px)?$|^\{\{\s*[\w.]+\s*\}\}$/.test(raw.trim()) ? raw.trim() : null;
    } else if (name === "dir") {
      clean = /^(ltr|rtl|auto)$/i.test(raw.trim()) ? raw.trim().toLowerCase() : null;
    }
    if (clean === null) continue;
    out.push(
      value === null && name === "reversed" ? " reversed" : ` ${name}="${escapeHtml(clean)}"`,
    );
  }
  return out.join("");
}

/**
 * Sanitizes HTML (a whole document or a fragment). `<html>`, `<head>` and `<body>` are unwrapped
 * (the renderer writes its own), `<style>` is kept with its CSS cleaned, and everything else
 * follows the allow-list.
 */
export function sanitizeHtml(input: string, options: SanitizeOptions = {}): SanitizeResult {
  const removed = new Set<string>();
  const out: string[] = [];
  let dropping: { name: string; depth: number } | null = null;
  const n = input.length;
  let i = 0;

  const emitText = (text: string) => {
    if (!dropping && text) out.push(text.replace(/</g, "&lt;").replace(/>/g, "&gt;"));
  };

  while (i < n) {
    const lt = input.indexOf("<", i);
    if (lt === -1) {
      emitText(input.slice(i));
      break;
    }
    emitText(input.slice(i, lt));
    i = lt;

    if (input.startsWith("<!--", i)) {
      const end = input.indexOf("-->", i + 4);
      i = end === -1 ? n : end + 3;
      continue;
    }
    if (input[i + 1] === "!" || input[i + 1] === "?") {
      // Doctype, CDATA, processing instructions: the renderer writes its own doctype.
      const end = input.indexOf(">", i);
      i = end === -1 ? n : end + 1;
      continue;
    }
    if (input[i + 1] === "/") {
      const m = /^<\/([a-zA-Z][^\s/>]*)[^>]*>/.exec(input.slice(i, i + 200));
      if (!m) {
        // "</" that isn't a closing tag: in HTML it's a bogus comment up to ">".
        const end = input.indexOf(">", i);
        i = end === -1 ? n : end + 1;
        continue;
      }
      const name = (m[1] ?? "").toLowerCase();
      i += m[0].length;
      if (dropping) {
        if (name === dropping.name) {
          dropping.depth--;
          if (dropping.depth === 0) dropping = null;
        }
        continue;
      }
      if (ALLOWED_TAGS.has(name) && !VOID_TAGS.has(name) && name !== "style")
        out.push(`</${name}>`);
      continue;
    }

    const tag = /[a-zA-Z]/.test(input[i + 1] ?? "") ? readTag(input, i) : null;
    if (!tag) {
      if (/[a-zA-Z]/.test(input[i + 1] ?? "")) {
        // An opening tag that never closes: drop the rest rather than guess.
        removed.add("an unfinished tag");
        break;
      }
      emitText("<");
      i += 1;
      continue;
    }
    i = tag.end;
    const name = tag.name;

    if (RAW_TEXT_TAGS.has(name)) {
      const closeMatch = new RegExp(`</${name}[\\s/>]`, "i").exec(input.slice(i));
      const contentEnd = closeMatch ? i + closeMatch.index : n;
      const content = input.slice(i, contentEnd);
      const after = closeMatch ? input.indexOf(">", contentEnd) : -1;
      i = after === -1 ? n : after + 1;
      if (dropping) continue;
      if (name === "style") {
        const css = sanitizeCss(content, options);
        for (const r of css.removed) removed.add(r);
        if (css.css.trim()) out.push(`<style>${css.css}</style>`);
      } else if (name === "title") {
        // The renderer sets the title; a template's own is dropped.
      } else {
        removed.add(name === "script" ? "scripts" : `<${name}> elements`);
      }
      continue;
    }

    if (dropping) {
      if (name === dropping.name && !tag.selfClosing) dropping.depth++;
      continue;
    }
    if (DROP_WITH_CONTENT.has(name)) {
      removed.add(`<${name}> elements`);
      if (!tag.selfClosing) dropping = { name, depth: 1 };
      continue;
    }
    if (DROP_VOID.has(name)) {
      removed.add(`<${name}> elements`);
      continue;
    }
    if (name === "html" || name === "head" || name === "body") continue;
    if (!ALLOWED_TAGS.has(name)) {
      removed.add(`<${name}> tags (their text is kept)`);
      continue;
    }
    out.push(`<${name}${cleanAttributes(name, tag.attributes, options, removed)}>`);
  }

  return { html: out.join(""), removed: [...removed] };
}

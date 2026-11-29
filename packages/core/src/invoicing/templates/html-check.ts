import { parseTemplate, TemplateSyntaxError } from "./engine";
import { type SanitizeOptions, sanitizeCss, sanitizeHtml } from "./sanitize";

export type HtmlTemplateCheck = {
  /** The first syntax error ("{{#lines}} is never closed"), which stops the template printing. */
  error: { message: string; field: "html" | "css" } | null;
  /** What the sanitizer will take out, in plain words: printed without, not refused. */
  removed: string[];
};

/**
 * Checks an uploaded HTML template the way the renderer will treat it: the placeholders must
 * parse, and whatever the sanitizer removes is listed so the editor can say so before saving.
 */
export function checkHtmlTemplate(
  html: string,
  css: string | null | undefined,
  options: Pick<SanitizeOptions, "assetPrefixes"> = {},
): HtmlTemplateCheck {
  const sanitize = { ...options, allowPlaceholders: true };
  const removed = new Set<string>(sanitizeHtml(html, sanitize).removed);
  if (css) for (const r of sanitizeCss(css, sanitize).removed) removed.add(r);
  let error: HtmlTemplateCheck["error"] = null;
  for (const [field, source] of [
    ["css", css ?? ""],
    ["html", html],
  ] as const) {
    try {
      parseTemplate(source);
    } catch (e) {
      if (!(e instanceof TemplateSyntaxError)) throw e;
      error = { message: e.message, field };
    }
  }
  return { error, removed: [...removed] };
}

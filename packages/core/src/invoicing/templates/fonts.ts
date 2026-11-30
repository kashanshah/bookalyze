/**
 * The font files templates may use. They ship with the web app under `/invoice-fonts/` (SIL Open
 * Font License, licences beside them) and the PDF renderer serves them from disk, so documents
 * never load fonts from anywhere else.
 */

export const INVOICE_FONT_PATH = "/invoice-fonts/";

export const INVOICE_FONT_FACES: readonly {
  family: string;
  weight: number;
  file: string;
  format: "woff2" | "truetype";
}[] = [
  { family: "Geist", weight: 400, file: "Geist-Regular.woff2", format: "woff2" },
  { family: "Geist", weight: 500, file: "Geist-Medium.woff2", format: "woff2" },
  { family: "Geist", weight: 600, file: "Geist-SemiBold.woff2", format: "woff2" },
  { family: "Geist", weight: 700, file: "Geist-Bold.woff2", format: "woff2" },
  { family: "Geist Mono", weight: 400, file: "GeistMono-Regular.woff2", format: "woff2" },
  { family: "Geist Mono", weight: 500, file: "GeistMono-Medium.woff2", format: "woff2" },
  { family: "Source Serif 4", weight: 400, file: "SourceSerif4-400.woff2", format: "woff2" },
  { family: "Source Serif 4", weight: 600, file: "SourceSerif4-600.woff2", format: "woff2" },
  { family: "Source Serif 4", weight: 700, file: "SourceSerif4-700.woff2", format: "woff2" },
  {
    family: "Noto Sans Arabic",
    weight: 400,
    file: "NotoSansArabic-Regular.ttf",
    format: "truetype",
  },
  { family: "Noto Sans Arabic", weight: 700, file: "NotoSansArabic-Bold.ttf", format: "truetype" },
];

/** File names the PDF renderer may serve. */
export const INVOICE_FONT_FILES: readonly string[] = INVOICE_FONT_FACES.map((f) => f.file);

/** @font-face rules for every face, loading from `base` (a URL ending in "/"). */
export function fontFaceCss(base: string = INVOICE_FONT_PATH): string {
  const root = base.endsWith("/") ? base : `${base}/`;
  return INVOICE_FONT_FACES.map(
    (f) =>
      `@font-face{font-family:"${f.family}";font-weight:${f.weight};font-style:normal;font-display:block;src:url("${root}${f.file}") format("${f.format}")}`,
  ).join("\n");
}

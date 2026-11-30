import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { INVOICE_FONT_FILES } from "@bookalyze/core";
import { PDFDocument, type PDFEmbeddedPage, type PDFImage } from "pdf-lib";
import type { Browser, HTTPRequest } from "puppeteer-core";
import { logWarn } from "@/server/log";

/**
 * Prints a document's HTML (core `renderDocumentHtml`) to PDF with headless Chromium:
 * `@sparticuz/chromium` and `puppeteer-core` on Vercel, the local Chrome in development
 * (`CHROME_PATH`, or the usual install paths).
 *
 * Locked down, because uploaded templates are user HTML:
 * - JavaScript is off.
 * - The page is served from an origin that can't resolve (`.invalid`), and every request is
 *   intercepted: only `data:` URLs and our own template fonts (read from disk) load. Everything
 *   else is refused, so a template can't reach the network or the server's own address.
 * - Timeouts on loading and printing.
 *
 * Chromium is imported only when a PDF is made, so nothing else in the app depends on it.
 */

/** The origin documents are served from inside Chromium. `.invalid` never resolves. */
export const PDF_ORIGIN = "https://document.bookalyze.invalid";
/** Where template fonts load from in the PDF renderer (passed to `renderDocumentHtml`). */
export const PDF_FONT_BASE = `${PDF_ORIGIN}/invoice-fonts/`;
const DOCUMENT_URL = `${PDF_ORIGIN}/document.html`;

const LOAD_TIMEOUT_MS = 15_000;
const PRINT_TIMEOUT_MS = 30_000;

/** A letterhead drawn under every page (or the first), as in the order invoice PDF. */
export type PdfLetterhead = {
  bytes: Uint8Array;
  contentType: string;
  pages: "first" | "all";
};

export type PdfOptions = {
  /** The PDF's title in its properties. */
  title?: string;
  letterhead?: PdfLetterhead | null;
};

export class PdfRenderError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "PdfRenderError";
  }
}

/** Fonts ship in public/invoice-fonts (traced into the PDF functions, see next.config.ts). */
const FONT_DIR = join(process.cwd(), "public/invoice-fonts");
const fontCache = new Map<string, Promise<Buffer>>();
function fontFile(name: string): Promise<Buffer> {
  let file = fontCache.get(name);
  if (!file) {
    file = readFile(join(FONT_DIR, name));
    fontCache.set(name, file);
    file.catch(() => fontCache.delete(name));
  }
  return file;
}

const LOCAL_CHROME_PATHS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];

/** Whether we're on a serverless host (Vercel, Lambda), where the packaged Chromium is used. */
function serverless(): boolean {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

async function localChrome(): Promise<string | null> {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const { access } = await import("node:fs/promises");
  for (const path of LOCAL_CHROME_PATHS) {
    try {
      await access(path);
      return path;
    } catch {
      // Not installed here.
    }
  }
  return null;
}

async function launch(): Promise<Browser> {
  const puppeteer = await import("puppeteer-core");
  const shared = {
    headless: true,
    defaultViewport: { width: 1240, height: 1754 },
    // No GPU or audio; never reuse a profile between documents.
    args: ["--disable-gpu", "--mute-audio", "--no-first-run", "--disable-extensions"],
  };
  if (!serverless()) {
    const executablePath = await localChrome();
    if (!executablePath) {
      throw new PdfRenderError(
        "No Chrome found for PDFs. Install Google Chrome or set CHROME_PATH to a Chrome or Chromium binary.",
      );
    }
    return puppeteer.launch({ ...shared, executablePath });
  }
  const chromium = (await import("@sparticuz/chromium")).default;
  return puppeteer.launch({
    ...shared,
    args: [...chromium.args, ...shared.args],
    executablePath: await chromium.executablePath(),
  });
}

async function handleRequest(request: HTTPRequest, html: string): Promise<void> {
  const url = request.url();
  try {
    if (url === DOCUMENT_URL) {
      await request.respond({ status: 200, contentType: "text/html; charset=utf-8", body: html });
      return;
    }
    if (url.startsWith("data:")) {
      await request.continue();
      return;
    }
    if (url.startsWith(PDF_FONT_BASE)) {
      const name = url.slice(PDF_FONT_BASE.length);
      if (INVOICE_FONT_FILES.includes(name)) {
        const body = await fontFile(name);
        await request.respond({
          status: 200,
          contentType: name.endsWith(".woff2") ? "font/woff2" : "font/ttf",
          body,
        });
        return;
      }
    }
    await request.abort("blockedbyclient");
  } catch (error) {
    // A request already handled (or the page closing) isn't worth failing the PDF over.
    logWarn("pdf.request_failed", { url: url.slice(0, 120) }, error);
  }
}

/** One page of HTML printed to PDF bytes, in an open browser. */
async function printPage(browser: Browser, html: string, options: PdfOptions): Promise<Uint8Array> {
  const page = await browser.newPage();
  try {
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      void handleRequest(request, html);
    });
    await page.goto(DOCUMENT_URL, { waitUntil: "load", timeout: LOAD_TIMEOUT_MS });
    await page.emulateMediaType("print");
    const pdf = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
      // With a letterhead, the page stays transparent so the letterhead shows through.
      omitBackground: Boolean(options.letterhead),
      displayHeaderFooter: false,
      timeout: PRINT_TIMEOUT_MS,
      tagged: true,
    });
    return options.letterhead || options.title ? await finish(pdf, options) : new Uint8Array(pdf);
  } finally {
    await page.close().catch(() => undefined);
  }
}

/** Draws the letterhead under the printed pages, and sets the title. */
async function finish(pdf: Uint8Array, options: PdfOptions): Promise<Uint8Array> {
  const printed = await PDFDocument.load(pdf);
  const letterhead = options.letterhead;
  if (!letterhead) {
    if (options.title) printed.setTitle(options.title);
    printed.setCreator("Bookalyze");
    return printed.save();
  }
  const out = await PDFDocument.create();
  if (options.title) out.setTitle(options.title);
  out.setCreator("Bookalyze");
  let background: { page: PDFEmbeddedPage } | { image: PDFImage } | null = null;
  try {
    if (letterhead.contentType === "application/pdf") {
      const [page] = await out.embedPdf(letterhead.bytes, [0]);
      background = page ? { page } : null;
    } else {
      background = {
        image:
          letterhead.contentType === "image/png"
            ? await out.embedPng(letterhead.bytes)
            : await out.embedJpg(letterhead.bytes),
      };
    }
  } catch (error) {
    // A damaged or encrypted letterhead: the document is still made, on a plain page.
    logWarn("pdf.letterhead_unreadable", {}, error);
  }
  const pages = await out.embedPages(printed.getPages());
  pages.forEach((content, index) => {
    const { width, height } = content;
    const page = out.addPage([width, height]);
    if (background && (index === 0 || letterhead.pages === "all")) {
      if ("page" in background) page.drawPage(background.page, { x: 0, y: 0, width, height });
      else page.drawImage(background.image, { x: 0, y: 0, width, height });
    }
    page.drawPage(content, { x: 0, y: 0, width, height });
  });
  return out.save();
}

/**
 * Runs `fn` with a renderer that prints HTML to PDF, reusing one browser for every document in
 * the call (bulk downloads), and closing it afterwards.
 */
export async function withPdfRenderer<T>(
  fn: (render: (html: string, options?: PdfOptions) => Promise<Uint8Array>) => Promise<T>,
): Promise<T> {
  let browser: Browser;
  try {
    browser = await launch();
  } catch (error) {
    if (error instanceof PdfRenderError) throw error;
    throw new PdfRenderError("The PDF printer couldn't start.", { cause: error });
  }
  try {
    return await fn(async (html, options = {}) => {
      try {
        return await printPage(browser, html, options);
      } catch (error) {
        throw new PdfRenderError("The PDF couldn't be made.", { cause: error });
      }
    });
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/** One HTML document as a PDF. */
export function renderPdf(html: string, options: PdfOptions = {}): Promise<Uint8Array> {
  return withPdfRenderer((render) => render(html, options));
}

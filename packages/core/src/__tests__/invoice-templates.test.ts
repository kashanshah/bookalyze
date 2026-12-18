import { describe, expect, it } from "vitest";
import {
  BUILTIN_DESIGNS,
  BUILTIN_TEMPLATE_NAMES,
  buildRenderModel,
  builtinDesign,
  DEFAULT_DESIGN,
  DOCUMENT_LABELS,
  escapeHtml,
  formatAmount,
  formatDocumentDate,
  formatMoneyText,
  formatPercent,
  formatQuantity,
  INVOICE_FONT_FILES,
  parseDesign,
  parseTemplate,
  type RenderInput,
  renderDocumentHtml,
  renderTemplate,
  STARTER_HTML_TEMPLATE,
  safeLinkUrl,
  safeResourceUrl,
  sampleRenderInput,
  sanitizeCss,
  sanitizeHtml,
  TEMPLATE_PLACEHOLDERS,
  TemplateSyntaxError,
  templatePaths,
  templateView,
} from "../invoicing";

const designHtml = (input: RenderInput, name = "classic") =>
  renderDocumentHtml(buildRenderModel(input), { engine: "design", design: builtinDesign(name) });

// -------------------------------------------------------------------------------------------------
// Engine

describe("template engine", () => {
  it("escapes every value, including triple braces", () => {
    const view = { name: `<img src=x onerror="alert(1)">&'` };
    const escaped = "&lt;img src&#61;x onerror&#61;&quot;alert(1)&quot;&gt;&amp;&#39;";
    expect(renderTemplate("{{name}}", view)).toBe(escaped);
    expect(renderTemplate("{{{name}}}", view)).toBe(escaped);
    expect(renderTemplate("{{&name}}", view)).toBe(escaped);
  });

  it("reads nested paths and missing values as empty", () => {
    expect(renderTemplate("{{a.b.c}}|{{a.x}}|{{nope.deep}}", { a: { b: { c: "1" } } })).toBe("1||");
  });

  it("repeats lists and looks up the outer context", () => {
    const out = renderTemplate("{{#lines}}[{{name}}·{{currency}}]{{/lines}}", {
      currency: "AED",
      lines: [{ name: "A" }, { name: "B" }],
    });
    expect(out).toBe("[A·AED][B·AED]");
  });

  it("supports {{.}} for plain lists", () => {
    expect(renderTemplate("{{#xs}}[{{.}}]{{/xs}}", { xs: ["a", "<b>"] })).toBe("[a][&lt;b&gt;]");
  });

  it("supports if / else / unless / inverted sections", () => {
    const t =
      "{{#if paid}}Paid{{else}}Due{{/if}}|{{^items}}none{{/items}}|{{#unless x}}u{{/unless}}";
    expect(renderTemplate(t, { paid: true, items: [] })).toBe("Paid|none|u");
    expect(renderTemplate(t, { paid: false, items: [1], x: "y" })).toBe("Due||");
  });

  it("treats empty strings, zero-length lists and false as falsy", () => {
    expect(
      renderTemplate("{{#a}}x{{/a}}{{#b}}y{{/b}}{{#c}}z{{/c}}", { a: "", b: [], c: false }),
    ).toBe("");
  });

  it("drops comments", () => {
    expect(renderTemplate("a{{! a comment }}b", {})).toBe("ab");
  });

  it("does not read prototype properties", () => {
    expect(renderTemplate("{{constructor}}{{__proto__}}{{toString}}", {})).toBe("");
  });

  it("rejects broken templates with a clear error", () => {
    expect(() => parseTemplate("{{#a}}x")).toThrow(TemplateSyntaxError);
    expect(() => parseTemplate("{{#a}}x{{/b}}")).toThrow(TemplateSyntaxError);
    expect(() => parseTemplate("x{{/a}}")).toThrow(TemplateSyntaxError);
    expect(() => parseTemplate("{{#if a}}x{{/a}}")).toThrow(TemplateSyntaxError);
  });

  it("limits nesting depth", () => {
    const deep = `${"{{#a}}".repeat(30)}x${"{{/a}}".repeat(30)}`;
    expect(() => parseTemplate(deep)).toThrow(TemplateSyntaxError);
  });

  it("lists the paths a template uses", () => {
    const paths = templatePaths("{{invoice.number}} {{#lines}}{{description}}{{/lines}}");
    expect(paths).toContain("invoice.number");
    expect(paths).toContain("lines");
    expect(paths.some((p) => p.endsWith("description"))).toBe(true);
  });
});

// -------------------------------------------------------------------------------------------------
// Sanitizer

const XSS_CORPUS = [
  `<script>alert(1)</script>`,
  `<SCRIPT SRC=http://evil.example/x.js></SCRIPT>`,
  `<img src=x onerror=alert(1)>`,
  `<img src="javascript:alert(1)">`,
  `<img src="  JaVaScRiPt:alert(1)">`,
  `<img src="jav&#x09;ascript:alert(1)">`,
  `<img src="jav&#97;script:alert(1)">`,
  `<a href="javascript:alert(1)">x</a>`,
  `<a href="vbscript:msgbox(1)">x</a>`,
  `<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">x</a>`,
  `<svg onload=alert(1)><circle/></svg>`,
  `<svg><script>alert(1)</script></svg>`,
  `<math><mi xlink:href="javascript:alert(1)">x</mi></math>`,
  `<iframe src="https://evil.example"></iframe>`,
  `<iframe srcdoc="<script>alert(1)</script>"></iframe>`,
  `<object data="https://evil.example/x.swf"></object>`,
  `<embed src="https://evil.example/x.swf">`,
  `<link rel="stylesheet" href="https://evil.example/x.css">`,
  `<meta http-equiv="refresh" content="0;url=https://evil.example">`,
  `<base href="https://evil.example/">`,
  `<form action="https://evil.example"><input name="x"><button>Go</button></form>`,
  `<div onclick="alert(1)" onmouseover="alert(2)">x</div>`,
  `<div style="background:url(https://evil.example/track.png)">x</div>`,
  `<div style="background:url('javascript:alert(1)')">x</div>`,
  `<div style="width:expression(alert(1))">x</div>`,
  `<div style="behavior:url(x.htc)">x</div>`,
  `<div style="-moz-binding:url(x.xml#xss)">x</div>`,
  `<div style="background:u\\72l(https://evil.example/x.png)">x</div>`,
  `<style>@import url(https://evil.example/x.css);</style>`,
  `<style>@import 'https://evil.example/x.css';</style>`,
  `<style>body{background:url(https://evil.example/x.png)}</style>`,
  `<style>@font-face{font-family:x;src:url(https://evil.example/f.woff2)}</style>`,
  `<style></style><script>alert(1)</script>`,
  `<style>x{}</style ><img src=x onerror=alert(1)>`,
  `<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>`,
  `<template><script>alert(1)</script></template>`,
  `<textarea><script>alert(1)</script></textarea>`,
  `<title><script>alert(1)</script></title>`,
  `<!--><img src=x onerror=alert(1)>-->`,
  `<img src=x onerror\u000c=alert(1)>`,
  `<img/src=x/onerror=alert(1)>`,
  `<video src=x onerror=alert(1)></video>`,
  `<audio src=x onerror=alert(1)></audio>`,
  `<body onload=alert(1)>`,
  `<details open ontoggle=alert(1)>`,
  `<img srcset="https://evil.example/a.png 1x">`,
  `<p style="color:red</style><script>alert(1)</script>">x</p>`,
  `<div style="background-image:image-set(url(https://evil.example/x.png) 1x)">x</div>`,
];

const DANGEROUS = [
  /<script/i,
  /<iframe/i,
  /<object/i,
  /<embed/i,
  /<link/i,
  /<meta/i,
  /<base/i,
  /<form/i,
  /<svg/i,
  /<math/i,
  /<input/i,
  /\son[a-z]+\s*=/i,
  /javascript:/i,
  /vbscript:/i,
  /expression\s*\(/i,
  /evil\.example/i,
  /@import/i,
  /-moz-binding/i,
  /behavior\s*:/i,
  /srcdoc/i,
  /srcset/i,
];

describe("sanitizeHtml", () => {
  it.each(XSS_CORPUS)("neutralises %s", (input) => {
    const { html } = sanitizeHtml(input);
    for (const pattern of DANGEROUS) expect(html).not.toMatch(pattern);
  });

  it("keeps ordinary markup and inline styles", () => {
    const { html, removed } = sanitizeHtml(
      `<table class="lines"><tr><td style="color:#333;text-align:end">1</td></tr></table><p><strong>Hi</strong></p>`,
    );
    expect(html).toContain(`<table class="lines">`);
    expect(html).toMatch(/style="color: ?#333; ?text-align: ?end"/);
    expect(html).toContain("<strong>Hi</strong>");
    expect(removed).toEqual([]);
  });

  it("keeps data: images and our own assets, drops the rest", () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    const opts = { assetPrefixes: ["https://app.bookalyze.com/invoice-assets/"] };
    expect(sanitizeHtml(`<img src="${png}">`, opts).html).toContain(
      "data:image/png;base64,iVBORw0KGgo",
    );
    expect(
      sanitizeHtml(`<img src="https://app.bookalyze.com/invoice-assets/a.png">`, opts).html,
    ).toContain("invoice-assets/a.png");
    expect(
      sanitizeHtml(`<img src="https://app.bookalyze.com/invoice-assets/../api/x">`, opts).html,
    ).not.toContain("api/x");
    expect(sanitizeHtml(`<img src="data:image/svg+xml;base64,PHN2Zz4=">`, opts).html).not.toContain(
      "svg+xml",
    );
  });

  it("says what it removed", () => {
    expect(sanitizeHtml("<script>x</script><p onclick='x'>y</p>").removed.length).toBeGreaterThan(
      0,
    );
  });

  it("keeps whole-value placeholders in links only when asked", () => {
    const input = `<img src="{{brand.logoUrl}}"><a href="{{payment.payNowUrl}}">Pay</a>`;
    expect(sanitizeHtml(input, { allowPlaceholders: true }).html).toContain("{{brand.logoUrl}}");
    expect(sanitizeHtml(input).html).not.toContain("{{brand.logoUrl}}");
  });
});

describe("URL rules", () => {
  it("only loads data: images and asset prefixes", () => {
    expect(safeResourceUrl("data:image/png;base64,AAAA", "image")).not.toBeNull();
    expect(safeResourceUrl("https://evil.example/x.png", "image")).toBeNull();
    expect(safeResourceUrl("//evil.example/x.png", "image")).toBeNull();
    expect(safeResourceUrl("/api/o/x/secret", "image")).toBeNull();
    expect(safeResourceUrl("data:text/html,x", "image")).toBeNull();
  });

  it("allows plain links, never script ones", () => {
    expect(safeLinkUrl("https://example.com/pay")).not.toBeNull();
    expect(safeLinkUrl("mailto:a@example.com")).not.toBeNull();
    expect(safeLinkUrl("javascript:alert(1)")).toBeNull();
    expect(safeLinkUrl("data:text/html,x")).toBeNull();
  });
});

describe("sanitizeCss", () => {
  it("drops @import and outside urls, keeps the rest", () => {
    const { css, removed } = sanitizeCss(
      `@import url(x.css); .a{color:red;background:url(https://evil.example/x.png)} @media print{.b{display:none}} @page{size:A4;margin:12mm}`,
    );
    expect(css).not.toMatch(/@import|evil/);
    expect(css).toMatch(/color: ?red/);
    expect(css).toContain("@media print");
    expect(css).toContain("@page");
    expect(removed.length).toBeGreaterThan(0);
  });

  it("can't break out of a style element", () => {
    expect(sanitizeCss(`.a{content:"</style><script>alert(1)</script>"}`).css).not.toContain(
      "</style",
    );
  });
});

// -------------------------------------------------------------------------------------------------
// Formatting

describe("formatting", () => {
  it("rounds to the currency's minor units", () => {
    expect(formatAmount("1250", "AED")).toBe("1,250.00");
    expect(formatAmount("1250.5", "KWD")).toBe("1,250.500");
    expect(formatAmount("1250.4567", "KWD")).toBe("1,250.457");
    expect(formatAmount("1250.5", "JPY")).toBe("1,251");
    expect(formatAmount("1234567.891", "USD")).toBe("1,234,567.89");
    expect(formatAmount("-10", "USD")).toBe("-10.00");
    expect(formatAmount("10", "USD", { signed: true })).toBe("-10.00");
    expect(formatAmount("0", "USD", { signed: true })).toBe("0.00");
  });

  it("prints money with the ISO code", () => {
    expect(formatMoneyText("1250", "AED")).toBe("AED 1,250.00");
    expect(formatMoneyText("-5", "KWD")).toBe("-KWD 5.000");
  });

  it("trims quantities and percentages", () => {
    expect(formatQuantity("2.0000")).toBe("2");
    expect(formatQuantity("1.5")).toBe("1.5");
    expect(formatQuantity("12500")).toBe("12,500");
    expect(formatPercent("9.975")).toBe("9.975%");
    expect(formatPercent("5.0000")).toBe("5%");
  });

  it("prints dates in a language-neutral way", () => {
    expect(formatDocumentDate("2026-10-07")).toBe("7 Oct 2026");
    expect(formatDocumentDate(null)).toBe("");
  });
});

// -------------------------------------------------------------------------------------------------
// Render model

describe("buildRenderModel", () => {
  it("formats an AED tax invoice", () => {
    const model = buildRenderModel(sampleRenderInput());
    expect(model.title).toBe("Tax invoice");
    expect(model.titleArabic).toBe("فاتورة ضريبية");
    expect(model.number).toBe("INV-0042");
    expect(model.isDraft).toBe(false);
    expect(model.showPrices).toBe(true);
    // 4500 + 24 × 180 × 0.9 (3888) + 2 × 1250 = 10,888; shipping 75; VAT 5% on 10,963.
    expect(model.totals.subtotal).toBe("AED 10,888.00");
    expect(model.totals.shipping).toBe("AED 75.00");
    expect(model.totals.taxTotal).toBe("AED 548.15");
    expect(model.totals.total).toBe("AED 11,511.15");
    expect(model.totals.taxes).toHaveLength(1);
    expect(model.totals.taxes[0]?.label).toContain("VAT");
    expect(model.lines.filter((l) => l.priced).map((l) => l.position)).toEqual(["1", "2", "3"]);
    expect(model.dates.issue).toBe("29 Nov 2026");
  });

  it("uses 3 decimals for KWD and none for JPY", () => {
    expect(buildRenderModel(sampleRenderInput({ currency: "KWD" })).totals.total).toBe(
      "KWD 11,511.150",
    );
    expect(buildRenderModel(sampleRenderInput({ currency: "JPY" })).totals.total).toMatch(
      /^JPY 11,51\d$/,
    );
  });

  it("takes tax out of inclusive prices", () => {
    const input = sampleRenderInput();
    input.document.taxMode = "inclusive";
    input.document.shipping = null;
    input.lines = [
      {
        type: "item",
        description: "Lamp",
        quantity: "1",
        unit: null,
        unitPrice: "105",
        discount: null,
        taxes: input.lines[1]?.taxes ?? [],
      },
    ];
    const model = buildRenderModel(input);
    expect(model.taxInclusive).toBe(true);
    expect(model.totals.total).toBe("AED 105.00");
    expect(model.totals.taxTotal).toBe("AED 5.00");
  });

  it("shows a draft as Draft with a stamp", () => {
    const model = buildRenderModel(sampleRenderInput({ status: "draft" }));
    expect(model.isDraft).toBe(true);
    expect(model.number).toBe("Draft");
    expect(model.stamp?.label.en).toBe("Draft");
  });

  it("hides prices on a delivery note", () => {
    const model = buildRenderModel(sampleRenderInput({ kind: "delivery_note" }));
    expect(model.showPrices).toBe(false);
    expect(model.title).toBe("Delivery note");
  });

  it("titles a credit note and its total", () => {
    const model = buildRenderModel(sampleRenderInput({ kind: "credit_note" }));
    expect(model.title).toBe("Credit note");
    expect(model.totals.totalLabel.en).toBe(DOCUMENT_LABELS.totalCredit.en);
    expect(model.totals.payable).toBe(false);
  });

  it("calls an unregistered seller's invoice an invoice", () => {
    const model = buildRenderModel(sampleRenderInput({ registered: false }));
    expect(model.title).toBe("Invoice");
    expect(model.totals.hasTax).toBe(false);
  });

  it("uses Canadian tax names", () => {
    const model = buildRenderModel(sampleRenderInput({ countryCode: "CA", currency: "CAD" }));
    expect(model.totals.taxes[0]?.label).toContain("HST");
  });

  it("applies custom labels", () => {
    const input = sampleRenderInput();
    input.settings.labels = { "Bill to": "Invoice to" };
    expect(buildRenderModel(input).labels.billTo).toBe("Invoice to");
  });

  it("ignores malformed document data", () => {
    const input = sampleRenderInput();
    input.document.data = { shipTo: 5, export: "x", order: [1] } as unknown as Record<
      string,
      unknown
    >;
    expect(() => buildRenderModel(input)).not.toThrow();
  });
});

// -------------------------------------------------------------------------------------------------
// Designs

describe("parseDesign", () => {
  it("accepts every built-in design unchanged", () => {
    for (const name of BUILTIN_TEMPLATE_NAMES) {
      const parsed = parseDesign(BUILTIN_DESIGNS[name]);
      expect(parsed.ok, name).toBe(true);
      if (parsed.ok) expect(parsed.design).toEqual(BUILTIN_DESIGNS[name]);
    }
  });

  it("fills defaults and drops unknown values", () => {
    const parsed = parseDesign({
      version: 1,
      font: "comic-sans",
      colors: { accent: "red" },
      blocks: [{ type: "lines" }, { type: "nope" }],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.design.font).toBe(DEFAULT_DESIGN.font);
    expect(parsed.design.colors.accent).toBeNull();
    expect(parsed.design.blocks.map((b) => b.type)).toContain("lines");
    expect(parsed.design.blocks.map((b) => b.type)).toContain("totals");
    expect(parsed.problems.length).toBeGreaterThan(0);
  });

  it("rejects other versions and non-objects", () => {
    expect(parseDesign({ version: 2 }).ok).toBe(false);
    expect(parseDesign("x").ok).toBe(false);
  });
});

describe("built-in templates", () => {
  it.each(BUILTIN_TEMPLATE_NAMES)("%s renders a complete, script-free document", (name) => {
    const html = designHtml(sampleRenderInput(), name);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("INV-0042");
    expect(html).toContain("11,511.15");
    expect(html).toContain("Atlas Interiors");
    expect(html).toContain("@page");
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/\son[a-z]+=/i);
    expect(html).toContain("Made with Bookalyze");
  });

  it.each(BUILTIN_TEMPLATE_NAMES)("%s leaves prices off a delivery note", (name) => {
    const html = designHtml(sampleRenderInput({ kind: "delivery_note" }), name);
    expect(html).toContain("Delivery note");
    expect(html).not.toContain("1,250.00");
    expect(html).not.toContain("4,500.00");
  });

  it("prints Arabic labels in the bilingual template", () => {
    const html = designHtml(sampleRenderInput(), "bilingual");
    expect(html).toMatch(/direction: ?rtl/);
    expect(html).toContain(`class="ar"`);
    expect(html).toContain("فاتورة ضريبية");
    expect(html).toContain("سامبل للتجارة");
  });

  it("escapes document text", () => {
    const input = sampleRenderInput();
    input.document.notes = `<script>alert(1)</script>`;
    input.contact = {
      name: `<img src=x onerror=alert(1)>`,
      email: null,
      phone: null,
      taxNumber: null,
      address: null,
    };
    const html = designHtml(input);
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain(escapeHtml("<script>"));
  });

  it("drops the badge when Pro allows it and the design turns it off", () => {
    const input = sampleRenderInput();
    input.settings.forceBadge = false;
    const design = { ...builtinDesign("classic"), badge: false };
    const html = renderDocumentHtml(buildRenderModel(input), { engine: "design", design });
    expect(html).not.toContain("Made with Bookalyze");
  });

  it("prints no badge on a built-in design with Pro, and always without it", () => {
    for (const name of ["classic", "modern"] as const) {
      const pro = sampleRenderInput();
      pro.settings.forceBadge = false;
      const template = { engine: "design" as const, design: builtinDesign(name) };
      expect(renderDocumentHtml(buildRenderModel(pro), template)).not.toContain("Made with");
      const free = sampleRenderInput();
      free.settings.forceBadge = true;
      expect(renderDocumentHtml(buildRenderModel(free), template)).toContain("Made with");
    }
  });

  it("sets the page size", () => {
    const design = {
      ...builtinDesign("modern"),
      page: { ...builtinDesign("modern").page, size: "Letter" as const },
    };
    const html = renderDocumentHtml(buildRenderModel(sampleRenderInput()), {
      engine: "design",
      design,
    });
    expect(html).toMatch(/size:\s*Letter/);
  });

  it("loads fonts only from the given base", () => {
    const html = renderDocumentHtml(
      buildRenderModel(sampleRenderInput()),
      { engine: "design", design: builtinDesign("classic") },
      { fontBaseUrl: "https://document.bookalyze.invalid/invoice-fonts/" },
    );
    const urls = [...html.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1] ?? "");
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(
        url.startsWith("https://document.bookalyze.invalid/invoice-fonts/") ||
          url.startsWith("data:"),
      ).toBe(true);
    }
    expect(INVOICE_FONT_FILES.length).toBeGreaterThan(0);
  });
});

// -------------------------------------------------------------------------------------------------
// HTML templates

describe("HTML templates", () => {
  const model = buildRenderModel(sampleRenderInput());

  it("renders the starter template", () => {
    const html = renderDocumentHtml(model, { engine: "html", ...STARTER_HTML_TEMPLATE });
    expect(html).toContain("INV-0042");
    expect(html).toContain("Atlas Interiors");
    expect(html).toContain("11,511.15");
    expect(html).not.toMatch(/<script/i);
  });

  it("sanitizes uploaded markup and filled-in values", () => {
    const input = sampleRenderInput();
    input.contact = {
      name: `"><script>alert(1)</script>`,
      email: null,
      phone: null,
      taxNumber: null,
      address: null,
    };
    const html = renderDocumentHtml(buildRenderModel(input), {
      engine: "html",
      html: `<h1 onclick="x">{{invoice.number}}</h1><p>{{customer.name}}</p><script>alert(2)</script><img src="https://evil.example/x.png">`,
      css: `@import url(https://evil.example/x.css); h1{color:red}`,
    });
    expect(html).toContain("INV-0042");
    const body = html.slice(html.indexOf("<body"));
    for (const pattern of DANGEROUS) expect(body).not.toMatch(pattern);
    expect(html).not.toMatch(/evil\.example|@import|<script/i);
  });

  it("shows a syntax error instead of failing", () => {
    const html = renderDocumentHtml(model, { engine: "html", html: "{{#lines}}x" });
    expect(html).toContain("This template has a problem.");
  });

  it("documents every top-level placeholder group the view provides", () => {
    const view = templateView(model) as Record<string, unknown>;
    const documented = new Set(TEMPLATE_PLACEHOLDERS.map((p) => p.path.split(".")[0]));
    for (const key of Object.keys(view)) expect(documented, key).toContain(key);
    for (const p of TEMPLATE_PLACEHOLDERS.filter((x) => !x.within)) {
      const [head] = p.path.split(".");
      expect(Object.keys(view), p.path).toContain(head);
    }
  });
});

describe("a business customer's contact person", () => {
  it("prints Attn: under the business name, in designs and HTML templates", () => {
    const input = sampleRenderInput();
    expect(buildRenderModel(input).customer?.contactName).toBe("Layla Haddad");
    expect(designHtml(input)).toContain("Attn: Layla Haddad");
    const html = renderDocumentHtml(buildRenderModel(input), {
      engine: "html",
      ...STARTER_HTML_TEMPLATE,
    });
    expect(html).toContain("Attn: Layla Haddad");
  });

  it("prints nothing extra without one", () => {
    const input = sampleRenderInput();
    const contact = input.contact ? { ...input.contact, contactName: null } : null;
    expect(designHtml({ ...input, contact })).not.toContain("Attn:");
  });

  it("keeps the contact person an issued document was printed with", () => {
    const input = sampleRenderInput();
    const data = {
      ...input.document.data,
      customer: { name: "Atlas Interiors", contactName: "Omar Saleh" },
    };
    const model = buildRenderModel({ ...input, document: { ...input.document, data } });
    expect(model.customer?.contactName).toBe("Omar Saleh");
  });
});

describe("ways to pay", () => {
  const withMethods = (methods: unknown[]) => {
    const design = builtinDesign("classic");
    const blocks = design.blocks.map((b) =>
      b.type === "payment" ? { type: "payment", methods } : b,
    );
    const parsed = parseDesign({ ...design, blocks });
    if (!parsed.ok) throw new Error("design didn't parse");
    return parsed.design;
  };
  const render = (methods: unknown[], input = sampleRenderInput()) =>
    renderDocumentHtml(buildRenderModel(input), { engine: "design", design: withMethods(methods) });
  const settingsLine = "Bank transfer to Sample Bank";

  it("prints each way to pay in order, with its heading", () => {
    const html = render([
      { kind: "text", title: "ACH transfer", details: "Routing 000000000\nAccount 1234" },
      { kind: "card", title: "Pay by credit or debit card" },
      { kind: "text", title: "SWIFT transfer", details: "SWIFT SAMPUS33" },
    ]);
    const ach = html.indexOf("ACH transfer");
    const card = html.indexOf("Pay by credit or debit card");
    const swift = html.indexOf("SWIFT transfer");
    expect(ach).toBeGreaterThan(-1);
    expect(card).toBeGreaterThan(ach);
    expect(swift).toBeGreaterThan(card);
    expect(html).toContain("Routing 000000000");
    expect(html).not.toContain(settingsLine);
  });

  it("leaves out a card link when card payments aren't on", () => {
    const input = sampleRenderInput();
    const off = { ...input, settings: { ...input.settings, payNow: null } };
    const html = render(
      [
        { kind: "card", title: "Pay by card" },
        { kind: "text", title: "Wire", details: "IBAN X" },
      ],
      off,
    );
    expect(html).not.toContain("Pay by card");
    expect(html).toContain("Wire");
  });

  it("prints no section when nothing in it has anything to show", () => {
    expect(render([{ kind: "text", title: "Empty", details: "  " }])).not.toContain(
      'class="block payment',
    );
  });

  it("turns designs saved with the old switches into the same two entries", () => {
    const design = builtinDesign("classic");
    const blocks = design.blocks.map((b) =>
      b.type === "payment" ? { type: "payment", showInstructions: true, showPayNow: false } : b,
    );
    const parsed = parseDesign({ ...design, blocks });
    expect(parsed.ok).toBe(true);
    const block = parsed.ok ? parsed.design.blocks.find((b) => b.type === "payment") : null;
    expect(block && "methods" in block ? block.methods : null).toEqual([
      { kind: "settings", title: "" },
    ]);
    expect(render([{ kind: "settings", title: "" }])).toContain(settingsLine);
  });
});

describe("the preview matches the PDF", () => {
  it("labels the page size, so the preview frame can be drawn at it", () => {
    const letter = {
      ...builtinDesign("classic"),
      page: { ...builtinDesign("classic").page, size: "Letter" as const },
    };
    const html = renderDocumentHtml(buildRenderModel(sampleRenderInput()), {
      engine: "design",
      design: letter,
    });
    expect(html).toContain('<meta name="page-size" content="215.9x279.4">');
    expect(designHtml(sampleRenderInput())).toContain('<meta name="page-size" content="210x297">');
  });

  it("draws the on-screen badge in the bottom-left margin, as the PDF prints it", () => {
    const input = sampleRenderInput();
    const html = designHtml(input);
    expect(html).toContain("@bottom-left");
    expect(html).toMatch(/\.badge \{ display: flex;[^}]*position: absolute; left: /);
    expect(html).toContain(
      '<div class="badge" aria-hidden="true">Made with Bookalyze · Free invoicing</div>',
    );
  });
});

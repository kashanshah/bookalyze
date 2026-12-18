import { existsSync } from "node:fs";
import { join } from "node:path";
import { formatMoneyText, INVOICE_FONT_FILES } from "@bookalyze/core";
import { describe, expect, it } from "vitest";
import { SAMPLES, TEMPLATES } from "../content/invoicing";
import {
  draftDocument,
  draftFrom,
  GENERATOR_ACCENTS,
  type GeneratorDraft,
  paperTotals,
  sampleDocument,
  upgradeDraft,
} from "./invoice";
import { builtinName, paperRenderModel, renderPaperHtml } from "./invoice-render";

const filled = (draft: GeneratorDraft): GeneratorDraft => ({
  ...draft,
  issueDate: "2026-11-29",
  dueDate: "2026-12-29",
});

describe("the site's invoices, drawn by the app's renderer", () => {
  it("gives the generator's form the same exact totals as core's maths", () => {
    for (const sample of SAMPLES) {
      const doc = draftDocument(filled(draftFrom(sample, "classic")));
      const totals = paperTotals(doc);
      const model = paperRenderModel(doc, { template: "classic" });
      expect(model.totals.subtotal, sample.id).toBe(formatMoneyText(totals.net, doc.currency));
      expect(model.totals.taxTotal, sample.id).toBe(formatMoneyText(totals.taxTotal, doc.currency));
      expect(model.totals.total, sample.id).toBe(formatMoneyText(totals.total, doc.currency));
      expect(model.lines.length).toBe(doc.lines.length);
    }
    const uae = SAMPLES.find((s) => s.id === "uae");
    if (!uae) throw new Error("missing sample");
    const model = paperRenderModel(draftDocument(filled(draftFrom(uae, "bilingual"))), {
      template: "bilingual",
    });
    expect(model.totals.total).toBe("AED 4,441.50");
    expect(model.totals.taxes[0]?.label).toBe("VAT 5%");
  });

  it("treats half-typed numbers as zero instead of failing", () => {
    const sample = SAMPLES[0];
    if (!sample) throw new Error("missing sample");
    const draft = filled(draftFrom(sample, "classic"));
    const doc = draftDocument({
      ...draft,
      taxRate: "5.",
      lines: [{ description: "", quantity: "1.2.3", unitPrice: "" }],
    });
    const model = paperRenderModel(doc, { template: "classic" });
    expect(model.totals.total).toBe(`${doc.currency} 0.00`);
    expect(model.lines[0]?.description).toBe("Item");
  });

  it("prints Made with Bookalyze unless it's turned off", () => {
    const sample = SAMPLES[2];
    if (!sample) throw new Error("missing sample");
    for (const t of TEMPLATES) {
      const html = renderPaperHtml(sampleDocument(sample), { template: t.id }, "/fonts/");
      expect(html, t.id).toContain("Made with Bookalyze · Free invoicing");
      expect(html, t.id).toContain('url("/fonts/Geist-Regular.woff2")');
      const plain = renderPaperHtml(
        sampleDocument(sample),
        { template: t.id, badge: false },
        "/fonts/",
      );
      expect(plain, t.id).not.toContain("Made with");
    }
  });

  it("prints what was typed: names, tax numbers, accent and title", () => {
    const uae = SAMPLES.find((s) => s.id === "uae");
    if (!uae) throw new Error("missing sample");
    const draft = { ...filled(draftFrom(uae, "bold")), accent: GENERATOR_ACCENTS[3].value };
    const html = renderPaperHtml(draftDocument(draft), {
      template: draft.template,
      accent: draft.accent,
    });
    expect(html).toContain("Northwind Gulf FZ-LLC");
    expect(html).toContain("TRN 100234567800003");
    expect(html).toContain("TRN 100987654300003");
    expect(html).toContain("Tax invoice");
    expect(html).toContain("INV-0001");
    expect(html).toContain(`--accent: ${GENERATOR_ACCENTS[3].value}`);
    expect(html).not.toContain("Not registered");
  });

  it("stamps a paid invoice and shows nothing left to pay", () => {
    const uk = SAMPLES.find((s) => s.id === "uk");
    if (!uk) throw new Error("missing sample");
    const model = paperRenderModel(sampleDocument(uk), { template: "classic", status: "paid" });
    expect(model.stamp?.tone).toBe("success");
    expect(model.totals.balance).toBe("GBP 0.00");
    expect(paperRenderModel(sampleDocument(uk), { template: "classic" }).stamp).toBeNull();
  });

  it("names the Amazon template as the app does and prints the order", () => {
    expect(builtinName("amazon")).toBe("amazon_order");
    expect(builtinName("modern")).toBe("modern");
    const uae = SAMPLES[0];
    if (!uae) throw new Error("missing sample");
    const html = renderPaperHtml(sampleDocument(uae), {
      template: "amazon",
      order: { id: "406-2281943-7710326", marketplace: "Amazon.ae" },
    });
    expect(html).toContain("406-2281943-7710326");
    expect(html).toContain("Amazon.ae");
  });

  it("serves every template font itself", () => {
    const dir = join(import.meta.dirname, "../../public/invoice-fonts");
    for (const file of INVOICE_FONT_FILES) expect(existsSync(join(dir, file)), file).toBe(true);
  });

  it("moves drafts saved with an old oklch accent to a hex one", () => {
    const sample = SAMPLES[0];
    if (!sample) throw new Error("missing sample");
    const old = { ...draftFrom(sample, "classic"), accent: "oklch(0.51 0.18 275)" };
    expect(upgradeDraft(old).accent).toBe(GENERATOR_ACCENTS[0].value);
    const teal = { ...old, accent: GENERATOR_ACCENTS[1].value };
    expect(upgradeDraft(teal)).toBe(teal);
  });
});

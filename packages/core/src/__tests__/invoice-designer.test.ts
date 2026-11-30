import { describe, expect, it } from "vitest";
import {
  addableBlocks,
  addBlock,
  BUILTIN_DESIGNS,
  buildRenderModel,
  canRemoveBlock,
  checkHtmlTemplate,
  DEFAULT_DESIGN,
  DESIGN_LIMITS,
  moveBlock,
  parseDesign,
  removeBlock,
  renderDocumentHtml,
  STARTER_HTML_TEMPLATE,
  sampleRenderInput,
  updateBlock,
} from "../index";

const types = (d: typeof DEFAULT_DESIGN) => d.blocks.map((b) => b.type);

describe("the template designer's edits", () => {
  it("moves a block, clamped to the ends", () => {
    const moved = moveBlock(DEFAULT_DESIGN, 0, 2);
    expect(types(moved).slice(0, 3)).toEqual(["parties", "meta", "header"]);
    expect(types(moveBlock(DEFAULT_DESIGN, 1, -5))[0]).toBe("parties");
    expect(moveBlock(DEFAULT_DESIGN, 0, 0)).toBe(DEFAULT_DESIGN);
    expect(moveBlock(DEFAULT_DESIGN, 99, 0)).toBe(DEFAULT_DESIGN);
  });

  it("never removes the lines or the totals", () => {
    const lines = DEFAULT_DESIGN.blocks.findIndex((b) => b.type === "lines");
    expect(canRemoveBlock(DEFAULT_DESIGN, lines)).toBe(false);
    expect(removeBlock(DEFAULT_DESIGN, lines)).toBe(DEFAULT_DESIGN);
    expect(types(removeBlock(DEFAULT_DESIGN, 0))).not.toContain("header");
  });

  it("adds unique blocks once and your own text many times, before the footer", () => {
    expect(addableBlocks(DEFAULT_DESIGN)).toEqual(["custom_text"]);
    const once = addBlock(DEFAULT_DESIGN, "custom_text");
    expect(once.design.blocks[once.index]?.type).toBe("custom_text");
    expect(once.design.blocks[once.index + 1]?.type).toBe("footer");
    const twice = addBlock(once.design, "custom_text", 0);
    expect(twice.index).toBe(1);
    expect(addBlock(DEFAULT_DESIGN, "header").index).toBe(-1);
    const noHeader = removeBlock(DEFAULT_DESIGN, 0);
    expect(addableBlocks(noHeader)).toContain("header");
  });

  it("stops at the block limit", () => {
    let design = DEFAULT_DESIGN;
    for (let i = 0; i < 40; i++) design = addBlock(design, "custom_text").design;
    expect(design.blocks.length).toBe(DESIGN_LIMITS.blocks);
    expect(addableBlocks(design)).toEqual([]);
  });

  it("changes a block's options but never its type", () => {
    const changed = updateBlock(DEFAULT_DESIGN, 0, { layout: "band", type: "footer" } as never);
    expect(changed.blocks[0]).toMatchObject({ type: "header", layout: "band" });
  });

  it("keeps every edit a design that parses unchanged and renders", () => {
    let design = BUILTIN_DESIGNS.modern;
    design = moveBlock(design, 0, 3);
    design = addBlock(design, "custom_text").design;
    design = removeBlock(design, 0);
    const parsed = parseDesign(JSON.parse(JSON.stringify(design)));
    expect(parsed.ok && parsed.problems).toEqual([]);
    expect(parsed.ok && parsed.design).toEqual(design);
    const html = renderDocumentHtml(
      buildRenderModel(sampleRenderInput({ long: true, customFields: true, schedule: true })),
      { engine: "design", design },
    );
    expect(html).toContain("A note for your customers");
  });
});

describe("checking an uploaded HTML template", () => {
  it("passes the starter template untouched", () => {
    const check = checkHtmlTemplate(STARTER_HTML_TEMPLATE.html, STARTER_HTML_TEMPLATE.css);
    expect(check).toEqual({ error: null, removed: [] });
  });

  it("reports an unclosed section and where it is", () => {
    const check = checkHtmlTemplate("<p>{{#lines}}{{description}}</p>", "");
    expect(check.error?.field).toBe("html");
    expect(check.error?.message).toBeTruthy();
  });

  it("lists what the sanitizer takes out, and allows our own asset URLs", () => {
    const prefix = "https://app.example.test/invoice-assets/";
    const check = checkHtmlTemplate(
      `<script>alert(1)</script><img src="${prefix}org/a.png"><img src="https://evil.test/x.png">`,
      "@import url(https://evil.test/a.css); p { color: red }",
      { assetPrefixes: [prefix] },
    );
    expect(check.error).toBeNull();
    expect(check.removed.length).toBeGreaterThanOrEqual(2);
    const ours = checkHtmlTemplate(`<img src="${prefix}org/a.png">`, "", {
      assetPrefixes: [prefix],
    });
    expect(ours.removed).toEqual([]);
  });
});

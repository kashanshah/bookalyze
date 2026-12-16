import { describe, expect, it } from "vitest";
import {
  codeInfo,
  headingId,
  headingIds,
  ordersApiDoc,
  ordersApiMarkdown,
  ordersApiMarkdownCopy,
} from "./orders-api-doc";

describe("the Orders API guide", () => {
  const markdown = ordersApiMarkdown();
  const doc = ordersApiDoc(markdown);

  it("is split into its sections, without the hand-written contents list", () => {
    expect(doc.title).toBe("Orders API: send your website's orders to Bookalyze");
    expect(doc.sections.map((s) => s.id)).toEqual(
      expect.arrayContaining(["quickstart", "authentication", "endpoints", "code-examples"]),
    );
    expect(doc.intro.some((t) => t.raw.includes("On this page"))).toBe(false);
    expect(doc.intro.some((t) => t.type === "list")).toBe(false);
  });

  it("links only to headings that exist, and no two headings share an anchor", () => {
    const ids = headingIds(doc);
    expect(new Set(ids).size).toBe(ids.length);
    const links = [...markdown.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThan(10);
    expect(links.filter((l) => !ids.includes(l ?? ""))).toEqual([]);
  });

  it("makes anchors as GitHub does", () => {
    expect(headingId("2. Check the connection")).toBe("2-check-the-connection");
    expect(headingId("Retries, rate limits and ordering")).toBe("retries-rate-limits-and-ordering");
    expect(headingId("Order lifecycle, with requests")).toBe("order-lifecycle-with-requests");
  });

  it("has a client in each language for the language switch", () => {
    const code = doc.sections.find((s) => s.id === "code-examples");
    const languages = code?.tokens
      .filter((t) => t.type === "heading")
      .map((t) => ("text" in t ? String(t.text).split(" ")[0] : ""));
    expect(languages).toEqual(["TypeScript", "PHP", "Python"]);
    expect(codeInfo("typescript file=bookalyze.ts")).toEqual({
      lang: "typescript",
      file: "bookalyze.ts",
    });
    expect(codeInfo(undefined)).toEqual({ lang: "", file: null });
  });

  it("is published: no note saying it isn't live, no links into the repository", () => {
    expect(markdown).not.toMatch(/not live yet/i);
    expect(markdown).not.toMatch(/\]\((?!#|https?:)[^)]+\)/);
  });

  it("has a Markdown copy that says where its page is", () => {
    const copy = ordersApiMarkdownCopy("https://example.test");
    expect(copy.split("\n")[0]).toBe(`# ${doc.title}`);
    expect(copy).toContain("https://example.test/developers/orders-api");
  });
});

describe("the orders file in the guide", () => {
  it("lists every column the file reads, and no others", async () => {
    const { ORDERS_FILE_COLUMNS } = await import("@bookalyze/core");
    const markdown = ordersApiMarkdown();
    const section = markdown.slice(
      markdown.indexOf("## Upload an orders file"),
      markdown.indexOf("## Go-live checklist"),
    );
    const listed = [...section.matchAll(/^\| `([A-Za-z]+)` \|/gm)].map((m) => m[1]);
    expect(listed).toEqual(ORDERS_FILE_COLUMNS.map((c) => c.name));
  });
});

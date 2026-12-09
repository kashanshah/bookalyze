import { describe, expect, it } from "vitest";
import { guide } from "../guides";
import { POSTS, post } from ".";

describe("blog", () => {
  it("has unique slugs, real dates and newest first", () => {
    const slugs = POSTS.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const p of POSTS) {
      expect(p.date, p.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(p.sections.length, p.slug).toBeGreaterThan(0);
    }
    const dates = POSTS.map((p) => p.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("links only to guides and posts that exist", () => {
    for (const p of POSTS) {
      for (const slug of p.guides ?? []) expect(guide(slug), `${p.slug} → ${slug}`).toBeDefined();
      for (const slug of p.related ?? []) {
        expect(post(slug), `${p.slug} → ${slug}`).toBeDefined();
        expect(slug).not.toBe(p.slug);
      }
    }
  });

  it("keeps the Kazomo customer story, with one link to Kazomo's own site", () => {
    const story = post("kazomo-customer-story");
    expect(story).toBeDefined();
    const text = JSON.stringify(story?.sections);
    expect(text.match(/\]\(https:\/\/www\.kazomo\.com\)/g)).toHaveLength(1);
  });
});

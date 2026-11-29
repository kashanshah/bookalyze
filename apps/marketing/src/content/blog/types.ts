import type { Block } from "../guides/types";

/**
 * The blog (bookalyze.com/blog): articles about invoicing, tax and getting paid, written to be
 * useful on their own. Posts reuse the guides' blocks (`p`, `list`, `table`, `note`…, with
 * **bold**), so they render and turn into Markdown the same way.
 *
 * Honesty rule (as for guides): say only what Bookalyze does, or what it is launching, in plain
 * words; never invent statistics, customers or quotes; be fair to other products; say when tax
 * rules should be checked with an adviser, and date the facts.
 */
export type Post = {
  slug: string;
  title: string;
  /** One or two sentences: the index card, the page's lead and the meta description. */
  summary: string;
  /** ISO date it was published (YYYY-MM-DD). */
  date: string;
  /** ISO date of the last real update, when there was one. */
  updated?: string;
  /** A short topic shown above the title on the index ("Tax", "Getting paid"). */
  topic: string;
  sections: readonly { heading: string; blocks: readonly Block[] }[];
  /** Guides to read next (slugs in content/guides). */
  guides?: readonly string[];
  /** Other posts to read next. */
  related?: readonly string[];
};

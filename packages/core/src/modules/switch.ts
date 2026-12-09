import { type ModuleKey, moduleForSegment, modules } from "./registry";

/**
 * Switching companies keeps you on the same kind of page: Invoices in one company opens Invoices
 * in the other. What can't carry over is dropped:
 * - a record's page (its ID belongs to the old company) goes up to its list,
 * - create and edit screens go to their list,
 * - filters that name a record (an account, a contact, a search) are dropped; dates, tabs and
 *   statuses stay,
 * - a section the other company doesn't use goes to its home page, with `moved` saying why.
 */

/** Top-level sections that aren't modules, open in every company. */
const ALWAYS_OPEN = new Set(["settings", "help"]);

/** Static route segments are lowercase words with hyphens; anything else is a record's ID. */
const STATIC_SEGMENT = /^[a-z]+(?:-[a-z]+)*$/;

/** Screens that make or change one record. */
const RECORD_SCREENS = new Set(["new", "edit"]);

/** Query parameters that mean the same thing in any company. */
const KEPT_PARAMS = new Set([
  "from",
  "to",
  "status",
  "tab",
  "kind",
  "currency",
  "per",
  "show",
  "archived",
]);

export type SwitchTarget = {
  /** Path under the company, starting with "/" ("/" is its home page). */
  path: string;
  /** Query string without "?", or "". */
  query: string;
  /** Set when the page's module is off in the other company, so the path fell back to home. */
  moved?: ModuleKey;
};

/** `path` is the part after `/o/<slug>`; `query` the search string, with or without "?". */
export function companySwitchTarget(
  path: string,
  query: string,
  activeModules: readonly ModuleKey[],
): SwitchTarget {
  const kept: string[] = [];
  for (const segment of path.split("/").filter(Boolean)) {
    if (RECORD_SCREENS.has(segment) || !STATIC_SEGMENT.test(segment)) break;
    kept.push(segment);
  }
  const home: SwitchTarget = { path: "/", query: "" };
  const [top] = kept;
  if (!top) return home;

  if (!ALWAYS_OPEN.has(top)) {
    const m = moduleForSegment(top);
    if (!m) return home;
    if (!activeModules.includes(m.key)) return { ...home, moved: m.key };
    // A page inside a module that needs another one (Invoicing → Amazon requests needs Commerce).
    const joined = `/${kept.join("/")}`;
    const needs = m.nav.find(
      (item) =>
        item.requiresModule &&
        (joined === item.href || joined.startsWith(`${item.href}/`)) &&
        !activeModules.includes(item.requiresModule),
    )?.requiresModule;
    if (needs) return { path: m.basePath, query: "", moved: needs };
  }

  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  const out = new URLSearchParams();
  for (const [key, value] of params) if (KEPT_PARAMS.has(key)) out.append(key, value);
  return { path: `/${kept.join("/")}`, query: out.toString() };
}

/** The label for a module key in a "doesn't use" notice, or undefined for an unknown key. */
export function switchNoticeLabel(key: string): string | undefined {
  return (modules as Record<string, { label: string } | undefined>)[key]?.label;
}

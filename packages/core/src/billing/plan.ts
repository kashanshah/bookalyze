import type { ModuleKey } from "../modules/registry";
import { formatDecimal, parseDecimal } from "../money";

/**
 * The plan builder: a company's plan is the free plan (invoicing and books) plus any of five
 * parts, ticked like a checklist. Each choice of parts becomes Stripe items from the billing catalogue (`planItems`),
 * so prices already in Stripe keep working:
 *
 * - Books Pro (the `books` part) alone is the `books` package; with Marketplaces, `seller`.
 * - Stock and Review requests on top of Marketplaces are the `stock` and `reviews` add-ons.
 * - Marketplaces, Stock and Review requests together are `seller_plus` (the bundle), which
 *   includes Invoicing Pro.
 * - Invoicing Pro with Books is the `invoicing_pro_add_on`; without Books, the `invoicing_pro`
 *   package.
 * - Review requests without Marketplaces is `reviews_only` (it connects the store itself).
 * - Nothing ticked is `invoicing_free`.
 *
 * The same parts travel in links as `?plan=reviews,stock` (`parsePlanParam`, `planParam`), from
 * the website to sign-up, onboarding and the plan picker.
 */

export type PlanPart = "books" | "marketplaces" | "stock" | "reviews" | "invoicing_pro";

/** In the order the picker lists them. */
export const PLAN_PARTS: readonly PlanPart[] = [
  "books",
  "marketplaces",
  "stock",
  "reviews",
  "invoicing_pro",
];

export type PlanPartInfo = {
  part: PlanPart;
  name: string;
  /** One line: who it's for. */
  forWhom: string;
  /** What it includes, in plain words. */
  includes: readonly string[];
  /** Parts it can't work without: ticking it ticks them, unticking them unticks it. */
  needs: readonly PlanPart[];
  /** The modules it opens. */
  modules: readonly ModuleKey[];
};

/** The free plan, in every plan: invoicing and the books, for one person. */
export const FREE_INVOICING_INFO = {
  name: "Invoicing and books",
  forWhom: "Free for good, no card required. For one person.",
  includes: [
    "Invoices, quotes, credit notes, receipts and every other document, with reminders and Pay now by card (1% platform fee)",
    "Six built-in templates with your logo and colours, English and Arabic",
    "Double-entry books: transactions, journal entries, chart of accounts",
    "Statement upload for any bank, transfers, duplicates and reconciliation",
    "Sales tax, exchange rates, profit and loss, balance sheet, and every other report",
    "Your books from Claude, ChatGPT and other AI assistants",
  ],
} as const;

export const PLAN_PART_INFO: Record<PlanPart, PlanPartInfo> = {
  books: {
    part: "books",
    name: "Books Pro",
    forWhom: "The free books, done for you, with your team.",
    includes: [
      "Wise bank sync, every currency, every day",
      "Rules that sort transactions as they arrive",
      "Receipts and files on your transactions, uploaded or forwarded by email",
      "Your team and your accountant",
      "Company profile, documents and compliance calendar",
    ],
    needs: [],
    modules: ["books_pro", "entity"],
  },
  marketplaces: {
    part: "marketplaces",
    name: "Marketplaces",
    forWhom: "For selling on Amazon, Walmart, Noon and eBay.",
    includes: [
      "Amazon, Walmart, Noon and eBay orders, brought in on their own",
      "Settlements and months posted to your books, payouts matched to your bank",
      "Channel profit for every marketplace",
      "Buyer invoices and invoice requests",
      "Listing watch",
    ],
    needs: ["books"],
    modules: ["commerce"],
  },
  stock: {
    part: "stock",
    name: "Stock and cost of goods",
    forWhom: "For sellers who hold stock.",
    includes: [
      "Products, purchase orders and landed cost",
      "FIFO lots and cost of goods sold, posted for you",
      "FBA, FBN and WFS stock beside your own",
      "Reorder suggestions and Amazon prices",
    ],
    needs: ["books", "marketplaces"],
    modules: ["inventory", "analytics"],
  },
  reviews: {
    part: "reviews",
    name: "Review requests",
    forWhom: "For Amazon sellers who want more reviews.",
    includes: [
      "Amazon's own Request a Review, by hand, hundreds at once or automatically",
      "Rules for when to ask: days after delivery, skipping refunds, replacements and business orders",
      "On its own: connect your Amazon store and its orders come in, no books needed",
    ],
    needs: [],
    modules: ["reviews"],
  },
  invoicing_pro: {
    part: "invoicing_pro",
    name: "Invoicing Pro",
    forWhom: "Your own designs, and the extras for sending a lot of invoices.",
    includes: [
      "Your own templates: a visual designer, or your own HTML",
      "Custom fields and labels; no “Made with Bookalyze” badge",
      "0% platform fee on Pay now",
      "Your own emails, reminder schedule and late fees",
      "Unlimited presets, bulk invoicing, a customer portal, deposits and payment schedules",
    ],
    needs: [],
    modules: ["invoicing_pro"],
  },
};

/** USD a month for each part as the picker shows it; yearly is ten months. */
const PART_MONTHLY = {
  books: "9.00",
  marketplaces: "10.00",
  stock: "8.00",
  reviews: "5.00",
  reviewsAlone: "9.00",
  invoicingPro: "6.00",
  invoicingProAlone: "9.00",
  bundle: "29.00",
} as const;

const has = (parts: readonly PlanPart[], ...want: PlanPart[]) =>
  want.every((p) => parts.includes(p));

/** Whether the parts make the bundle (Marketplaces, Stock and Review requests), with Pro in it. */
export function isBundle(parts: readonly PlanPart[]): boolean {
  return has(parts, "books", "marketplaces", "stock", "reviews");
}

/**
 * The parts as the plan will be: what each needs added, parts that lost what they need taken
 * out, Invoicing Pro added when the bundle includes it, in the picker's order.
 */
export function normalizeParts(parts: readonly PlanPart[]): PlanPart[] {
  const set = new Set(parts.filter((p) => PLAN_PARTS.includes(p)));
  for (const p of [...set]) for (const n of PLAN_PART_INFO[p].needs) set.add(n);
  const out = PLAN_PARTS.filter((p) => set.has(p));
  if (isBundle(out) && !out.includes("invoicing_pro")) out.push("invoicing_pro");
  return PLAN_PARTS.filter((p) => out.includes(p));
}

/**
 * Ticks or unticks one part. Ticking adds what it needs; unticking takes away what needs it.
 * Invoicing Pro comes with the bundle and can't be unticked inside it; when the bundle breaks,
 * it goes with it (tick it again to keep it). Returns the parts changed along the way, for a note.
 */
export function togglePart(
  parts: readonly PlanPart[],
  part: PlanPart,
): { parts: PlanPart[]; added: PlanPart[]; removed: PlanPart[] } {
  const before = normalizeParts(parts);
  let next: PlanPart[];
  if (before.includes(part)) {
    if (part === "invoicing_pro" && isBundle(before)) {
      return { parts: before, added: [], removed: [] };
    }
    const gone = new Set<PlanPart>([part]);
    for (const p of PLAN_PARTS) {
      if (PLAN_PART_INFO[p].needs.some((n) => gone.has(n))) gone.add(p);
    }
    next = before.filter((p) => !gone.has(p));
    if (isBundle(before) && !isBundle(next)) next = next.filter((p) => p !== "invoicing_pro");
    next = normalizeParts(next);
  } else {
    next = normalizeParts([...before, part]);
  }
  return {
    parts: next,
    added: next.filter((p) => p !== part && !before.includes(p)),
    removed: before.filter((p) => p !== part && !next.includes(p)),
  };
}

const nameList = (parts: readonly PlanPart[]) => {
  const names = parts.map((p) => PLAN_PART_INFO[p].name);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
};

/**
 * What the picker says after a tick changed other parts too, or null: what was added because the
 * part needs it, what was taken out because it needed the part, and Invoicing Pro coming with or
 * leaving with the bundle.
 */
export function toggleNote(
  part: PlanPart,
  change: { parts: readonly PlanPart[]; added: readonly PlanPart[]; removed: readonly PlanPart[] },
): string | null {
  const name = PLAN_PART_INFO[part].name;
  const bundleIn = change.added.includes("invoicing_pro") && isBundle(change.parts);
  const bundleOut = change.removed.includes("invoicing_pro");
  const added = change.added.filter((p) => p !== "invoicing_pro");
  const removed = change.removed.filter((p) => p !== "invoicing_pro");
  const notes: string[] = [];
  if (added.length) notes.push(`Also added ${nameList(added)}, which ${name} needs.`);
  if (removed.length) notes.push(`Also removed ${nameList(removed)}, which needs ${name}.`);
  if (bundleIn) notes.push("Invoicing Pro is now included, at no extra cost.");
  if (bundleOut) notes.push("Invoicing Pro came with the bundle. Tick it again to keep it.");
  return notes.length ? notes.join(" ") : null;
}

/** The Stripe items (catalogue keys) for a choice of parts. */
export function planItems(parts: readonly PlanPart[]): string[] {
  const p = normalizeParts(parts);
  if (isBundle(p)) return ["seller_plus"];
  const items: string[] = [];
  if (has(p, "books")) {
    items.push(has(p, "marketplaces") ? "seller" : "books");
    if (has(p, "stock")) items.push("stock");
    if (has(p, "reviews")) items.push(has(p, "marketplaces") ? "reviews" : "reviews_only");
    if (has(p, "invoicing_pro")) items.push("invoicing_pro_add_on");
    return items;
  }
  if (has(p, "reviews")) items.push("reviews_only");
  if (has(p, "invoicing_pro")) items.push("invoicing_pro");
  return items.length ? items : ["invoicing_free"];
}

/**
 * The parts a subscription's items amount to, so the picker opens on the current plan. Works
 * for the old bundles too (Seller + Stock is Books, Marketplaces and Stock).
 */
export function partsFromModules(modules: readonly ModuleKey[]): PlanPart[] {
  const parts: PlanPart[] = [];
  if (modules.includes("books_pro")) parts.push("books");
  if (modules.includes("commerce")) parts.push("marketplaces");
  if (modules.includes("inventory")) parts.push("stock");
  if (modules.includes("reviews")) parts.push("reviews");
  if (modules.includes("invoicing_pro")) parts.push("invoicing_pro");
  return normalizeParts(parts);
}

export type PlanLine = {
  part: PlanPart;
  name: string;
  /** USD for the interval, exact decimals. */
  amount: string;
  /** Invoicing Pro inside the bundle: no charge of its own. */
  included?: boolean;
};

const times = (monthly: string, interval: "month" | "year") =>
  interval === "year"
    ? formatDecimal(parseDecimal(monthly, 2) * 10n, 2)
    : formatDecimal(parseDecimal(monthly, 2), 2);

/** What one part costs next to the others, for the interval. */
export function partPrice(
  part: PlanPart,
  parts: readonly PlanPart[],
  interval: "month" | "year",
): string {
  const p = normalizeParts([...parts, ...PLAN_PART_INFO[part].needs, part]);
  const monthly =
    part === "reviews"
      ? has(p, "marketplaces")
        ? PART_MONTHLY.reviews
        : PART_MONTHLY.reviewsAlone
      : part === "invoicing_pro"
        ? has(p, "books")
          ? PART_MONTHLY.invoicingPro
          : PART_MONTHLY.invoicingProAlone
        : PART_MONTHLY[part];
  return times(monthly, interval);
}

/**
 * The plan's lines, total and the bundle's saving, for the interval. Each line is the part's
 * own price; the bundle's saving is the difference to its price.
 */
export function planSummary(
  parts: readonly PlanPart[],
  interval: "month" | "year",
): { parts: PlanPart[]; lines: PlanLine[]; listTotal: string; saving: string; total: string } {
  const p = normalizeParts(parts);
  const lines: PlanLine[] = p.map((part) => ({
    part,
    name: PLAN_PART_INFO[part].name,
    amount: partPrice(part, p, interval),
  }));
  const list = lines.reduce((sum, l) => sum + parseDecimal(l.amount, 2), 0n);
  const total = isBundle(p) ? parseDecimal(times(PART_MONTHLY.bundle, interval), 2) : list;
  return {
    parts: p,
    lines,
    listTotal: formatDecimal(list, 2),
    saving: formatDecimal(list - total, 2),
    total: formatDecimal(total, 2),
  };
}

/** Link names for parts (`?plan=marketplaces,stock`); "invoicing" alone means free invoicing. */
const PARAM_NAMES: Record<string, PlanPart | "invoicing"> = {
  books: "books",
  marketplaces: "marketplaces",
  seller: "marketplaces",
  stock: "stock",
  reviews: "reviews",
  "invoicing-pro": "invoicing_pro",
  invoicing_pro: "invoicing_pro",
  invoicing: "invoicing",
};

/**
 * The parts a link asks for: `?plan=reviews`, `?plan=marketplaces,stock`, `?plan=invoicing`
 * (free invoicing). Unknown names are ignored; null when the link asks for nothing we know.
 */
export function parsePlanParam(value: string | string[] | null | undefined): PlanPart[] | null {
  const raw = (Array.isArray(value) ? value.join(",") : (value ?? "")).toLowerCase();
  const names = raw
    .split(/[\s,+]+/)
    .map((n) => PARAM_NAMES[n.trim()])
    .filter(Boolean);
  if (!names.length) return null;
  return normalizeParts(names.filter((n): n is PlanPart => n !== "invoicing"));
}

/** The link value for parts: "invoicing" for free invoicing, else the part names. */
export function planParam(parts: readonly PlanPart[]): string {
  const p = normalizeParts(parts);
  if (!p.length) return "invoicing";
  return p.map((part) => (part === "invoicing_pro" ? "invoicing-pro" : part)).join(",");
}

/**
 * The part that sells a module, for a page about one feature to link to sign-up with it ticked:
 * Books Pro for the company's documents and calendar; null for what's free (invoicing and the
 * books).
 */
export function partForModule(module: ModuleKey): PlanPart | null {
  for (const part of PLAN_PARTS) {
    if (PLAN_PART_INFO[part].modules.includes(module)) return part;
  }
  return null;
}

/** The link value for how often to pay (`?billing=year`). */
export function parseBillingParam(
  value: string | string[] | null | undefined,
): "month" | "year" | null {
  const v = Array.isArray(value) ? value[0] : value;
  return v === "year" || v === "yearly"
    ? "year"
    : v === "month" || v === "monthly"
      ? "month"
      : null;
}

import { sql } from "drizzle-orm";
import type { Database, Transaction } from "./client";
import { signupSources, usageDays } from "./schema/growth";

/**
 * Sign-up analytics. The app only adds a source for a new account; the admin Growth page reads
 * totals through security-definer functions that never return a person or a company.
 */

export type NewSignupSource = {
  userId: string;
  source: string | null;
  medium: string | null;
  campaign: string | null;
  referrer: string | null;
  landing: string | null;
};

/** Keeps where a new account came from (once; a second call changes nothing). */
export async function recordSignupSource(db: Database, input: NewSignupSource) {
  await db.insert(signupSources).values(input).onConflictDoNothing();
}

export type PlatformFunnel = {
  signedUp: number;
  verified: number;
  withCompany: number;
  cardGiven: number;
  trialing: number;
  paying: number;
  paymentFailed: number;
  cancelled: number;
};

export type SourceRow = {
  source: string;
  signedUp: number;
  withCompany: number;
  cardGiven: number;
  paying: number;
};

type Period = { from: Date; to: Date; exclude: readonly string[] };

// Emails can't contain a comma, so one text parameter carries the list.
const emails = (list: readonly string[]) =>
  sql`string_to_array(${list.map((e) => e.trim().toLowerCase()).join(",")}, ',')`;

/** How far the people who signed up in the period got. */
export async function platformFunnel(db: Database, period: Period): Promise<PlatformFunnel> {
  const result = await db.execute<Record<string, string | number>>(
    sql`select * from platform_funnel(${period.from.toISOString()}::timestamptz, ${period.to.toISOString()}::timestamptz, ${emails(period.exclude)})`,
  );
  const row = result.rows[0] ?? {};
  const n = (key: string) => Number(row[key] ?? 0);
  return {
    signedUp: n("signed_up"),
    verified: n("verified"),
    withCompany: n("with_company"),
    cardGiven: n("card_given"),
    trialing: n("trialing"),
    paying: n("paying"),
    paymentFailed: n("payment_failed"),
    cancelled: n("cancelled"),
  };
}

/** The same people, by where they came from, most first. */
export async function platformSignupSources(db: Database, period: Period): Promise<SourceRow[]> {
  const result = await db.execute<Record<string, string | number>>(
    sql`select * from platform_signup_sources(${period.from.toISOString()}::timestamptz, ${period.to.toISOString()}::timestamptz, ${emails(period.exclude)})`,
  );
  return result.rows.map((row) => ({
    source: String(row.source),
    signedUp: Number(row.signed_up),
    withCompany: Number(row.with_company),
    cardGiven: Number(row.card_given),
    paying: Number(row.paying),
  }));
}

export type PlatformInvoicing = {
  /** Companies created in the period that are now on free Invoicing. */
  freePlan: number;
  /** …that now have Invoicing Pro (on its own, with Books, or in Seller Plus). */
  proPlan: number;
  /** Companies whose first document was issued in the period. */
  firstIssued: number;
  /** Companies that issued at least one document in the period. */
  issuing: number;
  /** Documents issued in the period (Amazon order invoices aside), and how many were invoices. */
  issued: number;
  invoices: number;
  /** Of the documents issued, those made through the API or an AI assistant. */
  byAgent: number;
  /** Documents first emailed, and documents paid in full, in the period. */
  sent: number;
  paid: number;
  /** Card payments received through Pay now. */
  payNow: number;
};

/** Invoicing use across the platform in the period. Totals only. */
export async function platformInvoicing(db: Database, period: Period): Promise<PlatformInvoicing> {
  const result = await db.execute<Record<string, string | number>>(
    sql`select * from platform_invoicing(${period.from.toISOString()}::timestamptz, ${period.to.toISOString()}::timestamptz, ${emails(period.exclude)})`,
  );
  const row = result.rows[0] ?? {};
  const n = (key: string) => Number(row[key] ?? 0);
  return {
    freePlan: n("free_plan"),
    proPlan: n("pro_plan"),
    firstIssued: n("first_issued"),
    issuing: n("issuing"),
    issued: n("issued"),
    invoices: n("invoices"),
    byAgent: n("by_agent"),
    sent: n("sent"),
    paid: n("paid"),
    payNow: n("pay_now"),
  };
}

export type PlatformOverview = {
  users: number;
  verifiedUsers: number;
  signups7d: number;
  signups30d: number;
  active1d: number;
  active7d: number;
  active30d: number;
  companies: number;
  companiesNew30d: number;
  companiesActive30d: number;
  trialing: number;
  paying: number;
  paymentFailed: number;
  cancelled: number;
  apiKeysUsed30d: number;
  openTickets: number;
};

export type DailyRow = { day: string; signups: number; active: number; newCompanies: number };

type AsOf = { now: Date; exclude: readonly string[] };

/** The admin Overview's totals as of `now`. Platform admins and their companies aren't counted. */
export async function platformOverview(db: Database, at: AsOf): Promise<PlatformOverview> {
  const result = await db.execute<Record<string, string | number>>(
    sql`select * from platform_overview(${at.now.toISOString()}::timestamptz, ${emails(at.exclude)})`,
  );
  const row = result.rows[0] ?? {};
  const n = (key: string) => Number(row[key] ?? 0);
  return {
    users: n("users"),
    verifiedUsers: n("verified_users"),
    signups7d: n("signups_7d"),
    signups30d: n("signups_30d"),
    active1d: n("active_1d"),
    active7d: n("active_7d"),
    active30d: n("active_30d"),
    companies: n("companies"),
    companiesNew30d: n("companies_new_30d"),
    companiesActive30d: n("companies_active_30d"),
    trialing: n("trialing"),
    paying: n("paying"),
    paymentFailed: n("payment_failed"),
    cancelled: n("cancelled"),
    apiKeysUsed30d: n("api_keys_used_30d"),
    openTickets: n("open_tickets"),
  };
}

/** Sign-ups, active people and new companies for each of the last `days` days (UTC), oldest first. */
export async function platformDaily(
  db: Database,
  at: AsOf & { days: number },
): Promise<DailyRow[]> {
  const result = await db.execute<Record<string, string | number | Date>>(
    sql`select day::text as day, signups, active, new_companies from platform_daily(${at.now.toISOString()}::timestamptz, ${at.days}::int, ${emails(at.exclude)})`,
  );
  return result.rows.map((row) => ({
    day: String(row.day),
    signups: Number(row.signups),
    active: Number(row.active),
    newCompanies: Number(row.new_companies),
  }));
}

export type PersonRow = {
  userId: string;
  name: string;
  email: string;
  signedUpAt: Date;
  emailVerified: boolean;
  /** "email", "google", or both ("email, google"); null if neither (shouldn't happen). */
  signIn: string | null;
  source: string | null;
  medium: string | null;
  campaign: string | null;
  /** The landing page, else the referring site. */
  landing: string | null;
  companies: number;
  companyName: string | null;
  companyCountry: string | null;
  companyCreatedAt: Date | null;
  planStatus: string | null;
  planEnding: boolean;
  lastSeenAt: Date | null;
  changes30d: number;
};

export type PeopleQuery = {
  from: Date;
  to: Date;
  exclude: readonly string[];
  search?: string;
  limit: number;
  offset: number;
};

const date = (v: unknown) => (v == null ? null : new Date(v as string | Date));
const text = (v: unknown) => (v == null || v === "" ? null : String(v));

/**
 * The people who signed up in the period, newest first, for platform admins (the People page).
 * Each with their first company's name, country and plan, never any of its books.
 */
export async function platformPeople(
  db: Database,
  q: PeopleQuery,
): Promise<{ rows: PersonRow[]; total: number }> {
  // % and _ in a search are literal characters, not wildcards.
  const search = (q.search ?? "").trim().replace(/[\\%_]/g, (c) => `\\${c}`);
  const result = await db.execute<Record<string, unknown>>(
    sql`select * from platform_people(${q.from.toISOString()}::timestamptz, ${q.to.toISOString()}::timestamptz, ${emails(q.exclude)}, ${search}, ${q.limit}::int, ${q.offset}::int)`,
  );
  const rows = result.rows.map((r) => ({
    userId: String(r.user_id),
    name: String(r.name ?? ""),
    email: String(r.email ?? ""),
    signedUpAt: new Date(r.signed_up_at as string | Date),
    emailVerified: Boolean(r.email_verified),
    signIn: text(r.sign_in),
    source: text(r.source),
    medium: text(r.medium),
    campaign: text(r.campaign),
    landing: text(r.landing),
    companies: Number(r.companies ?? 0),
    companyName: text(r.company_name),
    companyCountry: text(r.company_country),
    companyCreatedAt: date(r.company_created_at),
    planStatus: text(r.plan_status),
    planEnding: Boolean(r.plan_ending),
    lastSeenAt: date(r.last_seen_at),
    changes30d: Number(r.changes_30d ?? 0),
  }));
  return { rows, total: Number(result.rows[0]?.total ?? 0) };
}

export type PeopleSummary = {
  people: number;
  verified: number;
  withCompany: number;
  /** Sign-in methods, most first ("email", "google", "email, google", "none"). */
  methods: { label: string; people: number }[];
  /** Country of each person's first company, most first ("–" for a company without one). */
  countries: { label: string; people: number }[];
};

/** Totals for the same people as `platformPeople` (without the search). */
export async function platformPeopleSummary(
  db: Database,
  q: Pick<PeopleQuery, "from" | "to" | "exclude">,
): Promise<PeopleSummary> {
  const result = await db.execute<{ kind: string; label: string; people: string | number }>(
    sql`select * from platform_people_summary(${q.from.toISOString()}::timestamptz, ${q.to.toISOString()}::timestamptz, ${emails(q.exclude)})`,
  );
  const rows = result.rows.map((r) => ({ kind: r.kind, label: r.label, people: Number(r.people) }));
  const total = (label: string) =>
    rows.find((r) => r.kind === "total" && r.label === label)?.people ?? 0;
  const of = (kind: string) =>
    rows
      .filter((r) => r.kind === kind)
      .map(({ label, people }) => ({ label, people }))
      .sort((a, b) => b.people - a.people || a.label.localeCompare(b.label));
  return {
    people: total("People"),
    verified: total("Confirmed their email"),
    withCompany: total("Set up a company"),
    methods: of("method"),
    countries: of("country"),
  };
}

/** A screen area as the usage counter keeps it: "invoicing" or "accounting/reports". */
export const USAGE_AREA = /^[a-z][a-z-]{0,39}(\/[a-z][a-z-]{0,39})?$/;

/**
 * Counts one visit to a screen area by the signed-in person, today (UTC). Inside withOrg(), so
 * it can only count for the company in scope.
 */
export async function recordUsage(tx: Transaction, userId: string, area: string): Promise<void> {
  if (!USAGE_AREA.test(area)) return;
  await tx
    .insert(usageDays)
    .values({
      organizationId: sql`nullif(current_setting('app.org_id', true), '')::uuid`,
      userId,
      area,
    })
    .onConflictDoUpdate({
      target: [usageDays.organizationId, usageDays.day, usageDays.area, usageDays.userId],
      set: { visits: sql`${usageDays.visits} + 1`, lastAt: sql`now()` },
    });
}

export type CompanyUsageRow = {
  organizationId: string;
  name: string;
  slug: string;
  createdAt: Date;
  countryCode: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  members: number;
  /** Stripe's subscription status, or null on the free plan. */
  planStatus: string | null;
  /** What the subscription pays for ("books_pro, invoicing_pro"). */
  planItems: string | null;
  modules: string | null;
  lastActiveAt: Date | null;
  /** Since `since`: days with a screen visit or a change made by a person (not the daily jobs). */
  activeDays: number;
  /** Changes made by people, in the app or through their API key or AI agent. */
  changes: number;
  /** Of those changes, how many came through the API or an AI agent. */
  apiChanges: number;
  /** Changes Bookalyze made on its own (the daily syncs); not counted as activity. */
  autoChanges: number;
  visits: number;
  /** Top-level areas visited since `since`, most first ("invoicing, accounting"). */
  areas: string[];
  transactions: number;
  invoices: number;
  otherDocuments: number;
  bankConnections: number;
  marketplaces: number;
  products: number;
  files: number;
};

export type CompaniesQuery = {
  since: Date;
  exclude: readonly string[];
  search?: string;
  /** One company (the detail page). */
  organizationId?: string | null;
  limit: number;
  offset: number;
};

/**
 * Companies by how recently they were active, with counts and dates for platform admins.
 * Never any of a company's books.
 */
export async function platformCompanies(
  db: Database,
  q: CompaniesQuery,
): Promise<{ rows: CompanyUsageRow[]; total: number }> {
  const search = (q.search ?? "").trim().replace(/[\\%_]/g, (c) => `\\${c}`);
  const result = await db.execute<Record<string, unknown>>(
    sql`select * from platform_companies(${q.since.toISOString()}::timestamptz, ${emails(q.exclude)}, ${search}, ${q.organizationId ?? null}::uuid, ${q.limit}::int, ${q.offset}::int)`,
  );
  const n = (v: unknown) => Number(v ?? 0);
  const rows = result.rows.map((r) => ({
    organizationId: String(r.organization_id),
    name: String(r.name ?? ""),
    slug: String(r.slug ?? ""),
    createdAt: new Date(r.created_at as string | Date),
    countryCode: text(r.country_code),
    ownerName: text(r.owner_name),
    ownerEmail: text(r.owner_email),
    members: n(r.members),
    planStatus: text(r.plan_status),
    planItems: text(r.plan_items),
    modules: text(r.modules),
    lastActiveAt: date(r.last_active_at),
    activeDays: n(r.active_days),
    changes: n(r.changes),
    apiChanges: n(r.api_changes),
    autoChanges: n(r.auto_changes),
    visits: n(r.visits),
    areas: text(r.areas)?.split(", ") ?? [],
    transactions: n(r.transactions),
    invoices: n(r.invoices),
    otherDocuments: n(r.other_documents),
    bankConnections: n(r.bank_connections),
    marketplaces: n(r.marketplaces),
    products: n(r.products),
    files: n(r.files),
  }));
  return { rows, total: n(result.rows[0]?.total) };
}

export type CompanyUsageDetail = {
  areas: { area: string; visits: number; lastAt: Date | null }[];
  changes: { kind: string; count: number; lastAt: Date | null }[];
  apiChanges: { kind: string; count: number; lastAt: Date | null }[];
  /** Changes Bookalyze made on its own (the daily syncs), by kind. */
  autoChanges: { kind: string; count: number; lastAt: Date | null }[];
  /** UTC days with activity (visits plus changes by people), oldest first. */
  days: { day: string; count: number }[];
  people: { name: string; detail: string; count: number; lastAt: Date | null }[];
};

/** One company's use since `since`, for its admin page. Counts and dates only. */
export async function platformCompanyUsage(
  db: Database,
  organizationId: string,
  since: Date,
): Promise<CompanyUsageDetail> {
  const result = await db.execute<Record<string, unknown>>(
    sql`select * from platform_company_usage(${organizationId}::uuid, ${since.toISOString()}::timestamptz)`,
  );
  const rows = result.rows.map((r) => ({
    kind: String(r.kind),
    label: String(r.label ?? ""),
    detail: String(r.detail ?? ""),
    n: Number(r.n ?? 0),
    lastAt: date(r.last_at),
  }));
  const of = (kind: string) => rows.filter((r) => r.kind === kind);
  const byCount = <T extends { n: number }>(a: T, b: T) => b.n - a.n;
  return {
    areas: of("area")
      .sort(byCount)
      .map((r) => ({ area: r.label, visits: r.n, lastAt: r.lastAt })),
    changes: of("change")
      .sort(byCount)
      .map((r) => ({ kind: r.label, count: r.n, lastAt: r.lastAt })),
    apiChanges: of("api")
      .sort(byCount)
      .map((r) => ({ kind: r.label, count: r.n, lastAt: r.lastAt })),
    autoChanges: of("auto")
      .sort(byCount)
      .map((r) => ({ kind: r.label, count: r.n, lastAt: r.lastAt })),
    days: of("day")
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((r) => ({ day: r.label, count: r.n })),
    people: of("person")
      .sort((a, b) => (b.lastAt?.getTime() ?? 0) - (a.lastAt?.getTime() ?? 0))
      .map((r) => ({ name: r.label, detail: r.detail, count: r.n, lastAt: r.lastAt })),
  };
}

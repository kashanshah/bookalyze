import "server-only";
import {
  activeModules,
  effectiveEnabledModules,
  type FiscalYearConfig,
  getPlan,
  isModuleKey,
  type ModuleKey,
  memberLimit,
  type Plan,
} from "@bookalyze/core";
import { getDb, schema, withOrg } from "@bookalyze/db";
import { and, asc, count, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { LAST_COMPANY_COOKIE } from "@/lib/last-company";
import { loadOrgBilling, type OrgBilling } from "./billing";
import { requireSession } from "./session";

export type OrgRole = "owner" | "admin" | "member";

export type OrgProfile = typeof schema.organizationProfiles.$inferSelect;

export type OrgContext = {
  session: Awaited<ReturnType<typeof requireSession>>;
  org: { id: string; name: string; slug: string };
  role: OrgRole;
  profile: OrgProfile | null;
  plan: Plan;
  enabledModules: ModuleKey[];
  activeModules: ModuleKey[];
  /** The plan and what's paid for; modules switched on but not paid for are read-only. */
  billing: OrgBilling;
};

export async function listUserOrgs(userId: string) {
  return getDb()
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      slug: schema.organization.slug,
      role: schema.member.role,
    })
    .from(schema.member)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.member.organizationId))
    .where(eq(schema.member.userId, userId))
    .orderBy(asc(schema.organization.name));
}

/**
 * The company to open when the address doesn't name one: the one last open in this browser,
 * else the session's active one (the company just created), else the first by name. Only ever
 * one the user belongs to, so a cookie left by someone else on the same browser counts for nothing.
 */
export async function defaultUserOrg(session: {
  user: { id: string };
  session: { activeOrganizationId?: string | null };
}) {
  const orgs = await listUserOrgs(session.user.id);
  const lastSlug = (await cookies()).get(LAST_COMPANY_COOKIE)?.value;
  return (
    orgs.find((o) => o.slug === lastSlug) ??
    orgs.find((o) => o.id === session.session.activeOrganizationId) ??
    orgs[0]
  );
}

/**
 * Resolves the organization in the URL for the signed-in user. 404s unless the user is a
 * member, so one organization's slug can never be used to reach another's data.
 */
export const getOrgContext = cache(async (slug: string): Promise<OrgContext> => {
  const session = await requireSession(`/o/${slug}`);
  const [row] = await getDb()
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      slug: schema.organization.slug,
      createdAt: schema.organization.createdAt,
      role: schema.member.role,
    })
    .from(schema.organization)
    .innerJoin(
      schema.member,
      and(
        eq(schema.member.organizationId, schema.organization.id),
        eq(schema.member.userId, session.user.id),
      ),
    )
    .where(eq(schema.organization.slug, slug))
    .limit(1);
  if (!row) notFound();

  const { profile, storedModules, billing } = await withOrg(
    getDb(),
    { orgId: row.id, userId: session.user.id },
    async (tx) => {
      const enabled = (await tx.select().from(schema.organizationModules))
        .filter((m) => m.enabled && isModuleKey(m.moduleKey))
        .map((m) => m.moduleKey as ModuleKey);
      return {
        profile: (await tx.select().from(schema.organizationProfiles).limit(1))[0] ?? null,
        storedModules: enabled,
        billing: await loadOrgBilling(tx, enabled, {
          createdOn: row.createdAt.toISOString().slice(0, 10),
        }),
      };
    },
  );

  const plan = getPlan(profile?.planKey);
  // Invoicing Pro isn't switched on by hand: it's on exactly while the plan includes it and
  // Invoicing is on. A stored invoicing_pro row (from before, or written by hand) counts for
  // nothing.
  const enabledModules = effectiveEnabledModules(storedModules, billing.entitlement);
  return {
    session,
    org: { id: row.id, name: row.name, slug: row.slug },
    role: row.role as OrgRole,
    profile,
    plan,
    enabledModules,
    activeModules: activeModules(plan, enabledModules),
    billing,
  };
});

/**
 * A company's context with nobody signed in, for scheduled jobs (reminders, recurring invoices)
 * and public links (a customer's hosted invoice page). It reads the company by id, never by a
 * member's session: callers must already know the company is the right one (a security-definer
 * lookup found it). `session.user.id` is null, so writes are recorded as made by no one (the
 * system), and the role is "member" so admin-only actions refuse.
 */
export async function loadSystemOrgContext(orgId: string): Promise<OrgContext | null> {
  const [row] = await getDb()
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      slug: schema.organization.slug,
      createdAt: schema.organization.createdAt,
    })
    .from(schema.organization)
    .where(eq(schema.organization.id, orgId))
    .limit(1);
  if (!row) return null;
  const { profile, storedModules, billing } = await withOrg(
    getDb(),
    { orgId: row.id, userId: null },
    async (tx) => {
      const enabled = (await tx.select().from(schema.organizationModules))
        .filter((m) => m.enabled && isModuleKey(m.moduleKey))
        .map((m) => m.moduleKey as ModuleKey);
      return {
        profile: (await tx.select().from(schema.organizationProfiles).limit(1))[0] ?? null,
        storedModules: enabled,
        billing: await loadOrgBilling(tx, enabled, {
          createdOn: row.createdAt.toISOString().slice(0, 10),
        }),
      };
    },
  );
  const plan = getPlan(profile?.planKey);
  const enabledModules = effectiveEnabledModules(storedModules, billing.entitlement);
  const now = new Date();
  const session = {
    user: {
      id: null,
      name: "Bookalyze",
      email: "",
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    },
    session: {
      id: "system",
      userId: null,
      token: "",
      createdAt: now,
      updatedAt: now,
      expiresAt: now,
    },
  } as unknown as OrgContext["session"];
  return {
    session,
    org: { id: row.id, name: row.name, slug: row.slug },
    role: "member",
    profile,
    plan,
    enabledModules,
    activeModules: activeModules(plan, enabledModules),
    billing,
  };
}

/** How many people may belong to the company (core `memberLimit`), or null for no limit. */
export async function companyMemberLimit(orgId: string): Promise<number | null> {
  const ctx = await loadSystemOrgContext(orgId);
  return ctx ? memberLimit(ctx.billing.entitlement) : null;
}

/** People in the company and invitations still waiting, which count towards the limit. */
export async function companyTeamSize(orgId: string): Promise<number> {
  const db = getDb();
  const [[members], [invited]] = await Promise.all([
    db.select({ n: count() }).from(schema.member).where(eq(schema.member.organizationId, orgId)),
    db
      .select({ n: count() })
      .from(schema.invitation)
      .where(
        and(
          eq(schema.invitation.organizationId, orgId),
          eq(schema.invitation.status, "pending"),
          gt(schema.invitation.expiresAt, new Date()),
        ),
      ),
  ]);
  return (members?.n ?? 0) + (invited?.n ?? 0);
}

/** Whether a context is a system one (a job or a public link), not a signed-in person. */
export function isSystemContext(ctx: Pick<OrgContext, "session">): boolean {
  return (ctx.session.user.id as string | null) === null;
}

/** The owners' and admins' email addresses, for a company's own notices (a quote accepted). */
export async function orgAdminEmails(orgId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ email: schema.user.email, role: schema.member.role })
    .from(schema.member)
    .innerJoin(schema.user, eq(schema.user.id, schema.member.userId))
    .where(eq(schema.member.organizationId, orgId));
  return rows.filter((r) => r.role === "owner" || r.role === "admin").map((r) => r.email);
}

export function isOrgAdmin(ctx: Pick<OrgContext, "role">): boolean {
  return ctx.role === "owner" || ctx.role === "admin";
}

export function fiscalConfigOf(profile: OrgProfile): FiscalYearConfig {
  return {
    endMonth: profile.fiscalYearEndMonth,
    endDay: profile.fiscalYearEndDay,
    firstFiscalYearStart: profile.firstFiscalYearStart,
  };
}

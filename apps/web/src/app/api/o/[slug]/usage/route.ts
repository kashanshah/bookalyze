import { getDb, recordUsage, schema, USAGE_AREA, withOrg } from "@bookalyze/db";
import { and, eq } from "drizzle-orm";
import { logError } from "@/server/log";
import { getSession } from "@/server/session";
import { isSupportAgent } from "@/server/support";

const done = () => new Response(null, { status: 204 });

/**
 * Counts a visit to a screen area ("invoicing", "accounting/reports") for the admin Companies
 * page: our own count, no outside analytics. Sent by `UsageBeacon` once per area per browser tab.
 * Members only, and never platform admins. It always answers 204: a missed count isn't worth an
 * error on the screen.
 */
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // Only from our own pages.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return done();
  const body = (await request.json().catch(() => null)) as { area?: unknown } | null;
  const area = typeof body?.area === "string" ? body.area : "";
  if (!USAGE_AREA.test(area)) return done();
  const session = await getSession().catch(() => null);
  if (!session || session.session.id.startsWith("api-key:")) return done();
  if (isSupportAgent(session.user.email)) return done();
  try {
    const [org] = await getDb()
      .select({ id: schema.organization.id })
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
    if (!org) return done();
    await withOrg(getDb(), { orgId: org.id, userId: session.user.id }, (tx) =>
      recordUsage(tx, session.user.id, area),
    );
  } catch (error) {
    logError("usage.record_failed", error, { slug });
  }
  return done();
}

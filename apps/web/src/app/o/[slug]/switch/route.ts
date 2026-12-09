import { companySwitchTarget } from "@bookalyze/core";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { getOrgContext } from "@/server/org";

/**
 * The company switcher lands here: `/o/<new company>/switch?to=<path in the old company>`.
 * Opens the same kind of page in the new company, or its home page when it doesn't use that
 * section (see core `companySwitchTarget`). `?switched=<module>` tells the page to say why.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // Signs in, and 404s when you're not a member of the company.
  const ctx = await getOrgContext(slug);
  const to = request.nextUrl.searchParams.get("to") ?? "/";
  const at = to.indexOf("?");
  const target = companySwitchTarget(
    at === -1 ? to : to.slice(0, at),
    at === -1 ? "" : to.slice(at + 1),
    ctx.activeModules,
  );
  const query = new URLSearchParams(target.query);
  if (target.moved) query.set("switched", target.moved);
  const search = query.toString();
  redirect(
    `/o/${ctx.org.slug}${target.path === "/" ? "" : target.path}${search ? `?${search}` : ""}`,
  );
}

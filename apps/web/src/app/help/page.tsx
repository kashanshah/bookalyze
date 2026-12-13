import { redirect } from "next/navigation";
import { defaultUserOrg } from "@/server/org";
import { requireSession } from "@/server/session";

/** The public site's "Still stuck?" link: Help & support in the person's current company. */
export default async function HelpRedirect() {
  const session = await requireSession("/help");
  const active = await defaultUserOrg(session);
  redirect(active ? `/o/${active.slug}/help` : "/onboarding");
}

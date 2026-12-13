import { redirect } from "next/navigation";
import { defaultUserOrg } from "@/server/org";
import { getSession } from "@/server/session";

export default async function Home() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  const active = await defaultUserOrg(session);
  redirect(active ? `/o/${active.slug}` : "/onboarding");
}

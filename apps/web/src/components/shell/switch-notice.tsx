"use client";

import { moduleForSegment, switchNoticeLabel } from "@bookalyze/core";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

/**
 * After switching companies onto a section the new company doesn't use, says where you landed
 * instead (`?switched=<module>` from /o/[slug]/switch), then takes the parameter off the address.
 */
export function SwitchNotice({ slug, orgName }: { slug: string; orgName: string }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const shown = useRef<string | null>(null);
  const switched = params.get("switched");

  useEffect(() => {
    if (!switched || shown.current === switched) return;
    shown.current = switched;
    const missing = switchNoticeLabel(switched);
    if (missing) {
      const section = pathname.slice(`/o/${slug}`.length).split("/").filter(Boolean)[0];
      const where = section ? moduleForSegment(section)?.label : undefined;
      toast.info(
        `${orgName} doesn't use ${missing}, so you're on ${where ? `its ${where}` : "its home page"}.`,
      );
    }
    const rest = new URLSearchParams(params);
    rest.delete("switched");
    const search = rest.toString();
    router.replace(`${pathname}${search ? `?${search}` : ""}`, { scroll: false });
  }, [switched, params, pathname, router, slug, orgName]);

  return null;
}

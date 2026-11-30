import { type JsonLdObject, jsonLdGraph } from "@/lib/structured-data";

/** Structured data for search engines and AI assistants (lib/structured-data.ts). */
export function JsonLd({ data }: { data: readonly (JsonLdObject | undefined)[] }) {
  if (!data.some(Boolean)) return null;
  return (
    <script
      type="application/ld+json"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: our own JSON, with "<" escaped
      dangerouslySetInnerHTML={{ __html: jsonLdGraph(...data) }}
    />
  );
}

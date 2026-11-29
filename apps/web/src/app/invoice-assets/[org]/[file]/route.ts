import { TEMPLATE_ASSET_CONTENT_TYPES, templateAssetKey } from "@/server/invoicing-templates";
import { readStoredFile } from "@/server/storage";

/**
 * Images uploaded for custom invoice templates (`invoice-assets/<orgId>/<uuid>.<ext>`). Public
 * like a logo on a sent invoice: the file name is a random UUID, so a URL can't be guessed, and
 * nothing here lists files or touches the database. Files never change once uploaded, so they're
 * cached for a year. CORS lets the sandboxed (opaque-origin) previews load them.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ org: string; file: string }> },
) {
  const { org, file } = await params;
  const key = templateAssetKey(org, file);
  const type = TEMPLATE_ASSET_CONTENT_TYPES[file.split(".").pop()?.toLowerCase() ?? ""];
  if (!key || !type) return new Response("Not found", { status: 404 });
  let bytes: Uint8Array;
  try {
    bytes = await readStoredFile(key);
  } catch {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return new Response(new Blob([new Uint8Array(bytes)], { type }), {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=31536000, immutable",
      "Access-Control-Allow-Origin": "*",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}

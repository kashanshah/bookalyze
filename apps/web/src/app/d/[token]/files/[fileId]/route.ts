import { clientIp, withinLimit } from "@/server/hosted-limits";
import { hostedDocumentFile } from "@/server/invoicing-hosted";
import { storedFileResponse } from "@/server/stored-file-response";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A file the company attached to a document and chose to show on its hosted page. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string; fileId: string }> },
) {
  const { token, fileId } = await params;
  if (!UUID.test(fileId)) return new Response("Not found", { status: 404 });
  if (
    !withinLimit(`file:${token}`, 30, 60_000) ||
    !withinLimit(`file-ip:${clientIp(request.headers)}`, 60, 60_000)
  ) {
    return new Response("Too many downloads. Try again in a minute.", { status: 429 });
  }
  const file = await hostedDocumentFile(token, fileId);
  if (!file) return new Response("Not found", { status: 404 });
  return storedFileResponse(file, {
    download: new URL(request.url).searchParams.get("download") === "1",
    cache: "private, no-store",
    extraHeaders: { "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" },
  });
}

import { getInvoicingContext } from "@/server/invoicing";
import { loadAttachment } from "@/server/invoicing-money";
import { storedFileResponse } from "@/server/stored-file-response";

/** A file attached to a document, for members of its company. `?download=1` saves it. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; id: string; attachmentId: string }> },
) {
  const { slug, id, attachmentId } = await params;
  const ctx = await getInvoicingContext(slug);
  const file = await loadAttachment(ctx, id, attachmentId);
  if (!file) return new Response("Not found", { status: 404 });
  return storedFileResponse(file, {
    download: new URL(request.url).searchParams.get("download") === "1",
  });
}

import { ApiError, authenticate, bearerToken, keyAllowsOrg } from "@/server/api/core";
import { runAsApiKey } from "@/server/api/principal";
import { getInvoicingContext } from "@/server/invoicing";
import { loadAttachment } from "@/server/invoicing-money";
import { storedFileResponse } from "@/server/stored-file-response";

/**
 * A file attached to a document, for members of its company or an API key with access to it
 * (list_document_attachments links here). `?download=1` saves it.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; id: string; attachmentId: string }> },
) {
  const { slug, id, attachmentId } = await params;
  const download = new URL(request.url).searchParams.get("download") === "1";
  const serve = async (ctx: Awaited<ReturnType<typeof getInvoicingContext>>) => {
    const file = await loadAttachment(ctx, id, attachmentId);
    if (!file) return new Response("Not found", { status: 404 });
    return storedFileResponse(file, { download });
  };
  if (bearerToken(request)) {
    try {
      const principal = await authenticate(request);
      return await runAsApiKey(principal, async () => {
        const ctx = await getInvoicingContext(slug);
        if (!keyAllowsOrg(principal, ctx.org.id)) return new Response("Not found", { status: 404 });
        return serve(ctx);
      });
    } catch (error) {
      if (error instanceof ApiError) {
        return Response.json(
          { error: { code: error.code, message: error.message } },
          { status: error.status },
        );
      }
      throw error;
    }
  }
  return serve(await getInvoicingContext(slug));
}

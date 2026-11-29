import { getInvoicingContext } from "@/server/invoicing";
import { uploadAttachment } from "@/server/invoicing-money";

export const runtime = "nodejs";

/**
 * Attaches a file to a document (multipart, field `file`): a PDF or an image up to 4 MB. A route
 * rather than a server action, whose body limit is 1 MB. Answers like an Invoicing action.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await params;
  const ctx = await getInvoicingContext(slug);
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 4.4 * 1024 * 1024) {
    return Response.json(
      { ok: false, message: "Files can be up to 4 MB. Make it smaller and try again." },
      { status: 413 },
    );
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ ok: false, message: "Choose a file to attach." }, { status: 400 });
  }
  const file = form.get("file");
  const result = await uploadAttachment(ctx, id, file instanceof File ? file : null);
  return Response.json(result, { status: result.ok ? 200 : 400 });
}

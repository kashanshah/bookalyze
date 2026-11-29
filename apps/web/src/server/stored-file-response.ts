import "server-only";
import { logWarn } from "./log";
import { downloadUrl, readLocalFile, storageDriver } from "./storage";

/**
 * A stored file as a response: a redirect to a short-lived S3 URL, or the bytes with the local
 * driver. `download` saves it instead of opening it. 404 when it's missing.
 */
export async function storedFileResponse(
  file: { storageKey: string; fileName: string; contentType: string },
  options: { download: boolean; cache?: string; extraHeaders?: Record<string, string> },
): Promise<Response> {
  if (storageDriver() === "s3") {
    const url = await downloadUrl({
      key: file.storageKey,
      fileName: file.fileName,
      contentType: file.contentType,
      download: options.download,
    });
    if (!url) return new Response("Not found", { status: 404 });
    return Response.redirect(url, 302);
  }
  try {
    const bytes = await readLocalFile(file.storageKey);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `${options.download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
        "Cache-Control": options.cache ?? "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
        ...(options.extraHeaders ?? {}),
      },
    });
  } catch (error) {
    logWarn("storage.local_file_missing", { key: file.storageKey }, error);
    return new Response("Not found", { status: 404 });
  }
}

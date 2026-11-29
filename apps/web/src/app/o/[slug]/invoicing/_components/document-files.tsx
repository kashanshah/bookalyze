"use client";

import { FileText, ImageIcon, Paperclip, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { AttachmentView } from "@/server/invoicing-money";
import { removeAttachmentAction, setAttachmentHostedAction } from "../money-actions";

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_FILES = 10;

function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Files on a document (a signed contract, a timesheet, photos of the work): PDF or images up to
 * 4 MB, at most 10. Each can show on the customer's page and go with the email.
 */
export function DocumentFiles({
  slug,
  documentId,
  files,
  canAdd,
}: {
  slug: string;
  documentId: string;
  files: AttachmentView[];
  /** False for a void document. */
  canAdd: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [pending, start] = useTransition();

  async function upload(list: FileList | null) {
    const chosen = [...(list ?? [])];
    if (!chosen.length) return;
    if (files.length + chosen.length > MAX_FILES) {
      toast.error(`A document can carry up to ${MAX_FILES} files.`);
      return;
    }
    setUploading(true);
    let added = 0;
    for (const file of chosen) {
      if (file.size > MAX_BYTES) {
        toast.error(`${file.name} is over 4 MB.`);
        continue;
      }
      const body = new FormData();
      body.set("file", file);
      try {
        const res = await fetch(`/api/o/${slug}/invoicing/documents/${documentId}/attachments`, {
          method: "POST",
          body,
        });
        const result = (await res.json()) as { ok: boolean; message?: string };
        if (!result.ok) toast.error(result.message ?? `${file.name} wasn't attached.`);
        else added++;
      } catch {
        toast.error(`${file.name} wasn't attached. Try again.`);
      }
    }
    setUploading(false);
    if (input.current) input.current.value = "";
    if (added) {
      toast.success(added === 1 ? "File attached" : `${added} files attached`);
      router.refresh();
    }
  }

  return (
    <section className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-sm">Files</h2>
        {canAdd && files.length < MAX_FILES ? (
          <>
            <input
              ref={input}
              type="file"
              multiple
              accept="application/pdf,image/png,image/jpeg,image/gif,image/webp"
              className="sr-only"
              aria-label="Attach files"
              onChange={(e) => upload(e.target.files)}
            />
            <Button
              variant="ghost"
              size="sm"
              disabled={uploading}
              onClick={() => input.current?.click()}
            >
              <Upload />
              {uploading ? "Attaching…" : "Attach"}
            </Button>
          </>
        ) : null}
      </div>
      {files.length === 0 ? (
        <button
          type="button"
          disabled={!canAdd || uploading}
          onClick={() => input.current?.click()}
          className="flex items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-start text-muted-foreground text-sm transition-colors enabled:hover:border-foreground/30 disabled:cursor-default"
        >
          <Paperclip className="size-4 shrink-0" />
          <span>Attach a signed contract, timesheet or photos. PDF or images, up to 4 MB.</span>
        </button>
      ) : (
        <ul className="divide-y rounded-xl border">
          {files.map((f) => (
            <li key={f.id} className="grid gap-2 px-4 py-3">
              <div className="flex items-center gap-2">
                {f.contentType === "application/pdf" ? (
                  <FileText className="size-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ImageIcon className="size-4 shrink-0 text-muted-foreground" />
                )}
                <a
                  href={f.url}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate text-sm hover:underline"
                >
                  {f.name}
                </a>
                <span className="shrink-0 text-muted-foreground text-xs">
                  {sizeText(f.sizeBytes)}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label={`Remove ${f.name}`}
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      if (!window.confirm(`Remove ${f.name}?`)) return;
                      const result = await removeAttachmentAction(slug, documentId, f.id);
                      if (!result.ok) {
                        toast.error(result.message);
                        return;
                      }
                      toast.success("File removed");
                      router.refresh();
                    })
                  }
                >
                  <Trash2 />
                </Button>
              </div>
              <div className="flex items-center justify-between gap-2 text-muted-foreground text-xs">
                <span id={`hosted-${f.id}`}>Show on the customer&apos;s page</span>
                <Switch
                  aria-labelledby={`hosted-${f.id}`}
                  checked={f.onHostedPage}
                  disabled={pending}
                  onCheckedChange={(on) =>
                    start(async () => {
                      const result = await setAttachmentHostedAction(slug, documentId, f.id, on);
                      if (!result.ok) toast.error(result.message);
                      else router.refresh();
                    })
                  }
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

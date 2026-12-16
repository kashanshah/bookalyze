"use client";

import { ORDERS_FILE_LIMITS, ordersFileTemplate } from "@bookalyze/core";
import { CircleAlert, CircleCheck, Download, FileUp, TriangleAlert } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { type FileOrderResult, type OrdersFileSummary, ordersFileAction } from "../site-actions";

/** A server action takes about 1 MB; the file is sent gzipped (as Walmart reports are). */
const UPLOAD_MAX_BYTES = 900 * 1024;

/** Problems shown before "and N more". */
const SHOWN = 8;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * "Upload an orders file" on a custom site's channel page: for a site with no developer to connect
 * the Orders API, or for its older orders. The file is checked first (nothing saved), with what
 * would happen to each order; then brought in.
 */
export function OrdersFile({
  slug,
  channelId,
  ready,
  docsUrl,
}: {
  slug: string;
  channelId: string;
  /** The start date is chosen; orders can't come in before it is. */
  ready: boolean;
  docsUrl: string;
}) {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  const [file, setFile] = useState<{ name: string; packed: Blob } | null>(null);
  const [checked, setChecked] = useState<OrdersFileSummary | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const send = (packed: Blob, name: string, save: boolean) => {
    const form = new FormData();
    form.set("channelId", channelId);
    form.set("fileName", name);
    form.set("save", save ? "1" : "0");
    form.set("file", packed, `${name}.gz`);
    return ordersFileAction(slug, form);
  };

  const choose = (files: FileList | null) => {
    const chosen = files?.[0];
    if (input.current) input.current.value = "";
    if (!chosen) return;
    start(async () => {
      setBusy("check");
      setChecked(null);
      // Sent gzipped: a spreadsheet of orders is text, and shrinks about tenfold.
      const packed = await new Response(
        chosen.stream().pipeThrough(new CompressionStream("gzip")),
      ).blob();
      if (packed.size > UPLOAD_MAX_BYTES || chosen.size > ORDERS_FILE_LIMITS.bytes) {
        setBusy(null);
        return void toast.error(`${chosen.name} is too big. Split it into smaller files.`);
      }
      const result = await send(packed, chosen.name, false);
      setBusy(null);
      if (!result.ok) return void toast.error(result.message);
      setFile({ name: chosen.name, packed });
      setChecked(result);
    });
  };

  const save = () => {
    if (!file) return;
    start(async () => {
      setBusy("save");
      const result = await send(file.packed, file.name, true);
      setBusy(null);
      if (!result.ok) return void toast.error(result.message);
      const n = (r: FileOrderResult["result"]) =>
        result.orders.filter((o) => o.result === r).length;
      const parts = [
        n("created") ? `${n("created")} new` : null,
        n("updated") ? `${n("updated")} updated` : null,
        n("unchanged") ? `${n("unchanged")} unchanged` : null,
      ].filter(Boolean);
      toast.success(`${plural(n("created") + n("updated") + n("unchanged"), "order")} brought in`, {
        description: [
          parts.join(", "),
          n("refused") ? `${plural(n("refused"), "order")} refused, not saved.` : null,
        ]
          .filter(Boolean)
          .join(". "),
      });
      setFile(null);
      setChecked(null);
    });
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([ordersFileTemplate()], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "bookalyze-orders-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="grid gap-3 rounded-xl border px-4 py-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="font-medium text-sm">Upload an orders file</h3>
          <p className="mt-1 text-muted-foreground text-sm leading-relaxed">
            No developer to connect the site? Upload a spreadsheet of its orders instead, one row
            per item, saved as CSV. Upload it again whenever orders change: each order is replaced
            with the file's copy.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={download}>
          <Download />
          Template
        </Button>
      </div>

      {checked ? (
        <Preview
          summary={checked}
          fileName={file?.name ?? ""}
          pending={pending}
          saving={busy === "save"}
          onSave={save}
          onCancel={() => {
            setFile(null);
            setChecked(null);
          }}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <input
            ref={input}
            type="file"
            accept=".csv,text/csv,.txt,text/plain"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => choose(e.target.files)}
          />
          <Button size="sm" onClick={() => input.current?.click()} disabled={pending || !ready}>
            {busy === "check" ? <Spinner /> : <FileUp />}
            {busy === "check" ? "Checking the file…" : "Choose a file"}
          </Button>
          <p className="text-muted-foreground text-xs">
            {ready ? (
              <>
                Checked first; nothing is saved until you confirm.{" "}
                <a
                  href={`${docsUrl}#upload-an-orders-file`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-4 hover:text-foreground"
                >
                  What each column means
                </a>
              </>
            ) : (
              "Choose the date orders start from first."
            )}
          </p>
        </div>
      )}
    </section>
  );
}

function Preview({
  summary,
  fileName,
  pending,
  saving,
  onSave,
  onCancel,
}: {
  summary: OrdersFileSummary;
  fileName: string;
  pending: boolean;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const by = (r: FileOrderResult["result"]) => summary.orders.filter((o) => o.result === r);
  const fresh = by("new").length;
  const existing = by("existing").length;
  const skipped = by("skipped");
  const refused = by("refused");
  // Notes only on orders that come in.
  const warned = summary.orders.filter(
    (o) => o.result !== "refused" && o.result !== "skipped" && o.warnings.length,
  );
  const coming = fresh + existing;

  return (
    <div className="grid gap-3">
      <p className="text-sm">
        <span className="font-medium">{fileName}</span>{" "}
        <span className="text-muted-foreground">· {plural(summary.orders.length, "order")}</span>
      </p>
      <ul className="grid gap-1.5 text-sm">
        {coming ? (
          <li className="flex items-start gap-2">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" />
            <span>
              {fresh ? `${plural(fresh, "new order")}` : null}
              {fresh && existing ? ", and " : null}
              {existing
                ? `${plural(existing, "order")} already in Bookalyze, replaced with the file's copy`
                : null}
              .
            </span>
          </li>
        ) : null}
        {skipped.length ? (
          <li className="flex items-start gap-2 text-muted-foreground">
            <CircleCheck className="mt-0.5 size-4 shrink-0" />
            <span>
              {plural(skipped.length, "order")} left out: {skipped[0]?.problem}
              {skipped.length > 1 ? " (and others like it)" : ""}
            </span>
          </li>
        ) : null}
        {warned.length ? (
          <li className="flex items-start gap-2">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
            <span>
              {plural(warned.length, "order")} with a note, such as order {warned[0]?.orderId}:{" "}
              {warned[0]?.warnings[0]}
            </span>
          </li>
        ) : null}
        {refused.length ? (
          <li className="grid gap-1.5">
            <span className="flex items-start gap-2">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
              {plural(refused.length, "order")} can't come in. Fix{" "}
              {refused.length === 1 ? "it" : "them"} in the file and upload it again:
            </span>
            <ul className="grid gap-1 ps-6 text-muted-foreground text-xs">
              {refused.slice(0, SHOWN).map((o) => (
                <li key={o.orderId}>
                  <span className="font-medium text-foreground">Order {o.orderId}</span> ·{" "}
                  {o.problem}
                </li>
              ))}
              {refused.length > SHOWN ? <li>and {refused.length - SHOWN} more.</li> : null}
            </ul>
          </li>
        ) : null}
        {summary.ignoredColumns.length ? (
          <li className="text-muted-foreground text-xs">
            Not read: {summary.ignoredColumns.join(", ")}.
          </li>
        ) : null}
      </ul>
      <div className="flex flex-wrap gap-2">
        {coming ? (
          <Button size="sm" onClick={onSave} disabled={pending}>
            {saving ? <Spinner /> : <FileUp />}
            Bring in {plural(coming, "order")}
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={pending}>
          {coming ? "Cancel" : "Choose another file"}
        </Button>
      </div>
    </div>
  );
}

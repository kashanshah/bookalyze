"use client";

import {
  BULK_FIELD_INFO,
  BULK_FIELDS,
  type BulkField,
  type BulkMapping,
  type BulkPlan,
  bulkProblemsFor,
  type CustomFieldDef,
  guessBulkMapping,
  readCsvTable,
} from "@bookalyze/core";
import { CheckCircle2, Download, FileSpreadsheet, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Amount } from "@/components/accounting/amount";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-card";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import type { BulkDocumentResult } from "@/server/invoicing-bulk";
import { checkBulkCsv, createBulkDocuments } from "./actions";

const MAX_BYTES = 2 * 1024 * 1024;
const BATCH = 10;
/** The fields almost every file needs, shown first. */
const MAIN: BulkField[] = [
  "group",
  "customerName",
  "customerEmail",
  "description",
  "quantity",
  "unitPrice",
];

type Step = "upload" | "map" | "check" | "run";
type Mode = "draft" | "issue" | "send";

type FileState = { name: string; csv: string; headers: string[]; sample: string[] };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * The bulk-invoicing steps: upload a CSV, match its columns to fields, check every row, then make
 * the documents in batches of ten with a progress bar and a result for each.
 */
export function BulkWizard({
  slug,
  customFields,
  locale,
}: {
  slug: string;
  customFields: CustomFieldDef[];
  locale: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("upload");
  const [file, setFile] = useState<FileState | null>(null);
  const [mapping, setMapping] = useState<BulkMapping>({});
  const [plan, setPlan] = useState<BulkPlan | null>(null);
  const [mode, setMode] = useState<Mode>("draft");
  const [results, setResults] = useState<BulkDocumentResult[]>([]);
  const [total, setTotal] = useState(0);
  const [running, setRunning] = useState(false);
  const [pending, startTransition] = useTransition();
  const base = `/o/${slug}/invoicing`;

  const reset = () => {
    setStep("upload");
    setFile(null);
    setPlan(null);
    setResults([]);
    setTotal(0);
  };

  const readFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_BYTES) {
      toast.error("That file is larger than 2 MB. Split it into smaller files.");
      return;
    }
    const csv = await f.text();
    const table = readCsvTable(csv);
    if (table.headers.length === 0 || table.rows.length === 0) {
      toast.error("That file has no rows. Save the spreadsheet as CSV and try again.");
      return;
    }
    setFile({ name: f.name, csv, headers: table.headers, sample: table.rows[0] ?? [] });
    setMapping(guessBulkMapping(table.headers, customFields));
    setPlan(null);
    setStep("map");
  };

  const check = () => {
    if (!file) return;
    startTransition(async () => {
      const result = await checkBulkCsv(slug, file.csv, mapping);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setPlan(result.plan);
      setStep("check");
    });
  };

  const run = async () => {
    if (!file || !plan) return;
    const keys = plan.ready;
    setStep("run");
    setRunning(true);
    setResults([]);
    setTotal(keys.length);
    const done: BulkDocumentResult[] = [];
    for (let i = 0; i < keys.length; i += BATCH) {
      const result = await createBulkDocuments(slug, {
        csv: file.csv,
        mapping,
        keys: keys.slice(i, i + BATCH),
        issue: mode !== "draft",
        send: mode === "send",
      }).catch(() => null);
      if (!result?.ok) {
        toast.error(result?.message ?? "We lost the connection. What's made so far is listed.");
        break;
      }
      done.push(...result.results);
      setResults([...done]);
    }
    setRunning(false);
    const made = done.filter((r) => r.ok).length;
    if (made) {
      toast.success(
        mode === "draft" ? `${plural(made, "draft")} saved` : `${plural(made, "invoice")} issued`,
      );
    }
    router.refresh();
  };

  return (
    <div className="grid gap-6">
      <Steps step={step} />
      {step === "upload" ? (
        <Upload onFile={readFile} templateHref={`${base}/bulk/template.csv`} />
      ) : null}
      {step === "map" && file ? (
        <MapColumns
          file={file}
          mapping={mapping}
          customFields={customFields}
          onChange={setMapping}
          onBack={reset}
          onNext={check}
          pending={pending}
        />
      ) : null}
      {step === "check" && plan && file ? (
        <CheckRows
          plan={plan}
          locale={locale}
          mode={mode}
          onMode={setMode}
          onBack={() => setStep("map")}
          onRun={run}
          fileName={file.name}
        />
      ) : null}
      {step === "run" ? (
        <Results
          base={base}
          results={results}
          total={total}
          running={running}
          mode={mode}
          onAgain={reset}
        />
      ) : null}
    </div>
  );
}

function Steps({ step }: { step: Step }) {
  const steps: { id: Step; label: string }[] = [
    { id: "upload", label: "Upload" },
    { id: "map", label: "Match columns" },
    { id: "check", label: "Check" },
    { id: "run", label: "Make" },
  ];
  const at = steps.findIndex((s) => s.id === step);
  return (
    <ol className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      {steps.map((s, i) => (
        <li
          key={s.id}
          className={cn(
            "flex items-center gap-2",
            i === at ? "font-medium text-foreground" : "text-muted-foreground",
          )}
          aria-current={i === at ? "step" : undefined}
        >
          <span
            className={cn(
              "grid size-6 place-items-center rounded-full border text-xs tabular-nums",
              i < at && "border-primary bg-primary text-primary-foreground",
              i === at && "border-foreground",
            )}
          >
            {i + 1}
          </span>
          {s.label}
        </li>
      ))}
    </ol>
  );
}

function Upload({
  onFile,
  templateHref,
}: {
  onFile: (f: File | undefined) => void;
  templateHref: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <section className="fade-in-0 grid animate-in gap-4">
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          onFile(e.dataTransfer.files[0]);
        }}
        className={cn(
          "grid min-h-48 place-items-center rounded-2xl border border-dashed bg-card p-6 text-center transition-colors",
          "hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          over && "border-primary bg-muted/40",
        )}
      >
        <span className="grid justify-items-center gap-2">
          <FileSpreadsheet className="size-6 text-muted-foreground" aria-hidden />
          <span className="font-medium">Drop a CSV file here, or choose one</span>
          <span className="max-w-md text-muted-foreground text-sm">
            One row per invoice line, up to 1,000 rows and 2 MB. Save Excel or Google Sheets files
            as CSV first.
          </span>
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        aria-label="CSV file"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <p className="text-muted-foreground text-sm">
        Not sure how to lay it out?{" "}
        <a
          href={templateHref}
          className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline"
        >
          <Download className="size-3.5" aria-hidden />
          Download the example file
        </a>
      </p>
    </section>
  );
}

function MapColumns({
  file,
  mapping,
  customFields,
  onChange,
  onBack,
  onNext,
  pending,
}: {
  file: FileState;
  mapping: BulkMapping;
  customFields: CustomFieldDef[];
  onChange: (m: BulkMapping) => void;
  onBack: () => void;
  onNext: () => void;
  pending: boolean;
}) {
  const id = useId();
  const others = BULK_FIELDS.filter((f) => !MAIN.includes(f));
  const set = (field: BulkField, value: string) =>
    onChange({ ...mapping, [field]: value === "" ? null : Number(value) });
  const setCustom = (key: string, value: string) =>
    onChange({
      ...mapping,
      customFields: { ...(mapping.customFields ?? {}), [key]: value === "" ? null : Number(value) },
    });
  const hasCustomer = mapping.customerName != null || mapping.customerEmail != null;
  const hasLine = mapping.description != null || mapping.item != null;

  const row = (
    key: string,
    label: string,
    hint: string,
    value: number | null | undefined,
    on: (v: string) => void,
  ) => {
    const sample = value != null ? file.sample[value] : undefined;
    return (
      <div
        key={key}
        className="grid gap-1.5 py-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:items-start sm:gap-4"
      >
        <div className="min-w-0">
          <Label htmlFor={`${id}-${key}`}>{label}</Label>
          {hint ? <p className="mt-0.5 text-muted-foreground text-xs">{hint}</p> : null}
        </div>
        <div className="grid min-w-0 gap-1">
          <select
            id={`${id}-${key}`}
            value={value == null ? "" : String(value)}
            onChange={(e) => on(e.target.value)}
            className="h-9 w-full min-w-0 rounded-md border bg-background px-3 text-sm"
          >
            <option value="">Not in the file</option>
            {file.headers.map((h, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: headers may repeat; the index is the value.
              <option key={i} value={i}>
                {h || `Column ${i + 1}`}
              </option>
            ))}
          </select>
          {sample ? (
            <p className="truncate text-muted-foreground text-xs">First row: {sample}</p>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <section className="fade-in-0 grid animate-in gap-4">
      <div className="rounded-2xl border bg-card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-base">Match the columns</h2>
          <p className="text-muted-foreground text-sm">
            {file.name} · {plural(file.headers.length, "column")}
          </p>
        </div>
        <p className="mt-1 text-muted-foreground text-sm">
          We matched what we could from the headers. Check each one, then check the rows.
        </p>
        <div className="mt-2 divide-y">
          {MAIN.map((f) =>
            row(f, BULK_FIELD_INFO[f].label, BULK_FIELD_INFO[f].hint, mapping[f], (v) => set(f, v)),
          )}
        </div>
        <details className="group mt-2 border-t pt-3">
          <summary className="cursor-pointer select-none font-medium text-sm">
            More fields: dates, terms, tax, saved items
            {customFields.length ? ", custom fields" : ""}
          </summary>
          <div className="mt-1 divide-y">
            {others.map((f) =>
              row(f, BULK_FIELD_INFO[f].label, BULK_FIELD_INFO[f].hint, mapping[f], (v) =>
                set(f, v),
              ),
            )}
            {customFields.map((d) =>
              row(`cf-${d.key}`, d.label, "Custom field", mapping.customFields?.[d.key], (v) =>
                setCustom(d.key, v),
              ),
            )}
          </div>
        </details>
      </div>
      {!hasCustomer || !hasLine ? (
        <p className="text-destructive text-sm" role="alert">
          {!hasCustomer
            ? "Choose the column with the customer's name or email."
            : "Choose the column with each line's description or saved item."}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={onBack}>
          Choose another file
        </Button>
        <Button onClick={onNext} disabled={pending || !hasCustomer || !hasLine}>
          {pending ? <Spinner /> : null}
          {pending ? "Checking…" : "Check the rows"}
        </Button>
      </div>
    </section>
  );
}

function CheckRows({
  plan,
  locale,
  mode,
  onMode,
  onBack,
  onRun,
  fileName,
}: {
  plan: BulkPlan;
  locale: string;
  mode: Mode;
  onMode: (m: Mode) => void;
  onBack: () => void;
  onRun: () => void;
  fileName: string;
}) {
  const ready = new Set(plan.ready);
  const blocked = plan.documents.length - plan.ready.length;
  const fileProblems = plan.problems.filter((p) => p.field === "file");
  const n = plan.ready.length;
  const action =
    mode === "draft"
      ? `Save ${plural(n, "draft")}`
      : mode === "issue"
        ? `Issue ${plural(n, "invoice")}`
        : `Issue and send ${plural(n, "invoice")}`;
  return (
    <section className="fade-in-0 grid animate-in gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-base">
          {plural(n, "invoice")} ready
          {blocked ? (
            <span className="font-normal text-muted-foreground">
              {" "}
              · {plural(blocked, "invoice")} with problems
            </span>
          ) : null}
        </h2>
        <p className="text-muted-foreground text-sm">
          {fileName} · {plural(plan.rowCount, "row")}
        </p>
      </div>

      {fileProblems.map((p) => (
        <p
          key={p.message}
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-destructive/40 px-4 py-3 text-sm"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          {p.message}
        </p>
      ))}

      {plan.documents.length ? (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {plan.documents.map((d) => {
            const problems = bulkProblemsFor(plan, d);
            const ok = ready.has(d.key);
            return (
              <li key={d.key} className="grid gap-1 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {d.customer.name ?? d.customer.email ?? "No customer"}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {d.key.startsWith("row ") ? `Line ${d.rows[0]}` : `Invoice ${d.key}`} ·{" "}
                      {plural(d.lines.length, "line")} · {d.issueDate}
                      {d.dueDate
                        ? `, due ${d.dueDate}`
                        : d.terms
                          ? ` · ${d.terms.replace(/_/g, " ")}`
                          : ""}
                    </p>
                  </div>
                  <div className="grid shrink-0 justify-items-end gap-1 text-end">
                    {d.subtotal ? (
                      <Amount
                        value={d.subtotal}
                        currency={d.currency}
                        locale={locale}
                        className="text-sm"
                      />
                    ) : (
                      <span className="text-muted-foreground text-sm">{d.currency}</span>
                    )}
                    {ok ? (
                      <Badge variant="success">Ready</Badge>
                    ) : (
                      <Badge variant="destructive">Fix first</Badge>
                    )}
                  </div>
                </div>
                {d.priceFromItems && ok ? (
                  <p className="text-muted-foreground text-xs">
                    Some prices come from saved items
                    {d.subtotal ? "; the total will be higher" : ""}. Tax is added when it's made.
                  </p>
                ) : null}
                {problems.length ? (
                  <ul className="grid gap-0.5 text-destructive text-xs">
                    {problems.map((p, i) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: problems can repeat across lines.
                      <li key={i}>
                        Line {p.row}: {p.message}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {n ? (
        <div className="grid gap-3">
          <h3 className="font-medium text-sm">What should we do with them?</h3>
          <ChoiceCards
            name="bulk-mode"
            value={mode}
            onChange={(v) => onMode(v as Mode)}
            columns={3}
            choices={[
              {
                value: "draft",
                label: "Save as drafts",
                description: "Look them over first. Nothing reaches your books or customers.",
              },
              {
                value: "issue",
                label: "Issue them",
                description: "Numbered and in your books. Send them yourself later.",
              },
              {
                value: "send",
                label: "Issue and email",
                description: "Emailed to each customer with your saved message.",
              },
            ]}
          />
          {blocked ? (
            <p className="text-muted-foreground text-sm">
              Invoices with problems are left out. Fix the file and upload it again to add them.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={onBack}>
          Back to columns
        </Button>
        <Button onClick={onRun} disabled={n === 0}>
          {n === 0 ? "Nothing to make yet" : action}
        </Button>
      </div>
    </section>
  );
}

function Results({
  base,
  results,
  total,
  running,
  mode,
  onAgain,
}: {
  base: string;
  results: BulkDocumentResult[];
  total: number;
  running: boolean;
  mode: Mode;
  onAgain: () => void;
}) {
  const made = results.filter((r) => r.ok).length;
  const failed = results.length - made;
  const pct = total ? Math.round((results.length / total) * 100) : 0;
  return (
    <section className="fade-in-0 grid animate-in gap-5">
      <div className="grid gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-base">
            {running
              ? `Making ${results.length + 1 > total ? total : results.length + 1} of ${total}…`
              : `${plural(made, mode === "draft" ? "draft" : "invoice")} made${failed ? `, ${failed} not` : ""}`}
          </h2>
          <span className="text-muted-foreground text-sm tabular-nums">{pct}%</span>
        </div>
        <div
          className="h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={results.length}
          aria-label="Progress"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      {results.length ? (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {results.map((r) => (
            <li key={r.key} className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="flex min-w-0 items-start gap-2">
                {r.ok ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                ) : (
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                )}
                <div className="min-w-0">
                  <p className="truncate font-medium">{r.customer || r.key}</p>
                  <p
                    className={cn(
                      "text-xs",
                      r.ok && !r.warning ? "text-muted-foreground" : "text-destructive",
                    )}
                  >
                    {r.ok
                      ? (r.warning ??
                        (r.sent ? "Issued and emailed" : r.numberText ? "Issued" : "Draft saved"))
                      : r.message}
                  </p>
                </div>
              </div>
              {r.ok ? (
                <Button asChild variant="ghost" size="sm" className="shrink-0">
                  <Link href={`${base}/documents/${r.id}`}>{r.numberText ?? "Open draft"}</Link>
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {!running ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" onClick={onAgain}>
            Upload another file
          </Button>
          <Button asChild variant="outline">
            <Link href={`${base}/invoices${mode === "draft" ? "?status=draft" : ""}`}>
              See the invoices
            </Link>
          </Button>
        </div>
      ) : null}
    </section>
  );
}

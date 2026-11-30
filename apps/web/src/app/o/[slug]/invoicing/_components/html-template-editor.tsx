"use client";

import {
  checkHtmlTemplate,
  type PlaceholderDoc,
  type RenderTemplate,
  STARTER_HTML_TEMPLATE,
  TEMPLATE_PLACEHOLDERS,
} from "@bookalyze/core";
import { Check, Copy, ImageUp, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  type Ref,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { saveInvoiceTemplateAction, uploadTemplateAssetAction } from "../templates/actions";
import { PreviewFrame } from "./preview-frame";
import { PRO_PRICE, proUpgradeHref } from "./pro-upgrade";
import { TabBar, TemplateActionsMenu } from "./template-controls";
import {
  renderSample,
  SampleControls,
  type SampleOptions,
  type TemplatePreviewContext,
} from "./template-sample";

type Tab = "html" | "css" | "placeholders" | "preview";

/** What a placeholder looks like when pasted into a template. */
export function placeholderSnippet(p: PlaceholderDoc, all = TEMPLATE_PLACEHOLDERS): string {
  if (p.type === "flag") return `{{#if ${p.path}}}…{{/if}}`;
  if (p.type === "list") {
    const hasFields = all.some((x) => x.within === p.path);
    return hasFields ? `{{#${p.path}}}…{{/${p.path}}}` : `{{#${p.path}}}{{.}}{{/${p.path}}}`;
  }
  return `{{${p.path}}}`;
}

/**
 * The HTML template editor (Invoicing Pro): HTML and CSS with {{placeholders}}, a searchable
 * placeholder reference, image uploads, and a live preview that updates as you type. What the
 * sanitizer will remove, and any placeholder mistake, is shown before saving.
 */
export function HtmlTemplateEditor({
  slug,
  mode,
  initial,
  preview,
  demoNote,
  upgrade = true,
  canUpload = true,
}: {
  slug: string;
  mode: "edit" | "demo";
  initial: { id: string | null; name: string; html: string; css: string };
  preview: TemplatePreviewContext;
  demoNote?: ReactNode;
  /** The demo banner offers Invoicing Pro (not for a Pro company's members who aren't admins). */
  upgrade?: boolean;
  canUpload?: boolean;
}) {
  const router = useRouter();
  const [id, setId] = useState(initial.id);
  const [name, setName] = useState(initial.name);
  const [html, setHtml] = useState(initial.html);
  const [css, setCss] = useState(initial.css);
  const [tab, setTab] = useState<Tab>("html");
  const [dirty, setDirty] = useState(false);
  const [confirmStarter, setConfirmStarter] = useState(false);
  const [nameError, setNameError] = useState<string | undefined>();
  const [sample, setSample] = useState<SampleOptions>({
    kind: "invoice",
    currency: "AED",
    long: false,
  });
  const [pending, start] = useTransition();
  const [uploading, startUpload] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const htmlArea = useRef<HTMLTextAreaElement>(null);
  // Where the cursor was in the HTML, so Insert from the placeholder list lands there.
  const cursor = useRef<{ start: number; end: number } | null>(null);
  const editable = mode === "edit";

  // The preview follows the typing a beat behind, so long templates stay responsive.
  const [settled, setSettled] = useState({ html, css });
  useEffect(() => {
    const timer = setTimeout(() => setSettled({ html, css }), 250);
    return () => clearTimeout(timer);
  }, [html, css]);
  const deferred = useDeferredValue(settled);
  const check = useMemo(
    () => checkHtmlTemplate(deferred.html, deferred.css, { assetPrefixes: preview.assetPrefixes }),
    [deferred, preview.assetPrefixes],
  );
  const rendered = useMemo(() => {
    const template: RenderTemplate = { engine: "html", html: deferred.html, css: deferred.css };
    return deferred.html.trim() ? renderSample(template, preview, sample) : "";
  }, [deferred, preview, sample]);

  const insertAtCursor = (text: string) => {
    const area = htmlArea.current;
    const at = area
      ? { start: area.selectionStart, end: area.selectionEnd }
      : (cursor.current ?? { start: html.length, end: html.length });
    setHtml((h) => h.slice(0, at.start) + text + h.slice(at.end));
    const caret = at.start + text.length;
    cursor.current = { start: caret, end: caret };
    setDirty(true);
    setTab("html");
    requestAnimationFrame(() => {
      htmlArea.current?.focus();
      htmlArea.current?.setSelectionRange(caret, caret);
    });
  };

  const applyStarter = () => {
    setHtml(STARTER_HTML_TEMPLATE.html);
    setCss(STARTER_HTML_TEMPLATE.css ?? "");
    setDirty(true);
    setConfirmStarter(false);
    setTab("html");
  };

  const save = () =>
    start(async () => {
      setNameError(undefined);
      const result = await saveInvoiceTemplateAction(slug, {
        id,
        name,
        engine: "html",
        html,
        css,
      });
      if (!result.ok) {
        if (result.errors?.name) setNameError(result.errors.name);
        toast.error(result.message);
        return;
      }
      setDirty(false);
      if (result.problems.length > 0) {
        toast.warning(`Saved. ${result.problems.length} thing(s) will be left out when printing.`);
      } else toast.success("Template saved");
      if (!id) {
        setId(result.id);
        router.replace(`/o/${slug}/invoicing/templates/${result.id}`);
      } else router.refresh();
    });

  const upload = (file: File) =>
    startUpload(async () => {
      const form = new FormData();
      form.set("file", file);
      const result = await uploadTemplateAssetAction(slug, form);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      insertAtCursor(`<img src="${result.url}" alt="">`);
      await navigator.clipboard?.writeText(result.url).catch(() => undefined);
      toast.success("Image added to the HTML. Its address is copied too.");
    });

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
      {mode === "demo" ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 px-4 py-3 text-sm">
          <div className="min-w-0">{demoNote}</div>
          {upgrade ? (
            <Button asChild size="sm">
              <Link href={proUpgradeHref(slug)}>Upgrade · {PRO_PRICE}</Link>
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <Field
          label="Template name"
          htmlFor="template-name"
          error={nameError}
          className="min-w-[12rem] flex-1"
        >
          <Input
            id="template-name"
            value={name}
            maxLength={120}
            onChange={(e) => {
              setName(e.target.value);
              setDirty(true);
            }}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => (html.trim() ? setConfirmStarter(true) : applyStarter())}
          >
            Start from Classic HTML
          </Button>
          {id && editable ? (
            <TemplateActionsMenu
              slug={slug}
              id={id}
              name={name}
              onDuplicated={(copy) => router.push(`/o/${slug}/invoicing/templates/${copy}`)}
              onArchived={() => router.push(`/o/${slug}/invoicing/templates`)}
            />
          ) : null}
          <Button onClick={save} disabled={!editable || pending || (!dirty && Boolean(id))}>
            {pending ? "Saving…" : id ? (dirty ? "Save changes" : "Saved") : "Save template"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className={cn("grid min-w-0 gap-3", tab === "preview" && "max-lg:hidden")}>
          <div className="flex items-end justify-between gap-2">
            <TabBar
              label="Template"
              className="min-w-0 flex-1 overflow-x-auto"
              value={tab}
              onChange={setTab}
              tabs={[
                { value: "html", label: "HTML" },
                { value: "css", label: "CSS" },
                { value: "placeholders", label: "Placeholders" },
                { value: "preview", label: "Preview", className: "lg:hidden" },
              ]}
            />
            {canUpload ? (
              <>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) upload(file);
                  }}
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="mb-1.5 shrink-0"
                  disabled={!editable || uploading}
                  onClick={() => fileInput.current?.click()}
                >
                  <ImageUp />
                  <span className="max-sm:sr-only">{uploading ? "Uploading…" : "Image"}</span>
                </Button>
              </>
            ) : null}
          </div>

          {tab === "html" ? (
            <CodeArea
              ref={htmlArea}
              label="HTML"
              value={html}
              onCursor={(start, end) => {
                cursor.current = { start, end };
              }}
              onChange={(v) => {
                setHtml(v);
                setDirty(true);
              }}
            />
          ) : tab === "css" ? (
            <CodeArea
              label="CSS"
              value={css}
              onChange={(v) => {
                setCss(v);
                setDirty(true);
              }}
            />
          ) : tab === "placeholders" ? (
            <PlaceholderReference onInsert={(text) => insertAtCursor(text)} />
          ) : null}

          {check.error ? (
            <Alert variant="destructive">
              <p className="font-medium">
                The {check.error.field === "css" ? "CSS" : "HTML"} has a placeholder problem
              </p>
              <p className="mt-1">{check.error.message}</p>
            </Alert>
          ) : null}
          {check.removed.length > 0 ? (
            <Alert>
              <p className="font-medium">Left out when printing</p>
              <p className="mt-1 text-muted-foreground">
                For safety, documents can't run scripts or load anything from other sites. Upload
                images here instead.
              </p>
              <ul className="mt-2 list-disc ps-5 text-muted-foreground">
                {check.removed.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </Alert>
          ) : null}
        </div>

        <div
          className={cn("grid gap-3 lg:sticky lg:top-4", tab === "preview" ? "" : "max-lg:hidden")}
        >
          <TabBar
            label="Template"
            className="lg:hidden"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "html", label: "HTML" },
              { value: "css", label: "CSS" },
              { value: "placeholders", label: "Placeholders" },
              { value: "preview", label: "Preview" },
            ]}
          />
          <SampleControls value={sample} onChange={setSample} />
          {rendered ? (
            <PreviewFrame html={rendered} title="Template preview" interactive />
          ) : (
            <div className="grid aspect-[210/297] w-full place-items-center rounded-xl border border-dashed p-6 text-center text-muted-foreground text-sm">
              Write some HTML, or start from Classic HTML, to see your document here.
            </div>
          )}
        </div>
      </div>

      <Dialog open={confirmStarter} onOpenChange={setConfirmStarter}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Replace your HTML and CSS?</DialogTitle>
            <DialogDescription>
              The Classic starter replaces what's in the editor. Nothing is saved until you save the
              template.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmStarter(false)}>
              Keep mine
            </Button>
            <Button onClick={applyStarter}>Replace</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** A plain code editor: monospace, line numbers in a gutter that scrolls with the text. */
function CodeArea({
  ref,
  label,
  value,
  onChange,
  onCursor,
}: {
  ref?: Ref<HTMLTextAreaElement>;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onCursor?: (start: number, end: number) => void;
}) {
  const gutter = useRef<HTMLDivElement>(null);
  const count = Math.max(1, value.split("\n").length);
  return (
    <div className="flex h-[28rem] overflow-hidden rounded-xl border bg-card font-mono text-xs leading-5 lg:h-[36rem]">
      <div
        ref={gutter}
        aria-hidden
        className="select-none overflow-hidden border-e bg-muted/40 px-2 py-3 text-end text-muted-foreground tabular-nums"
      >
        {Array.from({ length: count }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: line numbers are their index.
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      <textarea
        ref={ref}
        aria-label={label}
        value={value}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        wrap="off"
        onScroll={(e) => {
          if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
        }}
        onKeyDown={(e) => {
          if (e.key === "Tab" && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey) {
            e.preventDefault();
            const el = e.currentTarget;
            const { selectionStart: s, selectionEnd: end } = el;
            onChange(`${value.slice(0, s)}  ${value.slice(end)}`);
            requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2));
          }
        }}
        onSelect={(e) => onCursor?.(e.currentTarget.selectionStart, e.currentTarget.selectionEnd)}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 resize-none bg-transparent px-3 py-3 text-foreground outline-none"
      />
    </div>
  );
}

/** Every placeholder, grouped and searchable, each with a copy button. */
function PlaceholderReference({ onInsert }: { onInsert: (text: string) => void }) {
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const found = TEMPLATE_PLACEHOLDERS.filter(
      (p) =>
        !q ||
        p.path.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.group.toLowerCase().includes(q),
    );
    const byGroup = new Map<string, PlaceholderDoc[]>();
    for (const p of found) byGroup.set(p.group, [...(byGroup.get(p.group) ?? []), p]);
    return [...byGroup.entries()];
  }, [query]);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied((c) => (c === text ? null : c)), 1500);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it instead.");
    }
  };
  return (
    <div className="grid h-[28rem] grid-rows-[auto_minmax(0,1fr)] gap-3 lg:h-[36rem]">
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          aria-label="Search placeholders"
          placeholder="Search: number, due date, lines…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="ps-9"
        />
      </div>
      <div className="overflow-y-auto rounded-xl border bg-card">
        {groups.length === 0 ? (
          <p className="p-4 text-muted-foreground text-sm">Nothing matches “{query}”.</p>
        ) : (
          groups.map(([group, items]) => (
            <section key={group} className="border-b last:border-b-0">
              <h3 className="sticky top-0 bg-card/95 px-4 py-2 font-medium text-muted-foreground text-xs">
                {group}
              </h3>
              <ul className="divide-y">
                {items.map((p) => {
                  const snippet = placeholderSnippet(p);
                  const key = `${p.within ?? ""}.${p.path}`;
                  return (
                    <li key={key} className="flex items-start gap-2 px-4 py-2">
                      <div className="grid min-w-0 flex-1 gap-0.5">
                        <code className="break-all font-mono text-xs">
                          {p.within ? (
                            <span className="text-muted-foreground">inside {p.within}: </span>
                          ) : null}
                          {snippet}
                        </code>
                        <span className="text-muted-foreground text-xs">
                          {p.description}
                          {p.type === "value" && p.example ? ` e.g. ${p.example}` : ""}
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => onInsert(snippet)}
                      >
                        Insert
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="size-7 p-0"
                        aria-label={`Copy ${snippet}`}
                        onClick={() => copy(snippet)}
                      >
                        {copied === snippet ? <Check /> : <Copy />}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

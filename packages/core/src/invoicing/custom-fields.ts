import { isDecimal } from "../money";
import { formatDocumentDate } from "./templates/format";

/**
 * Custom fields (Invoicing Pro, `invoicing.custom_fields`). A company defines them once in
 * Settings (`invoicing_settings.custom_fields`): a label, a type, where they go (the document,
 * each line, or the customer) and whether they print. Values are stored by the field's key
 * (`documents.data.customFieldValues`, `document_lines.data.customFieldValues`, the customer's
 * `invoicing_customers.custom_fields`), and the printed list (`{ key, label, value }`) is worked
 * out here, so the editor, the server and the renderer agree.
 */

export const CUSTOM_FIELD_TYPES = ["text", "textarea", "number", "date", "select"] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export const CUSTOM_FIELD_PLACES = ["document", "line", "customer"] as const;
export type CustomFieldPlace = (typeof CUSTOM_FIELD_PLACES)[number];

export const CUSTOM_FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: "Text",
  textarea: "Long text (several lines)",
  number: "Number",
  date: "Date",
  select: "Choice from a list",
};

export const CUSTOM_FIELD_PLACE_LABELS: Record<CustomFieldPlace, string> = {
  document: "Each document",
  line: "Each line",
  customer: "Each customer",
};

export type CustomFieldDef = {
  /** Stable id used in placeholders: `{{invoice.fields.project_code}}`. */
  key: string;
  label: string;
  type: CustomFieldType;
  on: CustomFieldPlace;
  /** For "select": the choices. */
  options: string[];
  /** Printed on the PDF and hosted page; otherwise kept for your own records. */
  showOnPdf: boolean;
};

export const CUSTOM_FIELD_LIMITS = {
  fields: 30,
  label: 60,
  value: 500,
  /** A long-text field's value, line breaks included. */
  longValue: 2000,
  options: 30,
  option: 80,
} as const;

export type PrintedCustomField = { key: string; label: string; value: string };

const KEY = /^[a-z][a-z0-9_]{0,39}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A key from a label: "Project code" → "project_code". Unique against `taken`. */
export function customFieldKey(label: string, taken: Iterable<string> = []): string {
  const used = new Set(taken);
  const base =
    label
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .replace(/^(\d)/, "f_$1")
      .slice(0, 36) || "field";
  let key = base;
  for (let n = 2; used.has(key); n++) key = `${base}_${n}`;
  return key;
}

function isObj(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point.
const CONTROL = /[\u0000-\u001f\u007f]/g;

/** Plain text: control characters become spaces, trimmed, at most `max`. */
function clean(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(CONTROL, " ").trim().slice(0, max);
}

/**
 * Text that keeps its line breaks (long-text fields): other control characters become spaces,
 * each line is trimmed, runs of blank lines become one, at most `max`.
 */
function cleanLines(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(CONTROL, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

/** A field's value as kept: long text keeps its lines and may be longer. */
function cleanValue(type: CustomFieldType, value: unknown): string {
  return type === "textarea"
    ? cleanLines(value, CUSTOM_FIELD_LIMITS.longValue)
    : clean(value, CUSTOM_FIELD_LIMITS.value);
}

/**
 * The field definitions from settings, cleaned: unknown types and places dropped, keys made
 * unique, at most 30. Older rows (PR 1's `{ key, label, on }`) read as printed text fields.
 */
export function parseCustomFieldDefs(raw: unknown): CustomFieldDef[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomFieldDef[] = [];
  const keys = new Set<string>();
  for (const item of raw) {
    if (!isObj(item)) continue;
    const label = clean(item.label, CUSTOM_FIELD_LIMITS.label);
    if (!label) continue;
    const on = (CUSTOM_FIELD_PLACES as readonly string[]).includes(String(item.on))
      ? (item.on as CustomFieldPlace)
      : "document";
    const type = (CUSTOM_FIELD_TYPES as readonly string[]).includes(String(item.type))
      ? (item.type as CustomFieldType)
      : "text";
    const wanted = typeof item.key === "string" && KEY.test(item.key) ? item.key : null;
    const key = wanted && !keys.has(wanted) ? wanted : customFieldKey(label, keys);
    keys.add(key);
    const options = Array.isArray(item.options)
      ? [
          ...new Set(
            item.options
              .map((o) => clean(o, CUSTOM_FIELD_LIMITS.option))
              .filter(Boolean)
              .slice(0, CUSTOM_FIELD_LIMITS.options),
          ),
        ]
      : [];
    out.push({
      key,
      label,
      type: type === "select" && options.length === 0 ? "text" : type,
      on,
      options: type === "select" ? options : [],
      showOnPdf: typeof item.showOnPdf === "boolean" ? item.showOnPdf : true,
    });
    if (out.length >= CUSTOM_FIELD_LIMITS.fields) break;
  }
  return out;
}

export function customFieldsFor(
  defs: readonly CustomFieldDef[],
  on: CustomFieldPlace,
): CustomFieldDef[] {
  return defs.filter((d) => d.on === on);
}

/** Reads a stored `{ key: value }` map defensively. */
export function readCustomFieldValues(raw: unknown): Record<string, string> {
  if (!isObj(raw)) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (KEY.test(key) && typeof value === "string" && value.trim()) {
      out[key] = value.trim().slice(0, CUSTOM_FIELD_LIMITS.longValue);
    }
  }
  return out;
}

export type CustomFieldCheck = {
  /** The values kept, by key: only defined fields, trimmed, blanks left out. */
  values: Record<string, string>;
  /** Problems by key, in plain words. */
  errors: Record<string, string>;
};

/**
 * Checks the values typed for one place against the definitions: numbers are numbers, dates are
 * dates, a choice is one of the options. Values for fields that no longer exist are dropped.
 */
export function checkCustomFieldValues(
  defs: readonly CustomFieldDef[],
  on: CustomFieldPlace,
  raw: unknown,
): CustomFieldCheck {
  const input = isObj(raw) ? raw : {};
  const values: Record<string, string> = {};
  const errors: Record<string, string> = {};
  for (const def of customFieldsFor(defs, on)) {
    const value = cleanValue(def.type, input[def.key]);
    if (!value) continue;
    if (def.type === "number" && !isDecimal(value)) {
      errors[def.key] = `${def.label} must be a number.`;
      continue;
    }
    if (def.type === "date" && !DATE.test(value)) {
      errors[def.key] = `${def.label} must be a date (YYYY-MM-DD).`;
      continue;
    }
    if (def.type === "select" && !def.options.includes(value)) {
      errors[def.key] = `${def.label} must be one of: ${def.options.join(", ")}.`;
      continue;
    }
    values[def.key] = value;
  }
  return { values, errors };
}

/** How a value prints: dates as "29 Nov 2026", the rest as typed. */
export function formatCustomFieldValue(def: Pick<CustomFieldDef, "type">, value: string): string {
  return def.type === "date" ? formatDocumentDate(value) || value : value;
}

/** The fields that print for one place, in the order Settings lists them. */
export function printedCustomFields(
  defs: readonly CustomFieldDef[],
  on: CustomFieldPlace,
  values: Record<string, string> | null | undefined,
): PrintedCustomField[] {
  if (!values) return [];
  return customFieldsFor(defs, on)
    .filter((d) => d.showOnPdf && values[d.key])
    .map((d) => ({
      key: d.key,
      label: d.label,
      value: formatCustomFieldValue(d, values[d.key] ?? ""),
    }));
}

/** Reads a printed list (`data.customFields`) defensively. */
export function readPrintedCustomFields(raw: unknown, max = 30): PrintedCustomField[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isObj)
    .map((f) => ({
      key: typeof f.key === "string" && KEY.test(f.key) ? f.key : "",
      label: clean(f.label, 120),
      value: cleanLines(f.value, CUSTOM_FIELD_LIMITS.longValue),
    }))
    .filter((f) => f.label && f.value)
    .slice(0, max);
}

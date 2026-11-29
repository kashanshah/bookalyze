import { escapeHtml } from "./escape";

/**
 * A small logic-less template engine for uploaded HTML templates (Invoicing Pro), in the spirit
 * of Mustache:
 *
 *   {{invoice.number}}            a value, always HTML-escaped
 *   {{#lines}}…{{/lines}}         repeat for each item of a list (or once, for a truthy value)
 *   {{#each lines}}…{{/each}}     the same, Handlebars-style
 *   {{^lines}}…{{/lines}}         only when the list is empty or the value is missing
 *   {{#if x}}…{{else}}…{{/if}}    a condition, with an optional else
 *   {{#unless x}}…{{/unless}}     the opposite
 *   {{.}}                         the current item, inside a section
 *   {{! a comment }}              left out
 *
 * There is deliberately no unescaped output: `{{{x}}}` and `{{& x}}` are printed escaped like
 * any other value, so a template can never inject markup through data. No helpers, no partials,
 * no expressions: templates place values, they don't compute them.
 */

export type TemplateValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | TemplateValue[]
  | { [key: string]: TemplateValue };

type Node =
  | { kind: "text"; text: string }
  | { kind: "var"; path: string }
  | {
      kind: "section";
      tag: "section" | "each" | "if" | "unless" | "inverted";
      path: string;
      children: Node[];
      otherwise: Node[];
    };

export class TemplateSyntaxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TemplateSyntaxError";
  }
}

export const ENGINE_LIMITS = {
  /** Sections inside sections. */
  depth: 12,
  /** Characters of output, so a loop can't blow up the renderer. */
  output: 2_000_000,
  /** Characters of template source. */
  source: 200_000,
} as const;

const PATH = /^(\.|[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*|\.\d+)*)$/;

type Open = Extract<Node, { kind: "section" }> & { inElse: boolean };

/** Parses a template into a tree, or throws a TemplateSyntaxError saying what's wrong and where. */
export function parseTemplate(source: string): Node[] {
  if (source.length > ENGINE_LIMITS.source) {
    throw new TemplateSyntaxError("The template is too long.");
  }
  const root: Node[] = [];
  const stack: Open[] = [];
  const target = (): Node[] => {
    const top = stack[stack.length - 1];
    if (!top) return root;
    return top.inElse ? top.otherwise : top.children;
  };
  const lineAt = (index: number) => source.slice(0, index).split("\n").length;

  const tag = /\{\{(\{?)([\s\S]*?)\}\}(\}?)/g;
  let last = 0;
  let match: RegExpExecArray | null = tag.exec(source);
  while (match) {
    if (match.index > last) target().push({ kind: "text", text: source.slice(last, match.index) });
    last = match.index + match[0].length;
    const line = lineAt(match.index);
    let body = (match[2] ?? "").trim();
    // Triple braces ({{{x}}}) and {{& x}} would be unescaped in Mustache; here they're escaped
    // like everything else.
    if (body.startsWith("&")) body = body.slice(1).trim();

    if (body.startsWith("!")) {
      // A comment.
    } else if (body.startsWith("#") || body.startsWith("^")) {
      const inverted = body.startsWith("^");
      const words = body.slice(1).trim().split(/\s+/);
      let kind: Open["tag"] = inverted ? "inverted" : "section";
      let path = words[0] ?? "";
      if (!inverted && (path === "if" || path === "each" || path === "unless")) {
        kind = path;
        path = words[1] ?? "";
        if (words.length > 2)
          throw new TemplateSyntaxError(`Line ${line}: "{{${body}}}" takes one name.`);
      } else if (words.length > 1) {
        throw new TemplateSyntaxError(`Line ${line}: "{{${body}}}" takes one name.`);
      }
      if (!PATH.test(path)) {
        throw new TemplateSyntaxError(`Line ${line}: "${path || body}" isn't a placeholder name.`);
      }
      if (stack.length >= ENGINE_LIMITS.depth) {
        throw new TemplateSyntaxError(`Line ${line}: sections are nested too deeply.`);
      }
      const node: Open = {
        kind: "section",
        tag: kind,
        path,
        children: [],
        otherwise: [],
        inElse: false,
      };
      target().push(node);
      stack.push(node);
    } else if (body.startsWith("/")) {
      const name = body.slice(1).trim();
      const top = stack.pop();
      if (!top) throw new TemplateSyntaxError(`Line ${line}: "{{/${name}}}" closes nothing.`);
      const expected =
        top.tag === "if" || top.tag === "each" || top.tag === "unless" ? top.tag : top.path;
      if (name !== expected) {
        throw new TemplateSyntaxError(
          `Line ${line}: expected "{{/${expected}}}", found "{{/${name}}}".`,
        );
      }
    } else if (body === "else") {
      const top = stack[stack.length - 1];
      if (!top || top.tag === "each" || top.inElse) {
        throw new TemplateSyntaxError(
          `Line ${line}: "{{else}}" must be inside "{{#if}}" or a section.`,
        );
      }
      top.inElse = true;
    } else {
      if (!PATH.test(body)) {
        throw new TemplateSyntaxError(`Line ${line}: "${body}" isn't a placeholder name.`);
      }
      target().push({ kind: "var", path: body });
    }
    match = tag.exec(source);
  }
  if (last < source.length) target().push({ kind: "text", text: source.slice(last) });
  const open = stack.pop();
  if (open) {
    const name =
      open.tag === "if" || open.tag === "each" || open.tag === "unless" ? open.tag : open.path;
    throw new TemplateSyntaxError(
      `"{{#${open.tag === "section" || open.tag === "inverted" ? "" : `${open.tag} `}${open.path}}}" is never closed with "{{/${name}}}".`,
    );
  }
  return strip(root);
}

/** Drops the editor-only `inElse` flag. */
function strip(nodes: Node[]): Node[] {
  return nodes.map((n) =>
    n.kind === "section"
      ? {
          kind: "section",
          tag: n.tag,
          path: n.path,
          children: strip(n.children),
          otherwise: strip(n.otherwise),
        }
      : n,
  );
}

function lookup(stack: readonly TemplateValue[], path: string): TemplateValue {
  if (path === ".") return stack[stack.length - 1];
  const [head = "", ...rest] = path.split(".");
  // The innermost context that has the first name wins, like Mustache.
  for (let i = stack.length - 1; i >= 0; i--) {
    const ctx = stack[i];
    if (ctx && typeof ctx === "object" && !Array.isArray(ctx) && Object.hasOwn(ctx, head)) {
      let value: TemplateValue = ctx[head];
      for (const key of rest) {
        if (value && typeof value === "object") {
          value = Array.isArray(value)
            ? /^\d+$/.test(key)
              ? value[Number(key)]
              : undefined
            : Object.hasOwn(value, key)
              ? value[key]
              : undefined;
        } else {
          return undefined;
        }
      }
      return value;
    }
  }
  return undefined;
}

function truthy(value: TemplateValue): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "string") return value.trim() !== "";
  return Boolean(value);
}

function print(value: TemplateValue): string {
  if (typeof value === "string") return escapeHtml(value);
  if (typeof value === "number" || typeof value === "boolean") return escapeHtml(String(value));
  return "";
}

/** Renders a parsed template with `view`. Every value is HTML-escaped. */
export function renderNodes(nodes: readonly Node[], view: TemplateValue): string {
  const out: string[] = [];
  let size = 0;
  const push = (s: string) => {
    size += s.length;
    if (size > ENGINE_LIMITS.output)
      throw new TemplateSyntaxError("The document came out too long.");
    out.push(s);
  };
  const walk = (list: readonly Node[], stack: TemplateValue[]) => {
    for (const node of list) {
      if (node.kind === "text") push(node.text);
      else if (node.kind === "var") push(print(lookup(stack, node.path)));
      else {
        const value = lookup(stack, node.path);
        switch (node.tag) {
          case "if":
            walk(truthy(value) ? node.children : node.otherwise, stack);
            break;
          case "unless":
            walk(truthy(value) ? node.otherwise : node.children, stack);
            break;
          case "inverted":
            walk(truthy(value) ? node.otherwise : node.children, stack);
            break;
          case "each":
          case "section":
            if (Array.isArray(value)) {
              if (value.length === 0) walk(node.otherwise, stack);
              for (const item of value) walk(node.children, [...stack, item]);
            } else if (truthy(value)) {
              walk(node.children, typeof value === "object" ? [...stack, value] : stack);
            } else {
              walk(node.otherwise, stack);
            }
            break;
        }
      }
    }
  };
  walk(nodes, [view]);
  return out.join("");
}

/** Parses and renders in one go. Throws TemplateSyntaxError on a broken template. */
export function renderTemplate(source: string, view: TemplateValue): string {
  return renderNodes(parseTemplate(source), view);
}

/** Every placeholder path a template uses, for checking against the documented list. */
export function templatePaths(source: string): string[] {
  const paths = new Set<string>();
  const walk = (nodes: readonly Node[], prefix: string[]) => {
    for (const node of nodes) {
      if (node.kind === "var") {
        if (node.path !== ".") paths.add([...prefix, node.path].join("."));
      } else if (node.kind === "section") {
        paths.add([...prefix, node.path].join("."));
        const inner =
          node.tag === "section" || node.tag === "each" ? [...prefix, node.path] : prefix;
        walk(node.children, inner);
        walk(node.otherwise, prefix);
      }
    }
  };
  walk(parseTemplate(source), []);
  return [...paths];
}

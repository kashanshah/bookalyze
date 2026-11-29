import type { TemplateId } from "@/content/invoicing";
import {
  cleanNumber,
  formatDate,
  formatMoney,
  type PaperDocument,
  paperTotals,
} from "@/lib/invoice";
import { cn } from "@/lib/site";

/** Arabic beside English on the bilingual template (hidden on the others). */
const AR = {
  billTo: "فاتورة إلى",
  from: "من",
  details: "التفاصيل",
  number: "رقم",
  date: "التاريخ",
  due: "الاستحقاق",
  description: "الوصف",
  qty: "الكمية",
  price: "السعر",
  amount: "المبلغ",
  subtotal: "المجموع الفرعي",
  total: "الإجمالي",
} as const;

function Ar({ children }: { children: string }) {
  return (
    <span className="p-ar" dir="rtl" lang="ar">
      {children}
    </span>
  );
}

/**
 * An invoice drawn on paper in one of the six built-in templates. Pure: the same drawing is the
 * landing page's picture, the gallery's thumbnails and the free generator's printout. Sizes follow
 * its font size, so `style={{ fontSize: 6 }}` makes a thumbnail.
 */
export function InvoicePaper({
  doc,
  template,
  accent,
  badge = true,
  order,
  className,
  style,
  lineClassName,
  lineStyle,
}: {
  doc: PaperDocument;
  template: TemplateId;
  /** The company's accent colour (Brand); the brand indigo when not given. */
  accent?: string;
  /** "Made with Bookalyze" in the footer (free plans and the generator). */
  badge?: boolean;
  /** The Amazon order template's order number and marketplace. */
  order?: { id: string; marketplace: string };
  className?: string;
  style?: React.CSSProperties;
  /** Extra class and style for each line row (the landing page animates them in). */
  lineClassName?: string;
  lineStyle?: (index: number) => React.CSSProperties;
}) {
  const totals = paperTotals(doc);
  const money = (amount: string) => formatMoney(amount, doc.currency);
  const initials = doc.from.name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  const tax = totals.taxes[0];

  return (
    <div
      className={cn("paper", className)}
      data-template={template}
      style={{ ...(accent ? { "--accent": accent } : {}), ...style } as React.CSSProperties}
    >
      {order ? (
        <div className="p-order">
          <span>
            Order <strong>{order.id}</strong>
          </span>
          <span className="p-muted">Sold on {order.marketplace}</span>
        </div>
      ) : null}

      <div className="p-head">
        <div className="grid gap-[0.6em]">
          <div className="p-logo">
            <span className="p-mark">{initials || "Co"}</span>
            <span>{doc.from.name || "Your company"}</span>
          </div>
          <div className="p-muted p-small">
            {doc.from.lines.filter(Boolean).map((l) => (
              <div key={l}>{l}</div>
            ))}
            {doc.from.taxId ? <div>{doc.from.taxId}</div> : null}
          </div>
        </div>
        <div className="grid justify-items-end gap-[0.3em]">
          <div className="p-title">{doc.title}</div>
          {doc.arabicTitle ? (
            <span className="p-ar p-title" dir="rtl" lang="ar">
              {doc.arabicTitle}
            </span>
          ) : null}
          {template === "modern" ? (
            <div className="mt-[0.6em] text-end">
              <div className="p-muted p-small">Amount due</div>
              <div className="font-semibold text-[1.4em]">{money(totals.total)}</div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="p-parties">
        <div>
          <div className="p-label">
            Bill to<Ar>{AR.billTo}</Ar>
          </div>
          <div className="font-medium">{doc.to.name || "Your customer"}</div>
          <div className="p-muted p-small">
            {doc.to.lines.filter(Boolean).map((l) => (
              <div key={l}>{l}</div>
            ))}
            {doc.to.taxId ? <div>{doc.to.taxId}</div> : null}
          </div>
        </div>
        <div>
          <div className="p-label">
            Number<Ar>{AR.number}</Ar>
          </div>
          <div className="font-medium">{doc.number}</div>
        </div>
        <div className="grid gap-[0.5em]">
          <div>
            <div className="p-label">
              Date<Ar>{AR.date}</Ar>
            </div>
            <div>{formatDate(doc.issueDate)}</div>
          </div>
          {doc.dueDate ? (
            <div>
              <div className="p-label">
                Due<Ar>{AR.due}</Ar>
              </div>
              <div>{formatDate(doc.dueDate)}</div>
            </div>
          ) : null}
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>
              Description<Ar>{AR.description}</Ar>
            </th>
            <th className="num">
              Qty<Ar>{AR.qty}</Ar>
            </th>
            <th className="num">
              Price<Ar>{AR.price}</Ar>
            </th>
            <th className="num">
              Amount<Ar>{AR.amount}</Ar>
            </th>
          </tr>
        </thead>
        <tbody>
          {doc.lines.map((line, i) => (
            <tr
              // biome-ignore lint/suspicious/noArrayIndexKey: lines are edited in place
              key={i}
              className={lineClassName}
              style={lineStyle?.(i)}
            >
              <td>{line.description || <span className="p-muted">Item</span>}</td>
              <td className="num">{line.quantity || "0"}</td>
              <td className="num">{money(cleanNumber(line.unitPrice))}</td>
              <td className="num">{money(totals.lines[i]?.amount ?? "0")}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="p-totals">
        <div className="p-row">
          <span className="p-muted">
            Subtotal<Ar>{AR.subtotal}</Ar>
          </span>
          <span>{money(totals.net)}</span>
        </div>
        {tax ? (
          <div className="p-row">
            <span className="p-muted">
              {tax.name} {trimRate(tax.rate)}%
            </span>
            <span>{money(tax.amount)}</span>
          </div>
        ) : null}
        <div className="p-row p-total">
          <span>
            Total {doc.currency}
            <Ar>{AR.total}</Ar>
          </span>
          <span>{money(totals.total)}</span>
        </div>
      </div>

      {doc.status ? (
        <span className="p-stamp" data-status={doc.status}>
          {doc.status.toUpperCase()}
        </span>
      ) : null}

      <div className="p-foot">
        <span>
          {template === "amazon"
            ? "Amazon collected the payment for this order."
            : doc.notes || "Thank you for your business."}
        </span>
        {badge ? <span className="p-badge">Made with Bookalyze</span> : null}
      </div>
    </div>
  );
}

/** "13.0000" → "13", "8.875" → "8.875". */
function trimRate(rate: string): string {
  return rate.includes(".") ? rate.replace(/\.?0+$/, "") : rate;
}

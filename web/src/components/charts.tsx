import { ReactNode } from 'react';
import type { TooltipProps } from 'recharts';

/** Data palette slots (validated categorical order). Text never uses these; marks do. */
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'];
export const SEQ = { light: '#84b9f3', mid: '#338ced', strong: '#257de0', deep: '#1757ac' };

export function ChartTooltip({ active, payload, label, labelFormat, valueFormat }: TooltipProps<number, string> & { labelFormat?: (l: string) => string; valueFormat?: (v: number, name: string) => ReactNode }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-frost bg-paper px-3 py-2 shadow-[0_4px_16px_rgba(23,32,51,0.08)] t-small">
      {label !== undefined && <div className="font-medium mb-1">{labelFormat ? labelFormat(String(label)) : String(label)}</div>}
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden />
          <span className="text-slate">{p.name}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums">{valueFormat ? valueFormat(Number(p.value), String(p.name)) : p.value}</span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 t-small text-slate" aria-hidden>
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Accessible table twin for any chart: the same numbers, readable without color. */
export function DataTable({ caption, columns, rows }: { caption: string; columns: { key: string; label: string; num?: boolean; render?: (v: unknown, row: Record<string, unknown>) => ReactNode }[]; rows: Record<string, unknown>[] }) {
  return (
    <details className="mt-2">
      <summary className="t-small text-slate cursor-pointer select-none">Show as table</summary>
      <div className="overflow-x-auto mt-2">
        <table className="data-table">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={c.num ? 'num' : ''}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {columns.map((c) => (
                  <td key={c.key} className={c.num ? 'num' : ''}>
                    {c.render ? c.render(r[c.key], r) : String(r[c.key] ?? '—')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

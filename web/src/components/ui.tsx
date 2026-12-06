import { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { STATUS_LABEL } from '../format';

/** Status pill: tinted background + dark ink + a label, so status never rides on color alone. */
const STATUS_STYLE: Record<string, { bg: string; fg: string; dot: string }> = {
  NEW: { bg: '#eef1f5', fg: '#586377', dot: '#8a93a5' },
  SCORED: { bg: '#e7f0fc', fg: '#1b4f8f', dot: '#257de0' },
  MAYBE: { bg: '#fdf3df', fg: '#7a5100', dot: '#f2a600' },
  SKIPPED: { bg: '#f0f2f5', fg: '#7a8394', dot: '#b4bbc7' },
  TAILORED: { bg: '#e2f1f3', fg: '#0a525c', dot: '#0f6e7c' },
  READY: { bg: '#e2f1f3', fg: '#0a525c', dot: '#0f6e7c' },
  APPROVED: { bg: '#ecebfc', fg: '#3d2fa3', dot: '#6a4ce2' },
  APPLIED: { bg: '#e7f0fc', fg: '#1b4f8f', dot: '#257de0' },
  RESPONDED: { bg: '#fbeaf2', fg: '#8c2457', dot: '#ee7fac' },
  INTERVIEW: { bg: '#e3f5e6', fg: '#006c10', dot: '#0aac23' },
  REJECTED: { bg: '#fbe9e9', fg: '#a32526', dot: '#dc3c3d' },
  OFFER: { bg: '#d6f2db', fg: '#004f0c', dot: '#008a17' },
};

export function StatusPill({ status }: { status: string }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.NEW;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 t-tiny font-medium whitespace-nowrap" style={{ background: s.bg, color: s.fg }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.dot }} aria-hidden />
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export const FIT_TAILOR = 75;
export const FIT_MAYBE = 60;

function fitColor(v: number) {
  return v >= FIT_TAILOR ? 'var(--color-glacier)' : v >= FIT_MAYBE ? '#d28e05' : '#9aa3b2';
}

/**
 * The fit gauge: a 0–100 track with the two decision thresholds marked (60 maybe, 75 tailor).
 * You see at a glance not just the score but which side of each line it falls.
 */
export function FitGauge({ value, size = 'md' }: { value?: number | null; size?: 'sm' | 'md' | 'lg' }) {
  const w = size === 'lg' ? 160 : size === 'md' ? 96 : 64;
  const h = size === 'lg' ? 8 : 6;
  if (value === undefined || value === null) return <span className="t-small text-mist">not scored</span>;
  return (
    <span className="inline-flex items-center gap-2" title={`Fit ${value} of 100 — tailor at ${FIT_TAILOR}, maybe at ${FIT_MAYBE}`}>
      <span className={size === 'lg' ? 't-title tabular-nums' : 'font-semibold tabular-nums'} style={{ color: value >= FIT_TAILOR ? 'var(--color-glacier-ink)' : undefined }}>
        {value}
      </span>
      <span className="relative inline-block rounded-full" style={{ width: w, height: h, background: 'var(--color-frost-2)' }} aria-hidden>
        <span className="absolute left-0 top-0 rounded-full" style={{ width: `${value}%`, height: h, background: fitColor(value) }} />
        {[FIT_MAYBE, FIT_TAILOR].map((t) => (
          <span key={t} className="absolute" style={{ left: `${t}%`, top: -3, width: 1.5, height: h + 6, background: 'var(--color-ink)', opacity: 0.35 }} />
        ))}
      </span>
    </span>
  );
}

export function Panel({ title, action, children, className = '', pad = true }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`panel ${className}`}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-1">
          {title && <h2 className="t-section">{title}</h2>}
          {action}
        </header>
      )}
      <div className={pad ? 'px-4 pb-4 pt-2' : ''}>{children}</div>
    </section>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-10 justify-center text-slate t-small" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {label}
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  return (
    <div className="flex items-start gap-2 rounded-md px-3 py-2 t-small" style={{ background: '#fbe9e9', color: 'var(--color-bad-ink)' }} role="alert">
      <XCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden />
      {(error as Error)?.message ?? 'Something went wrong'}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="py-8 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="t-small text-slate mt-1 max-w-md mx-auto">{children}</div>}
    </div>
  );
}

export function RunStatus({ status }: { status: string }) {
  const map: Record<string, { icon: ReactNode; label: string; color: string }> = {
    success: { icon: <CheckCircle2 className="h-4 w-4" />, label: 'Succeeded', color: 'var(--color-good-ink)' },
    partial: { icon: <AlertTriangle className="h-4 w-4" />, label: 'Finished with issues', color: 'var(--color-warn-ink)' },
    failed: { icon: <XCircle className="h-4 w-4" />, label: 'Failed', color: 'var(--color-bad-ink)' },
    running: { icon: <Loader2 className="h-4 w-4 animate-spin" />, label: 'Running', color: 'var(--color-glacier-ink)' },
  };
  const s = map[status] ?? map.running;
  return (
    <span className="inline-flex items-center gap-1.5 t-small font-medium" style={{ color: s.color }}>
      {s.icon}
      {s.label}
    </span>
  );
}

/** One figure in a strip of figures. */
export function Figure({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'good' | 'warn' }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <div className="t-small text-slate">{label}</div>
      <div className="t-title tabular-nums mt-0.5" style={{ color: tone === 'good' ? 'var(--color-good-ink)' : tone === 'warn' ? 'var(--color-warn-ink)' : undefined }}>
        {value}
      </div>
      {hint && <div className="t-tiny text-mist mt-0.5">{hint}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[] }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-frost" role="tablist">
      {items.map((i) => (
        <button
          key={i.value}
          role="tab"
          aria-selected={value === i.value}
          onClick={() => onChange(i.value)}
          className={`px-3 py-2 t-small font-medium whitespace-nowrap border-b-2 -mb-px ${value === i.value ? 'border-glacier text-ink' : 'border-transparent text-slate hover:text-ink'}`}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}

export function DaysPicker({ value, onChange, options = [7, 30, 90] }: { value: number; onChange: (d: number) => void; options?: number[] }) {
  return (
    <div className="inline-flex rounded-md border border-frost bg-paper p-0.5" role="group" aria-label="Time range">
      {options.map((d) => (
        <button key={d} onClick={() => onChange(d)} aria-pressed={value === d} className={`px-2.5 py-1 rounded t-small font-medium ${value === d ? 'bg-ink text-white' : 'text-slate hover:text-ink'}`}>
          {d} days
        </button>
      ))}
    </div>
  );
}

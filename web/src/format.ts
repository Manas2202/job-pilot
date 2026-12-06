const TZ = 'Asia/Kolkata';

export function fmtDate(d?: string | Date | null): string {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: TZ });
}

export function fmtDateTime(d?: string | Date | null): string {
  if (!d) return '—';
  return new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: TZ });
}

export function ago(d?: string | Date | null): string {
  if (!d) return '—';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 0) return `in ${until(d)}`;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const days = Math.floor(s / 86400);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export function until(d: string | Date): string {
  const s = (new Date(d).getTime() - Date.now()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 86400)} days`;
}

export function usd(n?: number | null, digits = 2): string {
  return `$${(n ?? 0).toFixed(digits)}`;
}

export function shortDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function duration(ms?: number): string {
  if (!ms) return '—';
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

export const STATUS_LABEL: Record<string, string> = {
  NEW: 'New',
  SCORED: 'To tailor',
  MAYBE: 'Maybe',
  SKIPPED: 'Skipped',
  TAILORED: 'Tailored',
  READY: 'Ready',
  APPROVED: 'Approved',
  APPLIED: 'Applied',
  RESPONDED: 'Responded',
  INTERVIEW: 'Interview',
  REJECTED: 'Rejected',
  OFFER: 'Offer',
};

export const SOURCE_LABEL: Record<string, string> = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  rss: 'RSS',
  manual: 'Added by you',
};

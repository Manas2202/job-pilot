import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, X } from 'lucide-react';
import { api, JobList, post } from '../api';
import { PageHeader } from '../components/Layout';
import { Empty, ErrorNote, FitGauge, Spinner, StatusPill } from '../components/ui';
import { ago, fmtDate, SOURCE_LABEL } from '../format';

const STATUS_TABS: { value: string; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'READY', label: 'Ready' },
  { value: 'SCORED,TAILORED', label: 'To tailor' },
  { value: 'MAYBE', label: 'Maybe' },
  { value: 'APPROVED,APPLIED', label: 'Applied' },
  { value: 'RESPONDED,INTERVIEW,OFFER', label: 'In process' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'SKIPPED', label: 'Skipped' },
  { value: 'NEW', label: 'Unscored' },
];

export function JobsPage() {
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const status = params.get('status') ?? '';
  const q = params.get('q') ?? '';
  const source = params.get('source') ?? '';
  const minFit = params.get('minFit') ?? '';
  const sort = params.get('sort') ?? (status === 'READY' || status === 'MAYBE' ? 'fit' : 'collected');
  const page = Number(params.get('page') ?? 1);
  const [search, setSearch] = useState(q);
  useEffect(() => setSearch(q), [q]);

  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    if (k !== 'page') p.delete('page');
    setParams(p);
  };

  const qs = new URLSearchParams({ sort, page: String(page), pageSize: '25' });
  if (status) qs.set('status', status);
  if (q) qs.set('q', q);
  if (source) qs.set('source', source);
  if (minFit) qs.set('minFit', minFit);
  const list = useQuery({ queryKey: ['jobs', qs.toString()], queryFn: () => api<JobList>(`/jobs?${qs}`), placeholderData: keepPreviousData });

  const count = (v: string) => (v ? v.split(',').reduce((s, x) => s + (list.data?.byStatus[x] ?? 0), 0) : Object.values(list.data?.byStatus ?? {}).reduce((a, b) => a + b, 0));
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;

  return (
    <>
      <PageHeader title="Jobs" sub="Every posting the pipeline found, with its fit and where it stands.">
        <button className="btn btn-primary" onClick={() => setAdding(true)}>
          <Plus className="h-4 w-4" aria-hidden />
          Add a job
        </button>
      </PageHeader>

      <div className="flex gap-1 overflow-x-auto mb-3" role="tablist" aria-label="Status">
        {STATUS_TABS.map((t) => (
          <button
            key={t.label}
            role="tab"
            aria-selected={status === t.value}
            onClick={() => set('status', t.value)}
            className={`px-3 py-1.5 rounded-md t-small font-medium whitespace-nowrap ${status === t.value ? 'bg-ink text-white' : 'text-slate hover:bg-frost-2 hover:text-ink'}`}
          >
            {t.label}
            <span className={`ml-1.5 tabular-nums ${status === t.value ? 'text-white/70' : 'text-mist'}`}>{list.data ? count(t.value) : ''}</span>
          </button>
        ))}
      </div>

      <form
        className="flex flex-wrap gap-2 mb-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          set('q', search.trim());
        }}
      >
        <label className="relative flex-1 min-w-[220px]">
          <span className="sr-only">Search title, company or location</span>
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-mist" aria-hidden />
          <input className="input w-full pl-8" placeholder="Search title, company or location" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <select className="input" value={source} onChange={(e) => set('source', e.target.value)} aria-label="Source">
          <option value="">All sources</option>
          {Object.entries(SOURCE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select className="input" value={minFit} onChange={(e) => set('minFit', e.target.value)} aria-label="Minimum fit">
          <option value="">Any fit</option>
          <option value="60">Fit 60+</option>
          <option value="75">Fit 75+</option>
          <option value="85">Fit 85+</option>
        </select>
        <select className="input" value={sort} onChange={(e) => set('sort', e.target.value)} aria-label="Sort">
          <option value="collected">Newest first</option>
          <option value="fit">Best fit first</option>
          <option value="applied">Recently applied</option>
          <option value="updated">Recently updated</option>
          <option value="company">Company A–Z</option>
        </select>
        {(q || source || minFit) && (
          <button type="button" className="btn btn-quiet" onClick={() => setParams(status ? { status } : {})}>
            <X className="h-4 w-4" aria-hidden /> Clear filters
          </button>
        )}
      </form>

      {list.isError && <ErrorNote error={list.error} />}
      {list.isLoading ? (
        <Spinner />
      ) : list.data && list.data.items.length === 0 ? (
        <div className="panel">
          <Empty title="No jobs match these filters">Try a different status or clear the filters. You can also add a job you found yourself.</Empty>
        </div>
      ) : (
        list.data && (
          <div className="panel overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Role</th>
                  <th>Fit</th>
                  <th>Status</th>
                  <th>Location</th>
                  <th>Source</th>
                  <th>Found</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((j) => (
                  <tr key={j.id} className="hover:bg-snow">
                    <td className="min-w-[260px]">
                      <Link to={`/jobs/${j.id}`} className="font-medium hover:underline">
                        {j.title}
                      </Link>
                      <div className="t-small text-slate">
                        {j.company}
                        {j.salaryText ? `, ${j.salaryText}` : ''}
                      </div>
                    </td>
                    <td>
                      <FitGauge value={j.fitScore} size="sm" />
                    </td>
                    <td>
                      <StatusPill status={j.status} />
                      {j.status === 'APPLIED' && j.followUpAt && new Date(j.followUpAt) < new Date() && <div className="t-tiny mt-1" style={{ color: 'var(--color-warn-ink)' }}>Follow-up due</div>}
                    </td>
                    <td className="t-small">{j.location || '—'}</td>
                    <td className="t-small text-slate">{SOURCE_LABEL[j.source] ?? j.source}</td>
                    <td className="t-small text-slate whitespace-nowrap" title={fmtDate(j.collectedAt)}>
                      {ago(j.collectedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex items-center justify-between px-4 py-3 border-t border-frost-2 t-small text-slate">
              <span>
                {list.data.total} {list.data.total === 1 ? 'job' : 'jobs'}
              </span>
              <div className="flex items-center gap-2">
                <button className="btn btn-sm" disabled={page <= 1} onClick={() => set('page', String(page - 1))}>
                  Previous
                </button>
                <span>
                  Page {page} of {pages}
                </span>
                <button className="btn btn-sm" disabled={page >= pages} onClick={() => set('page', String(page + 1))}>
                  Next
                </button>
              </div>
            </div>
          </div>
        )
      )}
      {adding && <AddJobDialog onClose={() => setAdding(false)} />}
    </>
  );
}

function AddJobDialog({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [f, setF] = useState({ company: '', title: '', location: '', remote: false, url: '', rawJD: '' });
  const [scoreNow, setScoreNow] = useState(true);
  const add = useMutation({
    mutationFn: async () => {
      const r = await post<{ created: boolean; job: { id: string } }>('/jobs', f);
      if (scoreNow) await post(`/jobs/${r.job.id}/score`).catch(() => undefined);
      return r;
    },
    onSuccess: (r) => {
      qc.invalidateQueries();
      nav(`/jobs/${r.job.id}`);
    },
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  const field = (k: keyof typeof f) => ({ value: f[k] as string, onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });

  return (
    <div className="fixed inset-0 z-40 bg-ink/40 grid place-items-center p-4" role="dialog" aria-modal="true" aria-labelledby="add-h" onClick={onClose}>
      <form
        className="panel w-full max-w-xl p-5 space-y-3 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <div className="flex items-center justify-between">
          <h2 id="add-h" className="t-title">
            Add a job you found
          </h2>
          <button type="button" className="btn btn-quiet btn-sm" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="t-small text-slate">For roles you see on LinkedIn, Naukri or a careers page. Paste the full description so it can be scored and tailored.</p>
        {add.isError && <ErrorNote error={add.error} />}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="t-small font-medium">Company</span>
            <input className="input w-full mt-1" required {...field('company')} />
          </label>
          <label className="block">
            <span className="t-small font-medium">Job title</span>
            <input className="input w-full mt-1" required {...field('title')} />
          </label>
          <label className="block">
            <span className="t-small font-medium">Location</span>
            <input className="input w-full mt-1" placeholder="Pune" {...field('location')} />
          </label>
          <label className="flex items-center gap-2 mt-6">
            <input type="checkbox" checked={f.remote} onChange={(e) => setF({ ...f, remote: e.target.checked })} />
            <span className="t-small">Remote</span>
          </label>
        </div>
        <label className="block">
          <span className="t-small font-medium">Link to the posting</span>
          <input className="input w-full mt-1" type="url" required placeholder="https://" {...field('url')} />
        </label>
        <label className="block">
          <span className="t-small font-medium">Job description</span>
          <textarea className="input w-full mt-1" rows={8} required minLength={50} {...field('rawJD')} />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={scoreNow} onChange={(e) => setScoreNow(e.target.checked)} />
          <span className="t-small">Score it now (uses the LLM)</span>
        </label>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={add.isPending}>
            {add.isPending ? 'Adding…' : 'Add job'}
          </button>
        </div>
      </form>
    </div>
  );
}

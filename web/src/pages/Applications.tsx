import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, JobList, JobStatus } from '../api';
import { PageHeader } from '../components/Layout';
import { ErrorNote, Spinner } from '../components/ui';
import { fmtDate, STATUS_LABEL } from '../format';

const COLUMNS: { status: JobStatus; hint: string }[] = [
  { status: 'APPROVED', hint: 'Approved, not yet submitted' },
  { status: 'APPLIED', hint: 'Submitted, waiting' },
  { status: 'RESPONDED', hint: 'They replied' },
  { status: 'INTERVIEW', hint: 'In interviews' },
  { status: 'OFFER', hint: 'Offers' },
  { status: 'REJECTED', hint: 'Closed' },
];

export function ApplicationsPage() {
  const list = useQuery({
    queryKey: ['jobs', 'board'],
    queryFn: () => api<JobList>(`/jobs?status=${COLUMNS.map((c) => c.status).join(',')}&sort=updated&pageSize=200`),
  });
  if (list.isLoading) return <Spinner />;
  if (list.isError) return <ErrorNote error={list.error} />;
  const items = list.data!.items;
  const days = (d?: string) => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400_000) : 0);

  return (
    <>
      <PageHeader title="Applications" sub="Everything you approved, from submitted to offer. Update a card from its job page when you hear back." />
      <div className="flex gap-3 overflow-x-auto pb-3 snap-x">
        {COLUMNS.map((c) => {
          const col = items.filter((j) => j.status === c.status);
          return (
            <section key={c.status} className="w-72 shrink-0 snap-start" aria-label={STATUS_LABEL[c.status]}>
              <header className="flex items-baseline justify-between px-1 mb-2">
                <h2 className="font-semibold">{STATUS_LABEL[c.status]}</h2>
                <span className="t-small text-slate tabular-nums">{col.length}</span>
              </header>
              <p className="t-tiny text-mist px-1 mb-2">{c.hint}</p>
              <div className="space-y-2">
                {col.length === 0 && <div className="rounded-lg border border-dashed border-frost px-3 py-6 text-center t-small text-mist">None</div>}
                {col.map((j) => {
                  const due = j.status === 'APPLIED' && j.followUpAt && new Date(j.followUpAt) < new Date();
                  return (
                    <Link key={j.id} to={`/jobs/${j.id}?tab=timeline`} className="block panel px-3 py-2.5 hover:border-glacier">
                      <div className="font-medium leading-snug">{j.company}</div>
                      <div className="t-small text-slate leading-snug">{j.title}</div>
                      <div className="flex items-center justify-between mt-2 t-tiny text-mist">
                        <span>{j.appliedAt ? `Applied ${fmtDate(j.appliedAt)}` : 'Not submitted yet'}</span>
                        {j.fitScore !== undefined && <span className="tabular-nums">fit {j.fitScore}</span>}
                      </div>
                      {due && (
                        <div className="t-tiny mt-1 font-medium" style={{ color: 'var(--color-warn-ink)' }}>
                          Follow up — {days(j.appliedAt)} days, no reply
                        </div>
                      )}
                    </Link>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

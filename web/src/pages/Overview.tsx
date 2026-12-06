import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarClock, Play } from 'lucide-react';
import { api, post, Run } from '../api';
import { PageHeader } from '../components/Layout';
import { ChartTooltip, DataTable, Legend, SERIES } from '../components/charts';
import { Empty, ErrorNote, FitGauge, Figure, Panel, RunStatus, Spinner, StatusPill } from '../components/ui';
import { ago, fmtDate, fmtDateTime, shortDay, until, usd } from '../format';

interface Overview {
  byStatus: Record<string, number>;
  kpis: {
    newToday: number;
    readyNow: number;
    applied7: number;
    applied30: number;
    responseRate60: number | null;
    appliedFor60: number;
    interviewsActive: number;
    followUpsDue: number;
    llmSpendToday: number;
    llmSpend30: number;
    llmCapToday: number;
    maxReadyPerDay: number;
  };
  ready: { id: string; company: string; title: string; location: string; fitScore?: number; salaryText?: string; fitReasons: string[]; mustHaveGaps: string[] }[];
  followUps: { id: string; company: string; title: string; appliedAt: string; followUpAt: string }[];
  lastRun: Run | null;
  nextRunAt: string;
  recent: { id: string; company: string; title: string; status: string; at: string; note?: string }[];
}

type Trend = { day: string; found: number; scored: number; ready: number; applied: number; responses: number; interviews: number };

export function OverviewPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const o = useQuery({ queryKey: ['overview'], queryFn: () => api<Overview>('/reports/overview'), refetchInterval: 60_000 });
  const t = useQuery({ queryKey: ['trends', 30], queryFn: () => api<Trend[]>('/reports/trends?days=30') });

  const approve = useMutation({
    mutationFn: (id: string) => post(`/jobs/${id}/approve`),
    onSuccess: (_d, id) => {
      qc.invalidateQueries();
      nav(`/jobs/${id}?tab=apply`);
    },
  });
  const skip = useMutation({ mutationFn: (id: string) => post(`/jobs/${id}/skip`), onSuccess: () => qc.invalidateQueries() });
  const runNow = useMutation({ mutationFn: () => post<{ id: string }>('/runs'), onSuccess: () => { qc.invalidateQueries(); nav('/runs'); } });

  if (o.isLoading) return <Spinner />;
  if (o.isError) return <ErrorNote error={o.error} />;
  const d = o.data!;
  const k = d.kpis;
  const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <>
      <PageHeader
        title={`${greeting}, Manas`}
        sub={
          d.ready.length
            ? `${k.readyNow} tailored ${k.readyNow === 1 ? 'application is' : 'applications are'} waiting for your decision.`
            : 'Nothing is waiting for you right now.'
        }
      >
        <span className="inline-flex items-center gap-1.5 t-small text-slate">
          <CalendarClock className="h-4 w-4" aria-hidden />
          Next run in {until(d.nextRunAt)}
        </span>
        <button className="btn" onClick={() => runNow.mutate()} disabled={runNow.isPending || d.lastRun?.status === 'running'}>
          <Play className="h-4 w-4" aria-hidden />
          {d.lastRun?.status === 'running' ? 'Run in progress' : 'Run now'}
        </button>
      </PageHeader>
      {runNow.isError && <div className="mb-4"><ErrorNote error={runNow.error} /></div>}

      {/* The hero: today's decisions */}
      <section className="panel mb-5" aria-labelledby="queue-h">
        <header className="flex items-center justify-between px-4 pt-4 pb-2">
          <h2 id="queue-h" className="t-section">Decide today</h2>
          <Link to="/jobs?status=READY" className="t-small text-glacier-ink font-medium hover:underline">
            All ready jobs
          </Link>
        </header>
        {d.ready.length === 0 ? (
          <Empty title="Your queue is clear">The next run collects and scores new postings. Jobs that fit 75 or more get a tailored CV and show up here.</Empty>
        ) : (
          <ul className="divide-y divide-frost-2">
            {d.ready.map((j) => (
              <li key={j.id} className="px-4 py-3 grid gap-2 md:grid-cols-[1fr_auto] md:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Link to={`/jobs/${j.id}`} className="font-semibold hover:underline">
                      {j.title}
                    </Link>
                    <span className="text-slate">{j.company}</span>
                    <FitGauge value={j.fitScore} size="sm" />
                  </div>
                  <div className="t-small text-slate mt-0.5 truncate">
                    {[j.location, j.salaryText].filter(Boolean).join(', ')}
                    {j.fitReasons.length ? ` — ${j.fitReasons.slice(0, 2).join('; ')}` : ''}
                  </div>
                  {j.mustHaveGaps.length > 0 && <div className="t-small mt-0.5" style={{ color: 'var(--color-warn-ink)' }}>Gaps: {j.mustHaveGaps.join('; ')}</div>}
                </div>
                <div className="flex gap-2">
                  <button className="btn btn-primary btn-sm" onClick={() => approve.mutate(j.id)} disabled={approve.isPending}>
                    Approve
                  </button>
                  <button className="btn btn-sm" onClick={() => skip.mutate(j.id)} disabled={skip.isPending}>
                    Skip
                  </button>
                  <Link className="btn btn-quiet btn-sm" to={`/jobs/${j.id}`}>
                    Review
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel mb-5 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-x divide-y xl:divide-y-0 divide-frost-2" aria-label="Key figures">
        <Figure label="New in 24 h" value={k.newToday} />
        <Figure label="Applied" value={k.applied7} hint={`${k.applied30} in 30 days`} />
        <Figure label="Response rate" value={k.responseRate60 === null ? '—' : `${k.responseRate60}%`} hint={`of ${k.appliedFor60} applied, 60 days`} />
        <Figure label="Interviews" value={k.interviewsActive} hint="in progress" tone={k.interviewsActive ? 'good' : undefined} />
        <Figure label="Follow-ups due" value={k.followUpsDue} tone={k.followUpsDue ? 'warn' : undefined} />
        <Figure label="LLM spend today" value={usd(k.llmSpendToday)} hint={`cap ${usd(k.llmCapToday, 0)} · ${usd(k.llmSpend30)} in 30 days`} />
      </section>

      <div className="grid gap-5 xl:grid-cols-[2fr_1fr]">
        <Panel title="Last 30 days" action={<Legend items={[{ label: 'Found', color: SERIES[0] }, { label: 'Applied', color: SERIES[1] }, { label: 'Responses', color: SERIES[2] }]} />}>
          {t.data ? (
            <>
              <div className="h-64">
                <ResponsiveContainer>
                  <LineChart data={t.data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="day" tickFormatter={shortDay} tickLine={false} axisLine={false} minTickGap={24} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                    <Tooltip content={<ChartTooltip labelFormat={shortDay} />} cursor={{ stroke: '#c3ccd8' }} />
                    <Line isAnimationActive={false} type="monotone" dataKey="found" name="Found" stroke={SERIES[0]} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
                    <Line isAnimationActive={false} type="monotone" dataKey="applied" name="Applied" stroke={SERIES[1]} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
                    <Line isAnimationActive={false} type="monotone" dataKey="responses" name="Responses" stroke={SERIES[2]} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <DataTable
                caption="Daily activity"
                columns={[
                  { key: 'day', label: 'Day', render: (v) => shortDay(String(v)) },
                  { key: 'found', label: 'Found', num: true },
                  { key: 'scored', label: 'Scored', num: true },
                  { key: 'ready', label: 'Ready', num: true },
                  { key: 'applied', label: 'Applied', num: true },
                  { key: 'responses', label: 'Responses', num: true },
                ]}
                rows={[...t.data].reverse()}
              />
            </>
          ) : (
            <Spinner />
          )}
        </Panel>

        <div className="space-y-5">
          <Panel title="Last run" action={<Link to="/runs" className="t-small text-glacier-ink font-medium hover:underline">History</Link>}>
            {d.lastRun ? (
              <div className="space-y-1">
                <RunStatus status={d.lastRun.status} />
                <div className="t-small text-slate">
                  {fmtDateTime(d.lastRun.startedAt)} · {d.lastRun.collect?.created ?? 0} new jobs · {d.lastRun.tailor?.tailored ?? 0} tailored
                </div>
                {d.lastRun.issues.length > 0 && <div className="t-small" style={{ color: 'var(--color-warn-ink)' }}>{d.lastRun.issues.length} issue(s) — see Runs</div>}
              </div>
            ) : (
              <Empty title="No runs yet">Press “Run now” to collect and score today’s postings.</Empty>
            )}
          </Panel>

          <Panel title="Follow-ups due">
            {d.followUps.length === 0 ? (
              <p className="t-small text-slate">No follow-ups due. Applications get a reminder 7 days after you apply.</p>
            ) : (
              <ul className="space-y-2">
                {d.followUps.map((f) => (
                  <li key={f.id} className="flex items-baseline justify-between gap-3">
                    <Link to={`/jobs/${f.id}`} className="min-w-0 truncate hover:underline">
                      <span className="font-medium">{f.company}</span> <span className="text-slate t-small">{f.title}</span>
                    </Link>
                    <span className="t-small text-slate whitespace-nowrap">applied {fmtDate(f.appliedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <Panel title="Recent activity" className="mt-5">
        {d.recent.length === 0 ? (
          <p className="t-small text-slate">No activity in the last 7 days.</p>
        ) : (
          <ul className="divide-y divide-frost-2">
            {d.recent.map((r, i) => (
              <li key={i} className="py-2 grid grid-cols-[auto_1fr_auto] items-center gap-3">
                <StatusPill status={r.status} />
                <Link to={`/jobs/${r.id}`} className="min-w-0 truncate hover:underline">
                  <span className="font-medium">{r.company}</span> <span className="text-slate t-small">{r.title}</span>
                  {r.note && <span className="text-mist t-small"> — {r.note}</span>}
                </Link>
                <span className="t-small text-slate whitespace-nowrap">{ago(r.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

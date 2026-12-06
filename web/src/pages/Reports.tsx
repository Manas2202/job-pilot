import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, RateRow } from '../api';
import { PageHeader } from '../components/Layout';
import { ChartTooltip, DataTable, Legend, SEQ, SERIES } from '../components/charts';
import { DaysPicker, Empty, ErrorNote, Figure, Panel, Spinner, Tabs } from '../components/ui';
import { fmtDate, shortDay, SOURCE_LABEL, usd } from '../format';

type Tab = 'pipeline' | 'sources' | 'outcomes' | 'skills' | 'companies' | 'guardrail' | 'cost';

export function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('r') as Tab) ?? 'pipeline';
  const [days, setDays] = useState(30);
  return (
    <>
      <PageHeader title="Reports" sub="What the pipeline found, what you did with it, and what is working.">
        <DaysPicker value={days} onChange={setDays} options={[7, 30, 90, 180]} />
      </PageHeader>
      <Tabs<Tab>
        value={tab}
        onChange={(t) => setParams({ r: t }, { replace: true })}
        items={[
          { value: 'pipeline', label: 'Pipeline' },
          { value: 'sources', label: 'Sources & places' },
          { value: 'outcomes', label: 'Outcomes' },
          { value: 'skills', label: 'Skill demand' },
          { value: 'companies', label: 'Companies' },
          { value: 'guardrail', label: 'CV guardrail' },
          { value: 'cost', label: 'LLM cost' },
        ]}
      />
      <div className="pt-4">
        {tab === 'pipeline' && <PipelineReport days={days} />}
        {tab === 'sources' && <SourcesReport days={days} />}
        {tab === 'outcomes' && <OutcomesReport days={Math.max(days, 30)} />}
        {tab === 'skills' && <SkillsReport days={days} />}
        {tab === 'companies' && <CompaniesReport days={days} />}
        {tab === 'guardrail' && <GuardrailReport days={days} />}
        {tab === 'cost' && <CostReport days={days} />}
      </div>
    </>
  );
}

function useReport<T>(name: string, days: number) {
  return useQuery({ queryKey: ['report', name, days], queryFn: () => api<T>(`/reports/${name}?days=${days}`) });
}

function Loading<T>({ q, children }: { q: { isLoading: boolean; isError: boolean; error: unknown; data?: T }; children: (d: T) => React.ReactNode }) {
  if (q.isLoading) return <Spinner />;
  if (q.isError) return <ErrorNote error={q.error} />;
  return <>{children(q.data as T)}</>;
}

/* ---------- Pipeline ---------- */

type Funnel = { stage: string; n: number; pctOfPrev: number | null }[];
type Trend = { day: string; found: number; scored: number; ready: number; applied: number; responses: number; interviews: number };
type Dist = { fit: { bucket: string; n: number }[]; rules: { bucket: string; n: number }[]; salary: { band: string; n: number }[]; salaryDisclosed: number; total: number };

function PipelineReport({ days }: { days: number }) {
  const funnel = useReport<Funnel>('funnel', days);
  const trends = useReport<Trend[]>('trends', days);
  const dist = useReport<Dist>('distributions', days);
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Panel title="Funnel" className="xl:col-span-2">
        <p className="t-small text-slate mb-3">Jobs collected in the last {days} days, and how far each got. The percentage is how many made it from the step before.</p>
        <Loading q={funnel}>
          {(f) =>
            f[0].n === 0 ? (
              <Empty title="No jobs collected in this period" />
            ) : (
              <div className="space-y-1.5">
                {f.map((s) => (
                  <div key={s.stage} className="grid grid-cols-[120px_1fr_90px] sm:grid-cols-[150px_1fr_110px] items-center gap-3">
                    <span className="t-small">{s.stage}</span>
                    <span className="h-6 bg-frost-2 rounded relative" aria-hidden>
                      <span className="absolute inset-y-0 left-0 rounded" style={{ width: `${Math.max(0.6, (s.n / f[0].n) * 100)}%`, background: SEQ.mid }} />
                    </span>
                    <span className="t-small tabular-nums text-right">
                      <span className="font-semibold">{s.n}</span>
                      {s.pctOfPrev !== null && <span className="text-slate"> · {s.pctOfPrev}%</span>}
                    </span>
                  </div>
                ))}
              </div>
            )
          }
        </Loading>
      </Panel>

      <Panel title="Daily activity" action={<Legend items={[{ label: 'Found', color: SERIES[0] }, { label: 'Applied', color: SERIES[1] }, { label: 'Interviews', color: SERIES[2] }]} />}>
        <Loading q={trends}>
          {(t) => (
            <>
              <div className="h-60">
                <ResponsiveContainer>
                  <LineChart data={t} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="day" tickFormatter={shortDay} tickLine={false} axisLine={false} minTickGap={24} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                    <Tooltip content={<ChartTooltip labelFormat={shortDay} />} cursor={{ stroke: '#c3ccd8' }} />
                    <Line isAnimationActive={false} dataKey="found" name="Found" stroke={SERIES[0]} strokeWidth={2} dot={false} />
                    <Line isAnimationActive={false} dataKey="applied" name="Applied" stroke={SERIES[1]} strokeWidth={2} dot={false} />
                    <Line isAnimationActive={false} dataKey="interviews" name="Interviews" stroke={SERIES[2]} strokeWidth={2} dot={false} />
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
                  { key: 'interviews', label: 'Interviews', num: true },
                ]}
                rows={[...t].reverse()}
              />
            </>
          )}
        </Loading>
      </Panel>

      <Panel title="Fit score distribution">
        <Loading q={dist}>
          {(d) => (
            <>
              <p className="t-small text-slate mb-2">LLM fit scores for jobs that passed the rules. Darker bars are in the range that gets a tailored CV (75+).</p>
              <div className="h-56">
                <ResponsiveContainer>
                  <BarChart data={d.fit} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barCategoryGap={2}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="bucket" tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: '#ebf0f5' }} />
                    <Bar isAnimationActive={false} dataKey="n" name="Jobs" radius={[4, 4, 0, 0]}>
                      {d.fit.map((b, i) => (
                        <Cell key={b.bucket} fill={i >= 7 ? SEQ.deep : i >= 6 ? SEQ.strong : SEQ.light} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <h3 className="font-medium mt-4 mb-1">Salary disclosed</h3>
              <p className="t-small text-slate mb-2">
                {d.salaryDisclosed} of {d.total} postings stated a salary.
              </p>
              <div className="space-y-1">
                {d.salary.map((s) => (
                  <div key={s.band} className="grid grid-cols-[70px_1fr_32px] items-center gap-2 t-small">
                    <span>{s.band}</span>
                    <span className="h-3 bg-frost-2 rounded relative" aria-hidden>
                      <span className="absolute inset-y-0 left-0 rounded" style={{ width: `${d.salaryDisclosed ? (s.n / Math.max(...d.salary.map((x) => x.n), 1)) * 100 : 0}%`, background: s.band.startsWith('25') || s.band.startsWith('35') || s.band.startsWith('50') ? SEQ.strong : SEQ.light }} />
                    </span>
                    <span className="tabular-nums text-right">{s.n}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Loading>
      </Panel>
    </div>
  );
}

/* ---------- Sources ---------- */

type GroupRow = { key: string; jobs: number; scored: number; strong: number; applied: number; responded: number; avgFit: number | null; responseRate: number | null };

function GroupTable({ rows, keyLabel, labels }: { rows: GroupRow[]; keyLabel: string; labels?: Record<string, string> }) {
  const max = Math.max(1, ...rows.map((r) => r.jobs));
  return (
    <div className="overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr>
            <th>{keyLabel}</th>
            <th>Jobs</th>
            <th className="num">Avg fit</th>
            <th className="num">Fit 75+</th>
            <th className="num">Applied</th>
            <th className="num">Response rate</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="font-medium">{labels?.[r.key] ?? r.key}</td>
              <td className="min-w-[140px]">
                <div className="flex items-center gap-2">
                  <span className="h-2 rounded" style={{ width: `${(r.jobs / max) * 100}px`, background: SEQ.mid }} aria-hidden />
                  <span className="tabular-nums">{r.jobs}</span>
                </div>
              </td>
              <td className="num">{r.avgFit ?? '—'}</td>
              <td className="num">{r.strong}</td>
              <td className="num">{r.applied}</td>
              <td className="num">{r.responseRate === null ? '—' : `${r.responseRate}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SourcesReport({ days }: { days: number }) {
  const q = useReport<{ bySource: GroupRow[]; byLocation: GroupRow[] }>('sources', days);
  return (
    <Loading q={q}>
      {(d) => (
        <div className="grid gap-5 xl:grid-cols-2">
          <Panel title="By source" pad={false}>
            <div className="px-4 pb-2 t-small text-slate">Which job boards bring the best-fitting roles, and which ones reply.</div>
            {d.bySource.length ? <GroupTable rows={d.bySource} keyLabel="Source" labels={SOURCE_LABEL} /> : <Empty title="No data in this period" />}
          </Panel>
          <Panel title="By location" pad={false}>
            <div className="px-4 pb-2 t-small text-slate">Pune, Bengaluru and remote roles compared.</div>
            {d.byLocation.length ? <GroupTable rows={d.byLocation} keyLabel="Location" /> : <Empty title="No data in this period" />}
          </Panel>
        </div>
      )}
    </Loading>
  );
}

/* ---------- Outcomes ---------- */

type Outcomes = {
  applied: number;
  outcomes: Record<string, number>;
  bySource: RateRow[];
  byFitBand: RateRow[];
  byVariant: RateRow[];
  byWeekday: RateRow[];
  timing: { medianDaysToResponse: number | null; responses: number };
  waitingAge: { bucket: string; n: number }[];
};

function RateBars({ rows, labels }: { rows: RateRow[]; labels?: Record<string, string> }) {
  if (!rows.length) return <p className="t-small text-slate">No applications in this period.</p>;
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.key} className="grid grid-cols-[110px_1fr_92px] items-center gap-3">
          <span className="t-small truncate">{labels?.[r.key] ?? r.key}</span>
          <span className="h-3 bg-frost-2 rounded relative" aria-hidden>
            <span className="absolute inset-y-0 left-0 rounded" style={{ width: `${r.rate}%`, background: SERIES[2] }} />
          </span>
          <span className="t-small tabular-nums text-right">
            <span className="font-semibold">{r.rate}%</span>
            <span className="text-slate">
              {' '}
              {r.responded}/{r.applied}
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

function OutcomesReport({ days }: { days: number }) {
  const q = useReport<Outcomes>('outcomes', days);
  return (
    <Loading q={q}>
      {(d) => {
        const total = d.applied || 1;
        const segs = [
          { key: 'OFFER', label: 'Offer', color: SERIES[5] },
          { key: 'INTERVIEW', label: 'Interview', color: SERIES[2] },
          { key: 'RESPONDED', label: 'Responded', color: SERIES[0] },
          { key: 'REJECTED', label: 'Rejected', color: SERIES[1] },
          { key: 'WAITING', label: 'Waiting', color: '#c3ccd8' },
        ];
        return (
          <div className="grid gap-5 xl:grid-cols-2">
            <section className="panel xl:col-span-2 grid grid-cols-2 md:grid-cols-4 divide-x divide-frost-2">
              <Figure label="Applications" value={d.applied} hint={`last ${days} days`} />
              <Figure label="Got a reply" value={d.applied ? `${Math.round((100 * (d.applied - d.outcomes.WAITING)) / d.applied)}%` : '—'} />
              <Figure label="Reached interview" value={(d.outcomes.INTERVIEW ?? 0) + (d.outcomes.OFFER ?? 0)} tone="good" />
              <Figure label="Median wait for a reply" value={d.timing.medianDaysToResponse === null ? '—' : `${d.timing.medianDaysToResponse} days`} hint={`from ${d.timing.responses} replies`} />
            </section>

            <Panel title="Where your applications stand" className="xl:col-span-2">
              {d.applied === 0 ? (
                <Empty title="No applications in this period" />
              ) : (
                <>
                  <div className="flex h-7 w-full overflow-hidden rounded gap-[2px]" role="img" aria-label="Application outcomes">
                    {segs.map((s) =>
                      d.outcomes[s.key] ? <span key={s.key} title={`${s.label}: ${d.outcomes[s.key]}`} style={{ width: `${(d.outcomes[s.key] / total) * 100}%`, background: s.color }} /> : null,
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-5 gap-y-1 mt-2 t-small">
                    {segs.map((s) => (
                      <span key={s.key} className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
                        {s.label} <span className="font-semibold tabular-nums">{d.outcomes[s.key] ?? 0}</span>
                      </span>
                    ))}
                  </div>
                </>
              )}
            </Panel>

            <Panel title="Response rate by source">
              <RateBars rows={d.bySource} labels={SOURCE_LABEL} />
            </Panel>
            <Panel title="Response rate by fit">
              <p className="t-small text-slate mb-2">If high-fit jobs reply more, the scoring is working.</p>
              <RateBars rows={d.byFitBand} />
            </Panel>
            <Panel title="Response rate by CV version">
              <p className="t-small text-slate mb-2">Each tailoring prompt version is tracked so you can compare them.</p>
              <RateBars rows={d.byVariant} />
            </Panel>
            <Panel title="Response rate by day you applied">
              <RateBars rows={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((k) => d.byWeekday.find((r) => r.key === k)).filter((r): r is RateRow => !!r)} />
            </Panel>
            <Panel title="Still waiting, by age" className="xl:col-span-2">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {d.waitingAge.map((w, i) => (
                  <div key={w.bucket} className="rounded-md border border-frost px-3 py-2">
                    <div className="t-small text-slate">{w.bucket}</div>
                    <div className="t-title tabular-nums" style={{ color: i >= 1 && w.n ? 'var(--color-warn-ink)' : undefined }}>
                      {w.n}
                    </div>
                  </div>
                ))}
              </div>
              <p className="t-small text-slate mt-2">
                Anything older than 7 days is worth a follow-up. <Link className="text-glacier-ink hover:underline" to="/applications">Open applications</Link>
              </p>
            </Panel>
          </div>
        );
      }}
    </Loading>
  );
}

/* ---------- Skills ---------- */

type Skills = {
  jobsAnalysed: number;
  demand: { skill: string; jobs: number; pct: number; strongJobs: number; have: boolean; excluded: boolean }[];
  gaps: { gap: string; n: number }[];
  coverage: number | null;
  topMissing: { skill: string; jobs: number; pct: number }[];
};

function SkillsReport({ days }: { days: number }) {
  const q = useReport<Skills>('skills', days);
  return (
    <Loading q={q}>
      {(d) =>
        d.jobsAnalysed === 0 ? (
          <Panel>
            <Empty title="No job descriptions in this period" />
          </Panel>
        ) : (
          <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
            <Panel
              title="What the market asks for"
              action={
                <Legend
                  items={[
                    { label: 'In your fact bank', color: SERIES[0] },
                    { label: 'Not in it', color: SERIES[1] },
                  ]}
                />
              }
            >
              <p className="t-small text-slate mb-3">
                Technologies named in {d.jobsAnalysed} job descriptions. Your skills cover {d.coverage ?? 0}% of all mentions.
              </p>
              <div className="h-[560px]">
                <ResponsiveContainer>
                  <BarChart data={d.demand.slice(0, 20)} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }} barCategoryGap={3}>
                    <CartesianGrid horizontal={false} />
                    <XAxis type="number" tickLine={false} axisLine={false} unit="%" dataKey="pct" />
                    <YAxis type="category" dataKey="skill" width={150} tickLine={false} axisLine={false} interval={0} />
                    <Tooltip content={<ChartTooltip valueFormat={(v) => `${v}% of jobs`} />} cursor={{ fill: '#ebf0f5' }} />
                    <Bar isAnimationActive={false} dataKey="pct" name="Share of jobs" radius={[0, 4, 4, 0]}>
                      {d.demand.slice(0, 20).map((s) => (
                        <Cell key={s.skill} fill={s.have ? SERIES[0] : SERIES[1]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <DataTable
                caption="Skill demand"
                columns={[
                  { key: 'skill', label: 'Skill' },
                  { key: 'jobs', label: 'Jobs', num: true },
                  { key: 'pct', label: '% of jobs', num: true },
                  { key: 'strongJobs', label: 'In fit 60+ jobs', num: true },
                  { key: 'have', label: 'In fact bank', render: (v) => (v ? 'Yes' : 'No') },
                ]}
                rows={d.demand}
              />
            </Panel>
            <div className="space-y-5">
              <Panel title="Most-requested skills you don’t list">
                {d.topMissing.length ? (
                  <ol className="space-y-1.5">
                    {d.topMissing.map((m, i) => (
                      <li key={m.skill} className="flex justify-between gap-3">
                        <span>
                          <span className="text-mist mr-2">{i + 1}.</span>
                          {m.skill}
                        </span>
                        <span className="t-small text-slate tabular-nums">{m.pct}% of jobs</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="t-small text-slate">You cover every technology these jobs mention.</p>
                )}
                <p className="t-tiny text-mist mt-3">Only add a skill to your fact bank once you have real experience with it — the CV guardrail will not invent it.</p>
              </Panel>
              <Panel title="Gaps the scorer flagged">
                <p className="t-small text-slate mb-2">Must-haves missing from your profile, across jobs that fit 60 or more.</p>
                {d.gaps.length ? (
                  <ul className="space-y-1">
                    {d.gaps.map((g) => (
                      <li key={g.gap} className="flex justify-between gap-3 t-small">
                        <span>{g.gap}</span>
                        <span className="tabular-nums text-slate">{g.n} jobs</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="t-small text-slate">No gaps flagged.</p>
                )}
              </Panel>
            </div>
          </div>
        )
      }
    </Loading>
  );
}

/* ---------- Companies ---------- */

type Company = { company: string; postings: number; scored: number; bestFit: number | null; bestTitle: string; applied: number; interviews: number; latest: string; avgFit: number | null; statuses: Record<string, number> };

function CompaniesReport({ days }: { days: number }) {
  const q = useReport<Company[]>('companies', days);
  return (
    <Loading q={q}>
      {(rows) => (
        <Panel title={`${rows.length} companies`} pad={false}>
          <div className="px-4 pb-2 t-small text-slate">Sorted by the best fit you have seen at each company.</div>
          {rows.length === 0 ? (
            <Empty title="No companies in this period" />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Best match</th>
                    <th className="num">Best fit</th>
                    <th className="num">Avg fit</th>
                    <th className="num">Postings</th>
                    <th className="num">Applied</th>
                    <th className="num">Interviews</th>
                    <th>Latest posting</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.company}>
                      <td className="font-medium">
                        <Link className="hover:underline" to={`/jobs?q=${encodeURIComponent(c.company)}`}>
                          {c.company}
                        </Link>
                      </td>
                      <td className="t-small text-slate">{c.bestTitle || '—'}</td>
                      <td className="num font-semibold">{c.bestFit ?? '—'}</td>
                      <td className="num">{c.avgFit ?? '—'}</td>
                      <td className="num">{c.postings}</td>
                      <td className="num">{c.applied}</td>
                      <td className="num" style={{ color: c.interviews ? 'var(--color-good-ink)' : undefined }}>
                        {c.interviews}
                      </td>
                      <td className="t-small text-slate">{fmtDate(c.latest)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}
    </Loading>
  );
}

/* ---------- Guardrail ---------- */

type Guardrail = {
  resumes: number;
  proposed: number;
  accepted: number;
  unchanged: number;
  rejectedBullets: number;
  allPassedFinalCheck: boolean;
  onePage: number;
  reasons: { reason: string; n: number }[];
  bullets: { id: string; role: string; onResume: boolean; text: string; selected: number; reworded: number; rate: number }[];
};

function GuardrailReport({ days }: { days: number }) {
  const q = useReport<Guardrail>('guardrail', days);
  return (
    <Loading q={q}>
      {(d) =>
        d.resumes === 0 ? (
          <Panel>
            <Empty title="No CVs tailored in this period" />
          </Panel>
        ) : (
          <div className="grid gap-5 xl:grid-cols-[1fr_1.5fr]">
            <section className="panel xl:col-span-2 grid grid-cols-2 md:grid-cols-4 divide-x divide-frost-2">
              <Figure label="CVs tailored" value={d.resumes} hint={`${d.onePage} on one page`} />
              <Figure label="Bullets reworded" value={d.accepted} hint={`${d.unchanged} kept as written`} />
              <Figure label="Rewordings rejected" value={d.rejectedBullets} tone={d.rejectedBullets ? 'warn' : undefined} hint="replaced with your original" />
              <Figure label="Final check" value={d.allPassedFinalCheck ? 'All passed' : 'Failures'} tone={d.allPassedFinalCheck ? 'good' : 'warn'} hint="every bullet traced to the fact bank" />
            </section>
            <Panel title="Why rewordings were rejected">
              {d.reasons.length ? (
                <div className="space-y-2">
                  {d.reasons.map((r) => (
                    <div key={r.reason} className="grid grid-cols-[1fr_auto] gap-3 items-center">
                      <div>
                        <div className="t-small capitalize">{r.reason}</div>
                        <span className="block h-2 mt-1 rounded" style={{ width: `${(r.n / d.reasons[0].n) * 100}%`, background: SERIES[1] }} aria-hidden />
                      </div>
                      <span className="tabular-nums font-semibold">{r.n}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="t-small text-slate">No rewording was rejected — every proposed change stayed within your facts.</p>
              )}
            </Panel>
            <Panel title="Which of your bullets get used" pad={false}>
              <div className="px-4 pb-2 t-small text-slate">How often the tailor picked each fact-bank bullet. Rarely used bullets may need rewriting; pool bullets are not on your default CV.</div>
              <div className="overflow-x-auto max-h-[520px]">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Bullet</th>
                      <th className="num">Used</th>
                      <th className="num">Reworded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.bullets.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <div className="t-small">{b.text}</div>
                          <div className="t-tiny text-mist mt-0.5">
                            {b.role}
                            {!b.onResume && ' · pool'}
                          </div>
                        </td>
                        <td className="num whitespace-nowrap">{b.rate}%</td>
                        <td className="num">{b.reworded}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        )
      }
    </Loading>
  );
}

/* ---------- LLM cost ---------- */

type Cost = {
  series: { day: string; cost: number; calls: number; tokensIn: number; tokensOut: number }[];
  total: number;
  calls: number;
  cap: number;
  daysAtCap: number;
  byPurpose: { purpose: string; cost: number; calls: number; errors: number; tokensIn: number; tokensOut: number }[];
  byModel: { model: string; cost: number; calls: number }[];
};

const PURPOSE: Record<string, string> = { score: 'Scoring', tailor: 'CV tailoring', 'prep-brief': 'Prep briefs' };

function CostReport({ days }: { days: number }) {
  const q = useReport<Cost>('llm-cost', days);
  return (
    <Loading q={q}>
      {(d) => (
        <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
          <section className="panel xl:col-span-2 grid grid-cols-2 md:grid-cols-4 divide-x divide-frost-2">
            <Figure label="Spent" value={usd(d.total)} hint={`last ${days} days`} />
            <Figure label="Per day" value={usd(d.total / days)} hint="average" />
            <Figure label="LLM calls" value={d.calls} />
            <Figure label="Days the cap was hit" value={d.daysAtCap} tone={d.daysAtCap ? 'warn' : undefined} hint={`cap ${usd(d.cap, 0)} a day`} />
          </section>
          <Panel title="Spend per day">
            <div className="h-60">
              <ResponsiveContainer>
                <BarChart data={d.series} margin={{ top: 8, right: 8, left: -10, bottom: 0 }} barCategoryGap={2}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="day" tickFormatter={shortDay} tickLine={false} axisLine={false} minTickGap={24} />
                  <YAxis tickFormatter={(v) => `$${v}`} tickLine={false} axisLine={false} domain={[0, (max: number) => Math.max(max, d.cap) * 1.1]} />
                  <Tooltip content={<ChartTooltip labelFormat={shortDay} valueFormat={(v) => usd(v, 3)} />} cursor={{ fill: '#ebf0f5' }} />
                  <ReferenceLine y={d.cap} stroke="#a32526" strokeDasharray="4 3" label={{ value: 'daily cap', position: 'insideTopRight', fill: '#a32526', fontSize: 12 }} />
                  <Bar isAnimationActive={false} dataKey="cost" name="Spend" fill={SEQ.strong} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <DataTable
              caption="LLM spend per day"
              columns={[
                { key: 'day', label: 'Day', render: (v) => shortDay(String(v)) },
                { key: 'calls', label: 'Calls', num: true },
                { key: 'tokensIn', label: 'Tokens in', num: true },
                { key: 'tokensOut', label: 'Tokens out', num: true },
                { key: 'cost', label: 'Cost', num: true, render: (v) => usd(Number(v), 3) },
              ]}
              rows={[...d.series].reverse()}
            />
          </Panel>
          <Panel title="Where it goes" pad={false}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Task</th>
                  <th className="num">Calls</th>
                  <th className="num">Errors</th>
                  <th className="num">Cost</th>
                </tr>
              </thead>
              <tbody>
                {d.byPurpose.map((p) => (
                  <tr key={p.purpose}>
                    <td>{PURPOSE[p.purpose] ?? p.purpose}</td>
                    <td className="num">{p.calls}</td>
                    <td className="num">{p.errors}</td>
                    <td className="num">{usd(p.cost)}</td>
                  </tr>
                ))}
                {d.byModel.map((m) => (
                  <tr key={m.model} className="text-slate">
                    <td className="t-small">{m.model}</td>
                    <td className="num t-small">{m.calls}</td>
                    <td />
                    <td className="num t-small">{usd(m.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="t-tiny text-mist px-4 py-3">Costs use LLM_PRICING_JSON; web-search fees for prep briefs are not included.</p>
          </Panel>
        </div>
      )}
    </Loading>
  );
}

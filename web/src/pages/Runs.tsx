import { Fragment, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Play } from 'lucide-react';
import { api, post, Run } from '../api';
import { PageHeader } from '../components/Layout';
import { Empty, ErrorNote, Figure, Panel, RunStatus, Spinner } from '../components/ui';
import { duration, fmtDateTime, until, usd } from '../format';

type Health = {
  runs: Run[];
  targets: { company: string; ats: string; runs: number; failures: number; lastError?: string; lastFetched: number; created: number; failingStreak: number }[];
  deadLetters: { _id: string; name: string; error: string; attempts: number; createdAt: string }[];
  successRate: number | null;
  avgDurationSec: number | null;
  nextRunAt: string;
  schedule?: string;
};

export function RunsPage() {
  const qc = useQueryClient();
  const h = useQuery({
    queryKey: ['report', 'health'],
    queryFn: () => api<Health>('/reports/health'),
    refetchInterval: (q) => (q.state.data?.runs[0]?.status === 'running' ? 4000 : 60_000),
  });
  const run = useMutation({ mutationFn: () => post('/runs'), onSuccess: () => qc.invalidateQueries() });
  const [open, setOpen] = useState<string | null>(null);

  if (h.isLoading) return <Spinner />;
  if (h.isError) return <ErrorNote error={h.error} />;
  const d = h.data!;
  const running = d.runs[0]?.status === 'running';

  return (
    <>
      <PageHeader title="Runs" sub="Every pipeline run: what it collected, scored and tailored, and what went wrong.">
        <button className="btn btn-primary" onClick={() => run.mutate()} disabled={running || run.isPending}>
          <Play className="h-4 w-4" aria-hidden /> {running ? 'Running…' : 'Run now'}
        </button>
      </PageHeader>
      {run.isError && <div className="mb-4"><ErrorNote error={run.error} /></div>}

      <section className="panel mb-5 grid grid-cols-2 md:grid-cols-4 divide-x divide-frost-2">
        <Figure label="Next scheduled run" value={`in ${until(d.nextRunAt)}`} hint={d.schedule ?? 'daily'} />
        <Figure label="Success rate" value={d.successRate === null ? '—' : `${d.successRate}%`} hint={`last ${d.runs.length} runs`} />
        <Figure label="Average duration" value={d.avgDurationSec === null ? '—' : duration(d.avgDurationSec * 1000)} />
        <Figure label="Failed jobs parked" value={d.deadLetters.length} tone={d.deadLetters.length ? 'warn' : undefined} hint="after all retries" />
      </section>

      <Panel title="Run history" pad={false} className="mb-5">
        {d.runs.length === 0 ? (
          <Empty title="No runs yet">Press “Run now” for the first one.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th />
                  <th>Started</th>
                  <th>Result</th>
                  <th>Trigger</th>
                  <th className="num">Fetched</th>
                  <th className="num">New</th>
                  <th className="num">Scored</th>
                  <th className="num">Tailored</th>
                  <th className="num">LLM cost</th>
                  <th className="num">Duration</th>
                </tr>
              </thead>
              <tbody>
                {d.runs.map((r) => (
                  <Fragment key={r.id}>
                    <tr className="cursor-pointer hover:bg-snow" onClick={() => setOpen(open === r.id ? null : r.id)}>
                      <td className="w-6">{open === r.id ? <ChevronDown className="h-4 w-4" aria-hidden /> : <ChevronRight className="h-4 w-4" aria-hidden />}</td>
                      <td className="whitespace-nowrap">{fmtDateTime(r.startedAt)}</td>
                      <td>
                        <RunStatus status={r.status} />
                      </td>
                      <td className="t-small text-slate capitalize">{r.trigger}</td>
                      <td className="num">{r.collect?.fetched ?? '—'}</td>
                      <td className="num">{r.collect?.created ?? '—'}</td>
                      <td className="num">{(r.score?.llmScored as number) ?? '—'}</td>
                      <td className="num">{r.tailor?.tailored ?? '—'}</td>
                      <td className="num">{r.llmCostUsd !== undefined ? usd(r.llmCostUsd, 3) : '—'}</td>
                      <td className="num">{duration(r.durationMs)}</td>
                    </tr>
                    {open === r.id && (
                      <tr>
                        <td />
                        <td colSpan={9} className="bg-snow">
                          <RunDetail r={r} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Job boards" pad={false}>
          <div className="px-4 pb-2 t-small text-slate">Reliability of each company board across recorded runs. A streak of failures usually means the board token changed.</div>
          {d.targets.length === 0 ? (
            <Empty title="No boards polled yet">Add companies to data/targets.json.</Empty>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Board</th>
                  <th className="num">Last fetched</th>
                  <th className="num">New jobs</th>
                  <th>Health</th>
                </tr>
              </thead>
              <tbody>
                {d.targets.map((t) => (
                  <tr key={`${t.company}-${t.ats}`}>
                    <td className="font-medium">{t.company}</td>
                    <td className="t-small text-slate capitalize">{t.ats}</td>
                    <td className="num">{t.lastFetched}</td>
                    <td className="num">{t.created}</td>
                    <td className="t-small">
                      {t.failingStreak ? (
                        <span style={{ color: 'var(--color-bad-ink)' }} title={t.lastError}>
                          Failing {t.failingStreak}× — {t.lastError}
                        </span>
                      ) : t.failures ? (
                        <span style={{ color: 'var(--color-warn-ink)' }}>OK, {t.failures} past failure(s)</span>
                      ) : (
                        <span style={{ color: 'var(--color-good-ink)' }}>OK</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
        <Panel title="Parked after failing">
          {d.deadLetters.length === 0 ? (
            <p className="t-small text-slate">Nothing has failed after all retries.</p>
          ) : (
            <ul className="space-y-3">
              {d.deadLetters.map((x) => (
                <li key={x._id}>
                  <div className="font-medium">
                    {x.name} <span className="t-small text-slate">· {fmtDateTime(x.createdAt)} · {x.attempts} attempts</span>
                  </div>
                  <pre className="t-tiny mt-1 whitespace-pre-wrap text-slate max-h-28 overflow-auto">{x.error}</pre>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

function RunDetail({ r }: { r: Run }) {
  const filtered = Object.entries(r.collect?.filtered ?? {});
  return (
    <div className="grid gap-4 md:grid-cols-3 py-2">
      <div>
        <h3 className="font-medium mb-1">Collect</h3>
        <ul className="t-small space-y-0.5">
          <li>Fetched {r.collect?.fetched ?? 0}, kept {r.collect?.kept ?? 0}</li>
          <li>New {r.collect?.created ?? 0}, already seen {r.collect?.duplicates ?? 0}</li>
        </ul>
        {filtered.length > 0 && (
          <>
            <h4 className="t-small text-slate mt-2">Filtered out</h4>
            <ul className="t-small">{filtered.map(([k, v]) => <li key={k}>{k}: {v}</li>)}</ul>
          </>
        )}
      </div>
      <div>
        <h3 className="font-medium mb-1">Score and tailor</h3>
        <ul className="t-small space-y-0.5">
          {Object.entries(r.score ?? {}).map(([k, v]) => (
            <li key={k}>
              {k}: {String(v)}
            </li>
          ))}
          {Object.entries(r.tailor ?? {}).map(([k, v]) => (
            <li key={k}>
              tailor {k}: {v}
            </li>
          ))}
          {r.prep !== undefined && <li>prep briefs: {r.prep}</li>}
        </ul>
      </div>
      <div>
        <h3 className="font-medium mb-1">Issues</h3>
        {r.issues.length ? (
          <ul className="t-small space-y-1" style={{ color: 'var(--color-bad-ink)' }}>
            {r.issues.map((e) => <li key={e}>{e}</li>)}
          </ul>
        ) : (
          <p className="t-small text-slate">None</p>
        )}
      </div>
    </div>
  );
}

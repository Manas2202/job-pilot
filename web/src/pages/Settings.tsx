import { useMutation, useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { Answers, api, post } from '../api';
import { PageHeader } from '../components/Layout';
import { ErrorNote, Panel, Spinner } from '../components/ui';

type Bullet = { id: string; onResume: boolean; text: string; skills: string[]; metrics: string[] };
type Settings = {
  profile: { name: string; headline: string; email: string; phone: string; location: string; links: Record<string, string>; yearsExp: number; summary?: string };
  factBank: {
    roles: { id: string; title: string; company: string; start: string; end: string | null; bullets: Bullet[] }[];
    skills: { category: string; items: { name: string; aliases: string[] }[] }[];
    excludedSkills: string[];
    education: { degree: string; institution: string; start: string; end: string; grade?: string }[];
  };
  targets: { company: string; ats: string; token?: string; url?: string }[];
  answers: Answers | null;
  thresholds: Record<string, number>;
  system: { llmEnabled: boolean; modelFast: string; modelSmart: string; timezone: string; schedule: string; autoSubmit: boolean };
};

const THRESHOLD_LABEL: Record<string, string> = {
  rulesLlmMin: 'Rules score needed for an LLM check',
  maybeMin: 'Fit for “maybe”',
  tailorMin: 'Fit to tailor a CV',
  prepMinFit: 'Fit for an automatic prep brief',
  maxReadyPerDay: 'Max tailored CVs per day',
  followUpDays: 'Days before a follow-up reminder',
  llmDailyCapUsd: 'LLM spend cap per day (USD)',
};

export function SettingsPage() {
  const s = useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/settings') });
  const reload = useMutation({ mutationFn: () => post<{ bullets: number; skills: number }>('/settings/reload-fact-bank'), onSuccess: () => s.refetch() });
  const verify = useMutation({ mutationFn: () => post<{ company: string; ats: string; count?: number; error?: string }[]>('/settings/verify-targets') });

  if (s.isLoading) return <Spinner />;
  if (s.isError) return <ErrorNote error={s.error} />;
  const d = s.data!;
  return (
    <>
      <PageHeader title="Settings" sub="Read-only view of what the pipeline uses. Edit the files in data/ on the server, then reload.">
        <button className="btn" onClick={() => reload.mutate()} disabled={reload.isPending}>
          <RefreshCw className="h-4 w-4" aria-hidden /> Reload fact bank
        </button>
      </PageHeader>
      {reload.isError && <div className="mb-4"><ErrorNote error={reload.error} /></div>}
      {reload.isSuccess && <p className="t-small mb-4" style={{ color: 'var(--color-good-ink)' }}>Reloaded: {reload.data.bullets} bullets, {reload.data.skills} skills.</p>}

      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          <Panel title="Fact bank — the only source for CV content">
            <div className="mb-3">
              <div className="font-semibold">{d.profile.name}</div>
              <div className="t-small text-slate">
                {d.profile.headline} · {d.profile.yearsExp} years · {d.profile.location}
              </div>
              {d.profile.summary && <p className="t-small mt-2 max-w-[75ch]">{d.profile.summary}</p>}
            </div>
            {d.factBank.roles.map((r) => (
              <div key={r.id} className="mb-4">
                <h3 className="font-medium">
                  {r.title} · {r.company} <span className="t-small text-slate font-normal">{r.start} – {r.end ?? 'present'}</span>
                </h3>
                <ul className="mt-1.5 space-y-2">
                  {r.bullets.map((b) => (
                    <li key={b.id} className="pl-3 border-l-2" style={{ borderColor: b.onResume ? 'var(--color-glacier)' : 'var(--color-frost)' }}>
                      <div className="t-small">{b.text}</div>
                      <div className="t-tiny text-mist mt-0.5">
                        {b.id} · {b.onResume ? 'on default CV' : 'pool'}
                        {b.metrics.length ? ` · numbers: ${b.metrics.join(', ')}` : ''}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Panel>
          <Panel title="Skills">
            {d.factBank.skills.map((c) => (
              <p key={c.category} className="t-small mb-1.5">
                <span className="font-medium">{c.category}:</span> {c.items.map((i) => i.name).join(', ')}
              </p>
            ))}
            {d.factBank.excludedSkills.length > 0 && (
              <p className="t-small text-slate mt-3">Never put on a CV: {d.factBank.excludedSkills.join(', ')}</p>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Pipeline rules" pad={false}>
            <table className="data-table">
              <tbody>
                {Object.entries(d.thresholds).map(([k, v]) => (
                  <tr key={k}>
                    <td>{THRESHOLD_LABEL[k] ?? k}</td>
                    <td className="num font-semibold">{v}</td>
                  </tr>
                ))}
                <tr>
                  <td>Schedule</td>
                  <td className="num">
                    {d.system.schedule} ({d.system.timezone})
                  </td>
                </tr>
                <tr>
                  <td>LLM</td>
                  <td className="num t-small">{d.system.llmEnabled ? `${d.system.modelFast} / ${d.system.modelSmart}` : 'Not configured — set ANTHROPIC_API_KEY'}</td>
                </tr>
                <tr>
                  <td>Automatic submission</td>
                  <td className="num">{d.system.autoSubmit ? 'On' : 'Off — you submit every application'}</td>
                </tr>
              </tbody>
            </table>
          </Panel>

          <Panel
            title={`Company boards (${d.targets.length})`}
            action={
              <button className="btn btn-sm" onClick={() => verify.mutate()} disabled={verify.isPending}>
                {verify.isPending ? 'Checking…' : 'Check boards'}
              </button>
            }
            pad={false}
          >
            {verify.isError && <div className="px-4"><ErrorNote error={verify.error} /></div>}
            <table className="data-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Board</th>
                  <th className="num">{verify.data ? 'Open roles' : ''}</th>
                </tr>
              </thead>
              <tbody>
                {d.targets.map((t) => {
                  const v = verify.data?.find((x) => x.company === t.company && x.ats === t.ats);
                  return (
                    <tr key={`${t.company}-${t.ats}`}>
                      <td className="font-medium">{t.company}</td>
                      <td className="t-small text-slate">
                        {t.ats}
                        {t.token ? ` / ${t.token}` : ''}
                      </td>
                      <td className="num t-small">{v ? (v.error ? <span style={{ color: 'var(--color-bad-ink)' }}>{v.error}</span> : v.count) : ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>

          <Panel title="Application answers" pad={false}>
            {d.answers ? (
              <table className="data-table">
                <tbody>
                  {[
                    ['Notice period', d.answers.noticePeriod],
                    ['Current CTC', d.answers.currentCtc],
                    ['Expected CTC', d.answers.expectedCtc],
                    ['Location', d.answers.currentLocation],
                    ...Object.entries(d.answers.links),
                  ].map(([k, v]) => (
                    <tr key={k}>
                      <td className="text-slate">{k}</td>
                      <td className="break-all">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="t-small text-slate px-4 pb-4">No data/answers.json on the server.</p>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

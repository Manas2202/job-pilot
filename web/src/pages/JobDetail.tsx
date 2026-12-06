import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Copy, Download, ExternalLink, FileText, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { Answers, api, JobDetail, JobStatus, post } from '../api';
import { Empty, ErrorNote, FitGauge, Panel, Spinner, StatusPill, Tabs } from '../components/ui';
import { fmtDate, fmtDateTime, SOURCE_LABEL, STATUS_LABEL } from '../format';

type Tab = 'fit' | 'apply' | 'cv' | 'brief' | 'jd' | 'timeline';
const OUTCOMES: JobStatus[] = ['RESPONDED', 'INTERVIEW', 'OFFER', 'REJECTED'];

export function JobDetailPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const tab = (params.get('tab') as Tab) ?? 'fit';
  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true });
  const job = useQuery({ queryKey: ['job', id], queryFn: () => api<JobDetail>(`/jobs/${id}`) });

  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) => post(`/jobs/${id}/${path}`, body),
    onSuccess: () => qc.invalidateQueries(),
  });

  if (job.isLoading) return <Spinner />;
  if (job.isError) return <ErrorNote error={job.error} />;
  const j = job.data!;
  const busy = act.isPending;
  const doAct = (path: string, body?: unknown, then?: Tab) => act.mutate({ path, body }, { onSuccess: () => then && setTab(then) });

  return (
    <>
      <Link to="/jobs" className="inline-flex items-center gap-1 t-small text-slate hover:text-ink mb-3">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Jobs
      </Link>

      <header className="mb-4">
        <div className="flex flex-wrap items-center gap-3 mb-1">
          <StatusPill status={j.status} />
          <span className="t-small text-slate">
            {SOURCE_LABEL[j.source] ?? j.source} · found {fmtDate(j.collectedAt)}
          </span>
        </div>
        <h1 className="t-display">{j.title}</h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-slate">
          <span className="font-medium text-ink">{j.company}</span>
          <span>{j.location || 'Location not stated'}</span>
          {j.salaryText && <span>{j.salaryText}</span>}
          <a href={j.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-glacier-ink hover:underline">
            Original posting <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        </div>
        <div className="mt-3">
          <FitGauge value={j.fitScore} size="lg" />
        </div>
      </header>

      {/* Action bar: only what this status allows */}
      <div className="panel px-4 py-3 mb-4 flex flex-wrap items-center gap-2">
        {j.status === 'READY' && (
          <>
            <button className="btn btn-primary" disabled={busy} onClick={() => doAct('approve', undefined, 'apply')}>
              <Check className="h-4 w-4" aria-hidden /> Approve and apply
            </button>
            <button className="btn" disabled={busy} onClick={() => doAct('skip')}>
              Skip
            </button>
          </>
        )}
        {j.status === 'APPROVED' && (
          <>
            <button className="btn btn-primary" disabled={busy} onClick={() => doAct('applied')}>
              <Check className="h-4 w-4" aria-hidden /> I submitted it
            </button>
            <button className="btn" onClick={() => setTab('apply')}>
              Open apply pack
            </button>
          </>
        )}
        {['APPLIED', 'RESPONDED', 'INTERVIEW'].includes(j.status) && <OutcomeButtons job={j} busy={busy} onSet={(status, note) => doAct('status', { status, note })} />}
        {['SCORED', 'MAYBE', 'SKIPPED', 'READY', 'TAILORED'].includes(j.status) && (
          <button className="btn" disabled={busy} onClick={() => doAct('tailor', undefined, 'cv')}>
            <RefreshCw className="h-4 w-4" aria-hidden /> {j.hasResume ? 'Re-tailor CV' : 'Tailor CV now'}
          </button>
        )}
        {(j.status === 'NEW' || j.source === 'manual') && (
          <button className="btn" disabled={busy} onClick={() => doAct('score')}>
            Score now
          </button>
        )}
        {j.status === 'APPLIED' && (
          <button className="btn btn-quiet" disabled={busy} onClick={() => doAct('follow-up', { days: 7 })}>
            Remind me in 7 days
          </button>
        )}
        {busy && <span className="t-small text-slate">Working… tailoring and briefs can take up to a minute.</span>}
        {act.isError && <ErrorNote error={act.error} />}
      </div>

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        items={[
          { value: 'fit', label: 'Fit' },
          { value: 'apply', label: 'Apply pack' },
          { value: 'cv', label: 'Tailored CV' },
          { value: 'brief', label: 'Prep brief' },
          { value: 'jd', label: 'Description' },
          { value: 'timeline', label: 'Timeline & notes' },
        ]}
      />
      <div className="pt-4">
        {tab === 'fit' && <FitTab j={j} />}
        {tab === 'apply' && <ApplyTab j={j} />}
        {tab === 'cv' && <CvTab j={j} onTailor={() => doAct('tailor')} busy={busy} />}
        {tab === 'brief' && <BriefTab j={j} onGenerate={(force) => act.mutate({ path: `prep${force ? '?force=true' : ''}` })} busy={busy} />}
        {tab === 'jd' && (
          <Panel>
            <div className="prose-jd">{j.rawJD}</div>
          </Panel>
        )}
        {tab === 'timeline' && <TimelineTab j={j} />}
      </div>
    </>
  );
}

function OutcomeButtons({ job, busy, onSet }: { job: JobDetail; busy: boolean; onSet: (s: JobStatus, note: string) => void }) {
  const [note, setNote] = useState('');
  const options = OUTCOMES.filter((s) => job.allowedNext.includes(s));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="t-small text-slate">Heard back?</span>
      <input className="input w-56" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note for this update" />
      {options.map((s) => (
        <button key={s} className="btn btn-sm" disabled={busy} onClick={() => onSet(s, note)}>
          {STATUS_LABEL[s]}
        </button>
      ))}
    </div>
  );
}

function Chip({ children, tone }: { children: React.ReactNode; tone?: 'have' | 'miss' }) {
  const style = tone === 'have' ? { background: 'var(--color-glacier-soft)', color: 'var(--color-glacier-ink)' } : tone === 'miss' ? { background: '#fdf3df', color: 'var(--color-warn-ink)' } : { background: 'var(--color-frost-2)', color: 'var(--color-ink)' };
  return (
    <span className="inline-block rounded px-2 py-0.5 t-small mr-1.5 mb-1.5" style={style}>
      {children}
    </span>
  );
}

function FitTab({ j }: { j: JobDetail }) {
  const rb = j.rulesBreakdown ?? {};
  const max: Record<string, number> = { tech: 40, seniority: 20, location: 20, salary: 20 };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Why it fits">
        {j.fitReasons.length ? (
          <ul className="list-disc pl-5 space-y-1">{j.fitReasons.map((r) => <li key={r}>{r}</li>)}</ul>
        ) : (
          <p className="t-small text-slate">Not scored by the LLM yet.</p>
        )}
        {j.mustHaveGaps.length > 0 && (
          <>
            <h3 className="font-medium mt-4 mb-1">Gaps to address</h3>
            <ul className="list-disc pl-5 space-y-1">{j.mustHaveGaps.map((r) => <li key={r}>{r}</li>)}</ul>
          </>
        )}
        {j.redFlags.length > 0 && (
          <>
            <h3 className="font-medium mt-4 mb-1">Watch out for</h3>
            <ul className="list-disc pl-5 space-y-1" style={{ color: 'var(--color-bad-ink)' }}>
              {j.redFlags.map((r) => <li key={r}>{r}</li>)}
            </ul>
          </>
        )}
      </Panel>
      <Panel title={`Rules score ${j.rulesScore ?? '—'} / 100`}>
        <p className="t-small text-slate mb-3">The cheap first pass. Jobs below 50 never reach the LLM.</p>
        <div className="space-y-2.5">
          {Object.entries(max).map(([k, m]) => (
            <div key={k} className="grid grid-cols-[90px_1fr_48px] items-center gap-3">
              <span className="t-small capitalize">{k}</span>
              <span className="h-2 rounded-full bg-frost-2 relative overflow-hidden" aria-hidden>
                <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${((rb[k] ?? 0) / m) * 100}%`, background: '#338ced' }} />
              </span>
              <span className="t-small tabular-nums text-right">
                {rb[k] ?? 0}/{m}
              </span>
            </div>
          ))}
        </div>
        <h3 className="font-medium mt-4 mb-2">Tech in the description</h3>
        <div>
          {j.tech.matched.map((t) => <Chip key={t} tone="have">{t}</Chip>)}
          {j.tech.missing.map((t) => <Chip key={t} tone="miss">{t}</Chip>)}
          {!j.tech.matched.length && !j.tech.missing.length && <span className="t-small text-slate">No known tech named.</span>}
        </div>
        <p className="t-tiny text-mist mt-1">Teal: in your fact bank. Amber: not in it.</p>
      </Panel>
      {j.parsed && (
        <Panel title="What the job asks for" className="lg:col-span-2">
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <h3 className="t-small text-slate mb-1">Must have</h3>
              {j.parsed.mustHave.map((s) => <Chip key={s}>{s}</Chip>)}
            </div>
            <div>
              <h3 className="t-small text-slate mb-1">Nice to have</h3>
              {j.parsed.niceToHave.map((s) => <Chip key={s}>{s}</Chip>)}
            </div>
            <div className="t-small space-y-1">
              <div>
                <span className="text-slate">Seniority:</span> {j.parsed.seniority ?? '—'}
              </div>
              <div>
                <span className="text-slate">Years required:</span> {j.parsed.yearsRequired ?? 'not stated'}
              </div>
              <div>
                <span className="text-slate">Domain:</span> {j.parsed.domain ?? '—'}
              </div>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1500);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <tr>
      <th className="!text-ink !font-medium w-48">{label}</th>
      <td className="break-all">{value}</td>
      <td className="w-24 text-right">
        <button
          className="btn btn-sm"
          onClick={() => {
            navigator.clipboard.writeText(value);
            setDone(true);
          }}
        >
          {done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {done ? 'Copied' : 'Copy'}
        </button>
      </td>
    </tr>
  );
}

function ApplyTab({ j }: { j: JobDetail }) {
  const answers = useQuery({ queryKey: ['answers'], queryFn: () => api<Answers | null>(`/jobs/${j.id}/answers`) });
  const a = answers.data;
  const rows: [string, string][] = a
    ? [
        ['Notice period', a.noticePeriod],
        ['Current CTC', a.currentCtc],
        ['Expected CTC', a.expectedCtc],
        ['Current location', a.currentLocation],
        ...(a.willingToRelocate ? [['Relocation', a.willingToRelocate] as [string, string]] : []),
        ...(a.workAuthorization ? [['Work authorization', a.workAuthorization] as [string, string]] : []),
        ...Object.entries(a.links),
        ...Object.entries(a.other),
      ]
    : [];
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
      <Panel title="Apply in three steps">
        <ol className="space-y-4">
          <li>
            <div className="font-medium">1. Download the tailored CV</div>
            {j.hasResume ? (
              <a className="btn mt-2" href={`/api/jobs/${j.id}/resume.pdf`}>
                <Download className="h-4 w-4" aria-hidden /> Download PDF
              </a>
            ) : (
              <p className="t-small text-slate mt-1">No tailored CV yet. Use “Tailor CV now” above.</p>
            )}
          </li>
          <li>
            <div className="font-medium">2. Open the application and submit it yourself</div>
            <a className="btn btn-primary mt-2" href={j.applyUrl} target="_blank" rel="noopener noreferrer">
              Open application <ExternalLink className="h-4 w-4" aria-hidden />
            </a>
          </li>
          <li>
            <div className="font-medium">3. Come back and press “I submitted it”</div>
            <p className="t-small text-slate mt-1">That starts tracking and sets a follow-up reminder for 7 days later.</p>
          </li>
        </ol>
      </Panel>
      <Panel title="Answers to copy" pad={false}>
        {answers.isLoading ? (
          <Spinner />
        ) : rows.length ? (
          <table className="data-table">
            <tbody>{rows.map(([k, v]) => <CopyRow key={k} label={k} value={v} />)}</tbody>
          </table>
        ) : (
          <div className="px-4 pb-4">
            <Empty title="No answers sheet yet">Create data/answers.json on the server (see answers.example.json).</Empty>
          </div>
        )}
      </Panel>
    </div>
  );
}

function CvTab({ j, onTailor, busy }: { j: JobDetail; onTailor: () => void; busy: boolean }) {
  const [showOriginal, setShowOriginal] = useState<Record<string, boolean>>({});
  const r = j.resume;
  if (!r)
    return (
      <Panel>
        <Empty title="No tailored CV for this job">
          CVs are tailored automatically for jobs that fit 75 or more.
          <div className="mt-3">
            <button className="btn" onClick={onTailor} disabled={busy}>
              <Sparkles className="h-4 w-4" aria-hidden /> Tailor it now
            </button>
          </div>
        </Empty>
      </Panel>
    );
  const byRole = new Map<string, typeof r.bullets>();
  for (const b of r.bullets) byRole.set(b.role ?? 'Other', [...(byRole.get(b.role ?? 'Other') ?? []), b]);
  const reworded = r.bullets.filter((b) => b.rewritten).length;
  return (
    <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
      <Panel
        title="Bullets on this CV"
        action={
          <a className="btn btn-sm" href={`/api/jobs/${j.id}/resume.pdf`}>
            <FileText className="h-4 w-4" aria-hidden /> PDF
          </a>
        }
      >
        <p className="t-small text-slate mb-3">
          {r.bullets.length} bullets, {reworded} reworded to match this job, {r.pages === 1 ? 'fits on one page' : `${r.pages} pages`}. Tailored {fmtDateTime(r.createdAt)}.
        </p>
        {[...byRole.entries()].map(([role, bullets]) => (
          <div key={role} className="mb-4">
            <h3 className="font-medium mb-1.5">{role}</h3>
            <ul className="space-y-2">
              {bullets.map((b) => (
                <li key={b.id} className="pl-3 border-l-2" style={{ borderColor: b.rewritten ? 'var(--color-glacier)' : 'var(--color-frost)' }}>
                  <div>{b.text}</div>
                  <div className="flex items-center gap-3 t-tiny text-mist mt-0.5">
                    <span>{b.rewritten ? 'Reworded' : 'Original wording'}</span>
                    {b.rewritten && b.original && b.original !== b.text && (
                      <button className="underline hover:text-ink" onClick={() => setShowOriginal({ ...showOriginal, [b.id]: !showOriginal[b.id] })}>
                        {showOriginal[b.id] ? 'Hide original' : 'Compare with original'}
                      </button>
                    )}
                  </div>
                  {showOriginal[b.id] && <div className="t-small text-slate mt-1 rounded bg-snow px-2 py-1">{b.original}</div>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Panel>
      <div className="space-y-4">
        <Panel title="No-fabrication check">
          <div className="flex items-start gap-2">
            <ShieldCheck className="h-5 w-5 mt-0.5 shrink-0" style={{ color: 'var(--color-good-ink)' }} aria-hidden />
            <div>
              <div className="font-medium">{r.diffCheck.passed ? 'Every bullet traces back to your fact bank' : 'Final check failed'}</div>
              <p className="t-small text-slate">
                {r.diffCheck.issues.length
                  ? `${r.diffCheck.issues.length} proposed rewording(s) added something new and were replaced with your original text:`
                  : 'No rewording was rejected for this job.'}
              </p>
            </div>
          </div>
          {r.diffCheck.issues.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {r.diffCheck.issues.map((i) => (
                <li key={i.id} className="t-small">
                  <span className="font-medium">{i.id}</span>: <span style={{ color: 'var(--color-bad-ink)' }}>{i.issues.join('; ')}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Skills, in the order shown">
          <p className="t-small text-slate mb-2">Skills this job asks for are moved to the front of each line.</p>
          {r.skillsOrder.map((c) => (
            <div key={c.category} className="mb-2 t-small">
              <span className="font-medium">{c.category}:</span> {c.items.join(', ')}
            </div>
          ))}
        </Panel>
      </div>
    </div>
  );
}

function BriefTab({ j, onGenerate, busy }: { j: JobDetail; onGenerate: (force: boolean) => void; busy: boolean }) {
  const b = j.brief;
  if (!b)
    return (
      <Panel>
        <Empty title="No prep brief yet">
          Briefs are made automatically for jobs that fit 85 or more. Generate one now to research {j.company} on the web.
          <div className="mt-3">
            <button className="btn btn-primary" onClick={() => onGenerate(false)} disabled={busy}>
              <Sparkles className="h-4 w-4" aria-hidden /> {busy ? 'Researching…' : 'Generate prep brief'}
            </button>
          </div>
        </Empty>
      </Panel>
    );
  const list = (items: string[]) => <ul className="list-disc pl-5 space-y-1">{items.map((x) => <li key={x}>{x}</li>)}</ul>;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="The company" action={<button className="btn btn-sm" onClick={() => onGenerate(true)} disabled={busy}><RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh</button>}>
        <p>{b.overview}</p>
        <h3 className="font-medium mt-3">Product</h3>
        <p className="text-slate">{b.product}</p>
        <h3 className="font-medium mt-3">Business model</h3>
        <p className="text-slate">{b.businessModel}</p>
        <h3 className="font-medium mt-3 mb-1">Known tech stack</h3>
        <div>{b.techStack.length ? b.techStack.map((t) => <Chip key={t}>{t}</Chip>) : <span className="t-small text-slate">Not found</span>}</div>
      </Panel>
      <Panel title="Interview process">
        <p>{b.interviewProcess}</p>
        <h3 className="font-medium mt-3 mb-1">Check before the first call</h3>
        {list(b.checkBeforeCall)}
      </Panel>
      <Panel title="Likely questions">{list(b.likelyQuestions)}</Panel>
      <Panel title="Your stories to use">
        <ul className="space-y-3">
          {b.myStoriesToUse.map((s) => (
            <li key={s.bulletId}>
              <div>{s.text}</div>
              <div className="t-small text-slate mt-0.5">{s.why}</div>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Questions to ask them">{list(b.questionsToAsk)}</Panel>
      <Panel title="Sources">
        {b.sources.length ? (
          <ul className="space-y-1">
            {b.sources.map((s) => (
              <li key={s} className="t-small break-all">
                <a href={s} target="_blank" rel="noopener noreferrer" className="text-glacier-ink hover:underline">
                  {s}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="t-small" style={{ color: 'var(--color-warn-ink)' }}>
            No web sources were returned. Verify the facts above before relying on them.
          </p>
        )}
      </Panel>
    </div>
  );
}

function TimelineTab({ j }: { j: JobDetail }) {
  const qc = useQueryClient();
  const [notes, setNotes] = useState(j.notes);
  const save = useMutation({ mutationFn: () => api(`/jobs/${j.id}/notes`, { method: 'PATCH', body: JSON.stringify({ notes }) }), onSuccess: () => qc.invalidateQueries({ queryKey: ['job', j.id] }) });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Timeline">
        <ol className="relative border-l border-frost ml-1.5">
          {[...j.statusHistory].reverse().map((e, i) => (
            <li key={i} className="ml-4 pb-4 last:pb-0">
              <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-paper border-2 border-glacier" aria-hidden />
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={e.status} />
                <span className="t-small text-slate">{fmtDateTime(e.at)}</span>
              </div>
              {e.note && <div className="t-small mt-1">{e.note}</div>}
            </li>
          ))}
        </ol>
      </Panel>
      <Panel title="Your notes">
        <textarea className="input w-full" rows={10} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Recruiter name, salary discussed, interview feedback…" />
        <div className="flex items-center gap-3 mt-2">
          <button className="btn btn-primary" onClick={() => save.mutate()} disabled={save.isPending || notes === j.notes}>
            {save.isPending ? 'Saving…' : 'Save notes'}
          </button>
          {save.isSuccess && notes === j.notes && <span className="t-small" style={{ color: 'var(--color-good-ink)' }}>Saved</span>}
        </div>
      </Panel>
    </div>
  );
}

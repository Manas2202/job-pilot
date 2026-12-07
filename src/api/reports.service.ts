import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { APP_CONFIG, Env, runHours, scheduleLabel } from '../config/env';
import { DailyRun, DeadLetter, Job, JobStatus, LlmCall, MODELS, TailoredResume } from '../database/schemas';
import { FactBankService } from '../fact-bank/fact-bank.service';
import { fitBand, responseRates } from '../tracker/stats.service';

const DAY = 86400_000;
const RESPONSE_STATUSES: JobStatus[] = ['RESPONDED', 'INTERVIEW', 'REJECTED', 'OFFER'];

type LeanJob = Job & { _id: unknown; createdAt?: Date; updatedAt?: Date };

/** Every report the web app shows. Personal scale (thousands of jobs), so most maths happens in JS for clarity. */
@Injectable()
export class ReportsService {
  constructor(
    @Inject(APP_CONFIG) private readonly cfg: Env,
    @InjectModel(MODELS.Job) private readonly jobs: Model<Job>,
    @InjectModel(MODELS.TailoredResume) private readonly resumes: Model<TailoredResume>,
    @InjectModel(MODELS.LlmCall) private readonly calls: Model<LlmCall>,
    @InjectModel(MODELS.DailyRun) private readonly runs: Model<DailyRun>,
    @InjectModel(MODELS.DeadLetter) private readonly dead: Model<DeadLetter>,
    private readonly facts: FactBankService,
  ) {}

  private since(days: number): Date {
    return new Date(Date.now() - days * DAY);
  }

  private dayKey(d: Date): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: this.cfg.TZ_NAME }).format(d);
  }

  private days(n: number): string[] {
    const out: string[] = [];
    for (let i = n - 1; i >= 0; i--) out.push(this.dayKey(new Date(Date.now() - i * DAY)));
    return out;
  }

  /** Jobs touched in the window: collected, or with any status event, in it. */
  private touched(days: number, projection = '-rawJD'): Promise<LeanJob[]> {
    const since = this.since(days);
    return this.jobs
      .find({ $or: [{ collectedAt: { $gte: since } }, { 'statusHistory.at': { $gte: since } }] })
      .select(projection)
      .lean<LeanJob[]>()
      .exec();
  }

  private reached(j: LeanJob, status: JobStatus, since?: Date): boolean {
    return j.statusHistory.some((e) => e.status === status && (!since || e.at >= since));
  }

  nextRunAt(): Date {
    // Next run hour (RUN_HOURS) in TZ_NAME.
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: this.cfg.TZ_NAME, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
    const minutesNow = h * 60 + m;
    const slots = runHours(this.cfg).map((hr) => hr * 60);
    const nextSlot = slots.find((t) => t > minutesNow);
    const minutesUntil = nextSlot !== undefined ? nextSlot - minutesNow : 24 * 60 - minutesNow + slots[0];
    const next = new Date(now.getTime() + minutesUntil * 60_000);
    next.setSeconds(0, 0);
    return next;
  }

  async overview() {
    const now = new Date();
    const d1 = this.since(1);
    const d7 = this.since(7);
    const d30 = this.since(30);
    const [byStatusRows, newToday, ready, followUpsDue, applied7, applied30, appliedForRate, interviewsActive, lastRun, spendToday, spend30, recent] =
      await Promise.all([
        this.jobs.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
        this.jobs.countDocuments({ collectedAt: { $gte: d1 } }),
        this.jobs.find({ status: 'READY' }).select('-rawJD').sort({ fitScore: -1 }).limit(8).lean<LeanJob[]>(),
        this.jobs.find({ status: 'APPLIED', followUpAt: { $lte: now } }).select('company title appliedAt followUpAt').sort({ followUpAt: 1 }).limit(8).lean<LeanJob[]>(),
        this.jobs.countDocuments({ appliedAt: { $gte: d7 } }),
        this.jobs.countDocuments({ appliedAt: { $gte: d30 } }),
        this.jobs.find({ appliedAt: { $gte: this.since(60) } }).select('status respondedAt').lean<LeanJob[]>(),
        this.jobs.countDocuments({ status: 'INTERVIEW' }),
        this.runs.findOne().sort({ startedAt: -1 }).lean(),
        this.calls.aggregate<{ t: number }>([{ $match: { day: this.dayKey(now) } }, { $group: { _id: null, t: { $sum: '$costUsd' } } }]),
        this.calls.aggregate<{ t: number }>([{ $match: { createdAt: { $gte: d30 } } }, { $group: { _id: null, t: { $sum: '$costUsd' } } }]),
        this.jobs.aggregate([
          { $unwind: '$statusHistory' },
          { $match: { 'statusHistory.at': { $gte: d7 }, 'statusHistory.status': { $ne: 'NEW' } } },
          { $sort: { 'statusHistory.at': -1 } },
          { $limit: 15 },
          { $project: { _id: 0, id: { $toString: '$_id' }, company: 1, title: 1, status: '$statusHistory.status', at: '$statusHistory.at', note: '$statusHistory.note' } },
        ]),
      ]);
    const responded = appliedForRate.filter((j) => j.respondedAt || RESPONSE_STATUSES.includes(j.status)).length;
    return {
      byStatus: Object.fromEntries(byStatusRows.map((r) => [r._id, r.n])),
      kpis: {
        newToday,
        readyNow: byStatusRows.find((r) => r._id === 'READY')?.n ?? 0,
        applied7,
        applied30,
        responseRate60: appliedForRate.length ? Math.round((100 * responded) / appliedForRate.length) : null,
        appliedFor60: appliedForRate.length,
        interviewsActive,
        followUpsDue: followUpsDue.length,
        llmSpendToday: spendToday[0]?.t ?? 0,
        llmSpend30: spend30[0]?.t ?? 0,
        llmCapToday: this.cfg.LLM_DAILY_COST_CAP_USD,
        maxReadyPerDay: this.cfg.MAX_READY_PER_DAY,
      },
      ready: ready.map((j) => ({ id: String(j._id), company: j.company, title: j.title, location: j.location, fitScore: j.fitScore, salaryText: j.salaryText, fitReasons: j.fitReasons, mustHaveGaps: j.mustHaveGaps })),
      followUps: followUpsDue.map((j) => ({ id: String(j._id), company: j.company, title: j.title, appliedAt: j.appliedAt, followUpAt: j.followUpAt })),
      lastRun,
      nextRunAt: this.nextRunAt(),
      schedule: scheduleLabel(this.cfg),
      recent,
    };
  }

  /** Daily activity: found, scored, ready, applied, responses, interviews. */
  async trends(days = 30) {
    const since = this.since(days);
    const keys = this.days(days);
    const rows = Object.fromEntries(keys.map((k) => [k, { day: k, found: 0, scored: 0, ready: 0, applied: 0, responses: 0, interviews: 0 }]));
    const jobs = await this.touched(days, 'collectedAt statusHistory appliedAt respondedAt fitScore');
    for (const j of jobs) {
      if (j.collectedAt >= since) rows[this.dayKey(j.collectedAt)] && rows[this.dayKey(j.collectedAt)].found++;
      for (const e of j.statusHistory) {
        if (e.at < since) continue;
        const r = rows[this.dayKey(e.at)];
        if (!r) continue;
        if (['SCORED', 'MAYBE'].includes(e.status) || (e.status === 'SKIPPED' && /^fit /.test(e.note ?? ''))) r.scored++;
        if (e.status === 'READY') r.ready++;
        if (e.status === 'APPLIED') r.applied++;
        if (e.status === 'INTERVIEW') r.interviews++;
      }
      if (j.respondedAt && j.respondedAt >= since) rows[this.dayKey(j.respondedAt)] && rows[this.dayKey(j.respondedAt)].responses++;
    }
    return keys.map((k) => rows[k]);
  }

  /** Where jobs drop out, for jobs collected in the window. */
  async funnel(days = 30) {
    const since = this.since(days);
    const jobs = await this.jobs.find({ collectedAt: { $gte: since } }).select('statusHistory rulesScore fitScore').lean<LeanJob[]>();
    const has = (j: LeanJob, s: JobStatus) => this.reached(j, s);
    const stages = [
      { stage: 'Collected', n: jobs.length },
      { stage: 'Passed rules', n: jobs.filter((j) => (j.rulesScore ?? 0) >= this.cfg.RULES_LLM_MIN).length },
      { stage: 'LLM scored', n: jobs.filter((j) => j.fitScore !== undefined && j.fitScore !== null).length },
      { stage: `Fit ≥ ${this.cfg.SCORE_MAYBE_MIN}`, n: jobs.filter((j) => (j.fitScore ?? 0) >= this.cfg.SCORE_MAYBE_MIN).length },
      { stage: `Fit ≥ ${this.cfg.SCORE_TAILOR_MIN}`, n: jobs.filter((j) => (j.fitScore ?? 0) >= this.cfg.SCORE_TAILOR_MIN).length },
      { stage: 'Tailored', n: jobs.filter((j) => has(j, 'READY') || has(j, 'TAILORED')).length },
      { stage: 'Approved', n: jobs.filter((j) => has(j, 'APPROVED')).length },
      { stage: 'Applied', n: jobs.filter((j) => has(j, 'APPLIED')).length },
      { stage: 'Response', n: jobs.filter((j) => RESPONSE_STATUSES.some((s) => has(j, s))).length },
      { stage: 'Interview', n: jobs.filter((j) => has(j, 'INTERVIEW')).length },
      { stage: 'Offer', n: jobs.filter((j) => has(j, 'OFFER')).length },
    ];
    return stages.map((s, i) => ({ ...s, pctOfPrev: i === 0 || !stages[i - 1].n ? null : Math.round((100 * s.n) / stages[i - 1].n) }));
  }

  /** Per source and per location: volume, quality, outcomes. */
  async sources(days = 30) {
    const jobs = await this.jobs.find({ collectedAt: { $gte: this.since(days) } }).select('source location remote fitScore appliedAt respondedAt status').lean<LeanJob[]>();
    const group = (key: (j: LeanJob) => string) => {
      const m = new Map<string, { key: string; jobs: number; scored: number; fitSum: number; strong: number; applied: number; responded: number }>();
      for (const j of jobs) {
        const k = key(j);
        const r = m.get(k) ?? { key: k, jobs: 0, scored: 0, fitSum: 0, strong: 0, applied: 0, responded: 0 };
        r.jobs++;
        if (typeof j.fitScore === 'number') {
          r.scored++;
          r.fitSum += j.fitScore;
          if (j.fitScore >= this.cfg.SCORE_TAILOR_MIN) r.strong++;
        }
        if (j.appliedAt) r.applied++;
        if (j.appliedAt && (j.respondedAt || RESPONSE_STATUSES.includes(j.status))) r.responded++;
        m.set(k, r);
      }
      return [...m.values()]
        .map(({ fitSum, ...r }) => ({ ...r, avgFit: r.scored ? Math.round(fitSum / r.scored) : null, responseRate: r.applied ? Math.round((100 * r.responded) / r.applied) : null }))
        .sort((a, b) => b.jobs - a.jobs);
    };
    const place = (j: LeanJob) => {
      const l = j.location.toLowerCase();
      if (l.includes('pune')) return 'Pune';
      if (/bengaluru|bangalore/.test(l)) return 'Bengaluru';
      if (j.remote) return 'Remote';
      return 'Other';
    };
    return { bySource: group((j) => j.source), byLocation: group(place) };
  }

  /** Fit-score and salary distributions. */
  async distributions(days = 30) {
    const jobs = await this.jobs.find({ collectedAt: { $gte: this.since(days) } }).select('fitScore rulesScore salaryMinLpa salaryMaxLpa').lean<LeanJob[]>();
    const buckets = (vals: number[]) =>
      Array.from({ length: 10 }, (_, i) => ({ bucket: `${i * 10}–${i * 10 + 9}`, n: vals.filter((v) => Math.min(99, v) >= i * 10 && Math.min(99, v) < i * 10 + 10).length }));
    const salaries = jobs.map((j) => j.salaryMaxLpa ?? j.salaryMinLpa).filter((v): v is number => typeof v === 'number');
    const salaryBands = [
      { band: '< 15L', test: (v: number) => v < 15 },
      { band: '15–20L', test: (v: number) => v >= 15 && v < 20 },
      { band: '20–25L', test: (v: number) => v >= 20 && v < 25 },
      { band: '25–35L', test: (v: number) => v >= 25 && v < 35 },
      { band: '35–50L', test: (v: number) => v >= 35 && v < 50 },
      { band: '50L+', test: (v: number) => v >= 50 },
    ].map((b) => ({ band: b.band, n: salaries.filter(b.test).length }));
    return {
      fit: buckets(jobs.map((j) => j.fitScore).filter((v): v is number => typeof v === 'number')),
      rules: buckets(jobs.map((j) => j.rulesScore).filter((v): v is number => typeof v === 'number')),
      salary: salaryBands,
      salaryDisclosed: salaries.length,
      total: jobs.length,
    };
  }

  /** What's working: response rates and timing. */
  async outcomes(days = 90) {
    const applied = await this.jobs.find({ appliedAt: { $gte: this.since(days) } }).select('-rawJD').lean<LeanJob[]>();
    const asDocs = applied as unknown as Parameters<typeof responseRates>[0];
    const waits = applied.filter((j) => j.appliedAt && j.respondedAt).map((j) => (j.respondedAt!.getTime() - j.appliedAt!.getTime()) / DAY);
    const open = applied.filter((j) => j.status === 'APPLIED');
    const age = (j: LeanJob) => (Date.now() - j.appliedAt!.getTime()) / DAY;
    const outcomeCounts = Object.fromEntries(RESPONSE_STATUSES.map((s) => [s, applied.filter((j) => j.status === s).length]));
    return {
      applied: applied.length,
      outcomes: { ...outcomeCounts, WAITING: open.length },
      bySource: responseRates(asDocs, (j) => j.source),
      byFitBand: responseRates(asDocs, (j) => fitBand(j.fitScore)),
      byVariant: responseRates(asDocs, (j) => j.resumeVariant ?? 'untailored'),
      byWeekday: responseRates(asDocs, (j) => j.appliedAt!.toLocaleDateString('en-US', { weekday: 'short', timeZone: this.cfg.TZ_NAME })),
      timing: {
        medianDaysToResponse: waits.length ? Math.round(waits.sort((a, b) => a - b)[Math.floor(waits.length / 2)] * 10) / 10 : null,
        responses: waits.length,
      },
      waitingAge: [
        { bucket: '0–7 days', n: open.filter((j) => age(j) < 7).length },
        { bucket: '7–14 days', n: open.filter((j) => age(j) >= 7 && age(j) < 14).length },
        { bucket: '14–30 days', n: open.filter((j) => age(j) >= 14 && age(j) < 30).length },
        { bucket: '30+ days', n: open.filter((j) => age(j) >= 30).length },
      ],
    };
  }

  /** Skill demand across JDs: what the market asks for vs what the fact bank has. */
  async skills(days = 60) {
    const fb = this.facts.fb;
    const jobs = await this.jobs.find({ collectedAt: { $gte: this.since(days) } }).select('title rawJD fitScore mustHaveGaps').lean<LeanJob[]>();
    const strong = jobs.filter((j) => (j.fitScore ?? 0) >= this.cfg.SCORE_MAYBE_MIN);
    const counts = new Map<string, { all: number; strong: number }>();
    for (const j of jobs) {
      const terms = fb.allTerms.find(`${j.title}\n${j.rawJD}`);
      const isStrong = (j.fitScore ?? 0) >= this.cfg.SCORE_MAYBE_MIN;
      for (const t of terms) {
        const c = counts.get(t) ?? { all: 0, strong: 0 };
        c.all++;
        if (isStrong) c.strong++;
        counts.set(t, c);
      }
    }
    const demand = [...counts.entries()]
      .map(([skill, c]) => ({ skill, jobs: c.all, pct: jobs.length ? Math.round((100 * c.all) / jobs.length) : 0, strongJobs: c.strong, have: fb.mySkills.has(skill), excluded: fb.excluded.has(skill) }))
      .sort((a, b) => b.jobs - a.jobs)
      .slice(0, 40);

    // Gaps the LLM flagged, normalised to the text before any "(has …)" note.
    const gapCounts = new Map<string, number>();
    for (const j of strong) for (const g of j.mustHaveGaps ?? []) {
      const key = g.split('(')[0].trim().replace(/\.$/, '');
      if (key) gapCounts.set(key, (gapCounts.get(key) ?? 0) + 1);
    }
    const gaps = [...gapCounts.entries()].map(([gap, n]) => ({ gap, n })).sort((a, b) => b.n - a.n).slice(0, 20);
    const coverage = demand.length ? Math.round((100 * demand.filter((d) => d.have).reduce((s, d) => s + d.jobs, 0)) / demand.reduce((s, d) => s + d.jobs, 0)) : null;
    return { jobsAnalysed: jobs.length, demand, gaps, coverage, topMissing: demand.filter((d) => !d.have).slice(0, 8) };
  }

  async companies(days = 90) {
    const jobs = await this.jobs.find({ collectedAt: { $gte: this.since(days) } }).select('company title fitScore status collectedAt appliedAt statusHistory').lean<LeanJob[]>();
    const m = new Map<string, { company: string; postings: number; scored: number; fitSum: number; bestFit: number | null; bestTitle: string; applied: number; interviews: number; latest: Date; statuses: Record<string, number> }>();
    for (const j of jobs) {
      const r = m.get(j.company) ?? { company: j.company, postings: 0, scored: 0, fitSum: 0, bestFit: null, bestTitle: '', applied: 0, interviews: 0, latest: j.collectedAt, statuses: {} };
      r.postings++;
      if (typeof j.fitScore === 'number') {
        r.scored++;
        r.fitSum += j.fitScore;
        if (r.bestFit === null || j.fitScore > r.bestFit) {
          r.bestFit = j.fitScore;
          r.bestTitle = j.title;
        }
      }
      if (j.appliedAt) r.applied++;
      if (this.reached(j, 'INTERVIEW')) r.interviews++;
      if (j.collectedAt > r.latest) r.latest = j.collectedAt;
      r.statuses[j.status] = (r.statuses[j.status] ?? 0) + 1;
      m.set(j.company, r);
    }
    return [...m.values()]
      .map(({ fitSum, ...r }) => ({ ...r, avgFit: r.scored ? Math.round(fitSum / r.scored) : null }))
      .sort((a, b) => (b.bestFit ?? -1) - (a.bestFit ?? -1) || b.postings - a.postings);
  }

  /** No-fabrication guardrail: how often rewrites are accepted, why they're rejected, which bullets get used. */
  async guardrail(days = 90) {
    const fb = this.facts.fb;
    const docs = await this.resumes.find({ createdAt: { $gte: this.since(days) } }).lean<(TailoredResume & { createdAt: Date })[]>();
    let proposed = 0;
    let accepted = 0;
    let unchanged = 0;
    const reasons = new Map<string, number>();
    const bulletUse = new Map<string, { selected: number; reworded: number }>();
    for (const d of docs) {
      proposed += d.rewrittenBullets.length;
      for (const b of d.finalBullets) {
        const u = bulletUse.get(b.id) ?? { selected: 0, reworded: 0 };
        u.selected++;
        if (b.rewritten) {
          u.reworded++;
          accepted++;
        } else unchanged++;
        bulletUse.set(b.id, u);
      }
      for (const i of d.diffCheck.issues) for (const msg of i.issues) {
        const kind = msg.replace(/".*$/, '').replace(/\(.*\)/, '').trim() || msg;
        reasons.set(kind, (reasons.get(kind) ?? 0) + 1);
      }
    }
    const rejectedBullets = docs.reduce((s, d) => s + d.diffCheck.issues.length, 0);
    const pool = [...fb.bullets.values()].map(({ role, bullet }) => {
      const u = bulletUse.get(bullet.id) ?? { selected: 0, reworded: 0 };
      return { id: bullet.id, role: role.title, onResume: bullet.onResume, text: bullet.text, selected: u.selected, reworded: u.reworded, rate: docs.length ? Math.round((100 * u.selected) / docs.length) : 0 };
    });
    return {
      resumes: docs.length,
      proposed,
      accepted,
      unchanged,
      rejectedBullets,
      allPassedFinalCheck: docs.every((d) => d.diffCheck.passed),
      reasons: [...reasons.entries()].map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n),
      bullets: pool.sort((a, b) => b.selected - a.selected),
      onePage: docs.filter((d) => d.pages === 1).length,
    };
  }

  async llmCost(days = 30) {
    const since = this.since(days);
    const [byDay, byPurpose, byModel] = await Promise.all([
      this.calls.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: '$day', cost: { $sum: '$costUsd' }, calls: { $sum: 1 }, tokensIn: { $sum: '$inputTokens' }, tokensOut: { $sum: '$outputTokens' } } },
      ]),
      this.calls.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: '$purpose', cost: { $sum: '$costUsd' }, calls: { $sum: 1 }, errors: { $sum: { $cond: ['$ok', 0, 1] } }, tokensIn: { $sum: '$inputTokens' }, tokensOut: { $sum: '$outputTokens' } } },
        { $sort: { cost: -1 } },
      ]),
      this.calls.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: '$model', cost: { $sum: '$costUsd' }, calls: { $sum: 1 } } },
        { $sort: { cost: -1 } },
      ]),
    ]);
    const map = new Map(byDay.map((r: { _id: string }) => [r._id, r]));
    const series = this.days(days).map((k) => {
      const r = map.get(k) as { cost: number; calls: number; tokensIn: number; tokensOut: number } | undefined;
      return { day: k, cost: r?.cost ?? 0, calls: r?.calls ?? 0, tokensIn: r?.tokensIn ?? 0, tokensOut: r?.tokensOut ?? 0 };
    });
    const total = series.reduce((s, r) => s + r.cost, 0);
    return {
      series,
      total,
      calls: series.reduce((s, r) => s + r.calls, 0),
      cap: this.cfg.LLM_DAILY_COST_CAP_USD,
      daysAtCap: series.filter((r) => r.cost >= this.cfg.LLM_DAILY_COST_CAP_USD * 0.98).length,
      byPurpose: byPurpose.map((r: { _id: string }) => ({ ...r, purpose: r._id })),
      byModel: byModel.map((r: { _id: string }) => ({ ...r, model: r._id })),
    };
  }

  async health(limit = 30) {
    const [runs, dead] = await Promise.all([
      this.runs.find().sort({ startedAt: -1 }).limit(limit).lean<(DailyRun & { _id: unknown })[]>(),
      this.dead.find().sort({ createdAt: -1 }).limit(20).lean(),
    ]);
    // Per-target reliability across recorded runs.
    const targets = new Map<string, { company: string; ats: string; runs: number; failures: number; lastError?: string; lastFetched: number; created: number; failingStreak: number }>();
    for (const r of [...runs].reverse()) {
      for (const t of r.collect?.targets ?? []) {
        const k = `${t.company}|${t.ats}`;
        const s = targets.get(k) ?? { company: t.company, ats: t.ats, runs: 0, failures: 0, lastFetched: 0, created: 0, failingStreak: 0 };
        s.runs++;
        s.created += t.created;
        if (t.error) {
          s.failures++;
          s.lastError = t.error;
          s.failingStreak++;
        } else {
          s.lastFetched = t.fetched;
          s.failingStreak = 0;
        }
        targets.set(k, s);
      }
    }
    const done = runs.filter((r) => r.durationMs);
    return {
      runs: runs.map((r) => ({ ...r, id: String(r._id), _id: undefined })),
      targets: [...targets.values()].sort((a, b) => b.failingStreak - a.failingStreak || a.company.localeCompare(b.company)),
      deadLetters: dead,
      successRate: runs.length ? Math.round((100 * runs.filter((r) => r.status === 'success').length) / runs.length) : null,
      avgDurationSec: done.length ? Math.round(done.reduce((s, r) => s + (r.durationMs ?? 0), 0) / done.length / 1000) : null,
      nextRunAt: this.nextRunAt(),
      schedule: scheduleLabel(this.cfg),
    };
  }
}

import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import type { Response } from 'express';
import { existsSync } from 'fs';
import { isValidObjectId } from 'mongoose';
import { resolve } from 'path';
import { z } from 'zod';
import { loadAnswers } from '../apply/answers';
import { ApplyService } from '../apply/apply.service';
import { APP_CONFIG, Env } from '../config/env';
import { JOB_SOURCES, JOB_STATUSES, JobDoc, JobStatus } from '../database/schemas';
import { canTransition, JobsService } from '../jobs/jobs.service';
import { normalizeJob } from '../jobs/normalizer';
import { PrepService } from '../prep/prep.service';
import { ScoringService } from '../scoring/scoring.service';
import { TailoringService } from '../tailoring/tailoring.service';
import { FactBankService } from '../fact-bank/fact-bank.service';

const OUTCOMES: JobStatus[] = ['RESPONDED', 'INTERVIEW', 'REJECTED', 'OFFER'];

const ListQuery = z.object({
  status: z.string().optional(),
  source: z.string().optional(),
  q: z.string().max(100).optional(),
  minFit: z.coerce.number().min(0).max(100).optional(),
  maxFit: z.coerce.number().min(0).max(100).optional(),
  remote: z.enum(['true', 'false']).optional(),
  followUpDue: z.enum(['true']).optional(),
  sort: z.enum(['fit', 'collected', 'applied', 'company', 'updated']).default('collected'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});

const ManualJob = z.object({
  company: z.string().min(1).max(120),
  title: z.string().min(2).max(200),
  location: z.string().max(120).default(''),
  remote: z.boolean().default(false),
  url: z.string().url(),
  rawJD: z.string().min(50, 'Paste the full job description (50+ characters)').max(60_000),
});

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** List rows don't need the full JD. */
function summary(j: JobDoc) {
  return {
    id: j.id,
    company: j.company,
    title: j.title,
    location: j.location,
    remote: j.remote,
    source: j.source,
    status: j.status,
    fitScore: j.fitScore,
    rulesScore: j.rulesScore,
    salaryText: j.salaryText,
    fitReasons: j.fitReasons,
    mustHaveGaps: j.mustHaveGaps,
    redFlags: j.redFlags,
    collectedAt: j.collectedAt,
    postedAt: j.postedAt,
    appliedAt: j.appliedAt,
    followUpAt: j.followUpAt,
    respondedAt: j.respondedAt,
    hasResume: !!j.tailoredResumeId,
    hasBrief: !!j.companyBriefId,
    updatedAt: (j as unknown as { updatedAt: Date }).updatedAt,
  };
}

@Controller('jobs')
export class JobsController {
  constructor(
    @Inject(APP_CONFIG) private readonly cfg: Env,
    private readonly jobs: JobsService,
    private readonly apply: ApplyService,
    private readonly tailoring: TailoringService,
    private readonly prep: PrepService,
    private readonly scoring: ScoringService,
    private readonly facts: FactBankService,
  ) {}

  @Get()
  async list(@Query() raw: Record<string, string>) {
    const parsedQ = ListQuery.safeParse(raw);
    if (!parsedQ.success) throw new BadRequestException(parsedQ.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    const q = parsedQ.data;
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = { $in: q.status.split(',').filter((s) => (JOB_STATUSES as readonly string[]).includes(s)) };
    if (q.source) filter.source = { $in: q.source.split(',').filter((s) => (JOB_SOURCES as readonly string[]).includes(s)) };
    if (q.q) {
      const re = new RegExp(escapeRe(q.q), 'i');
      filter.$or = [{ title: re }, { company: re }, { location: re }];
    }
    if (q.minFit !== undefined || q.maxFit !== undefined) {
      filter.fitScore = { ...(q.minFit !== undefined ? { $gte: q.minFit } : {}), ...(q.maxFit !== undefined ? { $lte: q.maxFit } : {}) };
    }
    if (q.remote) filter.remote = q.remote === 'true';
    if (q.followUpDue) Object.assign(filter, { status: 'APPLIED', followUpAt: { $lte: new Date() } });

    const sort: Record<string, Record<string, 1 | -1>> = {
      fit: { fitScore: -1, collectedAt: -1 },
      collected: { collectedAt: -1 },
      applied: { appliedAt: -1 },
      company: { company: 1, title: 1 },
      updated: { updatedAt: -1 },
    };
    const countFilter = { ...filter };
    delete countFilter.status;
    const [items, total, byStatus] = await Promise.all([
      this.jobs.page(filter, sort[q.sort], (q.page - 1) * q.pageSize, q.pageSize),
      this.jobs.count(filter),
      this.jobs.countByStatus(countFilter),
    ]);
    return { items: items.map(summary), total, page: q.page, pageSize: q.pageSize, byStatus };
  }

  @Post()
  async create(@Body() body: unknown) {
    const parsed = ManualJob.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    const m = parsed.data;
    const n = normalizeJob({ source: 'manual', company: m.company, title: m.title, location: m.location, remote: m.remote, url: m.url, rawJD: m.rawJD, postedAt: new Date() });
    const { created, job } = await this.jobs.upsert(n);
    return { created, job: summary(job) };
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    const job = await this.load(id);
    const [resume, brief] = await Promise.all([
      job.tailoredResumeId ? this.tailoring.findById(job.tailoredResumeId) : null,
      job.companyBriefId ? this.prep.findById(job.companyBriefId) : null,
    ]);
    const fb = this.facts.fb;
    const rules = this.scoring.rules(job);
    return {
      ...summary(job),
      sourceUrl: job.sourceUrl,
      applyUrl: job.applyUrl,
      rawJD: job.rawJD,
      parsed: job.parsed ?? null,
      rulesBreakdown: job.rulesBreakdown ?? rules.breakdown,
      tech: { matched: rules.matched, missing: rules.missing },
      statusHistory: job.statusHistory,
      notes: job.notes ?? '',
      seenSources: job.seenSources,
      allowedNext: JOB_STATUSES.filter((s) => s !== job.status && canTransition(job.status, s)),
      resume: resume
        ? {
            id: resume.id,
            pages: resume.pages,
            promptVersion: resume.promptVersion,
            createdAt: (resume as unknown as { createdAt: Date }).createdAt,
            diffCheck: resume.diffCheck,
            bullets: resume.finalBullets.map((b) => {
              const ref = fb.bullet(b.id);
              return { id: b.id, text: b.text, rewritten: b.rewritten, original: ref?.bullet.text ?? null, role: ref ? `${ref.role.title} · ${ref.role.company}` : null, roleId: ref?.role.id ?? null };
            }),
            proposed: resume.rewrittenBullets.map((b) => ({ id: b.id, text: b.text })),
            skillsOrder: resume.skillsOrder.map((c) => ({ category: c.category, items: [...c.items] })),
          }
        : null,
      brief: brief
        ? (() => {
            const b = brief.toObject();
            return {
              ...b,
              id: brief.id,
              myStoriesToUse: b.myStoriesToUse.map((s) => ({ bulletId: s.bulletId, why: s.why, text: fb.bullet(s.bulletId)?.bullet.text ?? s.bulletId })),
            };
          })()
        : null,
    };
  }

  @Post(':id/approve')
  async approve(@Param('id') id: string) {
    const job = await this.load(id);
    if (!['READY', 'APPROVED'].includes(job.status)) throw new BadRequestException(`Only READY jobs can be approved (this one is ${job.status})`);
    const r = await this.apply.approve(job);
    return { ...r, job: summary(job), answers: loadAnswers(this.cfg.ANSWERS_PATH) ?? null, applyUrl: job.applyUrl };
  }

  @Get(':id/answers')
  answers() {
    return loadAnswers(this.cfg.ANSWERS_PATH) ?? null;
  }

  @Post(':id/skip')
  async skip(@Param('id') id: string) {
    const job = await this.load(id);
    if (job.status !== 'SKIPPED' && !canTransition(job.status, 'SKIPPED')) throw new BadRequestException(`Can't skip a ${job.status} job`);
    await this.apply.skip(job);
    return summary(job);
  }

  @Post(':id/applied')
  async applied(@Param('id') id: string) {
    const job = await this.load(id);
    if (job.status === 'READY') await this.apply.approve(job);
    if (job.status !== 'APPROVED' && job.status !== 'APPLIED') throw new BadRequestException(`Approve the job first (it is ${job.status})`);
    await this.apply.markApplied(job, 'marked applied in the app');
    return summary(job);
  }

  /** Manual outcome tracking (replaces the Gmail reply watcher). */
  @Post(':id/status')
  async status(@Param('id') id: string, @Body() body: { status?: string; note?: string }) {
    const job = await this.load(id);
    const to = body.status as JobStatus;
    if (!(JOB_STATUSES as readonly string[]).includes(to)) throw new BadRequestException('Unknown status');
    if (!canTransition(job.status, to)) throw new BadRequestException(`Can't move ${job.status} → ${to}`);
    const extra = OUTCOMES.includes(to) && !job.respondedAt ? { respondedAt: new Date() } : {};
    await this.jobs.transition(job, to, (body.note ?? '').slice(0, 500) || 'updated in the app', extra);
    return summary(job);
  }

  @Patch(':id/notes')
  async notes(@Param('id') id: string, @Body() body: { notes?: string }) {
    const job = await this.load(id);
    job.notes = (body.notes ?? '').slice(0, 5000);
    await job.save();
    return { notes: job.notes };
  }

  @Post(':id/follow-up')
  async followUp(@Param('id') id: string, @Body() body: { days?: number }) {
    const job = await this.load(id);
    const days = Math.min(60, Math.max(1, Number(body.days ?? 7)));
    job.followUpAt = new Date(Date.now() + days * 86400_000);
    await job.save();
    return summary(job);
  }

  @Post(':id/score')
  async score(@Param('id') id: string) {
    const job = await this.load(id);
    const r = this.scoring.rules(job);
    job.rulesScore = r.score;
    job.rulesBreakdown = r.breakdown;
    const res = await this.scoring.llmScore(job);
    const extra = { fitScore: res.fitScore, fitReasons: res.fitReasons, redFlags: res.redFlags, mustHaveGaps: res.mustHaveGaps, parsed: res.parsed };
    const to: JobStatus = res.fitScore >= this.cfg.SCORE_TAILOR_MIN ? 'SCORED' : res.fitScore >= this.cfg.SCORE_MAYBE_MIN ? 'MAYBE' : 'SKIPPED';
    if (canTransition(job.status, to)) await this.jobs.transition(job, to, `fit ${res.fitScore} (rescored)`, extra);
    else {
      Object.assign(job, extra);
      await job.save();
    }
    return summary(job);
  }

  /** Tailor (or re-tailor) on demand — also lets you promote a MAYBE job you like. */
  @Post(':id/tailor')
  async tailor(@Param('id') id: string) {
    const job = await this.load(id);
    if (!['SCORED', 'MAYBE', 'READY', 'TAILORED', 'SKIPPED'].includes(job.status)) {
      throw new BadRequestException(`Can't tailor a ${job.status} job`);
    }
    if (job.status === 'SKIPPED') await this.jobs.transition(job, 'SCORED', 'promoted in the app');
    const r = await this.tailoring.tailor(job);
    return { resumeId: r.id, status: job.status, rejected: r.diffCheck.issues.length };
  }

  @Post(':id/prep')
  async prepBrief(@Param('id') id: string, @Query('force') force?: string) {
    const job = await this.load(id);
    const brief = await this.prep.forJob(job, force === 'true');
    return { id: brief.id };
  }

  @Get(':id/resume.pdf')
  async pdf(@Param('id') id: string, @Res() res: Response) {
    const job = await this.load(id);
    const resume = job.tailoredResumeId ? await this.tailoring.findById(job.tailoredResumeId) : null;
    if (!resume?.pdfPath || !existsSync(resume.pdfPath)) throw new NotFoundException('No tailored CV for this job');
    const name = `${this.facts.fb.data.profile.name.replace(/\s+/g, '_')}_${job.company.replace(/[^A-Za-z0-9]+/g, '_')}.pdf`;
    res.download(resolve(resume.pdfPath), name);
  }

  private async load(id: string): Promise<JobDoc> {
    if (!isValidObjectId(id)) throw new NotFoundException('Job not found');
    const job = await this.jobs.findById(id);
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }
}

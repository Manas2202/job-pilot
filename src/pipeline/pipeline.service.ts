import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { APP_CONFIG, Env } from '../config/env';
import { CollectorsService } from '../collectors/collectors.service';
import { DailyRun, DailyRunDoc, MODELS } from '../database/schemas';
import { JobsService } from '../jobs/jobs.service';
import { LlmBudgetExceededError, LlmService } from '../llm/llm.service';
import { PrepService } from '../prep/prep.service';
import { ScoringService } from '../scoring/scoring.service';
import { TailoringService } from '../tailoring/tailoring.service';

export class RunInProgressError extends Error {
  constructor() {
    super('A pipeline run is already in progress');
  }
}

/** The daily run, in order. Each stage is isolated so one failure doesn't lose the rest. Every run is recorded. */
@Injectable()
export class PipelineService {
  private readonly log = new Logger(PipelineService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly cfg: Env,
    @InjectModel(MODELS.DailyRun) private readonly runs: Model<DailyRun>,
    private readonly collectors: CollectorsService,
    private readonly scoring: ScoringService,
    private readonly tailoring: TailoringService,
    private readonly prep: PrepService,
    private readonly jobs: JobsService,
    private readonly llm: LlmService,
  ) {}

  private async stage<T>(name: string, errors: string[], fn: () => Promise<T>): Promise<T | undefined> {
    const t0 = Date.now();
    try {
      const r = await fn();
      this.log.log(`[${name}] done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      return r;
    } catch (e) {
      const msg = `${name}: ${(e as Error).message}`;
      this.log.error(msg);
      errors.push(msg);
      return undefined;
    }
  }

  /** Prep briefs for top-fit READY jobs (costly; capped). */
  async prepTopFit(limit = 5): Promise<number> {
    const top = await this.jobs.find(
      { status: 'READY', fitScore: { $gte: this.cfg.PREP_MIN_FIT }, companyBriefId: { $exists: false } },
      { fitScore: -1 },
      limit,
    );
    let n = 0;
    for (const job of top) {
      try {
        await this.prep.forJob(job);
        n++;
      } catch (e) {
        if (e instanceof LlmBudgetExceededError) break;
        this.log.warn(`Prep for ${job.company} failed: ${(e as Error).message}`);
      }
    }
    return n;
  }

  async isRunning(): Promise<boolean> {
    // A run older than 3 hours is considered dead (process restarted mid-run).
    const since = new Date(Date.now() - 3 * 3600 * 1000);
    return !!(await this.runs.exists({ status: 'running', startedAt: { $gte: since } }));
  }

  /** Creates the run record first so the UI can show "running" immediately. */
  async start(trigger: DailyRun['trigger']): Promise<DailyRunDoc> {
    if (await this.isRunning()) throw new RunInProgressError();
    return this.runs.create({ trigger, status: 'running', startedAt: new Date(), issues: [] });
  }

  async execute(run: DailyRunDoc): Promise<DailyRunDoc> {
    const errors: string[] = [];
    const spendBefore = this.llm.enabled ? await this.llm.spentToday() : 0;

    const collect = await this.stage('collect', errors, () => this.collectors.collectAll());
    collect?.targets.filter((t) => t.error).forEach((t) => errors.push(`collector ${t.company}: ${t.error}`));
    if (collect) run.collect = collect;
    await run.save();

    const score = await this.stage('score', errors, () => this.scoring.scoreNew());
    if (score?.stoppedByBudget) errors.push('LLM daily cost cap reached during scoring; remaining jobs carry over.');
    if (!this.llm.enabled) errors.push('ANTHROPIC_API_KEY is not set: jobs were collected but not scored.');
    if (score) run.score = { ...score };
    await run.save();

    const tailor = await this.stage('tailor', errors, () => this.tailoring.tailorTop());
    if (tailor) run.tailor = tailor;
    const prep = await this.stage('prep', errors, () => this.prepTopFit());
    if (prep !== undefined) run.prep = prep;

    const spendAfter = this.llm.enabled ? await this.llm.spentToday() : 0;
    run.llmCostUsd = Math.max(0, spendAfter - spendBefore);
    run.issues = errors;
    run.finishedAt = new Date();
    run.durationMs = run.finishedAt.getTime() - run.startedAt.getTime();
    const fatal = !collect && !score;
    run.status = fatal ? 'failed' : errors.length ? 'partial' : 'success';
    await run.save();
    this.log.log(`Run ${run.id} ${run.status} in ${(run.durationMs / 1000).toFixed(0)}s`);
    return run;
  }

  async runDaily(trigger: DailyRun['trigger'] = 'cli'): Promise<DailyRunDoc> {
    return this.execute(await this.start(trigger));
  }
}

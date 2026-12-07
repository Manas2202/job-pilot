import { ConflictException, Controller, Get, Inject, NotFoundException, Optional, Param, Post, Query } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import { loadAnswers } from '../apply/answers';
import { CollectorsService } from '../collectors/collectors.service';
import { APP_CONFIG, Env, scheduleLabel } from '../config/env';
import { DailyRun, MODELS } from '../database/schemas';
import { FactBankService } from '../fact-bank/fact-bank.service';
import { LlmService } from '../llm/llm.service';
import { PipelineService, RunInProgressError } from '../pipeline/pipeline.service';
import { SchedulerService } from '../scheduler/scheduler.module';
import { Public } from '../auth/auth';
import { ReportsService } from './reports.service';

const clampDays = (v: string | undefined, d: number) => Math.min(365, Math.max(1, Number(v) || d));

@Controller()
export class HealthController {
  @Public()
  @Get('health')
  health() {
    return { ok: true };
  }
}

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('overview')
  overview() {
    return this.reports.overview();
  }
  @Get('trends')
  trends(@Query('days') d?: string) {
    return this.reports.trends(clampDays(d, 30));
  }
  @Get('funnel')
  funnel(@Query('days') d?: string) {
    return this.reports.funnel(clampDays(d, 30));
  }
  @Get('sources')
  sources(@Query('days') d?: string) {
    return this.reports.sources(clampDays(d, 30));
  }
  @Get('distributions')
  distributions(@Query('days') d?: string) {
    return this.reports.distributions(clampDays(d, 30));
  }
  @Get('outcomes')
  outcomes(@Query('days') d?: string) {
    return this.reports.outcomes(clampDays(d, 90));
  }
  @Get('skills')
  skills(@Query('days') d?: string) {
    return this.reports.skills(clampDays(d, 60));
  }
  @Get('companies')
  companies(@Query('days') d?: string) {
    return this.reports.companies(clampDays(d, 90));
  }
  @Get('guardrail')
  guardrail(@Query('days') d?: string) {
    return this.reports.guardrail(clampDays(d, 90));
  }
  @Get('llm-cost')
  llmCost(@Query('days') d?: string) {
    return this.reports.llmCost(clampDays(d, 30));
  }
  @Get('health')
  health() {
    return this.reports.health();
  }
}

@Controller('runs')
export class RunsController {
  constructor(
    @InjectModel(MODELS.DailyRun) private readonly runs: Model<DailyRun>,
    private readonly pipeline: PipelineService,
    @Optional() private readonly scheduler?: SchedulerService,
  ) {}

  @Get()
  async list(@Query('limit') limit?: string) {
    const rows = await this.runs.find().sort({ startedAt: -1 }).limit(Math.min(100, Number(limit) || 30)).lean();
    return rows.map((r) => ({ ...r, id: String(r._id) }));
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    if (!isValidObjectId(id)) throw new NotFoundException();
    const r = await this.runs.findById(id).lean();
    if (!r) throw new NotFoundException();
    return { ...r, id: String(r._id) };
  }

  /** Start a run now. With the worker running it goes through the queue; otherwise it runs in this process. */
  @Post()
  async start() {
    try {
      const run = await this.pipeline.start('manual');
      if (this.scheduler) await this.scheduler.enqueue(run.id);
      else void this.pipeline.execute(run);
      return { id: run.id, status: run.status };
    } catch (e) {
      if (e instanceof RunInProgressError) throw new ConflictException(e.message);
      throw e;
    }
  }
}

@Controller('settings')
export class SettingsController {
  constructor(
    @Inject(APP_CONFIG) private readonly cfg: Env,
    private readonly facts: FactBankService,
    private readonly collectors: CollectorsService,
    private readonly llm: LlmService,
  ) {}

  @Get()
  settings() {
    const fb = this.facts.fb.data;
    return {
      profile: { ...fb.profile },
      factBank: {
        roles: fb.roles.map((r) => ({ id: r.id, title: r.title, company: r.company, start: r.start, end: r.end, bullets: r.bullets })),
        skills: fb.skills,
        excludedSkills: fb.excludedSkills,
        education: fb.education,
      },
      targets: this.collectors.targets(),
      answers: loadAnswers(this.cfg.ANSWERS_PATH) ?? null,
      thresholds: {
        rulesLlmMin: this.cfg.RULES_LLM_MIN,
        maybeMin: this.cfg.SCORE_MAYBE_MIN,
        tailorMin: this.cfg.SCORE_TAILOR_MIN,
        prepMinFit: this.cfg.PREP_MIN_FIT,
        maxReadyPerDay: this.cfg.MAX_READY_PER_DAY,
        followUpDays: this.cfg.FOLLOW_UP_DAYS,
        llmDailyCapUsd: this.cfg.LLM_DAILY_COST_CAP_USD,
      },
      system: {
        llmEnabled: this.llm.enabled,
        modelFast: this.cfg.LLM_MODEL_FAST,
        modelSmart: this.cfg.LLM_MODEL_SMART,
        timezone: this.cfg.TZ_NAME,
        schedule: scheduleLabel(this.cfg),
        autoSubmit: this.cfg.AUTO_SUBMIT_ENABLED,
      },
    };
  }

  @Post('reload-fact-bank')
  reload() {
    const fb = this.facts.reload();
    return { bullets: fb.bullets.size, skills: fb.mySkills.size };
  }

  @Post('verify-targets')
  verify() {
    return this.collectors.verifyTargets();
  }
}


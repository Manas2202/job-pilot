import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, Env } from '../config/env';
import { JobDoc } from '../database/schemas';
import { FactBankService } from '../fact-bank/fact-bank.service';
import { JobsService } from '../jobs/jobs.service';
import { LlmBudgetExceededError, LlmService } from '../llm/llm.service';
import { LlmScore, LlmScoreSchema, SCORE_SYSTEM, scoreUserPrompt } from './llm-scorer';
import { RulesResult, scoreRules } from './rules-scorer';

export const TARGET_SALARY_LPA = 25;

export interface ScoreSummary {
  considered: number;
  skippedByRules: number;
  llmScored: number;
  toTailor: number;
  maybe: number;
  skippedByLlm: number;
  stoppedByBudget: boolean;
  errors: number;
}

@Injectable()
export class ScoringService {
  private readonly log = new Logger(ScoringService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly cfg: Env,
    private readonly jobs: JobsService,
    private readonly facts: FactBankService,
    private readonly llm: LlmService,
  ) {}

  rules(job: Pick<JobDoc, 'title' | 'location' | 'remote' | 'rawJD' | 'salaryMinLpa' | 'salaryMaxLpa'>): RulesResult {
    const fb = this.facts.fb;
    return scoreRules(job, { allTerms: fb.allTerms, mySkills: fb.mySkills, targetSalaryLpa: TARGET_SALARY_LPA });
  }

  async llmScore(job: Pick<JobDoc, 'title' | 'company' | 'location' | 'salaryText' | 'rawJD'>): Promise<LlmScore> {
    const { data } = await this.llm.json({
      purpose: 'score',
      tier: 'fast',
      schema: LlmScoreSchema,
      system: SCORE_SYSTEM,
      user: scoreUserPrompt(this.facts.fb.promptText(true), job),
      maxTokens: 1200,
    });
    return data;
  }

  async scoreNew(limit = 150): Promise<ScoreSummary> {
    const s: ScoreSummary = { considered: 0, skippedByRules: 0, llmScored: 0, toTailor: 0, maybe: 0, skippedByLlm: 0, stoppedByBudget: false, errors: 0 };
    const fresh = await this.jobs.find({ status: 'NEW' }, { collectedAt: -1 }, limit);

    // Rules first for everyone, then spend LLM tokens on the best ones first.
    const ranked = fresh.map((job) => ({ job, r: this.rules(job) })).sort((a, b) => b.r.score - a.r.score);

    for (const { job, r } of ranked) {
      s.considered++;
      job.rulesScore = r.score;
      job.rulesBreakdown = r.breakdown;

      if (r.score < this.cfg.RULES_LLM_MIN) {
        s.skippedByRules++;
        await this.jobs.transition(job, 'SKIPPED', `rules ${r.score}`);
        continue;
      }
      if (s.stoppedByBudget || !this.llm.enabled) {
        await job.save(); // keep NEW; try again tomorrow
        continue;
      }

      try {
        const res = await this.llmScore(job);
        s.llmScored++;
        const extra = {
          fitScore: res.fitScore,
          fitReasons: res.fitReasons,
          redFlags: res.redFlags,
          mustHaveGaps: res.mustHaveGaps,
          parsed: res.parsed,
        };
        if (res.fitScore >= this.cfg.SCORE_TAILOR_MIN) {
          s.toTailor++;
          await this.jobs.transition(job, 'SCORED', `fit ${res.fitScore}`, extra);
        } else if (res.fitScore >= this.cfg.SCORE_MAYBE_MIN) {
          s.maybe++;
          await this.jobs.transition(job, 'MAYBE', `fit ${res.fitScore}`, extra);
        } else {
          s.skippedByLlm++;
          await this.jobs.transition(job, 'SKIPPED', `fit ${res.fitScore}`, extra);
        }
      } catch (e) {
        if (e instanceof LlmBudgetExceededError) {
          this.log.warn(e.message);
          s.stoppedByBudget = true;
          await job.save();
          continue;
        }
        s.errors++;
        this.log.error(`Scoring ${job.company} / ${job.title} failed: ${(e as Error).message}`);
      }
    }
    this.log.log(`Scored: ${JSON.stringify(s)}`);
    return s;
  }
}

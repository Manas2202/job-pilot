import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, Env } from '../config/env';
import { TargetRunResult } from '../database/schemas';
import { JobsService } from '../jobs/jobs.service';
import { passesFilters } from '../jobs/filters';
import { normalizeJob } from '../jobs/normalizer';
import { collectTarget } from './ats.collectors';
import { loadTargets, Target } from './targets';

export interface CollectSummary {
  fetched: number;
  kept: number;
  created: number;
  duplicates: number;
  filtered: Record<string, number>;
  targets: TargetRunResult[];
}

@Injectable()
export class CollectorsService {
  private readonly log = new Logger(CollectorsService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly cfg: Env,
    private readonly jobs: JobsService,
  ) {}

  targets(): Target[] {
    return loadTargets(this.cfg.TARGETS_PATH);
  }

  async collectAll(): Promise<CollectSummary> {
    const summary: CollectSummary = { fetched: 0, kept: 0, created: 0, duplicates: 0, filtered: {}, targets: [] };
    const targets = this.targets();

    // One target failing (renamed board, outage) must not stop the run.
    const results = await Promise.allSettled(targets.map((t) => collectTarget(t)));

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const r = results[i];
      const row: TargetRunResult = { company: t.company, ats: t.ats, fetched: 0, kept: 0, created: 0 };
      summary.targets.push(row);
      if (r.status === 'rejected') {
        row.error = String((r.reason as Error)?.message ?? r.reason);
        continue;
      }
      row.fetched = r.value.length;
      summary.fetched += r.value.length;
      for (const raw of r.value) {
        const n = normalizeJob(raw);
        const f = passesFilters(n);
        if (!f.ok) {
          const key = f.reason!.replace(/".*"/, '"…"');
          summary.filtered[key] = (summary.filtered[key] ?? 0) + 1;
          continue;
        }
        row.kept++;
        summary.kept++;
        const { created } = await this.jobs.upsert(n);
        if (created) {
          row.created++;
          summary.created++;
        } else summary.duplicates++;
      }
    }
    const errors = summary.targets.filter((t) => t.error).length;
    this.log.log(`Collected ${summary.fetched}, kept ${summary.kept}, new ${summary.created}, dupes ${summary.duplicates}, target errors ${errors}`);
    return summary;
  }

  /** CLI helper: hit every target and report how many postings each returns. */
  async verifyTargets(): Promise<{ company: string; ats: string; count?: number; error?: string }[]> {
    const out: { company: string; ats: string; count?: number; error?: string }[] = [];
    for (const t of this.targets()) {
      try {
        out.push({ company: t.company, ats: t.ats, count: (await collectTarget(t)).length });
      } catch (e) {
        out.push({ company: t.company, ats: t.ats, error: (e as Error).message });
      }
    }
    return out;
  }
}

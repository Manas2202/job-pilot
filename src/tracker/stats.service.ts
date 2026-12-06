import { Injectable } from '@nestjs/common';
import { JobDoc } from '../database/schemas';
import { JobsService } from '../jobs/jobs.service';

export interface WindowStats {
  found: number;
  scored: number;
  ready: number;
  applied: number;
  replies: number;
  interviews: number;
}

export interface RateRow {
  key: string;
  applied: number;
  responded: number;
  rate: number;
}

const RESPONDED = new Set(['RESPONDED', 'INTERVIEW', 'REJECTED', 'OFFER']);

export function fitBand(score?: number): string {
  if (score === undefined) return 'unscored';
  if (score >= 85) return '85+';
  if (score >= 75) return '75-84';
  if (score >= 60) return '60-74';
  return '<60';
}

export function responseRates(jobs: JobDoc[], keyOf: (j: JobDoc) => string): RateRow[] {
  const rows = new Map<string, RateRow>();
  for (const j of jobs) {
    if (!j.appliedAt) continue;
    const key = keyOf(j);
    const r = rows.get(key) ?? { key, applied: 0, responded: 0, rate: 0 };
    r.applied++;
    if (j.respondedAt || RESPONDED.has(j.status)) r.responded++;
    rows.set(key, r);
  }
  return [...rows.values()].map((r) => ({ ...r, rate: r.applied ? Math.round((100 * r.responded) / r.applied) : 0 })).sort((a, b) => b.applied - a.applied);
}

@Injectable()
export class StatsService {
  constructor(private readonly jobs: JobsService) {}

  async window(days = 7): Promise<WindowStats> {
    const since = new Date(Date.now() - days * 86400 * 1000);
    const [found, scored, ready, applied, interviews] = await Promise.all([
      this.jobs.count({ collectedAt: { $gte: since } }),
      this.jobs.count({ fitScore: { $exists: true }, updatedAt: { $gte: since } }),
      this.jobs.count({ statusHistory: { $elemMatch: { status: 'READY', at: { $gte: since } } } }),
      this.jobs.count({ appliedAt: { $gte: since } }),
      this.jobs.count({ statusHistory: { $elemMatch: { status: 'INTERVIEW', at: { $gte: since } } } }),
    ]);
    const replies = await this.jobs.count({ respondedAt: { $gte: since } });
    return { found, scored, ready, applied, replies, interviews };
  }

  /** What's working: response rate by source, fit band and prompt/resume variant. */
  async rates(days = 60): Promise<{ bySource: RateRow[]; byFitBand: RateRow[]; byVariant: RateRow[]; byWeekday: RateRow[] }> {
    const since = new Date(Date.now() - days * 86400 * 1000);
    const applied = await this.jobs.find({ appliedAt: { $gte: since } }, { appliedAt: -1 }, 2000);
    return {
      bySource: responseRates(applied, (j) => j.source),
      byFitBand: responseRates(applied, (j) => fitBand(j.fitScore)),
      byVariant: responseRates(applied, (j) => j.resumeVariant ?? 'untailored'),
      byWeekday: responseRates(applied, (j) => j.appliedAt!.toLocaleDateString('en-US', { weekday: 'short' })),
    };
  }
}

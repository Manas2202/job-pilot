import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model } from 'mongoose';
import { Job, JobDoc, JobStatus, MODELS } from '../database/schemas';
import { NormalizedJob } from './normalizer';

/** Allowed status moves. Anything else is a bug and gets rejected. */
const TRANSITIONS: Record<JobStatus, JobStatus[]> = {
  NEW: ['SCORED', 'MAYBE', 'SKIPPED'],
  SCORED: ['TAILORED', 'READY', 'SKIPPED', 'MAYBE'],
  MAYBE: ['SCORED', 'SKIPPED', 'TAILORED', 'READY'],
  SKIPPED: ['SCORED', 'MAYBE'],
  TAILORED: ['READY', 'SKIPPED'],
  READY: ['APPROVED', 'SKIPPED', 'TAILORED'],
  APPROVED: ['APPLIED', 'SKIPPED', 'READY'],
  APPLIED: ['RESPONDED', 'INTERVIEW', 'REJECTED', 'OFFER'],
  RESPONDED: ['INTERVIEW', 'REJECTED', 'OFFER', 'RESPONDED'],
  INTERVIEW: ['INTERVIEW', 'REJECTED', 'OFFER'],
  REJECTED: ['INTERVIEW', 'OFFER'],
  OFFER: [],
};

export function canTransition(from: JobStatus, to: JobStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

@Injectable()
export class JobsService {
  private readonly log = new Logger(JobsService.name);

  constructor(@InjectModel(MODELS.Job) private readonly jobs: Model<Job>) {}

  /** Insert if new; otherwise just record that another source also had it (earliest source wins). */
  async upsert(n: NormalizedJob): Promise<{ created: boolean; job: JobDoc }> {
    const existing = await this.jobs.findOne({ dedupeKey: n.dedupeKey });
    if (existing) {
      if (!existing.seenSources.includes(n.source)) {
        existing.seenSources.push(n.source);
        // Prefer the full ATS description over a manually pasted one if it's longer.
        if (existing.source === 'manual' && n.source !== 'manual' && n.rawJD.length > existing.rawJD.length) {
          existing.rawJD = n.rawJD;
          existing.applyUrl = n.applyUrl;
        }
        await existing.save();
      }
      return { created: false, job: existing };
    }
    const now = new Date();
    const job = await this.jobs.create({
      ...n,
      seenSources: [n.source],
      collectedAt: now,
      status: 'NEW',
      statusHistory: [{ status: 'NEW', at: now }],
    });
    return { created: true, job };
  }

  async transition(job: JobDoc, to: JobStatus, note?: string, extra: Partial<Job> = {}): Promise<JobDoc> {
    if (job.status !== to && !canTransition(job.status, to)) {
      throw new Error(`Illegal status change ${job.status} -> ${to} for job ${job.id}`);
    }
    const at = new Date();
    Object.assign(job, extra);
    job.status = to;
    job.statusHistory.push({ status: to, at, note });
    await job.save();
    return job;
  }

  findById(id: string): Promise<JobDoc | null> {
    return this.jobs.findById(id).exec();
  }

  find(filter: FilterQuery<Job>, sort: Record<string, 1 | -1> = { fitScore: -1 }, limit = 200): Promise<JobDoc[]> {
    return this.jobs.find(filter).sort(sort).limit(limit).exec();
  }

  byStatus(status: JobStatus | JobStatus[], limit = 200): Promise<JobDoc[]> {
    return this.find({ status: Array.isArray(status) ? { $in: status } : status }, { fitScore: -1 }, limit);
  }

  /** Jobs that reached a status within the window (uses the status history, so it's exact). */
  reachedStatusSince(status: JobStatus, since: Date): Promise<JobDoc[]> {
    return this.find({ statusHistory: { $elemMatch: { status, at: { $gte: since } } } });
  }

  page(filter: FilterQuery<Job>, sort: Record<string, 1 | -1>, skip: number, limit: number): Promise<JobDoc[]> {
    return this.jobs.find(filter).select('-rawJD').sort(sort).skip(skip).limit(limit).exec();
  }

  async countByStatus(filter: FilterQuery<Job>): Promise<Record<string, number>> {
    const rows = await this.jobs.aggregate<{ _id: string; n: number }>([{ $match: filter }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
    return Object.fromEntries(rows.map((r) => [r._id, r.n]));
  }

  count(filter: FilterQuery<Job>): Promise<number> {
    return this.jobs.countDocuments(filter).exec();
  }

  /** Mark a signed token as spent. Returns false if it was already used. */
  async consumeToken(jobId: string, tokenHash: string): Promise<boolean> {
    const res = await this.jobs.updateOne({ _id: jobId, usedTokens: { $ne: tokenHash } }, { $push: { usedTokens: tokenHash } });
    return res.modifiedCount === 1;
  }
}

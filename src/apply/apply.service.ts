import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, Env } from '../config/env';
import { JobDoc } from '../database/schemas';
import { JobsService } from '../jobs/jobs.service';
import { TailoringService } from '../tailoring/tailoring.service';
import { findSubmitter } from './auto-submit';

@Injectable()
export class ApplyService {
  private readonly log = new Logger(ApplyService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly cfg: Env,
    private readonly jobs: JobsService,
    private readonly tailoring: TailoringService,
  ) {}

  /** Your click. Default path: mark APPROVED and show the apply pack; you submit on the company site. */
  async approve(job: JobDoc): Promise<{ autoSubmitted: boolean; message?: string }> {
    if (job.status === 'READY') await this.jobs.transition(job, 'APPROVED', 'approved from link', { approvedAt: new Date() });

    const submitter = findSubmitter(job, this.cfg.AUTO_SUBMIT_ENABLED);
    if (!submitter || !job.tailoredResumeId) return { autoSubmitted: false };

    const resume = await this.tailoring.findById(job.tailoredResumeId);
    if (!resume?.pdfPath) return { autoSubmitted: false };
    const res = await submitter.submit(job, resume.pdfPath);
    if (res.ok) {
      await this.markApplied(job, `auto-submitted via ${submitter.name} ${res.reference ?? ''}`.trim());
      return { autoSubmitted: true };
    }
    this.log.warn(`Auto-submit failed for ${job.company}: ${res.error}`);
    return { autoSubmitted: false, message: `Auto-submit failed (${res.error}); apply manually.` };
  }

  async skip(job: JobDoc): Promise<void> {
    if (job.status !== 'SKIPPED') await this.jobs.transition(job, 'SKIPPED', 'skipped from link');
  }

  async markApplied(job: JobDoc, note = 'confirmed from link'): Promise<void> {
    if (job.status === 'APPLIED') return;
    const now = new Date();
    await this.jobs.transition(job, 'APPLIED', note, {
      appliedAt: now,
      followUpAt: new Date(now.getTime() + this.cfg.FOLLOW_UP_DAYS * 86400 * 1000),
    });
  }
}

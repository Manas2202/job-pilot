import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { mkdirSync, writeFileSync } from 'fs';
import { Model } from 'mongoose';
import { join } from 'path';
import { APP_CONFIG, Env } from '../config/env';
import { JobDoc, MODELS, TailoredResume, TailoredResumeDoc } from '../database/schemas';
import { FactBankIndex, FactBankService } from '../fact-bank/fact-bank.service';
import { JobsService } from '../jobs/jobs.service';
import { LlmBudgetExceededError, LlmService } from '../llm/llm.service';
import { GuardedBullet, guardBullets, ProposedBullet, verifyFinal } from './guardrail';
import { PdfService } from './pdf.service';
import { renderResumeHtml, ResumeContent } from './resume.template';
import { TAILOR_PROMPT_VERSION, TAILOR_SYSTEM, TailorOutputSchema, tailorUserPrompt } from './tailor.prompt';

/** Same number of bullets per role as the master resume, so the page length stays the same. */
export function roleLimits(fb: FactBankIndex): Record<string, number> {
  return Object.fromEntries(fb.data.roles.map((r) => [r.id, Math.max(1, r.bullets.filter((b) => b.onResume).length)]));
}

/** Put the skills the JD asks for first inside each category. Deterministic, no LLM. */
export function orderSkills(fb: FactBankIndex, jdText: string): { category: string; items: string[] }[] {
  const wanted = fb.mySkillTerms.find(jdText);
  return fb.data.skills.map((c) => {
    const names = c.items.map((i) => i.name);
    return { category: c.category, items: [...names.filter((n) => wanted.has(n)), ...names.filter((n) => !wanted.has(n))] };
  });
}

/** Group guarded bullets by their real role, enforce limits, and top up roles the model skipped. */
export function assemble(fb: FactBankIndex, guarded: GuardedBullet[], limits: Record<string, number>): Record<string, GuardedBullet[]> {
  const byRole: Record<string, GuardedBullet[]> = Object.fromEntries(fb.data.roles.map((r) => [r.id, []]));
  for (const g of guarded) {
    const ref = fb.bullet(g.id)!;
    if (byRole[ref.role.id].length < limits[ref.role.id]) byRole[ref.role.id].push(g);
  }
  for (const role of fb.data.roles) {
    if (byRole[role.id].length > 0) continue;
    for (const b of role.bullets.filter((x) => x.onResume).slice(0, limits[role.id])) {
      byRole[role.id].push({ id: b.id, text: b.text, rewritten: false });
    }
  }
  return byRole;
}

@Injectable()
export class TailoringService {
  private readonly log = new Logger(TailoringService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly cfg: Env,
    @InjectModel(MODELS.TailoredResume) private readonly resumes: Model<TailoredResume>,
    private readonly facts: FactBankService,
    private readonly llm: LlmService,
    private readonly pdf: PdfService,
    private readonly jobs: JobsService,
  ) {}

  findById(id: string): Promise<TailoredResumeDoc | null> {
    return this.resumes.findById(id).exec();
  }

  /** Daily cap: tailor only as many as keep READY-today under MAX_READY_PER_DAY. */
  async tailorTop(): Promise<{ tailored: number; failed: number; capLeft: number }> {
    const since = new Date(Date.now() - 24 * 3600 * 1000);
    const readyToday = (await this.jobs.reachedStatusSince('READY', since)).length;
    const capLeft = Math.max(0, this.cfg.MAX_READY_PER_DAY - readyToday);
    const queue = await this.jobs.find({ status: 'SCORED' }, { fitScore: -1 }, capLeft);
    let tailored = 0;
    let failed = 0;
    for (const job of queue) {
      try {
        await this.tailor(job);
        tailored++;
      } catch (e) {
        failed++;
        this.log.error(`Tailoring ${job.company} / ${job.title} failed: ${(e as Error).message}`);
        if (e instanceof LlmBudgetExceededError) break;
      }
    }
    return { tailored, failed, capLeft };
  }

  async tailor(job: JobDoc): Promise<TailoredResumeDoc> {
    const fb = this.facts.fb;
    const limits = roleLimits(fb);

    const { data } = await this.llm.json({
      purpose: 'tailor',
      tier: 'smart',
      schema: TailorOutputSchema,
      system: TAILOR_SYSTEM,
      maxTokens: 3000,
      user: tailorUserPrompt({
        jobTitle: job.title,
        company: job.company,
        mustHave: job.parsed?.mustHave ?? [],
        niceToHave: job.parsed?.niceToHave ?? [],
        fitReasons: job.fitReasons,
        limits,
        factBank: fb.promptText(true),
      }),
    });

    const proposals: ProposedBullet[] = data.roles.flatMap((r) => r.bullets);
    const guard = guardBullets(proposals, fb);
    const byRole = assemble(fb, guard.bullets, limits);
    const skills = orderSkills(fb, `${job.title}\n${job.rawJD}\n${(job.parsed?.mustHave ?? []).join(', ')}`);

    // Fit to one page: drop the last bullet of the longest role until it fits.
    let rendered = await this.renderPdf(fb, byRole, skills);
    for (let i = 0; rendered.pages > 1 && i < 6; i++) {
      const longest = Object.entries(byRole).sort((a, b) => b[1].length - a[1].length)[0];
      if (!longest || longest[1].length <= 1) break;
      longest[1].pop();
      rendered = await this.renderPdf(fb, byRole, skills);
    }

    const finalBullets = Object.values(byRole).flat();
    const final = verifyFinal(finalBullets, fb);
    if (!final.passed) throw new Error(`Final guardrail check failed: ${final.problems.join('; ')}`); // should be impossible

    const dir = join(this.cfg.OUTPUT_DIR, 'resumes');
    mkdirSync(dir, { recursive: true });
    const slug = `${job.company}-${job.title}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60);
    const pdfPath = join(dir, `${slug}-${job.id}.pdf`);
    writeFileSync(pdfPath, rendered.pdf);

    const doc = await this.resumes.create({
      jobId: job.id,
      promptVersion: TAILOR_PROMPT_VERSION,
      selectedBulletIds: finalBullets.map((b) => b.id),
      rewrittenBullets: proposals,
      finalBullets,
      skillsOrder: skills,
      pdfPath,
      pages: rendered.pages,
      diffCheck: { passed: final.passed, issues: guard.issues },
    });

    const rejected = guard.issues.length;
    await this.jobs.transition(job, 'TAILORED', `${finalBullets.filter((b) => b.rewritten).length} reworded, ${rejected} rejected`, {
      tailoredResumeId: doc.id,
      resumeVariant: TAILOR_PROMPT_VERSION,
    });
    if (rendered.pages === 1) await this.jobs.transition(job, 'READY');
    else this.log.warn(`${job.company}: resume is ${rendered.pages} pages; left as TAILORED for review`);
    return doc;
  }

  private renderPdf(
    fb: FactBankIndex,
    byRole: Record<string, GuardedBullet[]>,
    skills: { category: string; items: string[] }[],
  ) {
    const content: ResumeContent = {
      bulletsByRole: Object.fromEntries(Object.entries(byRole).map(([k, v]) => [k, v.map((b) => b.text)])),
      skills,
    };
    return this.pdf.render(renderResumeHtml(fb.data, content));
  }

  /** The master resume (no tailoring) — handy to check the template renders on one page. */
  async renderMaster(): Promise<{ path: string; pages: number }> {
    const fb = this.facts.fb;
    const byRole = assemble(fb, [], roleLimits(fb));
    const { pdf, pages } = await this.renderPdf(fb, byRole, fb.data.skills.map((c) => ({ category: c.category, items: c.items.map((i) => i.name) })));
    mkdirSync(this.cfg.OUTPUT_DIR, { recursive: true });
    const path = join(this.cfg.OUTPUT_DIR, 'master-resume.pdf');
    writeFileSync(path, pdf);
    return { path, pages };
  }
}

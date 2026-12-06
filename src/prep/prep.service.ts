import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { z } from 'zod';
import { truncate } from '../common/text';
import { CompanyBrief, CompanyBriefDoc, JobDoc, MODELS } from '../database/schemas';
import { FactBankService } from '../fact-bank/fact-bank.service';
import { LlmService } from '../llm/llm.service';

const BriefSchema = z.object({
  overview: z.string(),
  product: z.string(),
  businessModel: z.string(),
  techStack: z.array(z.string()).max(20),
  interviewProcess: z.string(),
  likelyQuestions: z.array(z.string()).max(12),
  myStoriesToUse: z.array(z.object({ bulletId: z.string(), why: z.string() })).max(6),
  questionsToAsk: z.array(z.string()).max(5),
  checkBeforeCall: z.array(z.string()).max(8),
  sources: z.array(z.string()).max(15),
});

const PREP_SYSTEM = `You prepare a candidate for a first call and interviews with a specific company.
Use the web_search tool to research the company: what it does, product, business model, engineering blog / tech stack, and reported interview process for backend roles (Glassdoor, LeetCode Discuss, company careers pages, engineering blogs).

Rules:
- Facts about the company must come from your searches. If you could not find something, say "Not found — check" rather than guessing.
- "sources": the URLs you actually used.
- "likelyQuestions": 6-10 questions for THIS role (system design, backend depth, behavioural), tied to the job description.
- "myStoriesToUse": pick bullet ids from the candidate's fact bank that answer those questions, with one line on how to use each. Only ids that exist.
- "questionsToAsk": 3 sharp questions the candidate should ask.
- "checkBeforeCall": always include the salary band, notice-period buy-out, and hybrid/remote policy, plus anything role-specific.

JSON shape: {"overview":"","product":"","businessModel":"","techStack":[],"interviewProcess":"","likelyQuestions":[],"myStoriesToUse":[{"bulletId":"","why":""}],"questionsToAsk":[],"checkBeforeCall":[],"sources":[]}`;

@Injectable()
export class PrepService {
  private readonly log = new Logger(PrepService.name);

  constructor(
    @InjectModel(MODELS.CompanyBrief) private readonly briefs: Model<CompanyBrief>,
    private readonly llm: LlmService,
    private readonly facts: FactBankService,
  ) {}

  findById(id: string): Promise<CompanyBriefDoc | null> {
    return this.briefs.findById(id).exec();
  }

  async forJob(job: JobDoc, force = false): Promise<CompanyBriefDoc> {
    if (job.companyBriefId && !force) {
      const existing = await this.findById(job.companyBriefId);
      if (existing) return existing;
    }
    const fb = this.facts.fb;
    const stories = fb.data.roles
      .flatMap((r) => r.bullets.map((b) => `- [${b.id}] (${r.title}${b.privateContext ? `; ${b.privateContext}` : ''}) ${b.text}`))
      .join('\n');

    const { data, searchedUrls } = await this.llm.json({
      purpose: 'prep-brief',
      tier: 'smart',
      webSearch: true,
      schema: BriefSchema,
      maxTokens: 4000,
      system: PREP_SYSTEM,
      user: `COMPANY: ${job.company}
ROLE: ${job.title} (${job.location})
JOB DESCRIPTION:
${truncate(job.rawJD, 8000)}

CANDIDATE FACT BANK (bullet ids in brackets):
${stories}`,
    });

    // Keep only sources the search tool really returned, and stories that really exist.
    const searched = new Set(searchedUrls);
    const sources = searched.size ? data.sources.filter((u) => searched.has(u)) : [];
    const finalSources = sources.length ? sources : searchedUrls.slice(0, 8);
    const myStoriesToUse = data.myStoriesToUse.filter((s) => fb.bullet(s.bulletId));

    const doc = await this.briefs.create({ ...data, sources: finalSources, myStoriesToUse, company: job.company, jobId: job.id });
    job.companyBriefId = doc.id;
    await job.save();
    this.log.log(`Prep brief ready: ${job.company} (${finalSources.length} sources)`);
    return doc;
  }
}

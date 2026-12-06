import { INestApplicationContext } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { dedupeKey } from '../common/normalize';
import { CompanyBrief, DailyRun, Job, JobSource, JobStatus, LlmCall, MODELS, StatusEvent, TailoredResume } from '../database/schemas';
import { FactBankService } from '../fact-bank/fact-bank.service';

/**
 * Synthetic data for local development and screenshots. Every company/job here is made up.
 * Refuses to run in production or on a database that already has jobs.
 */
const COMPANIES = [
  'Paylane', 'Ledgerly', 'Northwind Pay', 'Kestrel Fintech', 'Orbit Payments', 'Cobalt Ledger', 'Finch Remit', 'Tidal Banking',
  'Quill Payroll', 'Monsoon Labs', 'Granite Cloud', 'Helio Health', 'Vertex Lending', 'Saffron Pay', 'Arcadia Systems', 'Pinecrest Data',
];
const TITLES = [
  'Senior Backend Engineer', 'Backend Engineer II', 'SDE 2 - Backend', 'Senior Software Engineer, Payments', 'Software Engineer (Node.js)',
  'Senior Backend Engineer, Platform', 'Backend Developer - NestJS', 'Software Engineer II, Ledger', 'Senior Node.js Engineer', 'Platform Engineer',
];
const PLACES = [
  { location: 'Pune, India', remote: false },
  { location: 'Bengaluru, India', remote: false },
  { location: 'Remote - India', remote: true },
  { location: 'Pune / Remote', remote: true },
];
const SOURCES: JobSource[] = ['greenhouse', 'lever', 'ashby', 'greenhouse', 'ashby', 'rss', 'manual'];
const TECH = ['Node.js', 'NestJS', 'TypeScript', 'MongoDB', 'Redis', 'Kafka', 'PostgreSQL', 'Kubernetes', 'AWS', 'Docker', 'Go', 'gRPC', 'Microservices', 'System Design', 'Terraform', 'Java'];
const REASONS = ['NestJS microservices at scale', 'Payments domain overlap', 'Redis caching + rule engine', 'Event-driven messaging (Artemis)', 'Docker Swarm / AKS ops', 'PII encryption at 26.5M records', 'Pune / remote fit'];
const GAPS = ['Kafka (has ActiveMQ Artemis)', 'PostgreSQL (has MySQL)', 'AWS (has Azure)', 'Terraform', 'gRPC', 'Java'];
const FLAGS = ['On-site 5 days', 'Contract role', '6+ years preferred', 'On-call rotation'];

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export async function seedDemo(app: INestApplicationContext) {
  if (process.env.NODE_ENV === 'production') throw new Error('seed-demo refuses to run with NODE_ENV=production');
  const jobs = app.get<Model<Job>>(getModelToken(MODELS.Job));
  if ((await jobs.estimatedDocumentCount()) > 0) throw new Error('Database already has jobs; seed-demo only fills an empty database.');
  const resumes = app.get<Model<TailoredResume>>(getModelToken(MODELS.TailoredResume));
  const briefs = app.get<Model<CompanyBrief>>(getModelToken(MODELS.CompanyBrief));
  const calls = app.get<Model<LlmCall>>(getModelToken(MODELS.LlmCall));
  const runs = app.get<Model<DailyRun>>(getModelToken(MODELS.DailyRun));
  const fb = app.get(FactBankService).fb;
  const r = rng(42);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const DAY = 86400_000;
  const now = Date.now();
  const bulletIds = [...fb.bullets.keys()];

  let created = 0;
  for (let d = 34; d >= 0; d--) {
    const dayStart = now - d * DAY;
    const runAt = new Date(dayStart - (dayStart % DAY) + 1.5 * 3600_000); // ~07:00 IST
    const n = 4 + Math.floor(r() * 7);
    let runCreated = 0;
    for (let i = 0; i < n; i++) {
      const company = pick(COMPANIES);
      const title = pick(TITLES);
      const place = pick(PLACES);
      const source = pick(SOURCES);
      const collectedAt = new Date(runAt.getTime() + i * 1000);
      const rules = Math.round(35 + r() * 60);
      const fit = rules < 50 ? undefined : Math.max(30, Math.min(96, Math.round(rules + (r() - 0.4) * 30)));
      const salary = r() < 0.45 ? Math.round(18 + r() * 30) : undefined;
      const jdTech = TECH.filter(() => r() < 0.35);
      const history: StatusEvent[] = [{ status: 'NEW', at: collectedAt }];
      const t = (mins: number) => new Date(collectedAt.getTime() + mins * 60_000);
      const push = (status: JobStatus, at: Date, note?: string) => history.push({ status, at, note });
      let status: JobStatus = 'NEW';
      let appliedAt: Date | undefined;
      let respondedAt: Date | undefined;
      let followUpAt: Date | undefined;
      let hasResume = false;

      if (fit === undefined) {
        status = 'SKIPPED';
        push(status, t(1), `rules ${rules}`);
      } else if (fit < 60) {
        status = 'SKIPPED';
        push(status, t(2), `fit ${fit}`);
      } else if (fit < 75) {
        status = 'MAYBE';
        push(status, t(2), `fit ${fit}`);
      } else {
        push('SCORED', t(2), `fit ${fit}`);
        push('TAILORED', t(4), `${Math.floor(r() * 4)} reworded, ${Math.floor(r() * 2)} rejected`);
        push('READY', t(5));
        status = 'READY';
        hasResume = true;
        const ageDays = d;
        const decide = r();
        if (ageDays > 0 && decide < 0.18) {
          status = 'SKIPPED';
          push(status, t(60 * 3), 'skipped in the app');
        } else if (ageDays > 0 && decide < 0.85) {
          push('APPROVED', t(60 * 2));
          appliedAt = t(60 * 2 + 20);
          followUpAt = new Date(appliedAt.getTime() + 7 * DAY);
          push('APPLIED', appliedAt, 'marked applied in the app');
          status = 'APPLIED';
          const outcome = r();
          const waitDays = 2 + Math.floor(r() * 12);
          const replyAt = new Date(appliedAt.getTime() + waitDays * DAY);
          if (replyAt.getTime() < now) {
            if (outcome < 0.22) {
              status = 'REJECTED';
              respondedAt = replyAt;
              push(status, replyAt, 'generic rejection email');
            } else if (outcome < 0.38) {
              status = 'INTERVIEW';
              respondedAt = replyAt;
              push('RESPONDED', replyAt, 'recruiter asked for notice period');
              push('INTERVIEW', new Date(replyAt.getTime() + DAY), 'first round scheduled');
              if (r() < 0.2 && replyAt.getTime() + 10 * DAY < now) {
                status = 'OFFER';
                push('OFFER', new Date(replyAt.getTime() + 10 * DAY), 'offer received');
              }
            } else if (outcome < 0.46) {
              status = 'RESPONDED';
              respondedAt = replyAt;
              push(status, replyAt, 'recruiter call booked');
            }
          }
        }
      }

      const job = await jobs.create({
        source,
        seenSources: [source],
        sourceUrl: `https://example.com/jobs/${company.toLowerCase().replace(/\W+/g, '-')}/${created}`,
        applyUrl: `https://example.com/jobs/${company.toLowerCase().replace(/\W+/g, '-')}/${created}/apply`,
        company,
        title,
        location: place.location,
        remote: place.remote,
        salaryMinLpa: salary ? salary - 6 : undefined,
        salaryMaxLpa: salary,
        salaryText: salary ? `₹${salary - 6}–${salary}L` : undefined,
        postedAt: new Date(collectedAt.getTime() - DAY),
        collectedAt,
        rawJD: `DEMO DATA — synthetic job description.\n\n${company} is hiring a ${title}.\n\nYou will build and run backend services.\n\nRequirements:\n- ${2 + Math.floor(r() * 4)}+ years of backend experience\n${jdTech.map((x) => `- ${x}`).join('\n')}\n- Strong system design and ownership\n\nNice to have: payments or fintech experience.`,
        parsed: fit ? { seniority: 'senior', mustHave: jdTech.slice(0, 5), niceToHave: ['Payments'], yearsRequired: 3, domain: 'fintech' } : undefined,
        dedupeKey: dedupeKey(company, `${title} ${created}`, place.location),
        rulesScore: rules,
        rulesBreakdown: { tech: Math.round(rules * 0.4), seniority: 16, location: place.remote ? 18 : 20, salary: salary ? 20 : 10 },
        fitScore: fit,
        fitReasons: fit ? [pick(REASONS), pick(REASONS)].filter((v, k, a) => a.indexOf(v) === k) : [],
        mustHaveGaps: fit ? GAPS.filter(() => r() < 0.25).slice(0, 2) : [],
        redFlags: fit && r() < 0.2 ? [pick(FLAGS)] : [],
        status,
        statusHistory: history,
        appliedAt,
        respondedAt,
        followUpAt,
        resumeVariant: hasResume ? 'tailor-v1' : undefined,
        approvedAt: appliedAt,
      });
      created++;
      runCreated++;

      if (hasResume) {
        const sel = bulletIds.filter(() => r() < 0.6).slice(0, 10);
        const issues = r() < 0.4 ? [{ id: pick(sel), issues: [pick(['skill "Kafka" is not in the source bullet', 'new number "40k"', 'new leadership claim "led"', 'new proper noun "Stripe"'])] }] : [];
        const doc = await resumes.create({
          jobId: job.id,
          promptVersion: 'tailor-v1',
          selectedBulletIds: sel,
          rewrittenBullets: sel.map((id) => ({ id, text: fb.bullet(id)!.bullet.text })),
          finalBullets: sel.map((id) => ({ id, text: fb.bullet(id)!.bullet.text, rewritten: r() < 0.3 })),
          skillsOrder: fb.data.skills.map((c) => ({ category: c.category, items: c.items.map((i) => i.name) })),
          pages: 1,
          diffCheck: { passed: true, issues },
        });
        job.tailoredResumeId = doc.id;
        if ((fit ?? 0) >= 85 || ['INTERVIEW', 'RESPONDED', 'OFFER'].includes(status)) {
          const brief = await briefs.create({
            company,
            jobId: job.id,
            overview: `DEMO: ${company} builds payment infrastructure for Indian SMBs.`,
            product: 'Payment links, payouts and a reconciliation API.',
            businessModel: 'Per-transaction fees plus a SaaS tier for reconciliation.',
            techStack: ['Node.js', 'TypeScript', 'PostgreSQL', 'Kafka', 'Kubernetes'],
            interviewProcess: 'Recruiter screen → DSA round → system design (payments ledger) → hiring manager.',
            likelyQuestions: ['Design an idempotent payments API', 'How would you guarantee exactly-once processing with a message broker?', 'Tell me about a production incident you owned'],
            myStoriesToUse: sel.slice(0, 3).map((id) => ({ bulletId: id, why: 'Concrete numbers and ownership' })),
            questionsToAsk: ['How is on-call shared?', 'What does the first 90 days look like?', 'How are reconciliation failures handled today?'],
            checkBeforeCall: ['Salary band', 'Notice-period buy-out', 'Hybrid policy'],
            sources: [],
          });
          job.companyBriefId = brief.id;
        }
        await job.save();
      }
    }

    // LLM spend and a run record for the day
    const scoredToday = Math.floor(n * 0.7);
    for (let c = 0; c < scoredToday + 3; c++) {
      const purpose = c < scoredToday ? 'score' : pick(['tailor', 'tailor', 'prep-brief']);
      const input = purpose === 'score' ? 4200 : 6800;
      const output = purpose === 'score' ? 380 : 1400;
      const model = purpose === 'score' ? 'claude-haiku-5-5' : 'claude-sonnet-5-5';
      const [pi, po] = purpose === 'score' ? [1, 5] : [3, 15];
      await calls.create({
        purpose, model, promptHash: `demo${c}`, inputTokens: input, outputTokens: output, costUsd: (input * pi + output * po) / 1e6, ok: r() > 0.03,
        day: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(runAt), createdAt: runAt,
      } as unknown as LlmCall);
    }
    const failing = d % 9 === 3;
    await runs.create({
      trigger: d === 0 ? 'manual' : 'schedule',
      status: failing ? 'partial' : 'success',
      startedAt: runAt,
      finishedAt: new Date(runAt.getTime() + (90 + Math.floor(r() * 200)) * 1000),
      durationMs: (90 + Math.floor(r() * 200)) * 1000,
      collect: {
        fetched: n * 9,
        kept: n,
        created: runCreated,
        duplicates: Math.floor(r() * 4),
        filtered: { 'title not backend': n * 5, 'location "…"': n * 2, '8+ years required': 1 },
        targets: COMPANIES.slice(0, 8).map((c, k) => ({ company: c, ats: pick(['greenhouse', 'lever', 'ashby']), fetched: 5 + k, kept: k % 3, created: k % 2, error: failing && k === 2 ? 'HTTP 404 for board token' : undefined })),
      },
      score: { considered: n, skippedByRules: n - scoredToday, llmScored: scoredToday, toTailor: Math.floor(n * 0.3) },
      tailor: { tailored: Math.floor(n * 0.3), failed: 0, capLeft: 12 },
      prep: 1,
      llmCostUsd: 0.05 + r() * 0.2,
      issues: failing ? [`collector ${COMPANIES[2]}: HTTP 404 for board token`] : [],
    });
  }
  return { jobs: created, note: 'Demo data inserted. Delete the database (or the collections) before real use.' };
}

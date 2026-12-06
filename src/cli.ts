import 'dotenv/config';
import 'reflect-metadata';
import { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { AppModule } from './app.module';
import { CollectorsService } from './collectors/collectors.service';
import { JOB_STATUSES, JobStatus } from './database/schemas';
import { FactBankService, loadFactBankFile } from './fact-bank/fact-bank.service';
import { JobsService } from './jobs/jobs.service';
import { LlmService } from './llm/llm.service';
import { PipelineService } from './pipeline/pipeline.service';
import { PrepService } from './prep/prep.service';
import { ScoringService } from './scoring/scoring.service';
import { TailoringService } from './tailoring/tailoring.service';
import { seedDemo } from './demo/seed';
import { StatsService } from './tracker/stats.service';

const HELP = `job-pilot CLI   (npm run cli -- <command>)

  validate                 Validate the fact bank (no DB needed)
  verify-targets           Hit every ATS target and count postings
  collect                  Run collectors (ATS APIs + Gmail alerts)
  score                    Score NEW jobs (rules, then LLM)
  tailor [jobId]           Tailor one job, or the top SCORED jobs up to the daily cap
  master-pdf               Render the untailored resume to check the template
  prep <jobId>             Generate a company prep brief
  run                      Full daily pipeline (recorded in run history)
  seed-demo                Fill an EMPTY local database with realistic demo data (refuses in production)
  list [STATUS] [limit]    List jobs
  show <jobId>             Show one job in full
  stats                    7-day stats and response rates
  golden                   Score the golden JD set and compare with expectations
  llm-spend                LLM spend today`;

type Cmd = (app: INestApplicationContext, args: string[]) => Promise<unknown>;

const print = (x: unknown) => console.log(typeof x === 'string' ? x : JSON.stringify(x, null, 2));

const commands: Record<string, Cmd> = {
  'verify-targets': async (app) => console.table(await app.get(CollectorsService).verifyTargets()),
  collect: async (app) => print(await app.get(CollectorsService).collectAll()),
  score: async (app) => print(await app.get(ScoringService).scoreNew()),
  tailor: async (app, [id]) => {
    const t = app.get(TailoringService);
    if (!id) return print(await t.tailorTop());
    const job = await app.get(JobsService).findById(id);
    if (!job) throw new Error('job not found');
    const r = await t.tailor(job);
    print({ pdf: r.pdfPath, pages: r.pages, finalBullets: r.finalBullets, rejected: r.diffCheck.issues });
  },
  'master-pdf': async (app) => print(await app.get(TailoringService).renderMaster()),
  prep: async (app, [id]) => {
    const job = await app.get(JobsService).findById(id);
    if (!job) throw new Error('job not found');
    print((await app.get(PrepService).forJob(job, true)).toObject());
  },
  run: async (app) => print((await app.get(PipelineService).runDaily('cli')).toObject()),
  'seed-demo': async (app) => print(await seedDemo(app)),
  list: async (app, [status, limit]) => {
    const s = status?.toUpperCase();
    if (s && !JOB_STATUSES.includes(s as JobStatus)) throw new Error(`status must be one of ${JOB_STATUSES.join(', ')}`);
    const rows = await app.get(JobsService).find(s ? { status: s } : {}, { collectedAt: -1 }, Number(limit ?? 50));
    console.table(rows.map((j) => ({ id: j.id, status: j.status, fit: j.fitScore ?? j.rulesScore, company: j.company, title: j.title.slice(0, 40), location: j.location.slice(0, 24), source: j.source })));
  },
  show: async (app, [id]) => print((await app.get(JobsService).findById(id))?.toObject() ?? 'not found'),
  stats: async (app) => {
    const s = app.get(StatsService);
    print({ week: await s.window(7), rates: await s.rates(60) });
  },
  'llm-spend': async (app) => print({ usdToday: await app.get(LlmService).spentToday() }),
  golden: async (app) => {
    const dir = join(process.cwd(), 'test', 'golden');
    const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
    const scoring = app.get(ScoringService);
    const rows = [];
    for (const f of files) {
      const g = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      const rules = scoring.rules({ ...g, remote: !!g.remote });
      const llm = await scoring.llmScore(g);
      const ok = llm.fitScore >= g.expected.minFit && llm.fitScore <= g.expected.maxFit;
      rows.push({ file: f, rules: rules.score, fit: llm.fitScore, expected: `${g.expected.minFit}-${g.expected.maxFit}`, ok });
    }
    console.table(rows);
    const failed = rows.filter((r) => !r.ok).length;
    if (failed) throw new Error(`${failed} golden case(s) out of range`);
  },
};

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmd || cmd === 'help' || cmd === '--help') return console.log(HELP);

  if (cmd === 'validate') {
    const path = process.env.FACT_BANK_PATH ?? 'data/fact-bank.json';
    const fb = loadFactBankFile(path);
    return console.log(`OK: ${path} — ${fb.bullets.size} bullets, ${fb.mySkills.size} skills, ${fb.data.roles.length} roles`);
  }

  const fn = commands[cmd];
  if (!fn) {
    console.log(HELP);
    process.exit(1);
  }
  const app = await NestFactory.createApplicationContext(AppModule.register({ worker: false }), { logger: ['log', 'warn', 'error'] });
  app.get(FactBankService); // forces fact-bank validation before anything else
  try {
    await fn(app, args);
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

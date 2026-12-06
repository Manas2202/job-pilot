import { HydratedDocument, Schema } from 'mongoose';

export const JOB_SOURCES = ['greenhouse', 'lever', 'ashby', 'rss', 'manual'] as const;
export type JobSource = (typeof JOB_SOURCES)[number];

export const JOB_STATUSES = [
  'NEW',
  'SCORED', // passed the LLM threshold, waiting to be tailored
  'MAYBE', // 60–74: shown in the digest, not tailored
  'SKIPPED',
  'TAILORED',
  'READY', // tailored PDF ready, waiting for Approve/Skip
  'APPROVED', // you clicked Approve; apply pack shown
  'APPLIED', // you confirmed you submitted it
  'RESPONDED',
  'INTERVIEW',
  'REJECTED',
  'OFFER',
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export interface ParsedJD {
  seniority?: string;
  mustHave: string[];
  niceToHave: string[];
  yearsRequired?: number | null;
  domain?: string | null;
}

export interface StatusEvent {
  status: JobStatus;
  at: Date;
  note?: string;
}

export interface Job {
  source: JobSource;
  seenSources: string[];
  sourceUrl: string;
  applyUrl: string;
  company: string;
  title: string;
  location: string;
  remote: boolean;
  salaryMinLpa?: number;
  salaryMaxLpa?: number;
  salaryText?: string;
  postedAt?: Date;
  collectedAt: Date;
  rawJD: string;
  parsed?: ParsedJD;
  dedupeKey: string;
  rulesScore?: number;
  rulesBreakdown?: Record<string, number>;
  fitScore?: number;
  fitReasons: string[];
  redFlags: string[];
  mustHaveGaps: string[];
  status: JobStatus;
  statusHistory: StatusEvent[];
  tailoredResumeId?: string;
  resumeVariant?: string;
  companyBriefId?: string;
  approvedAt?: Date;
  appliedAt?: Date;
  followUpAt?: Date;
  respondedAt?: Date;
  usedTokens: string[];
  notes?: string;
}
export type JobDoc = HydratedDocument<Job>;

export const JobSchema = new Schema(
  {
    source: { type: String, enum: JOB_SOURCES, required: true },
    seenSources: { type: [String], default: [] },
    sourceUrl: { type: String, required: true },
    applyUrl: { type: String, required: true },
    company: { type: String, required: true },
    title: { type: String, required: true },
    location: { type: String, default: '' },
    remote: { type: Boolean, default: false },
    salaryMinLpa: Number,
    salaryMaxLpa: Number,
    salaryText: String,
    postedAt: Date,
    collectedAt: { type: Date, default: () => new Date() },
    rawJD: { type: String, default: '' },
    parsed: { type: Schema.Types.Mixed },
    dedupeKey: { type: String, required: true, unique: true },
    rulesScore: Number,
    rulesBreakdown: { type: Schema.Types.Mixed },
    fitScore: Number,
    fitReasons: { type: [String], default: [] },
    redFlags: { type: [String], default: [] },
    mustHaveGaps: { type: [String], default: [] },
    status: { type: String, enum: JOB_STATUSES, default: 'NEW', index: true },
    statusHistory: {
      type: [{ status: String, at: Date, note: String, _id: false }],
      default: [],
    },
    tailoredResumeId: String,
    resumeVariant: String,
    companyBriefId: String,
    approvedAt: Date,
    appliedAt: Date,
    followUpAt: Date,
    respondedAt: Date,
    usedTokens: { type: [String], default: [] },
    notes: String,
  },
  { timestamps: true },
);
JobSchema.index({ status: 1, fitScore: -1 });
JobSchema.index({ company: 1 });
JobSchema.index({ collectedAt: -1 });
JobSchema.index({ appliedAt: -1 });

export interface TailoredResume {
  jobId: string;
  promptVersion: string;
  selectedBulletIds: string[];
  rewrittenBullets: { id: string; text: string }[]; // what the LLM proposed
  finalBullets: { id: string; text: string; rewritten: boolean }[]; // what went into the PDF
  skillsOrder: { category: string; items: string[] }[];
  pdfPath?: string;
  pages?: number;
  diffCheck: { passed: boolean; issues: { id: string; issues: string[] }[] };
}
export type TailoredResumeDoc = HydratedDocument<TailoredResume>;
export const TailoredResumeSchema = new Schema(
  {
    jobId: { type: String, required: true, index: true },
    promptVersion: String,
    selectedBulletIds: [String],
    rewrittenBullets: [{ id: String, text: String, _id: false }],
    finalBullets: [{ id: String, text: String, rewritten: Boolean, _id: false }],
    skillsOrder: [{ category: String, items: [String], _id: false }],
    pdfPath: String,
    pages: Number,
    diffCheck: { passed: Boolean, issues: [{ id: String, issues: [String], _id: false }] },
  },
  { timestamps: true },
);

export interface CompanyBrief {
  company: string;
  jobId: string;
  overview: string;
  product: string;
  businessModel: string;
  techStack: string[];
  interviewProcess: string;
  likelyQuestions: string[];
  myStoriesToUse: { bulletId: string; why: string }[];
  questionsToAsk: string[];
  checkBeforeCall: string[];
  sources: string[];
}
export type CompanyBriefDoc = HydratedDocument<CompanyBrief>;
export const CompanyBriefSchema = new Schema(
  {
    company: { type: String, required: true, index: true },
    jobId: { type: String, required: true, index: true },
    overview: String,
    product: String,
    businessModel: String,
    techStack: [String],
    interviewProcess: String,
    likelyQuestions: [String],
    myStoriesToUse: [{ bulletId: String, why: String, _id: false }],
    questionsToAsk: [String],
    checkBeforeCall: [String],
    sources: [String],
  },
  { timestamps: true },
);

export interface LlmCall {
  purpose: string;
  model: string;
  promptHash: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  ok: boolean;
  error?: string;
  day: string; // YYYY-MM-DD in TZ_NAME, for the daily cap
}
export const LlmCallSchema = new Schema(
  {
    purpose: String,
    model: String,
    promptHash: String,
    inputTokens: Number,
    outputTokens: Number,
    costUsd: Number,
    ok: Boolean,
    error: String,
    day: { type: String, index: true },
  },
  { timestamps: true },
);

export interface TargetRunResult {
  company: string;
  ats: string;
  fetched: number;
  kept: number;
  created: number;
  error?: string;
}

export interface DailyRun {
  trigger: 'schedule' | 'manual' | 'cli';
  status: 'running' | 'success' | 'partial' | 'failed';
  startedAt: Date;
  finishedAt?: Date;
  durationMs?: number;
  collect?: {
    fetched: number;
    kept: number;
    created: number;
    duplicates: number;
    filtered: Record<string, number>;
    targets: TargetRunResult[];
  };
  score?: Record<string, number | boolean>;
  tailor?: Record<string, number>;
  prep?: number;
  llmCostUsd?: number;
  /** Named `issues` because `errors` is reserved on Mongoose documents. */
  issues: string[];
}
export type DailyRunDoc = HydratedDocument<DailyRun>;
export const DailyRunSchema = new Schema(
  {
    trigger: { type: String, default: 'manual' },
    status: { type: String, default: 'running', index: true },
    startedAt: { type: Date, default: () => new Date(), index: true },
    finishedAt: Date,
    durationMs: Number,
    collect: { type: Schema.Types.Mixed },
    score: { type: Schema.Types.Mixed },
    tailor: { type: Schema.Types.Mixed },
    prep: Number,
    llmCostUsd: Number,
    issues: { type: [String], default: [] },
  },
  { timestamps: true },
);

export interface DeadLetter {
  queue: string;
  name: string;
  data: unknown;
  error: string;
  attempts: number;
}
export const DeadLetterSchema = new Schema(
  {
    queue: String,
    name: String,
    data: Schema.Types.Mixed,
    error: String,
    attempts: Number,
  },
  { timestamps: true },
);

export const MODELS = {
  Job: 'Job',
  TailoredResume: 'TailoredResume',
  CompanyBrief: 'CompanyBrief',
  LlmCall: 'LlmCall',
  DailyRun: 'DailyRun',
  DeadLetter: 'DeadLetter',
} as const;

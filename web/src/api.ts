export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    ...init,
    headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers ?? {}) },
  });
  if (res.status === 401 && !path.startsWith('/auth/')) {
    window.dispatchEvent(new Event('jp:unauthorized'));
  }
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      msg = Array.isArray(body.message) ? body.message.join('; ') : body.message ?? msg;
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, msg);
  }
  const ct = res.headers.get('content-type') ?? '';
  return (ct.includes('application/json') ? res.json() : (undefined as unknown)) as Promise<T>;
}

export const post = <T>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

export type JobStatus =
  | 'NEW'
  | 'SCORED'
  | 'MAYBE'
  | 'SKIPPED'
  | 'TAILORED'
  | 'READY'
  | 'APPROVED'
  | 'APPLIED'
  | 'RESPONDED'
  | 'INTERVIEW'
  | 'REJECTED'
  | 'OFFER';

export interface JobSummary {
  id: string;
  company: string;
  title: string;
  location: string;
  remote: boolean;
  source: string;
  status: JobStatus;
  fitScore?: number;
  rulesScore?: number;
  salaryText?: string;
  fitReasons: string[];
  mustHaveGaps: string[];
  redFlags: string[];
  collectedAt: string;
  postedAt?: string;
  appliedAt?: string;
  followUpAt?: string;
  respondedAt?: string;
  hasResume: boolean;
  hasBrief: boolean;
  updatedAt: string;
}

export interface JobDetail extends JobSummary {
  sourceUrl: string;
  applyUrl: string;
  rawJD: string;
  parsed: { seniority?: string; mustHave: string[]; niceToHave: string[]; yearsRequired?: number | null; domain?: string | null } | null;
  rulesBreakdown: Record<string, number>;
  tech: { matched: string[]; missing: string[] };
  statusHistory: { status: JobStatus; at: string; note?: string }[];
  notes: string;
  seenSources: string[];
  allowedNext: JobStatus[];
  resume: {
    id: string;
    pages?: number;
    promptVersion: string;
    createdAt: string;
    diffCheck: { passed: boolean; issues: { id: string; issues: string[] }[] };
    bullets: { id: string; text: string; rewritten: boolean; original: string | null; role: string | null; roleId: string | null }[];
    proposed: { id: string; text: string }[];
    skillsOrder: { category: string; items: string[] }[];
  } | null;
  brief: {
    id: string;
    overview: string;
    product: string;
    businessModel: string;
    techStack: string[];
    interviewProcess: string;
    likelyQuestions: string[];
    myStoriesToUse: { bulletId: string; why: string; text: string }[];
    questionsToAsk: string[];
    checkBeforeCall: string[];
    sources: string[];
    createdAt: string;
  } | null;
}

export interface Answers {
  noticePeriod: string;
  currentCtc: string;
  expectedCtc: string;
  currentLocation: string;
  willingToRelocate?: string;
  workAuthorization?: string;
  links: Record<string, string>;
  other: Record<string, string>;
}

export interface JobList {
  items: JobSummary[];
  total: number;
  page: number;
  pageSize: number;
  byStatus: Record<string, number>;
}

export interface Run {
  id: string;
  trigger: string;
  status: 'running' | 'success' | 'partial' | 'failed';
  startedAt: string;
  finishedAt?: string;
  durationMs?: number;
  collect?: {
    fetched: number;
    kept: number;
    created: number;
    duplicates: number;
    filtered: Record<string, number>;
    targets: { company: string; ats: string; fetched: number; kept: number; created: number; error?: string }[];
  };
  score?: Record<string, number | boolean>;
  tailor?: Record<string, number>;
  prep?: number;
  llmCostUsd?: number;
  issues: string[];
}

export interface RateRow {
  key: string;
  applied: number;
  responded: number;
  rate: number;
}

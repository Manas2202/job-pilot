import { TermIndex } from '../common/terms';
import { extractYearsRequired } from '../jobs/filters';

export interface RulesInput {
  title: string;
  location: string;
  remote: boolean;
  rawJD: string;
  salaryMinLpa?: number;
  salaryMaxLpa?: number;
}

export interface RulesContext {
  allTerms: TermIndex; // my skills + common tech
  mySkills: Set<string>;
  targetSalaryLpa: number;
}

export interface RulesResult {
  score: number; // 0–100
  breakdown: { tech: number; seniority: number; location: number; salary: number };
  jdTech: string[];
  matched: string[];
  missing: string[];
  yearsRequired?: number;
}

/** Layer 1: cheap and deterministic. Decides whether a job is worth an LLM call. */
export function scoreRules(job: RulesInput, ctx: RulesContext): RulesResult {
  const text = `${job.title}\n${job.rawJD}`;
  const jdTech = [...ctx.allTerms.find(text)];
  const matched = jdTech.filter((t) => ctx.mySkills.has(t));
  const missing = jdTech.filter((t) => !ctx.mySkills.has(t));

  // Tech overlap (40). A JD that names no tech at all (alert snippets) gets a neutral 16.
  const tech = jdTech.length === 0 ? 16 : Math.round(40 * Math.min(1, matched.length / Math.max(3, jdTech.length)));

  // Seniority (20). Sweet spot is 2–6 years.
  const years = extractYearsRequired(job.rawJD);
  let seniority = years === undefined ? 12 : years >= 2 && years <= 6 ? 20 : years === 7 ? 8 : years < 2 ? 10 : 0;
  if (/\b(staff|principal|architect|distinguished)\b/i.test(job.title)) seniority = Math.max(0, seniority - 10);
  if (/\b(junior|associate|graduate|entry)\b/i.test(job.title)) seniority = Math.max(0, seniority - 8);

  // Location (20). Pune or remote preferred.
  const loc = job.location.toLowerCase();
  const location = loc.includes('pune') ? 20 : job.remote ? 18 : /bengaluru|bangalore/.test(loc) ? 12 : 0;

  // Salary (20). Unknown is neutral.
  const top = job.salaryMaxLpa ?? job.salaryMinLpa;
  const salary =
    top === undefined ? 10 : top >= ctx.targetSalaryLpa ? 20 : top >= ctx.targetSalaryLpa * 0.8 ? 8 : 0;

  const breakdown = { tech, seniority, location, salary };
  return {
    score: tech + seniority + location + salary,
    breakdown,
    jdTech,
    matched,
    missing,
    yearsRequired: years,
  };
}

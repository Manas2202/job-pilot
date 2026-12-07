import { z } from 'zod';
import { truncate } from '../common/text';

export const SCORE_PROMPT_VERSION = 'score-v3';

// Lenient on list length: extra items are trimmed instead of failing validation (a failure costs a retry).
const list = (n: number) => z.array(z.string()).transform((a) => a.slice(0, n));

export const LlmScoreSchema = z.object({
  fitScore: z.number().min(0).max(100).transform(Math.round),
  fitReasons: list(3),
  redFlags: list(4),
  mustHaveGaps: list(5),
  parsed: z.object({
    seniority: z.enum(['junior', 'mid', 'senior', 'staff+', 'unknown']).catch('unknown'),
    mustHave: list(10),
    niceToHave: list(6),
    yearsRequired: z.number().nullable().catch(null),
    domain: z.string().nullable().catch(null),
  }),
});
export type LlmScore = z.infer<typeof LlmScoreSchema>;

export const SCORE_SYSTEM = `You are a strict technical recruiter scoring how well ONE candidate fits ONE job.
Candidate targets: senior/SDE-2 backend roles at product, fintech and payments companies; Pune or remote (India); 25+ LPA.
The candidate will NOT leave India under any circumstances. Remote work for a foreign company is fine; relocating, living abroad,
needing a foreign work permit or visa, or a remote role limited to residents of another country is not. Any of those: fitScore at most 30
and redFlags includes "requires moving abroad".

Scoring guide (fitScore 0-100):
- 85+: must-haves covered by real experience, seniority matches, location works.
- 75-84: strong, with one learnable gap.
- 60-74: plausible stretch.
- <60: wrong stack, wrong level, or wrong location.

Rules:
- Judge only from the candidate profile given. Never assume skills that aren't there.
- fitReasons: up to 3 short phrases naming matching evidence (e.g. "NestJS microservices at scale").
- mustHaveGaps: must-haves the profile does not show. If there is real adjacent experience, say so in brackets, e.g. "Kafka (has ActiveMQ Artemis)". Only cite adjacent experience that is in the profile.
- redFlags: things like "8+ years required", "on-site outside Pune", "frontend-heavy", "contract role".
- parsed: extract seniority, up to 10 must-have and 6 nice-to-have skills (1-3 words each), minimum years (null if not stated), domain (e.g. "payments").
- Be terse: every string is at most 8 words. No explanations outside the JSON.

JSON shape: {"fitScore":0,"fitReasons":[],"redFlags":[],"mustHaveGaps":[],"parsed":{"seniority":"senior","mustHave":[],"niceToHave":[],"yearsRequired":null,"domain":null}}`;

export function scoreUserPrompt(
  profile: string,
  job: { title: string; company: string; location: string; salaryText?: string; rawJD: string },
): string {
  return `CANDIDATE PROFILE
${profile}

JOB
Title: ${job.title}
Company: ${job.company}
Location: ${job.location}
Salary: ${job.salaryText ?? 'not stated'}

DESCRIPTION
${truncate(job.rawJD, 8000)}`;
}

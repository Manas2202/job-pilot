import { z } from 'zod';
import { truncate } from '../common/text';

export const SCORE_PROMPT_VERSION = 'score-v1';

export const LlmScoreSchema = z.object({
  fitScore: z.number().int().min(0).max(100),
  fitReasons: z.array(z.string()).max(5),
  redFlags: z.array(z.string()).max(5),
  mustHaveGaps: z.array(z.string()).max(6),
  parsed: z.object({
    seniority: z.enum(['junior', 'mid', 'senior', 'staff+', 'unknown']),
    mustHave: z.array(z.string()).max(15),
    niceToHave: z.array(z.string()).max(15),
    yearsRequired: z.number().nullable(),
    domain: z.string().nullable(),
  }),
});
export type LlmScore = z.infer<typeof LlmScoreSchema>;

export const SCORE_SYSTEM = `You are a strict technical recruiter scoring how well ONE candidate fits ONE job.
Candidate targets: senior/SDE-2 backend roles at product, fintech and payments companies; Pune or remote (India); 25+ LPA.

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
- parsed: extract seniority, must-have and nice-to-have skills, minimum years (null if not stated), domain (e.g. "payments").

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
${truncate(job.rawJD, 12000)}`;
}

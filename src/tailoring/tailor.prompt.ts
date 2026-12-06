import { z } from 'zod';

export const TAILOR_PROMPT_VERSION = 'tailor-v1';

export const TailorOutputSchema = z.object({
  roles: z.array(
    z.object({
      roleId: z.string(),
      bullets: z.array(z.object({ id: z.string(), text: z.string() })).max(8),
    }),
  ),
});
export type TailorOutput = z.infer<typeof TailorOutputSchema>;

export const TAILOR_SYSTEM = `You tailor a one-page backend resume to a job description.
You do NOT write new content. You only SELECT bullets from the fact bank by id, ORDER them, and lightly REWORD them.

Hard rules (a code check rejects any bullet that breaks them):
1. Use only bullet ids that appear in the fact bank.
2. Keep every number exactly as written (150K+, 26.5M, ~60%, 99.9%). Add no new numbers.
3. Mention only technologies already named in that same bullet. Never add a skill from the job description that the bullet does not already mention.
4. Do not add employers, product names, titles, places or team sizes.
5. Do not upgrade the claim: no new "led", "managed", "owned", "mentored", "architected".
6. Keep each bullet about the same length as the original. Start with a past-tense verb.
7. Rewording is for matching the job's vocabulary (e.g. "asynchronous messaging" -> "event-driven messaging") and putting the most relevant part first.

Selection:
- For each role, pick the bullets most relevant to the job's must-haves, best first.
- Bullets marked (pool) are true but not on the default resume; use them only if they fit this job better.
- Respect the per-role limits given.

JSON shape: {"roles":[{"roleId":"sde2","bullets":[{"id":"...","text":"..."}]}]}`;

export function tailorUserPrompt(args: {
  jobTitle: string;
  company: string;
  mustHave: string[];
  niceToHave: string[];
  fitReasons: string[];
  limits: Record<string, number>;
  factBank: string;
}): string {
  return `JOB: ${args.jobTitle} at ${args.company}
Must-have: ${args.mustHave.join(', ') || 'n/a'}
Nice-to-have: ${args.niceToHave.join(', ') || 'n/a'}
Why it fits: ${args.fitReasons.join('; ') || 'n/a'}

PER-ROLE LIMITS: ${Object.entries(args.limits)
    .map(([r, n]) => `${r}: max ${n}`)
    .join(', ')}

FACT BANK
${args.factBank}`;
}

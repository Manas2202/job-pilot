import { existsSync, readFileSync } from 'fs';
import { z } from 'zod';

/** Your standard answers for application forms. Shown on the apply page so you can copy-paste. */
export const AnswersSchema = z.object({
  noticePeriod: z.string(),
  currentCtc: z.string(),
  expectedCtc: z.string(),
  currentLocation: z.string(),
  willingToRelocate: z.string().optional(),
  workAuthorization: z.string().optional(),
  links: z.record(z.string(), z.string()).default({}),
  other: z.record(z.string(), z.string()).default({}),
});
export type Answers = z.infer<typeof AnswersSchema>;

export function loadAnswers(path: string): Answers | undefined {
  if (!existsSync(path)) return undefined;
  return AnswersSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
}

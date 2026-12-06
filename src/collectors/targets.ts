import { readFileSync, existsSync } from 'fs';
import { z } from 'zod';

export const TargetSchema = z.discriminatedUnion('ats', [
  z.object({ company: z.string(), ats: z.literal('greenhouse'), token: z.string() }),
  z.object({ company: z.string(), ats: z.literal('lever'), token: z.string() }),
  z.object({ company: z.string(), ats: z.literal('ashby'), token: z.string() }),
  z.object({ company: z.string(), ats: z.literal('rss'), url: z.string() }),
]);
export type Target = z.infer<typeof TargetSchema>;

export const TargetsFileSchema = z.object({ targets: z.array(TargetSchema) });

export function loadTargets(path: string): Target[] {
  if (!existsSync(path)) return [];
  return TargetsFileSchema.parse(JSON.parse(readFileSync(path, 'utf8'))).targets;
}

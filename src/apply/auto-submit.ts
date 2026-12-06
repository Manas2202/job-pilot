import { JobDoc } from '../database/schemas';

/**
 * Hook for automatic submission, kept behind AUTO_SUBMIT_ENABLED (default false).
 *
 * No submitter ships with this repo. Greenhouse, Lever and Ashby only accept applications through
 * their APIs with the employer's own API key, so there is no ATS where a candidate can submit
 * programmatically within the rules. If you ever find one that allows it, implement this
 * interface, add it to SUBMITTERS, and it still only runs after your Approve click.
 */
export interface AutoSubmitter {
  readonly name: string;
  supports(job: JobDoc): boolean;
  submit(job: JobDoc, resumePdfPath: string): Promise<{ ok: boolean; reference?: string; error?: string }>;
}

export const SUBMITTERS: AutoSubmitter[] = [];

export function findSubmitter(job: JobDoc, enabled: boolean): AutoSubmitter | undefined {
  if (!enabled) return undefined;
  return SUBMITTERS.find((s) => s.supports(job));
}

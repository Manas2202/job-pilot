import { NormalizedJob } from './normalizer';

/** Collection-time filters (section 7, stage 1). Cheap, no LLM. */
export const FILTERS = {
  cities: ['pune', 'bengaluru', 'bangalore'],
  titleInclude: /\b(backend|back-end|back end|software engineer|software developer|sde|node|nodejs|node\.js|platform engineer|server)\b/i,
  titleExclude: /\b(intern|internship|frontend|front-end|front end|ios|android|mobile|qa|test engineer|sdet|data scientist|designer|manager|director|vp|head of)\b/i,
  maxYearsRequired: 8, // exclude roles asking for 8+ years
  foreignRemote: /\b(us|usa|united states|canada|uk|united kingdom|europe|emea|latam|americas|germany|ireland|australia|singapore only)\b/i,
};

/** Smallest "N years" figure in the JD, e.g. "5+ years" or "3-6 years" -> 3. */
export function extractYearsRequired(jd: string): number | undefined {
  const re = /(\d{1,2})\s*\+?\s*(?:(?:-|–|to)\s*(\d{1,2})\s*)?\+?\s*(?:years|yrs)/gi;
  const found: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(jd))) {
    const n = Number(m[1]);
    if (n > 0 && n <= 20) found.push(n);
  }
  return found.length ? Math.min(...found) : undefined;
}

export function locationOk(job: Pick<NormalizedJob, 'location' | 'remote'>): boolean {
  const loc = job.location.toLowerCase();
  if (FILTERS.cities.some((c) => loc.includes(c))) return true;
  if (job.remote) {
    if (/india|apac|asia|anywhere|global|worldwide/.test(loc)) return true;
    return !FILTERS.foreignRemote.test(loc); // plain "Remote" is fine; "Remote - US" is not
  }
  return false;
}

export function passesFilters(job: NormalizedJob): { ok: boolean; reason?: string } {
  if (!FILTERS.titleInclude.test(job.title)) return { ok: false, reason: 'title not backend' };
  if (FILTERS.titleExclude.test(job.title)) return { ok: false, reason: 'title excluded' };
  if (!locationOk(job)) return { ok: false, reason: `location "${job.location}"` };
  const years = extractYearsRequired(job.rawJD);
  if (years !== undefined && years >= FILTERS.maxYearsRequired) return { ok: false, reason: `${years}+ years required` };
  return { ok: true };
}

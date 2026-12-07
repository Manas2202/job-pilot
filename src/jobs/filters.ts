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

const INDIA = /\b(india|indian|pune|bengaluru|bangalore|mumbai|hyderabad|chennai|delhi|gurgaon|gurugram|noida)\b/i;

/**
 * True when the JD says the person must move to, live in or be authorised to work in another country.
 * Remote roles are fine; anything that means leaving India is not.
 */
export function requiresLeavingIndia(jd: string): boolean {
  const text = jd.replace(/\s+/g, ' ');
  // "relocate to London", "relocation to Dublin" (relocating within India is fine)
  for (const m of text.matchAll(/\brelocat(?:e|ion|ing)\s+(?:to|in)\s+([A-Za-z ,.-]{2,40})/gi)) {
    if (!INDIA.test(m[1])) return true;
  }
  const abroad = '(?:the )?(?:us|u\\.s\\.|usa|united states|canada|uk|u\\.k\\.|united kingdom|europe|eu|ireland|germany|netherlands|singapore|australia|japan|uae|dubai)';
  const patterns = [
    `\\b(?:must|need to|required to|should) (?:be )?(?:based|located|living|reside|residing|live) in ${abroad}\\b`,
    `\\b(?:authori[sz]ed|eligible|legally able) to work in ${abroad}\\b`,
    `\\bwork (?:authori[sz]ation|permit) (?:for|in) ${abroad}\\b`,
    `\\b(?:on-?site|in-?office|in office)\\b[^.]{0,40}\\b(?:in|at) ${abroad}\\b`,
    `\\bvisa sponsorship\\b`,
  ];
  return patterns.some((p) => new RegExp(p, 'i').test(text));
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
  if (requiresLeavingIndia(job.rawJD)) return { ok: false, reason: 'requires moving abroad' };
  const years = extractYearsRequired(job.rawJD);
  if (years !== undefined && years >= FILTERS.maxYearsRequired) return { ok: false, reason: `${years}+ years required` };
  return { ok: true };
}

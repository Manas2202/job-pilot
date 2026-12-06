import { dedupeKey } from '../common/normalize';
import { formatLpaRange, toLpa } from '../common/money';
import { JobSource } from '../database/schemas';

/** What every collector returns. Kept loose on purpose; the normalizer makes it uniform. */
export interface RawJob {
  source: JobSource;
  company: string;
  title: string;
  location: string;
  remote?: boolean;
  url: string;
  applyUrl?: string;
  rawJD: string;
  postedAt?: Date;
  salary?: { min?: number; max?: number; currency?: string; interval?: string };
}

export interface NormalizedJob {
  source: JobSource;
  company: string;
  title: string;
  location: string;
  remote: boolean;
  sourceUrl: string;
  applyUrl: string;
  rawJD: string;
  postedAt?: Date;
  salaryMinLpa?: number;
  salaryMaxLpa?: number;
  salaryText?: string;
  dedupeKey: string;
}

export function normalizeJob(raw: RawJob): NormalizedJob {
  const company = raw.company.trim();
  const title = raw.title.replace(/\s+/g, ' ').trim();
  const location = (raw.location || '').replace(/\s+/g, ' ').trim();
  const remote = raw.remote ?? /\bremote\b|work from home|\bwfh\b/i.test(location);
  const minLpa = toLpa(raw.salary?.min, raw.salary?.currency, raw.salary?.interval);
  const maxLpa = toLpa(raw.salary?.max, raw.salary?.currency, raw.salary?.interval);
  return {
    source: raw.source,
    company,
    title,
    location: location || (remote ? 'Remote' : ''),
    remote,
    sourceUrl: raw.url,
    applyUrl: raw.applyUrl || raw.url,
    rawJD: raw.rawJD,
    postedAt: raw.postedAt && !Number.isNaN(raw.postedAt.getTime()) ? raw.postedAt : undefined,
    salaryMinLpa: minLpa,
    salaryMaxLpa: maxLpa,
    salaryText: formatLpaRange(minLpa, maxLpa) || undefined,
    dedupeKey: dedupeKey(company, title, remote ? 'remote' : location),
  };
}

import Parser from 'rss-parser';
import { fetchJson } from '../common/http';
import { decodeEntities, htmlToPlain } from '../common/text';
import { RawJob } from '../jobs/normalizer';
import { Target } from './targets';

/**
 * Public job-board APIs only. These endpoints exist so job boards can be embedded and
 * syndicated; no login, no scraping.
 */

interface GreenhouseJob {
  id: number;
  title: string;
  absolute_url: string;
  updated_at?: string;
  first_published?: string;
  location?: { name?: string };
  content?: string;
}

export async function collectGreenhouse(t: Extract<Target, { ats: 'greenhouse' }>): Promise<RawJob[]> {
  const data = await fetchJson<{ jobs: GreenhouseJob[] }>(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(t.token)}/jobs?content=true`,
    {},
    { timeoutMs: 120_000 },
  );
  return (data.jobs ?? []).map((j) => ({
    source: 'greenhouse',
    company: t.company,
    title: j.title,
    location: j.location?.name ?? '',
    url: j.absolute_url,
    applyUrl: j.absolute_url,
    rawJD: htmlToPlain(decodeEntities(j.content ?? '')),
    postedAt: new Date(j.first_published ?? j.updated_at ?? Date.now()),
  }));
}

interface LeverPosting {
  id: string;
  text: string;
  hostedUrl: string;
  applyUrl?: string;
  createdAt?: number;
  workplaceType?: string;
  categories?: { location?: string; allLocations?: string[]; team?: string; commitment?: string };
  descriptionPlain?: string;
  lists?: { text: string; content: string }[];
  additionalPlain?: string;
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string };
}

export async function collectLever(t: Extract<Target, { ats: 'lever' }>): Promise<RawJob[]> {
  const data = await fetchJson<LeverPosting[]>(`https://api.lever.co/v0/postings/${encodeURIComponent(t.token)}?mode=json`, {}, { timeoutMs: 120_000 });
  return (data ?? []).map((p) => {
    const lists = (p.lists ?? []).map((l) => `${l.text}\n${htmlToPlain(l.content)}`).join('\n\n');
    const location = p.categories?.allLocations?.join(' / ') || p.categories?.location || '';
    return {
      source: 'lever',
      company: t.company,
      title: p.text,
      location,
      remote: p.workplaceType === 'remote' || /remote/i.test(location),
      url: p.hostedUrl,
      applyUrl: p.applyUrl ?? p.hostedUrl,
      rawJD: [p.descriptionPlain, lists, p.additionalPlain].filter(Boolean).join('\n\n'),
      postedAt: p.createdAt ? new Date(p.createdAt) : undefined,
      salary: p.salaryRange
        ? {
            min: p.salaryRange.min,
            max: p.salaryRange.max,
            currency: p.salaryRange.currency,
            interval: (p.salaryRange.interval ?? 'per-year-salary').split('-')[1],
          }
        : undefined,
    };
  });
}

interface AshbyJob {
  title: string;
  location?: string;
  secondaryLocations?: { location?: string }[];
  isRemote?: boolean;
  workplaceType?: string;
  jobUrl: string;
  applyUrl?: string;
  publishedAt?: string;
  descriptionPlain?: string;
  descriptionHtml?: string;
  compensation?: {
    summaryComponents?: { compensationType?: string; minValue?: number; maxValue?: number; currencyCode?: string; interval?: string }[];
  };
}

export async function collectAshby(t: Extract<Target, { ats: 'ashby' }>): Promise<RawJob[]> {
  const data = await fetchJson<{ jobs: AshbyJob[] }>(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(t.token)}?includeCompensation=true`,
    {},
    { timeoutMs: 120_000 },
  );
  return (data.jobs ?? []).map((j) => {
    const salary = j.compensation?.summaryComponents?.find((c) => c.compensationType === 'Salary');
    const locations = [j.location, ...(j.secondaryLocations ?? []).map((s) => s.location)].filter(Boolean).join(' / ');
    return {
      source: 'ashby',
      company: t.company,
      title: j.title,
      location: locations,
      remote: j.isRemote ?? j.workplaceType === 'Remote',
      url: j.jobUrl,
      applyUrl: j.applyUrl ?? j.jobUrl,
      rawJD: j.descriptionPlain ?? htmlToPlain(j.descriptionHtml ?? ''),
      postedAt: j.publishedAt ? new Date(j.publishedAt) : undefined,
      salary: salary
        ? { min: salary.minValue, max: salary.maxValue, currency: salary.currencyCode, interval: (salary.interval ?? '1 YEAR').split(' ').pop() }
        : undefined,
    };
  });
}

const rss = new Parser({ timeout: 20_000 });

export async function collectRss(t: Extract<Target, { ats: 'rss' }>): Promise<RawJob[]> {
  const feed = await rss.parseURL(t.url);
  return (feed.items ?? []).map((item) => {
    // Common feed titles: "Backend Engineer at Acme (Pune)" or "Acme: Backend Engineer".
    const title = item.title ?? '';
    const at = title.match(/^(.*?)\s+at\s+(.*?)(?:\s*\((.*)\))?$/i);
    return {
      source: 'rss',
      company: at?.[2] ?? t.company,
      title: at?.[1] ?? title,
      location: at?.[3] ?? '',
      url: item.link ?? t.url,
      rawJD: htmlToPlain(item.content ?? item.contentSnippet ?? ''),
      postedAt: item.isoDate ? new Date(item.isoDate) : undefined,
    } satisfies RawJob;
  });
}

export function collectTarget(t: Target): Promise<RawJob[]> {
  switch (t.ats) {
    case 'greenhouse':
      return collectGreenhouse(t);
    case 'lever':
      return collectLever(t);
    case 'ashby':
      return collectAshby(t);
    case 'rss':
      return collectRss(t);
  }
}

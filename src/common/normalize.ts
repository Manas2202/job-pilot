import { createHash } from 'crypto';

export function sha1(s: string): string {
  return createHash('sha1').update(s).digest('hex');
}

export function normalizeCompany(company: string): string {
  return company
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\b(inc|ltd|llc|pvt|private|limited|corp|corporation|technologies|technology|labs)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\bsr\b\.?/g, 'senior')
    .replace(/\bjr\b\.?/g, 'junior')
    .replace(/\bsde\s*-?\s*iii\b/g, 'sde 3')
    .replace(/\bsde\s*-?\s*ii\b/g, 'sde 2')
    .replace(/\bsde\s*-?\s*i\b/g, 'sde 1')
    .replace(/\bengg?\b\.?/g, 'engineer')
    .replace(/\bdev\b/g, 'developer')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\bii\b/g, '2')
    .replace(/\biii\b/g, '3')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeLocation(location: string): string {
  const l = location.toLowerCase();
  if (/\bremote\b|work from home|\bwfh\b/.test(l)) return 'remote';
  const first = l.split(/[,/|;-]/)[0].trim();
  if (first === 'bangalore') return 'bengaluru';
  if (first === 'gurgaon') return 'gurugram';
  return first.replace(/[^a-z ]+/g, '').trim();
}

/** Same role at the same company and place = same job, whichever source it came from. */
export function dedupeKey(company: string, title: string, location: string): string {
  return sha1(`${normalizeCompany(company)}|${normalizeTitle(title)}|${normalizeLocation(location)}`);
}

import { dedupeKey, normalizeLocation, normalizeTitle } from '../src/common/normalize';
import { toLpa } from '../src/common/money';
import { extractYearsRequired, passesFilters } from '../src/jobs/filters';
import { normalizeJob } from '../src/jobs/normalizer';
import { scoreRules } from '../src/scoring/rules-scorer';
import { createSession, parseCookies, readSession } from '../src/auth/session';
import { fixture } from './helpers';

describe('dedupe', () => {
  it('treats spelling variants of the same job as one', () => {
    expect(normalizeTitle('Sr. Backend Engineer (Node.js)')).toBe('senior backend engineer node js');
    expect(normalizeTitle('SDE-II, Backend')).toBe('sde 2 backend');
    expect(dedupeKey('Acme Pvt Ltd', 'Sr. Backend Engineer', 'Bangalore, India')).toBe(
      dedupeKey('ACME', 'Senior Backend Engineer', 'Bengaluru'),
    );
    expect(dedupeKey('Acme', 'Backend Engineer', 'Pune')).not.toBe(dedupeKey('Acme', 'Backend Engineer', 'Bengaluru'));
    expect(normalizeLocation('Remote - India')).toBe('remote');
  });
});

describe('filters', () => {
  const base = { source: 'greenhouse' as const, company: 'Acme', url: 'https://x', rawJD: '3-6 years of Node.js' };
  it('extracts the minimum years', () => {
    expect(extractYearsRequired('We need 5+ years, ideally 7 years')).toBe(5);
    expect(extractYearsRequired('3 - 6 yrs experience')).toBe(3);
    expect(extractYearsRequired('no number here')).toBeUndefined();
  });
  it.each([
    [{ title: 'Senior Backend Engineer', location: 'Pune' }, true],
    [{ title: 'Backend Engineer', location: 'Remote - India' }, true],
    [{ title: 'Backend Engineer', location: 'Remote - US' }, false],
    [{ title: 'Backend Engineer', location: 'Mumbai' }, false],
    [{ title: 'Frontend Engineer', location: 'Pune' }, false],
    [{ title: 'Backend Intern', location: 'Pune' }, false],
    [{ title: 'Backend Engineer', location: 'Bengaluru', rawJD: '10+ years required' }, false],
    [{ title: 'Backend Engineer', location: 'Remote', rawJD: 'You must be based in the US.' }, false],
    [{ title: 'Backend Engineer', location: 'Remote', rawJD: 'Relocation to Dublin is provided.' }, false],
    [{ title: 'Backend Engineer', location: 'Remote', rawJD: 'Must be authorized to work in the United States.' }, false],
    [{ title: 'Backend Engineer', location: 'Pune', rawJD: 'Relocation to Pune supported.' }, true],
    [{ title: 'Backend Engineer', location: 'Remote', rawJD: 'Fully remote, work from anywhere.' }, true],
  ])('%o -> %s', (over, ok) => {
    expect(passesFilters(normalizeJob({ ...base, ...over })).ok).toBe(ok);
  });
});

describe('salary', () => {
  it('converts to LPA', () => {
    expect(toLpa(3_000_000, 'INR', 'year')).toBe(30);
    expect(toLpa(200_000, 'INR', 'month')).toBe(24);
    expect(toLpa(undefined)).toBeUndefined();
  });
});

describe('rules scorer', () => {
  const fb = fixture();
  const ctx = { allTerms: fb.allTerms, mySkills: fb.mySkills, targetSalaryLpa: 25 };
  it('scores a matching Pune role above a Java role elsewhere', () => {
    const good = scoreRules({ title: 'Senior Backend Engineer', location: 'Pune', remote: false, rawJD: '4+ years. NestJS, TypeScript, MongoDB, Redis.', salaryMaxLpa: 35 }, ctx);
    const bad = scoreRules({ title: 'Staff Engineer', location: 'Mumbai', remote: false, rawJD: '10 years Java, Spring, Kafka, AWS', salaryMaxLpa: 15 }, ctx);
    expect(good.score).toBeGreaterThanOrEqual(80);
    expect(bad.score).toBeLessThan(30);
    expect(bad.missing).toEqual(expect.arrayContaining(['Java', 'Kafka']));
  });
  it('does not match the word "go" as the Go language', () => {
    expect(fb.allTerms.find('Ready to go above and beyond').has('Go')).toBe(false);
  });
});

describe('login sessions', () => {
  const secret = 'x'.repeat(32);
  it('round-trips and rejects tampering and expiry', () => {
    const t = createSession(secret, 'manas');
    expect(readSession(secret, t)?.u).toBe('manas');
    expect(readSession('y'.repeat(32), t)).toBeNull();
    const [, sig] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ u: 'admin', exp: 9e9 })).toString('base64url');
    expect(readSession(secret, `${forged}.${sig}`)).toBeNull();
    expect(readSession(secret, t, Date.now() + 31 * 86400_000)).toBeNull();
    expect(readSession(secret, undefined)).toBeNull();
  });
  it('parses cookies', () => {
    expect(parseCookies('a=1; jp_session=abc.def; b=x%20y')).toEqual({ a: '1', jp_session: 'abc.def', b: 'x y' });
  });
});

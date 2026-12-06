/**
 * The no-fabrication guardrail. Pure functions, no Nest, no LLM: code decides, not the prompt.
 *
 * A rewritten bullet is accepted only if, compared with its source bullet in the fact bank, it adds:
 *   - no new number, and no changed magnitude (150K stays 150K, 26.5M stays 26.5M, 60% stays 60%)
 *   - no number written as a word ("seven", "double", "twice")
 *   - no skill or technology that the source bullet doesn't already name
 *   - no excluded skill
 *   - no new proper noun (employer, product, title, place)
 *   - no new leadership/ownership claim ("led", "managed", "mentored", …)
 * and stays roughly the same length. Anything else is rejected and the original text is used.
 */
import { FactBankIndex } from '../fact-bank/fact-bank.service';
import { FactBullet } from '../fact-bank/fact-bank.schema';

export interface NumberToken {
  core: string; // "150", "26.5"
  unit: string; // "k", "m", "%", "ms", "s", "" …
}

const NUM_RE = /(\d+(?:[.,]\d+)*)\s?(k|m|bn|b|%|ms|s|x)?(?![a-z0-9])/gi;

export function extractNumbers(text: string): NumberToken[] {
  const out: NumberToken[] = [];
  let m: RegExpExecArray | null;
  NUM_RE.lastIndex = 0;
  while ((m = NUM_RE.exec(text))) {
    out.push({ core: m[1].replace(/,/g, ''), unit: (m[2] ?? '').toLowerCase() });
  }
  return out;
}

const NUMBER_WORDS =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens?|hundreds?|thousands?|millions?|billions?|twice|double[ds]?|triple[ds]?|tripling|doubling|half|halved|quadrupled?|several-fold|\w+fold)\b/gi;

const LEADERSHIP =
  /\b(led|lead|leading|managed|manage|managing|mentored|mentoring|mentor|headed|spearheaded|directed|supervised|owned|ownership|architected|founded|hired)\b/gi;

/** Words that may legitimately be capitalised mid-sentence without being a new fact. */
const SAFE_CAPS = new Set(['I', 'A', 'An', 'The', 'UAT', 'API', 'APIs', 'CI', 'CD', 'VM', 'VMs', 'DB', 'SSO', 'RBAC', 'PII', 'HA', 'DR', 'SLA']);

function words(re: RegExp, text: string): Set<string> {
  return new Set((text.match(re) ?? []).map((w) => w.toLowerCase()));
}

function capitalised(text: string): string[] {
  const tokens = text.split(/\s+/).map((t) => t.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9+#.]+$/g, '').replace(/\.$/, ''));
  // Skip the first word: every bullet starts with a capitalised verb.
  return tokens.slice(1).filter((t) => /^[A-Z]/.test(t) && !SAFE_CAPS.has(t));
}

export function checkRewrite(source: FactBullet, rewritten: string, fb: FactBankIndex): string[] {
  const issues: string[] = [];
  const src = `${source.text} ${source.metrics.join(' ')}`;
  const srcLower = src.toLowerCase();
  const text = rewritten.trim();

  if (text.length < 25) issues.push('too short');
  if (text.length > source.text.length * 1.25 + 30) issues.push('much longer than the source');

  // Numbers
  const srcNums = extractNumbers(src);
  const srcCores = new Set(srcNums.map((n) => n.core));
  const srcWithUnit = new Set(srcNums.map((n) => `${n.core}|${n.unit}`));
  for (const n of extractNumbers(text)) {
    if (!srcCores.has(n.core)) issues.push(`new number "${n.core}${n.unit}"`);
    else if (['k', 'm', 'b', 'bn', '%', 'x'].includes(n.unit) && !srcWithUnit.has(`${n.core}|${n.unit}`)) {
      issues.push(`changed magnitude "${n.core}${n.unit}"`);
    }
  }
  const srcNumWords = words(NUMBER_WORDS, src);
  for (const w of words(NUMBER_WORDS, text)) if (!srcNumWords.has(w)) issues.push(`number word "${w}"`);

  // Skills / tech
  const srcTerms = fb.allTerms.find(src);
  const allowed = new Set([...source.skills, ...srcTerms]);
  for (const term of fb.allTerms.find(text)) {
    if (fb.excluded.has(term)) issues.push(`excluded skill "${term}"`);
    else if (!allowed.has(term)) issues.push(`skill "${term}" is not in the source bullet`);
  }

  // Proper nouns (employers, products, titles, places)
  for (const w of capitalised(text)) {
    const lw = w.toLowerCase();
    if (srcLower.includes(lw)) continue;
    if (fb.allTerms.find(w).size > 0) continue; // already judged by the skill check
    issues.push(`new proper noun "${w}"`);
  }

  // Leadership inflation
  const srcLead = words(LEADERSHIP, src);
  for (const w of words(LEADERSHIP, text)) if (!srcLead.has(w)) issues.push(`new leadership claim "${w}"`);

  return [...new Set(issues)];
}

export interface ProposedBullet {
  id: string;
  text: string;
}

export interface GuardedBullet {
  id: string;
  text: string;
  rewritten: boolean;
}

export interface GuardResult {
  bullets: GuardedBullet[];
  issues: { id: string; issues: string[] }[];
}

/** Check every proposal. Unknown ids are dropped; failing rewrites fall back to the original text. */
export function guardBullets(proposals: ProposedBullet[], fb: FactBankIndex): GuardResult {
  const bullets: GuardedBullet[] = [];
  const issues: { id: string; issues: string[] }[] = [];
  const seen = new Set<string>();
  for (const p of proposals) {
    const ref = fb.bullet(p.id);
    if (!ref) {
      issues.push({ id: p.id, issues: ['unknown bullet id (dropped)'] });
      continue;
    }
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const text = (p.text ?? '').trim();
    if (!text || text === ref.bullet.text) {
      bullets.push({ id: p.id, text: ref.bullet.text, rewritten: false });
      continue;
    }
    const problems = checkRewrite(ref.bullet, text, fb);
    if (problems.length) {
      issues.push({ id: p.id, issues: problems });
      bullets.push({ id: p.id, text: ref.bullet.text, rewritten: false });
    } else {
      bullets.push({ id: p.id, text, rewritten: true });
    }
  }
  return { bullets, issues };
}

/** Final assertion before a PDF is used: every bullet is either original text or a rewrite that passes. */
export function verifyFinal(bullets: GuardedBullet[], fb: FactBankIndex): { passed: boolean; problems: string[] } {
  const problems: string[] = [];
  for (const b of bullets) {
    const ref = fb.bullet(b.id);
    if (!ref) {
      problems.push(`${b.id}: not in fact bank`);
      continue;
    }
    if (b.text === ref.bullet.text) continue;
    for (const p of checkRewrite(ref.bullet, b.text, fb)) problems.push(`${b.id}: ${p}`);
  }
  return { passed: problems.length === 0, problems };
}

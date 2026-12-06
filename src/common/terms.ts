/**
 * Term matching shared by the scorer (what tech does a JD ask for?) and the guardrail
 * (did a rewrite introduce tech that isn't in the source bullet?).
 */
export interface Term {
  name: string; // canonical
  aliases: string[];
}

/** Common backend tech that may appear in JDs even if it's not in the fact bank (e.g. Kafka). */
export const COMMON_TECH: Term[] = [
  { name: 'Kafka', aliases: ['apache kafka'] },
  { name: 'RabbitMQ', aliases: ['rabbit mq'] },
  { name: 'SQS', aliases: ['amazon sqs'] },
  { name: 'NATS', aliases: [] },
  { name: 'PostgreSQL', aliases: ['postgres'] },
  { name: 'DynamoDB', aliases: [] },
  { name: 'Cassandra', aliases: [] },
  { name: 'SQL', aliases: [] },
  { name: 'Java', aliases: [] },
  { name: 'Spring', aliases: ['spring boot'] },
  { name: 'Python', aliases: [] },
  { name: 'Django', aliases: [] },
  { name: 'FastAPI', aliases: [] },
  { name: 'Ruby', aliases: ['rails', 'ruby on rails'] },
  { name: 'Kotlin', aliases: [] },
  { name: 'Scala', aliases: [] },
  { name: 'Rust', aliases: [] },
  { name: 'C#', aliases: ['.net', 'dotnet'] },
  { name: 'Express', aliases: ['express.js', 'expressjs'] },
  { name: 'GraphQL', aliases: [] },
  { name: 'gRPC', aliases: [] },
  { name: 'AWS', aliases: ['amazon web services'] },
  { name: 'GCP', aliases: ['google cloud'] },
  { name: 'Terraform', aliases: [] },
  { name: 'Helm', aliases: [] },
  { name: 'Prometheus', aliases: [] },
  { name: 'Grafana', aliases: [] },
  { name: 'Datadog', aliases: [] },
  { name: 'Jenkins', aliases: [] },
  { name: 'GitHub Actions', aliases: [] },
  { name: 'Linux', aliases: [] },
  { name: 'React', aliases: ['react.js', 'reactjs'] },
  { name: 'Next.js', aliases: ['nextjs'] },
  { name: 'Angular', aliases: [] },
  { name: 'Vue', aliases: ['vue.js'] },
];

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface Matcher {
  canonical: string;
  re: RegExp;
}

export class TermIndex {
  private readonly matchers: Matcher[] = [];

  constructor(terms: Term[]) {
    const seen = new Set<string>();
    for (const t of terms) {
      for (const variant of [t.name, ...t.aliases]) {
        const key = `${t.name}::${variant.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        // Very short terms ("Go", "C#") are matched case-sensitively to avoid hits on ordinary words.
        const flags = variant.replace(/[^A-Za-z]/g, '').length <= 2 ? 'g' : 'gi';
        const re = new RegExp(`(?<![A-Za-z0-9.])${escapeRe(variant)}(?![A-Za-z0-9#+])`, flags);
        this.matchers.push({ canonical: t.name, re });
      }
    }
  }

  /** Canonical names of every term mentioned in text. */
  find(text: string): Set<string> {
    const found = new Set<string>();
    for (const m of this.matchers) {
      m.re.lastIndex = 0;
      if (m.re.test(text)) found.add(m.canonical);
    }
    return found;
  }

  /** Every surface form (name or alias, lowercase) known to the index. Used by the guardrail. */
  has(word: string): boolean {
    return this.matchers.some((m) => {
      m.re.lastIndex = 0;
      return m.re.test(word);
    });
  }
}

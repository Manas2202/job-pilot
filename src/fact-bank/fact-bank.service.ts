import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { APP_CONFIG, Env } from '../config/env';
import { COMMON_TECH, Term, TermIndex } from '../common/terms';
import { FactBank, FactBullet, FactRole, parseFactBank } from './fact-bank.schema';

export interface BulletRef {
  role: FactRole;
  bullet: FactBullet;
}

/** Fact bank as a plain class so the guardrail and tests can use it without Nest. */
export class FactBankIndex {
  readonly bullets = new Map<string, BulletRef>();
  readonly mySkills: Set<string>;
  /** My skills + common tech. Anything this finds in a rewrite must be justified by the source bullet. */
  readonly allTerms: TermIndex;
  readonly mySkillTerms: TermIndex;
  readonly excluded: Set<string>;

  constructor(readonly data: FactBank) {
    for (const role of data.roles) for (const bullet of role.bullets) this.bullets.set(bullet.id, { role, bullet });
    const mine: Term[] = data.skills.flatMap((c) => c.items.map((i) => ({ name: i.name, aliases: i.aliases })));
    const excludedTerms: Term[] = data.excludedSkills.map((name) => ({ name, aliases: [] }));
    const mineNames = new Set(mine.map((t) => t.name.toLowerCase()));
    const extra = [...COMMON_TECH, ...excludedTerms].filter((t) => !mineNames.has(t.name.toLowerCase()));
    this.mySkills = new Set(mine.map((t) => t.name));
    this.mySkillTerms = new TermIndex(mine);
    this.allTerms = new TermIndex([...mine, ...extra]);
    this.excluded = new Set(data.excludedSkills);
  }

  bullet(id: string): BulletRef | undefined {
    return this.bullets.get(id);
  }

  currentRole(): FactRole {
    return this.data.roles.find((r) => r.end === null) ?? this.data.roles[0];
  }

  /** Compact text of the whole fact bank for LLM prompts (ids included so the model can reference them). */
  promptText(includePool = true): string {
    const lines: string[] = [];
    lines.push(`Name: ${this.data.profile.name} | ${this.data.profile.headline} | ${this.data.profile.yearsExp} years`);
    lines.push(`Skills: ${[...this.mySkills].join(', ')}`);
    for (const role of this.data.roles) {
      lines.push(`\nROLE ${role.id}: ${role.title} @ ${role.company} (${role.start} – ${role.end ?? 'present'})`);
      for (const b of role.bullets) {
        if (!includePool && !b.onResume) continue;
        lines.push(`- [${b.id}]${b.onResume ? '' : ' (pool)'} ${b.text}`);
      }
    }
    return lines.join('\n');
  }
}

export function loadFactBankFile(path: string): FactBankIndex {
  const raw = JSON.parse(readFileSync(resolve(path), 'utf8'));
  return new FactBankIndex(parseFactBank(raw));
}

@Injectable()
export class FactBankService implements OnModuleInit {
  private readonly log = new Logger(FactBankService.name);
  private index!: FactBankIndex;

  constructor(@Inject(APP_CONFIG) private readonly cfg: Env) {}

  onModuleInit() {
    this.reload();
  }

  reload(): FactBankIndex {
    this.index = loadFactBankFile(this.cfg.FACT_BANK_PATH); // throws => app fails fast
    const p = this.index.data.profile;
    const todo = [p.email, p.phone, ...Object.values(p.links)].filter((v) => /TODO/i.test(v));
    if (todo.length) this.log.warn(`Fact bank has ${todo.length} TODO profile field(s); fill them before applying.`);
    this.log.log(`Fact bank loaded: ${this.index.bullets.size} bullets, ${this.index.mySkills.size} skills`);
    return this.index;
  }

  get fb(): FactBankIndex {
    return this.index;
  }
}

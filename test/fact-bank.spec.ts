import { existsSync } from 'fs';
import { join } from 'path';
import { loadFactBankFile } from '../src/fact-bank/fact-bank.service';
import { fixture, withBank } from './helpers';

describe('fact bank schema', () => {
  it('accepts the fixture', () => {
    expect(fixture().bullets.size).toBe(2);
  });

  it('rejects duplicate bullet ids', () => {
    expect(() => withBank((fb) => (fb.roles[0].bullets[1].id = fb.roles[0].bullets[0].id))).toThrow(/duplicate bullet id/);
  });

  it('rejects a bullet skill that is not in the skills list', () => {
    expect(() => withBank((fb) => fb.roles[0].bullets[0].skills.push('Kafka'))).toThrow(/unknown skill "Kafka"/);
  });

  it('rejects a metric that is not in the bullet text', () => {
    expect(() => withBank((fb) => fb.roles[0].bullets[0].metrics.push('99.99%'))).toThrow(/metric "99.99%"/);
  });

  it('rejects a skill that is also excluded', () => {
    expect(() => withBank((fb) => fb.excludedSkills.push('Redis'))).toThrow(/both a skill and excluded/);
  });

  it('rejects bad dates and two current roles', () => {
    expect(() => withBank((fb) => (fb.roles[0].start = '2022-13'))).toThrow(/YYYY-MM/);
    expect(() => withBank((fb) => fb.roles.push({ ...fb.roles[0], id: 'other', bullets: [{ ...fb.roles[0].bullets[0], id: 'x-1' }] }))).toThrow(
      /only one role/,
    );
  });

  // Runs only on your machine, where data/fact-bank.json exists (it's gitignored).
  const real = join(__dirname, '..', 'data', 'fact-bank.json');
  (existsSync(real) ? it : it.skip)('your real fact bank validates', () => {
    expect(loadFactBankFile(real).bullets.size).toBeGreaterThan(0);
  });
});

import { readFileSync } from 'fs';
import { join } from 'path';
import { FactBank, parseFactBank } from '../src/fact-bank/fact-bank.schema';
import { FactBankIndex } from '../src/fact-bank/fact-bank.service';

export function fixtureRaw(): any {
  return JSON.parse(readFileSync(join(__dirname, 'fixtures', 'fact-bank.fixture.json'), 'utf8'));
}

export function fixture(): FactBankIndex {
  return new FactBankIndex(parseFactBank(fixtureRaw()));
}

export function withBank(mutate: (fb: any) => void): FactBank {
  const raw = fixtureRaw();
  mutate(raw);
  return parseFactBank(raw);
}

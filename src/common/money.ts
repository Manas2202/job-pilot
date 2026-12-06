// Rough conversion to INR lakhs per annum, only for scoring. Update the rates if you care about precision.
const TO_INR: Record<string, number> = { INR: 1, USD: 85, EUR: 92, GBP: 108, SGD: 64, AED: 23 };
const PER_YEAR: Record<string, number> = { year: 1, yearly: 1, annual: 1, month: 12, monthly: 12, hour: 2000, hourly: 2000 };

export function toLpa(amount: number | undefined, currency = 'INR', interval = 'year'): number | undefined {
  if (amount === undefined || amount === null || Number.isNaN(amount)) return undefined;
  const rate = TO_INR[currency.toUpperCase()];
  if (!rate) return undefined;
  const key = interval.toLowerCase().replace(/[^a-z]/g, '').replace(/^per/, '');
  const mult = PER_YEAR[key] ?? 1;
  return (amount * rate * mult) / 100_000;
}

export function formatLpaRange(min?: number, max?: number): string {
  if (min === undefined && max === undefined) return '';
  const f = (v: number) => `₹${Math.round(v)}L`;
  if (min !== undefined && max !== undefined) return `₹${Math.round(min)}–${Math.round(max)}L`;
  return f((min ?? max) as number);
}

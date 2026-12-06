import { checkRewrite, extractNumbers, guardBullets, verifyFinal } from '../src/tailoring/guardrail';
import { fixture } from './helpers';

const fb = fixture();
const orders = fb.bullet('acme-orders-api')!.bullet; // "Built an order service in NestJS and MongoDB handling 40K+ orders per day."
const cache = fb.bullet('acme-cache')!.bullet; // "Added Redis caching to the catalogue API, cutting p95 latency from 800 ms to 120 ms."

describe('extractNumbers', () => {
  it('keeps magnitude and unit', () => {
    expect(extractNumbers('150K+ requests, 26.5M records, ~60%, 1.5 s, 500 ms, 50–70K, 20+ APIs')).toEqual([
      { core: '150', unit: 'k' },
      { core: '26.5', unit: 'm' },
      { core: '60', unit: '%' },
      { core: '1.5', unit: 's' },
      { core: '500', unit: 'ms' },
      { core: '50', unit: '' },
      { core: '70', unit: 'k' },
      { core: '20', unit: '' },
    ]);
  });
});

describe('checkRewrite: accepts honest rewording', () => {
  it.each([
    'Built a NestJS and MongoDB order service handling 40K+ orders per day.',
    'Built an order-processing service handling 40K+ orders per day using NestJS and MongoDB.',
    'Designed and built an order service in NestJS and MongoDB that handles 40K+ orders per day.',
  ])('%s', (text) => {
    expect(checkRewrite(orders, text, fb)).toEqual([]);
  });

  it('allows reordering metrics in a latency bullet', () => {
    expect(checkRewrite(cache, 'Cut catalogue API p95 latency from 800 ms to 120 ms by adding Redis caching.', fb)).toEqual([]);
  });
});

describe('checkRewrite: rejects fabrication', () => {
  const cases: [string, string, RegExp][] = [
    ['new number', 'Built an order service in NestJS and MongoDB handling 40K+ orders per day across 12 regions.', /new number "12"/],
    ['inflated number', 'Built an order service in NestJS and MongoDB handling 400K+ orders per day.', /new number "400k"/],
    ['changed magnitude', 'Built an order service in NestJS and MongoDB handling 40M orders per day.', /changed magnitude "40m"/],
    ['number as a word', 'Built an order service in NestJS and MongoDB handling 40K+ orders per day, doubling throughput.', /number word "doubling"/],
    ['skill from the JD', 'Built an order service in NestJS, MongoDB and Kafka handling 40K+ orders per day.', /skill "Kafka"/],
    ['my skill, wrong bullet', 'Built an order service in NestJS, MongoDB and Redis handling 40K+ orders per day.', /skill "Redis" is not in the source/],
    ['excluded skill', 'Built an order service in NestJS, MongoDB and PHP handling 40K+ orders per day.', /excluded skill "PHP"/],
    ['new employer', 'Built an order service at Google in NestJS and MongoDB handling 40K+ orders per day.', /new proper noun "Google"/],
    ['new title', 'As Staff Engineer, built an order service in NestJS and MongoDB handling 40K+ orders per day.', /new proper noun "Staff"/],
    ['leadership inflation', 'Led the build of an order service in NestJS and MongoDB handling 40K+ orders per day.', /leadership claim "led"/],
    ['padding', `${orders.text} This involved careful planning, close collaboration with product teams and extensive testing across many environments.`, /much longer/],
  ];
  it.each(cases)('%s', (_name, text, expected) => {
    const issues = checkRewrite(orders, text, fb);
    expect(issues.join(' | ')).toMatch(expected);
  });
});

describe('guardBullets', () => {
  it('falls back to the original on any failure and drops unknown ids', () => {
    const r = guardBullets(
      [
        { id: 'acme-orders-api', text: 'Built an order service in NestJS, MongoDB and Kafka handling 40K+ orders per day.' },
        { id: 'acme-cache', text: 'Cut catalogue API p95 latency from 800 ms to 120 ms by adding Redis caching.' },
        { id: 'made-up-bullet', text: 'Scaled payments to 1M TPS.' },
      ],
      fb,
    );
    expect(r.bullets).toEqual([
      { id: 'acme-orders-api', text: orders.text, rewritten: false },
      { id: 'acme-cache', text: 'Cut catalogue API p95 latency from 800 ms to 120 ms by adding Redis caching.', rewritten: true },
    ]);
    expect(r.issues.map((i) => i.id)).toEqual(['acme-orders-api', 'made-up-bullet']);
    expect(verifyFinal(r.bullets, fb).passed).toBe(true);
  });

  it('verifyFinal catches a fabricated bullet that skipped the guard', () => {
    const v = verifyFinal([{ id: 'acme-orders-api', text: 'Built an order service handling 90K+ orders per day.', rewritten: true }], fb);
    expect(v.passed).toBe(false);
  });
});

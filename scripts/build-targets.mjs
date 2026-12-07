// Finds each company's public job board (Greenhouse, Lever or Ashby) and writes
// data/targets.json with only the boards that respond with open postings.
// Usage: node scripts/build-targets.mjs [limit]   (default limit 100)
import { writeFileSync } from 'fs';

const LIMIT = Number(process.argv[2] ?? 100);

// [company, ...candidate board slugs], in priority order.
const COMPANIES = [
  ['Stripe', 'stripe'], ['Deel', 'deel'], ['Atlassian', 'atlassian'], ['Razorpay', 'razorpay'],
  ['Postman', 'postman', 'postmanlabs'], ['Coinbase', 'coinbase'], ['Databricks', 'databricks'],
  ['Cloudflare', 'cloudflare'], ['Datadog', 'datadog'], ['MongoDB', 'mongodb'], ['Twilio', 'twilio'],
  ['Okta', 'okta'], ['GitLab', 'gitlab'], ['Elastic', 'elastic'], ['Confluent', 'confluent'],
  ['HashiCorp', 'hashicorp'], ['Figma', 'figma'], ['Notion', 'notion'], ['Airbnb', 'airbnb'],
  ['Dropbox', 'dropbox'], ['Pinterest', 'pinterest'], ['Reddit', 'reddit'], ['Discord', 'discord'],
  ['Robinhood', 'robinhood'], ['Brex', 'brex'], ['Ramp', 'ramp'], ['Plaid', 'plaid'], ['Gusto', 'gusto'],
  ['Rippling', 'rippling'], ['Asana', 'asana'], ['Airtable', 'airtable'], ['Instacart', 'instacart'],
  ['Lyft', 'lyft'], ['DoorDash', 'doordash', 'doordashusa'], ['Affirm', 'affirm'], ['Chime', 'chime'],
  ['Samsara', 'samsara'], ['Intercom', 'intercom'], ['Miro', 'realtimeboardglobal', 'miro'],
  ['Zapier', 'zapier'], ['Grafana Labs', 'grafanalabs'], ['Snyk', 'snyk'], ['Sentry', 'sentry'],
  ['Temporal', 'temporaltechnologies', 'temporal'], ['Cockroach Labs', 'cockroachlabs'],
  ['Redis', 'redis', 'redislabs'], ['Couchbase', 'couchbase'], ['Kong', 'kong', 'konghq'],
  ['Fivetran', 'fivetran'], ['dbt Labs', 'dbtlabsinc', 'dbtlabs'], ['Airbyte', 'airbyte'],
  ['Retool', 'retool'], ['Webflow', 'webflow'], ['Calendly', 'calendly'], ['Dialpad', 'dialpad'],
  ['Vercel', 'vercel'], ['Supabase', 'supabase'], ['Linear', 'linear'], ['PlanetScale', 'planetscale'],
  ['Netlify', 'netlify'], ['Docker', 'docker'], ['Auth0', 'auth0'], ['Segment', 'segment'],
  ['Amplitude', 'amplitude'], ['Mixpanel', 'mixpanel'], ['LaunchDarkly', 'launchdarkly'],
  ['PagerDuty', 'pagerduty'], ['New Relic', 'newrelic'], ['Sumo Logic', 'sumologic'],
  ['CircleCI', 'circleci'], ['Harness', 'harness', 'harnessinc'], ['JFrog', 'jfrog'],
  ['Postscript', 'postscript'], ['Checkout.com', 'checkoutcom', 'checkout'], ['Wise', 'wise', 'transferwise'],
  ['Revolut', 'revolut'], ['Monzo', 'monzo'], ['N26', 'n26'], ['Adyen', 'adyen'], ['Klarna', 'klarna'],
  ['Remote', 'remote', 'remotecom'], ['Oyster', 'oyster', 'oysterhr'], ['Toptal', 'toptal'],
  ['GitHub', 'github'], ['Canonical', 'canonical'], ['Automattic', 'automattic'], ['Zendesk', 'zendesk'],
  ['HubSpot', 'hubspot'], ['Freshworks', 'freshworks'], ['Chargebee', 'chargebee'],
  ['BrowserStack', 'browserstack'], ['Hasura', 'hasura'], ['Druva', 'druva'], ['InMobi', 'inmobi'],
  ['Sprinklr', 'sprinklr'], ['ShareChat', 'sharechat', 'mohalla'], ['Dream11', 'dreamsports', 'dream11'],
  ['Zeta', 'zeta', 'zetasuite'], ['Slice', 'sliceit', 'slice'], ['Jupiter', 'jupiter', 'jupitermoney'],
  ['Navi', 'navi', 'navitechnologies'], ['Unacademy', 'unacademy'], ['upGrad', 'upgrad'],
  ['Urban Company', 'urbancompany', 'urbanclap'], ['Meesho', 'meesho'], ['CRED', 'cred', 'dreamplug'],
  ['PhonePe', 'phonepe'], ['Groww', 'groww'], ['Zerodha', 'zerodha'], ['Swiggy', 'swiggy'],
  ['Flipkart', 'flipkart'], ['Ola', 'ola', 'olacabs'], ['Rapido', 'rapido'], ['Licious', 'licious'],
  ['Spinny', 'spinny'], ['Cars24', 'cars24'], ['Zepto', 'zepto'], ['Blinkit', 'blinkit'],
  ['Juspay', 'juspay'], ['Setu', 'setu'], ['M2P Fintech', 'm2pfintech', 'm2p'], ['Pine Labs', 'pinelabs'],
  ['Cashfree', 'cashfree', 'cashfreepayments'], ['Khatabook', 'khatabook'], ['Ather Energy', 'atherenergy'],
  ['Innovaccer', 'innovaccer'], ['Darwinbox', 'darwinbox'], ['Whatfix', 'whatfix'], ['Hevo Data', 'hevodata'],
  ['Rubrik', 'rubrik'], ['Nutanix', 'nutanix'], ['Uber', 'uber'], ['Grab', 'grab'], ['Gojek', 'gojek'],
  ['Agoda', 'agoda'], ['Booking.com', 'bookingcom'], ['Spotify', 'spotify'], ['Shopify', 'shopify'],
  ['Squarespace', 'squarespace'], ['Toast', 'toast'], ['Block', 'block', 'square'], ['Nubank', 'nubank'],
  ['Mercury', 'mercury'], ['Modern Treasury', 'moderntreasury'], ['Alchemy', 'alchemy'],
  ['Anthropic', 'anthropic'], ['OpenAI', 'openai'], ['Scale AI', 'scaleai'], ['Cohere', 'cohere'],
  ['Hugging Face', 'huggingface'], ['Weights & Biases', 'wandb'], ['Replit', 'replit'],
  ['Clari', 'clari'], ['Gong', 'gong', 'gongio'], ['Outreach', 'outreach'], ['Highspot', 'highspot'],
  ['Postmates', 'postmates'], ['Faire', 'faire'], ['Benchling', 'benchling'], ['Carta', 'carta'],
  ['Flexport', 'flexport'], ['Verkada', 'verkada'], ['Anduril', 'anduril'], ['Palantir', 'palantir'],
];

const BOARDS = [
  ['greenhouse', (s) => `https://boards-api.greenhouse.io/v1/boards/${s}/jobs`, (j) => j?.jobs?.length ?? 0],
  ['lever', (s) => `https://api.lever.co/v0/postings/${s}?mode=json`, (j) => (Array.isArray(j) ? j.length : 0)],
  ['ashby', (s) => `https://api.ashbyhq.com/posting-api/job-board/${s}`, (j) => j?.jobs?.length ?? 0],
];

async function count(url, read) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'flash-job-pilot' } });
    if (!r.ok) return 0;
    return read(await r.json());
  } catch { return 0; }
}

async function find([company, ...slugs]) {
  let best = null;
  for (const slug of slugs) {
    const results = await Promise.all(BOARDS.map(async ([ats, url, read]) => ({ ats, token: slug, n: await count(url(slug), read) })));
    for (const r of results) if (r.n > 0 && (!best || r.n > best.n)) best = r;
    if (best) break;
  }
  return best ? { company, ats: best.ats, token: best.token, n: best.n } : { company, n: 0 };
}

const found = [];
for (let i = 0; i < COMPANIES.length; i += 8) {
  const batch = await Promise.all(COMPANIES.slice(i, i + 8).map(find));
  for (const r of batch) {
    console.log(r.n ? `OK    ${r.company.padEnd(20)} ${r.ats}/${r.token} (${r.n} jobs)` : `SKIP  ${r.company}`);
    if (r.n) found.push(r);
  }
}

const targets = found.slice(0, LIMIT).map(({ company, ats, token }) => ({ company, ats, token }));
writeFileSync('data/targets.json', JSON.stringify({ targets }, null, 2) + '\n');
console.log(`\nVerified ${found.length} of ${COMPANIES.length}; wrote ${targets.length} to data/targets.json`);

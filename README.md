# Flash — job pilot

A personal job-search system: every morning it pulls new backend roles from public job boards, scores
each one against my profile, tailors a one-page CV for the best matches **without inventing anything**,
and puts them in a web app where I approve, apply and track outcomes. Reports show what is working.

**Stack:** NestJS + TypeScript API · React + Vite web app · MongoDB Atlas · BullMQ on Redis · Claude API ·
Puppeteer for PDFs · Docker Compose + Caddy (automatic HTTPS).

```
                      07:00 IST (BullMQ schedule) or "Run now" in the app
                                        │
  ┌──────────────┐   ┌──────────────┐   ▼  ┌──────────────┐   ┌───────────────────────┐
  │ Collectors   │──▶│ Normalize +  │──▶ ──│ Score        │──▶│ Tailor                │
  │ Greenhouse,  │   │ dedupe       │      │ rules → LLM  │   │ LLM picks + rewords   │
  │ Lever, Ashby,│   │ sha1(company,│      │ fit 0–100    │   │ code guardrail checks │
  │ RSS, manual  │   │ title, place)│      └──────────────┘   │ → one-page PDF        │
  └──────────────┘   └──────────────┘                          └──────────┬────────────┘
                                                                          ▼
  ┌───────────────────────────── Web app (React) ─────────────────────────────────────────┐
  │ Today: decide on READY jobs · Jobs · Job detail (fit, apply pack, CV diff, prep brief) │
  │ Applications board · Reports (funnel, sources, outcomes, skill demand, companies,      │
  │ guardrail, LLM cost) · Runs (history, board health, dead letters) · Settings           │
  └────────────────────────────────────────────────────────────────────────────────────────┘
```

## Rules the code enforces

| Rule | How |
|---|---|
| Don't break platform terms | Only public ATS job-board APIs and RSS are fetched. LinkedIn/Naukri roles are added by hand in the app (paste the JD) — never scraped. |
| A human submits every application | Jobs stop at **Ready**. Approve shows an apply pack (tailored CV, link, answers to copy); you submit on the company site and press "I submitted it". `AUTO_SUBMIT_ENABLED` is off and no submitter ships. |
| No fabrication | `src/tailoring/guardrail.ts` compares every reworded bullet with its fact-bank source: no new or changed numbers, no number words, no skill the source doesn't name, no excluded skill, no new proper noun, no new "led/managed/owned". Failures fall back to the original text; a final check runs before any PDF is used. 25+ unit tests try to sneak fabrications past it. |
| Quality over volume | Rules score → LLM only for 50+ → tailor only 75+ → at most 12 CVs a day. |
| Privacy & cost | Secrets only in `.env`; personal data in gitignored `data/`. Login with an HMAC-signed httpOnly cookie, rate-limited. Every LLM call is logged with a daily cost cap. |

## Run locally

```bash
npm run setup                               # installs API + web dependencies
cp .env.example .env                        # fill APP_SECRET, AUTH_PASSWORD, MONGO_URI, ANTHROPIC_API_KEY
docker compose --profile dev up -d redis    # Redis (and `mongo` too if you don't use Atlas locally)
npm run dev                                 # API on :3000
npm run dev:web                             # web app on :5173 (proxies /api)
```

Try it with demo data on an **empty local** database: `npm run cli -- seed-demo` (refuses in production).

`data/` (gitignored; `*.example.json` show the shape):
- `fact-bank.json` — the only source of CV content. Each bullet has an `id`, its `skills` and `metrics`.
- `targets.json` — company boards to poll: `{ "company", "ats": "greenhouse"|"lever"|"ashby", "token" }`.
- `answers.json` — notice period, CTC and links shown in the apply pack.

## Deploy (Ubuntu VM + Atlas + DuckDNS)

1. **Atlas:** free M0 cluster, a database user, and the server's IP in the IP Access List.
2. **Server:** Ubuntu 24.04, 2 GB RAM (e.g. DigitalOcean Bangalore). Point the DuckDNS name at its IP.
3. On the server:
   ```bash
   git clone https://github.com/<you>/job-pilot.git && cd job-pilot
   # copy .env and data/*.json from your laptop with scp
   bash scripts/server-setup.sh   # Docker, swap, firewall, data/ permissions
   bash scripts/deploy.sh         # build, start, health check — re-run after every git pull
   ```
4. Open `https://<DOMAIN>` and sign in. Add `scripts/backup.sh` to cron (Atlas free tier has no backups).

## Commands

```bash
npm test                         # unit tests (guardrail, scoring, dedupe, filters, sessions, DI wiring)
npm run cli -- validate          # fact bank schema check
npm run cli -- verify-targets    # does each board token return postings?
npm run cli -- run               # one full pipeline run (recorded in Runs)
npm run cli -- golden            # score the golden JD set against expected ranges
scripts/cli.sh <command>         # the same CLI inside the running container on the server
```

## Layout

```
src/
  api/          REST API for the web app: jobs, actions, reports, runs, settings
  auth/         login, signed session cookie, global guard
  collectors/   Greenhouse, Lever, Ashby, RSS (per-board results recorded per run)
  jobs/         normalizer, collection filters, status machine
  scoring/      rules scorer (pure) + LLM scorer
  tailoring/    guardrail (pure), tailor prompt, resume template, Puppeteer PDF
  prep/         company prep brief with web search; only URLs the search returned are kept
  pipeline/     the daily run; every run stored with stage results and issues
  scheduler/    BullMQ schedule, retries, dead-letter collection
  llm/          Claude API wrapper: Zod-validated JSON, cost log, daily cap
  fact-bank/    schema with cross-checks, loader, term index
  demo/         synthetic demo data for local screenshots
web/            React app (Vite, TanStack Query, Recharts)
scripts/        server-setup, deploy, backup, cli
```

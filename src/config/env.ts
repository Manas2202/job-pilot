import { z } from 'zod';

const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');
const num = (d: number) => z.coerce.number().default(d);
const optStr = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));

export const EnvSchema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: num(3000),
  TZ_NAME: z.string().default('Asia/Kolkata'),
  /** Signs login sessions. `openssl rand -hex 32` */
  APP_SECRET: z.string().min(16, 'APP_SECRET must be at least 16 characters'),
  AUTH_USERNAME: z.string().default('manas'),
  /** Login password for the web app. Leave empty only for local CLI use. */
  AUTH_PASSWORD: optStr,
  /** Where the built frontend lives (served by the API on the same domain). */
  WEB_DIST: z.string().default('web/dist'),

  MONGO_URI: z.string().default('mongodb://localhost:27017/jobpilot'),
  REDIS_URL: z.string().default('redis://localhost:6379'),

  ANTHROPIC_API_KEY: optStr,
  LLM_MODEL_FAST: z.string().default('claude-haiku-5-5'),
  LLM_MODEL_SMART: z.string().default('claude-sonnet-5-5'),
  LLM_DAILY_COST_CAP_USD: num(4),
  LLM_PRICING_JSON: z.string().default('{"claude-haiku-5-5":[0.1,0.5],"claude-sonnet-5-5":[2,10],"claude-opus-5-5":[4,20]}'),

  FACT_BANK_PATH: z.string().default('data/fact-bank.json'),
  TARGETS_PATH: z.string().default('data/targets.json'),
  ANSWERS_PATH: z.string().default('data/answers.json'),
  OUTPUT_DIR: z.string().default('data/output'),

  RULES_LLM_MIN: num(50),
  SCORE_MAYBE_MIN: num(60),
  SCORE_TAILOR_MIN: num(75),
  PREP_MIN_FIT: num(85),
  MAX_READY_PER_DAY: num(12),
  FOLLOW_UP_DAYS: num(7),

  /** Hours (0-23, in TZ_NAME) at which the pipeline runs every day, comma-separated. */
  RUN_HOURS: z
    .string()
    .default('7,14,21')
    .refine((v) => v.split(',').every((h) => /^\d{1,2}$/.test(h.trim()) && Number(h) <= 23), 'RUN_HOURS must be hours 0-23, comma-separated'),

  AUTO_SUBMIT_ENABLED: bool,
  PUPPETEER_EXECUTABLE_PATH: optStr,
});

export type Env = z.infer<typeof EnvSchema>;

export const APP_CONFIG = 'APP_CONFIG';

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const r = EnvSchema.safeParse(source);
  if (!r.success) {
    const lines = r.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment:\n${lines.join('\n')}`);
  }
  return r.data;
}

/** Sorted run hours from RUN_HOURS, e.g. [7, 14, 21]. */
export function runHours(cfg: Pick<Env, 'RUN_HOURS'>): number[] {
  return [...new Set(cfg.RUN_HOURS.split(',').map((h) => Number(h.trim())))].sort((a, b) => a - b);
}

/** Human label, e.g. "Daily at 07:00, 14:00, 21:00". */
export function scheduleLabel(cfg: Pick<Env, 'RUN_HOURS'>): string {
  return `Daily at ${runHours(cfg).map((h) => `${String(h).padStart(2, '0')}:00`).join(', ')}`;
}

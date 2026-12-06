import Anthropic from '@anthropic-ai/sdk';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { z } from 'zod';
import { APP_CONFIG, Env } from '../config/env';
import { sha1 } from '../common/normalize';
import { extractJson } from '../common/text';
import { LlmCall, MODELS } from '../database/schemas';

export class LlmBudgetExceededError extends Error {
  constructor(spent: number, cap: number) {
    super(`LLM daily cost cap reached ($${spent.toFixed(3)} of $${cap})`);
  }
}

export interface JsonCallArgs<T> {
  purpose: string;
  tier: 'fast' | 'smart';
  system: string;
  user: string;
  schema: z.ZodType<T>;
  maxTokens?: number;
  /** Lets the model search the web (server-side tool). Used for company prep briefs. */
  webSearch?: boolean;
}

export interface JsonCallResult<T> {
  data: T;
  /** URLs the web-search tool actually returned (never trust URLs the model types itself). */
  searchedUrls: string[];
}

@Injectable()
export class LlmService {
  private readonly log = new Logger(LlmService.name);
  private readonly client?: Anthropic;
  private readonly pricing: Record<string, [number, number]>;

  constructor(
    @Inject(APP_CONFIG) private readonly cfg: Env,
    @InjectModel(MODELS.LlmCall) private readonly calls: Model<LlmCall>,
  ) {
    if (cfg.ANTHROPIC_API_KEY) this.client = new Anthropic({ apiKey: cfg.ANTHROPIC_API_KEY, maxRetries: 3 });
    try {
      this.pricing = JSON.parse(cfg.LLM_PRICING_JSON);
    } catch {
      this.pricing = {};
    }
  }

  get enabled(): boolean {
    return !!this.client;
  }

  async spentToday(): Promise<number> {
    const [row] = await this.calls.aggregate<{ total: number }>([
      { $match: { day: this.today() } },
      { $group: { _id: null, total: { $sum: '$costUsd' } } },
    ]);
    return row?.total ?? 0;
  }

  /** One structured call. Validates with Zod; on a parse/validation failure, asks the model once to fix it. */
  async json<T>(args: JsonCallArgs<T>): Promise<JsonCallResult<T>> {
    if (!this.client) throw new Error('ANTHROPIC_API_KEY is not set');
    const spent = await this.spentToday();
    if (spent >= this.cfg.LLM_DAILY_COST_CAP_USD) throw new LlmBudgetExceededError(spent, this.cfg.LLM_DAILY_COST_CAP_USD);

    const model = args.tier === 'fast' ? this.cfg.LLM_MODEL_FAST : this.cfg.LLM_MODEL_SMART;
    const system = `${args.system}\n\nRespond with a single JSON object only. No prose, no markdown fences.`;
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: args.user }];

    let lastError = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const { text, urls } = await this.call(args.purpose, model, system, messages, args.maxTokens ?? 2000, !!args.webSearch);
      try {
        const parsed = args.schema.safeParse(extractJson(text));
        if (parsed.success) return { data: parsed.data, searchedUrls: urls };
        lastError = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      } catch (e) {
        lastError = (e as Error).message;
      }
      this.log.warn(`[${args.purpose}] invalid JSON (attempt ${attempt + 1}): ${lastError}`);
      messages.push({ role: 'assistant', content: text || '{}' });
      messages.push({ role: 'user', content: `That output was invalid: ${lastError}. Return the corrected JSON object only.` });
    }
    throw new Error(`[${args.purpose}] model did not return valid JSON: ${lastError}`);
  }

  private async call(
    purpose: string,
    model: string,
    system: string,
    messages: Anthropic.MessageParam[],
    maxTokens: number,
    webSearch: boolean,
  ): Promise<{ text: string; urls: string[] }> {
    const promptHash = sha1(system + JSON.stringify(messages)).slice(0, 16);
    try {
      const tools = webSearch ? [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }] : undefined;
      const res = await this.client!.messages.create({
        model,
        max_tokens: maxTokens,
        system,
        messages,
        ...(tools ? { tools: tools as unknown as Anthropic.ToolUnion[] } : {}),
      });
      const blocks = res.content as unknown as Array<{ type: string; text?: string; content?: unknown }>;
      const text = blocks
        .filter((b) => b.type === 'text')
        .map((b) => b.text ?? '')
        .join('\n');
      const urls: string[] = [];
      for (const b of blocks) {
        if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
          for (const r of b.content as Array<{ url?: string }>) if (r.url) urls.push(r.url);
        }
      }
      await this.record(purpose, model, promptHash, res.usage.input_tokens, res.usage.output_tokens, true);
      return { text, urls: [...new Set(urls)] };
    } catch (e) {
      await this.record(purpose, model, promptHash, 0, 0, false, (e as Error).message);
      throw e;
    }
  }

  private async record(
    purpose: string,
    model: string,
    promptHash: string,
    inputTokens: number,
    outputTokens: number,
    ok: boolean,
    error?: string,
  ) {
    const [inP, outP] = this.pricing[model] ?? [0, 0];
    const costUsd = (inputTokens * inP + outputTokens * outP) / 1_000_000;
    await this.calls.create({ purpose, model, promptHash, inputTokens, outputTokens, costUsd, ok, error, day: this.today() });
  }

  private today(): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: this.cfg.TZ_NAME }).format(new Date());
  }
}

import type { CatalogEntry } from './catalog.js';
import { effectiveRate } from './models.js';
import { resolveModel } from './lines.js';
import type { Quote } from './quote.js';

/**
 * Token usage as providers report it. OpenAI-style (OpenAI, xAI, Nebius Token
 * Factory, any OpenAI-compatible API) and Anthropic-style fields are both read.
 */
export interface Usage {
  // OpenAI-style: prompt_tokens includes cached tokens
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number } | null;
  // Nebius Token Factory (and DeepSeek-style APIs) report cache hits here
  prompt_cache_hit_tokens?: number;
  completion_tokens_details?: { reasoning_tokens?: number };
  // Anthropic-style: input_tokens excludes cache reads and writes
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
}

export interface ReconcileOptions {
  /** Model to compare against for "saved". Default: the quoted model (saved = 0). */
  baseline?: string;
  /** Share of the savings the agent's fee would take. Default 0.10. */
  feeRate?: number;
  /** Fee shown but not charged. Default true. */
  waived?: boolean;
}

export interface Receipt {
  model: string;
  provider: string;
  /** Date the prices on this receipt were checked. */
  asOf: string;
  estimate: { inputTokens: number; outputTokens: { min: number; max: number }; cost: { low: number; high: number } };
  actual: { inputTokens: number; outputTokens: number; cachedInputTokens: number; reasoningTokens: number; cost: number };
  /** (estimated − actual) / actual input tokens. Positive = over-counted (safe). */
  inputError: number;
  /** The estimate counted fewer input tokens than the provider billed. Slash should never do this. */
  underReported: boolean;
  /**
   * The actual cost did not exceed the quote's high end. (It can land below
   * the low end: input is deliberately over-counted.)
   */
  withinQuote: boolean;
  baseline: { model: string; cost: number };
  /** baseline.cost − actual.cost, USD. 0 when either price is an estimate. */
  saved: number;
  /** Set when the model or the baseline isn't in the price table: costs are estimates. */
  estimated?: string;
  fee: { rate: number; amount: number; waived: boolean; charged: number };
}

const round6 = (n: number) => Math.round(n * 1_000_000) / 1_000_000;

/** Provider usage → plain counts. Input includes cached tokens on both styles. */
export function normalizeUsage(u: Usage): { input: number; output: number; cached: number; reasoning: number } {
  if (u.input_tokens !== undefined || u.output_tokens !== undefined) {
    const cacheRead = u.cache_read_input_tokens ?? 0;
    return {
      input: (u.input_tokens ?? 0) + cacheRead + (u.cache_creation_input_tokens ?? 0),
      output: u.output_tokens ?? 0,
      cached: cacheRead,
      reasoning: 0,
    };
  }
  return {
    input: u.prompt_tokens ?? 0,
    output: u.completion_tokens ?? 0,
    cached: u.prompt_tokens_details?.cached_tokens ?? u.prompt_cache_hit_tokens ?? 0,
    reasoning: u.completion_tokens_details?.reasoning_tokens ?? 0,
  };
}

/**
 * Cost of a finished call. Cached input is priced at the full input rate (the
 * catalog carries no cache prices yet), so a cached call's cost is an upper
 * bound. Reasoning tokens are billed inside completion tokens, as providers do.
 */
function costOf(entry: CatalogEntry, input: number, output: number): number {
  const rate = effectiveRate(input, entry);
  return round6((input / 1_000_000) * rate.input + (output / 1_000_000) * rate.output);
}

/**
 * Compare a quote with what the provider billed and write the receipt:
 * estimate vs actual, saved vs a baseline model, and the agent's fee.
 */
export function reconcile(q: Quote, usage: Usage, opts: ReconcileOptions = {}): Receipt {
  const quoted = resolveModel(q.model);
  if (!quoted) throw new Error(`Unknown model: "${q.model}"`);
  const base = resolveModel(opts.baseline ?? q.model);
  if (!base) throw new Error(`Unknown baseline model: "${opts.baseline}"`);
  const estimated = quoted.estimated ?? base.estimated;

  const u = normalizeUsage(usage);
  const cost = costOf(quoted.entry, u.input, u.output);
  // The baseline is priced on the same token counts (exact within one
  // provider's tokenizer; an approximation across providers).
  const baseCost = costOf(base.entry, u.input, u.output);
  // A saving is only claimed between two checked prices.
  const saved = estimated ? 0 : round6(baseCost - cost);
  const rate = opts.feeRate ?? 0.10;
  const amount = round6(Math.max(saved, 0) * rate);
  const waived = opts.waived ?? true;

  return {
    model: q.model,
    provider: q.provider,
    asOf: q.asOf,
    estimate: { inputTokens: q.inputTokens, outputTokens: q.outputTokens, cost: q.cost },
    actual: { inputTokens: u.input, outputTokens: u.output, cachedInputTokens: u.cached, reasoningTokens: u.reasoning, cost },
    inputError: u.input > 0 ? Math.round(((q.inputTokens - u.input) / u.input) * 10000) / 10000 : 0,
    underReported: q.inputTokens < u.input,
    withinQuote: cost <= q.cost.high,
    baseline: { model: base.model, cost: baseCost },
    saved,
    ...(estimated && { estimated }),
    fee: { rate, amount, waived, charged: waived ? 0 : amount },
  };
}

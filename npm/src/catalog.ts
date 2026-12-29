/**
 * The catalog — one source for every priced model.
 *
 * Each entry carries its prices (USD per million tokens), context window,
 * provider, capability tier and the date the price was checked. `MODELS`
 * (models.ts) and the quote / decide policy (quote.ts) both read from here.
 *
 * Tiers are the vendor's own line position, not a benchmark:
 *   4 frontier — the vendor's top line above its flagship (Fable/Mythos, GPT-6 Astra, Gemini Carbon)
 *   3 flagship — Opus, Sol, Grok 4.5+, Gemini Pro, Nemotron Ultra, GPT-5.4
 *   2 mid      — Sonnet, Terra, Grok 4.3, Gemini Flash, Nemotron Super, GPT-5.4 mini
 *   1 small    — Haiku, Luna, Flash-Lite, GPT-5.4 nano, Nemotron Nano / Lightning
 * A quality floor compares tiers within one provider only; tiers never rank
 * one vendor's model against another's.
 */

export type Tier = 1 | 2 | 3 | 4;

export const TIER_NAMES: Record<Tier, string> = {
  4: 'frontier',
  3: 'flagship',
  2: 'mid',
  1: 'small',
};

export interface CatalogEntry {
  provider: string;
  tier: Tier;
  /**
   * Model generation within its provider (Claude 4.5 < 5 < 5.5, Gemini 2.5 <
   * 3.8, GPT-5.4 < 6, Grok 4.3 < 4.7, Nemotron 3 < 3.5). Aliases take the
   * generation they resolve to (grok-4.20 and grok-4-1-fast → 4.3). decide() won't swap in an older generation
   * unless the policy allows it.
   */
  gen: number;
  /** Date the price was checked against the provider's own pricing page. */
  asOf: string;
  /** Last day this price holds, when the provider has announced a change. */
  priceUntil?: string;
  /**
   * Set when the provider no longer prices this ID on its own page (retired,
   * auto-routed to another model, or not verifiable). The entry keeps the last
   * price we could check, with that date in `asOf`; the freshness check skips it.
   */
  deprecated?: string;
  input: number;    // $/M input tokens (base/short-context rate)
  output: number;   // $/M output tokens (base/short-context rate)
  context: number;  // max context window
  // Optional long-context pricing tier. xAI (and Gemini 3.1 Pro) bill the
  // WHOLE request at a higher rate once the prompt exceeds this threshold.
  longContextThreshold?: number;
  longContextInput?: number;
  longContextOutput?: number;
}

type Price = Pick<CatalogEntry, 'input' | 'output' | 'context' | 'longContextThreshold' | 'longContextInput' | 'longContextOutput' | 'priceUntil'>;

const OPUS = { input: 5.00, output: 25.00, context: 1_000_000 };
const OPUS_45 = { input: 5.00, output: 25.00, context: 200_000 };
const OPUS_55 = { input: 4.00, output: 20.00, context: 1_000_000 };
const FABLE_52 = { input: 8.00, output: 40.00, context: 1_000_000 };
const FABLE = { input: 10.00, output: 50.00, context: 1_000_000 };
const SONNET_4X = { input: 3.00, output: 15.00, context: 1_000_000 };
const SONNET_45 = { input: 3.00, output: 15.00, context: 200_000 };
const SONNET = { input: 2.00, output: 10.00, context: 1_000_000 };
// Haiku 5.5: a prompt over 100K tokens is billed at 5x, for the whole request.
const HAIKU_55 = {
  input: 0.10, output: 0.50, context: 1_000_000,
  longContextThreshold: 100_000, longContextInput: 0.50, longContextOutput: 2.50,
};
const HAIKU = { input: 1.00, output: 5.00, context: 200_000 };
const GROK_46 = {
  input: 2.00, output: 6.00, context: 500_000,
  longContextThreshold: 200_000, longContextInput: 4.00, longContextOutput: 12.00,
};
const GROK_43 = {
  input: 1.25, output: 2.50, context: 1_000_000,
  longContextThreshold: 200_000, longContextInput: 2.50, longContextOutput: 5.00,
};
const GEMINI_PRO = {
  input: 2.00, output: 12.00, context: 1_048_576,
  longContextThreshold: 200_000, longContextInput: 4.00, longContextOutput: 18.00,
};
const GEMINI_CARBON = { input: 4.00, output: 20.00, context: 1_048_576 };
const GEMINI_NEON = { input: 3.00, output: 15.00, context: 1_048_576 };
const GEMINI_4_FAST = { input: 1.50, output: 7.50, context: 1_048_576 }; // Helium and Hydrogen
const GEMINI_FLASH = { input: 0.30, output: 2.50, context: 1_048_576 };
// Gemini 3.6–3.8 Flash: Google's price from 2027-01-01, as its page lists it on
// 2026-12-28. The launch price, $0.75/$3.75, ends on 2026-12-31.
const GEMINI_FLASH_3X = { input: 1.50, output: 7.50, context: 1_048_576 };
const GEMINI_35_FLASH = { input: 1.50, output: 9.00, context: 1_000_000 }; // deprecated, last checked 2026-10-07
const GEMINI_31_FLASH_LITE = { input: 0.25, output: 1.50, context: 1_048_576 };
const GROK_BUILD = {
  input: 1.00, output: 2.00, context: 256_000,
  longContextThreshold: 200_000, longContextInput: 2.00, longContextOutput: 4.00,
};
// OpenAI: prompts over 272K input tokens are billed at the long-context rate
// (2x input, 1.5x output) for the whole request. GPT-5.4 mini and nano take at
// most 272K input tokens, so they have no long-context rate.
const OPENAI_LONG = 272_000;
const GPT_62_ASTRA = { input: 8.00, output: 40.00, context: 1_050_000, longContextThreshold: OPENAI_LONG, longContextInput: 16.00, longContextOutput: 60.00 }; // 6.2 and 6.3
const GPT_61_TERRA = { input: 1.00, output: 5.00, context: 1_050_000, longContextThreshold: OPENAI_LONG, longContextInput: 2.00, longContextOutput: 7.50 };
const GPT_6_ASTRA = { input: 10.00, output: 50.00, context: 1_050_000, longContextThreshold: OPENAI_LONG, longContextInput: 20.00, longContextOutput: 75.00 };
const GPT_6_SOL = { input: 2.00, output: 10.00, context: 1_050_000, longContextThreshold: OPENAI_LONG, longContextInput: 4.00, longContextOutput: 15.00 };
const GPT_6_LUNA = { input: 0.10, output: 0.50, context: 1_050_000, longContextThreshold: OPENAI_LONG, longContextInput: 0.20, longContextOutput: 0.75 };
// GPT-5.6 Sol: the $4/$20 promotion is over; the page lists $5/$30 (2026-12-28).
const GPT_SOL = { input: 5.00, output: 30.00, context: 1_050_000, longContextThreshold: OPENAI_LONG, longContextInput: 10.00, longContextOutput: 45.00 };
const GPT_TERRA = { input: 2.00, output: 12.00, context: 1_050_000, longContextThreshold: OPENAI_LONG, longContextInput: 4.00, longContextOutput: 18.00 };
const GPT_LUNA = { input: 0.20, output: 1.20, context: 1_050_000, longContextThreshold: OPENAI_LONG, longContextInput: 0.40, longContextOutput: 1.80 };
const GPT_54 = { input: 2.50, output: 15.00, context: 1_050_000, longContextThreshold: OPENAI_LONG, longContextInput: 5.00, longContextOutput: 22.50 };
const GPT_54_MINI = { input: 0.75, output: 4.50, context: 400_000 };
const GPT_54_NANO = { input: 0.20, output: 1.25, context: 400_000 };
// NVIDIA Nemotron on Nebius Token Factory. Prices and context windows are
// exactly what the API reports (GET /v1/models?verbose=true, 2026-10-08).
const NEMOTRON_ULTRA = { input: 1.00, output: 3.00, context: 1_048_576 };
const NEMOTRON_SUPER = { input: 0.30, output: 0.90, context: 262_144 };
const NEMOTRON_NANO = { input: 0.06, output: 0.24, context: 262_144 };
const NEMOTRON_LIGHTNING = { input: 0.06, output: 0.24, context: 1_048_576 };

// Prices as of 2026-12-28 — first-party pages:
//   platform.claude.com/docs/en/about-claude/pricing (+ models/overview for context)
//   developers.openai.com/api/docs/pricing (+ api/docs/models/<id>)
//   docs.x.ai/developers/pricing (+ developers/models)
//   aistudio.google.com/docs/pricing (ai.google.dev/gemini-api/docs/pricing redirects there)
//   nebius.com/services/token-factory/models/nvidia-nemotron-models-inference
const ASOF = '2026-12-28';
// The last check of an entry the provider no longer prices (see `deprecated`).
const ASOF_PREV = '2026-10-07';
const ASOF_PREV_NEBIUS = '2026-10-08';

function e(provider: string, tier: Tier, price: Price, gen: number): CatalogEntry {
  return { provider, tier, gen, asOf: ASOF, ...price };
}

/**
 * An entry the provider no longer prices: last checked price, kept with its date.
 * `checked` is that date when the provider names the model it now bills instead.
 */
function retired(entry: CatalogEntry, reason: string, checked?: string): CatalogEntry {
  return { ...entry, asOf: checked ?? (entry.provider === 'Nebius' ? ASOF_PREV_NEBIUS : ASOF_PREV), deprecated: reason };
}

// Order is kept from the 1.6.6 MODELS table (new entries appended), so
// preflight()'s option ordering for equal costs doesn't move.
export const CATALOG: Record<string, CatalogEntry> = {
  // Anthropic — live names + generic aliases (same rates)
  'claude-fable-5.2':  e('Anthropic', 4, FABLE_52, 5.2),
  'claude-mythos-5.2': e('Anthropic', 4, FABLE_52, 5.2),
  'claude-fable-5.1':  e('Anthropic', 4, FABLE, 5.1),
  'claude-fable-5':    e('Anthropic', 4, FABLE, 5),
  'claude-mythos-5.1': e('Anthropic', 4, FABLE, 5.1),
  'claude-mythos-5':   e('Anthropic', 4, FABLE, 5),
  'claude-opus-5.6':   e('Anthropic', 3, OPUS_55, 5.6),
  'claude-opus-5.5':   e('Anthropic', 3, OPUS_55, 5.5),
  'claude-opus-5':     e('Anthropic', 3, OPUS, 5),
  'claude-opus-4.8':   e('Anthropic', 3, OPUS, 4.8),
  'claude-opus':       e('Anthropic', 3, OPUS, 5),
  'claude-opus-4.7':   e('Anthropic', 3, OPUS, 4.7),
  'claude-opus-4.6':   e('Anthropic', 3, OPUS, 4.6),
  'claude-opus-4.5':   e('Anthropic', 3, OPUS_45, 4.5),
  'claude-sonnet-5.6': e('Anthropic', 2, SONNET, 5.6),
  'claude-sonnet-5.5': e('Anthropic', 2, SONNET, 5.5),
  'claude-sonnet-5':   e('Anthropic', 2, SONNET, 5),
  'claude-sonnet':     e('Anthropic', 2, SONNET, 5),
  'claude-sonnet-4.6': e('Anthropic', 2, SONNET_4X, 4.6),
  'claude-sonnet-4.5': e('Anthropic', 2, SONNET_45, 4.5),
  'claude-haiku-5.5':  e('Anthropic', 1, HAIKU_55, 5.5),
  'claude-haiku-4.5':  e('Anthropic', 1, HAIKU, 4.5),
  'claude-haiku':      e('Anthropic', 1, HAIKU, 4.5),
  // xAI — flagship 4.6, cheap same-provider 4.3. 4.20 / fast are aliases.
  'grok-4.7':          e('xAI', 3, GROK_46, 4.7),
  'grok-4.6':          e('xAI', 3, GROK_46, 4.6),
  'grok-4.5':          e('xAI', 3, GROK_46, 4.5),
  'grok-build-0.1':    retired(e('xAI', 2, GROK_BUILD, 4.7), 'no longer on docs.x.ai pricing or models pages (2026-11-20)'),
  'grok-4.3':          e('xAI', 2, GROK_43, 4.3),
  'grok-4.20':         e('xAI', 2, GROK_43, 4.3),
  'grok-4-1-fast':     retired(e('xAI', 2, GROK_43, 4.3), 'retired; xAI routes it to grok-4.3', ASOF),
  // Google
  'gemini-4-carbon':        e('Google', 4, GEMINI_CARBON, 4),
  'gemini-4-neon':          e('Google', 3, GEMINI_NEON, 4),
  'gemini-helium':          e('Google', 2, GEMINI_4_FAST, 4),
  'gemini-4-hydrogen':      e('Google', 2, GEMINI_4_FAST, 4),
  'gemini-3.1-pro':         retired(e('Google', 3, GEMINI_PRO, 3.1), 'not a Google model ID; Google lists gemini-3.1-pro-preview only (2026-11-20)'),
  'gemini-3.1-pro-preview': e('Google', 3, GEMINI_PRO, 3.1),
  'gemini-3.8-flash':       e('Google', 2, GEMINI_FLASH_3X, 3.8),
  'gemini-3.7-flash':       retired(e('Google', 2, GEMINI_FLASH_3X, 3.7), 'deprecated 2026-10-08; Google routes it to gemini-3.8-flash', ASOF),
  'gemini-3.6-flash':       e('Google', 2, GEMINI_FLASH_3X, 3.6),
  'gemini-3.5-flash':       retired(e('Google', 2, GEMINI_35_FLASH, 3.5), 'deprecated; Google routes it to gemini-3.6-flash'),
  'gemini-3.1-flash-lite':  e('Google', 1, GEMINI_31_FLASH_LITE, 3.1),
  'gemini-3.5-flash-lite':  e('Google', 1, GEMINI_FLASH, 3.5),
  'gemini-2.5-flash':       retired(e('Google', 2, GEMINI_FLASH, 2.5), 'deprecated; Google routes it to gemini-3.5-flash-lite, at its rates', ASOF),
  // OpenAI — live 5.6 ladder + GPT-6. 5.4 family kept as aliases (old prices).
  'gpt-6.3-astra':     e('OpenAI', 4, GPT_62_ASTRA, 6.3),
  'gpt-6.2-astra':     e('OpenAI', 4, GPT_62_ASTRA, 6.2),
  'gpt-6-astra':       e('OpenAI', 4, GPT_6_ASTRA, 6),
  'gpt-6.2-sol':       e('OpenAI', 3, GPT_6_SOL, 6.2),
  'gpt-6.1-sol':       e('OpenAI', 3, GPT_6_SOL, 6.1),
  'gpt-6-sol':         e('OpenAI', 3, GPT_6_SOL, 6),
  'gpt-6-luna':        e('OpenAI', 1, GPT_6_LUNA, 6),
  'gpt-5.6-sol':       e('OpenAI', 3, GPT_SOL, 5.6),
  'gpt-6.1-terra':     e('OpenAI', 2, GPT_61_TERRA, 6.1),
  'gpt-5.6-terra':     e('OpenAI', 2, GPT_TERRA, 5.6),
  'gpt-5.6-luna':      e('OpenAI', 1, GPT_LUNA, 5.6),
  'gpt-5.4':           e('OpenAI', 3, GPT_54, 5.4),
  'gpt-5.4-mini':      e('OpenAI', 2, GPT_54_MINI, 5.4),
  'gpt-5.4-nano':      e('OpenAI', 1, GPT_54_NANO, 5.4),
  // NVIDIA Nemotron, served and billed by Nebius Token Factory
  'nemotron-3-ultra':       e('Nebius', 3, NEMOTRON_ULTRA, 3),
  'nemotron-3-super':       retired(e('Nebius', 2, NEMOTRON_SUPER, 3), 'not priced on a Nebius page we can read (2026-11-20)'),
  'nemotron-3-nano':        e('Nebius', 1, NEMOTRON_NANO, 3),
  'nemotron-3.5-lightning': e('Nebius', 1, NEMOTRON_LIGHTNING, 3.5),
};

/**
 * Real API IDs that don't follow the table's naming → table keys.
 * Lowercased; canonicalModel() lowercases before looking here. The Nebius IDs
 * are the ones Token Factory lists (GET /v1/models, 2026-10-08).
 */
export const API_ALIASES: Record<string, string> = {
  'nvidia/nemotron-3-ultra-550b-a55b': 'nemotron-3-ultra',
  'nvidia/nemotron-3-super-120b-a12b': 'nemotron-3-super',
  'nvidia/nemotron-3_5-lightning': 'nemotron-3.5-lightning',
  'nvidia/nvidia-nemotron-3-nano-30b-a3b': 'nemotron-3-nano',
};

export interface CurrentModel {
  /** The plain name people can ask for: `claude-opus`, `gpt-sol`. */
  line?: string;
  /** The catalog key it means today. */
  model: string;
  /** Previous-generation: the name works, but decide() doesn't move a job to it. */
  nameOnly?: true;
  /** Limited availability, the whole line: a job is never moved to it, nor off it to another line at the same tier. */
  limited?: true;
}

/**
 * The models each provider recommends today — the one place a launch changes.
 * Add the model's price to CATALOG, then point its line here.
 *
 * quote(), decide(), hire(), preflight() and preflightRoute() read a plain
 * name through this table. MODELS and CATALOG do not: there `claude-opus`,
 * `claude-sonnet` and `claude-haiku` stay the pinned versions
 * `slash-tokens/auto` and the hosted proxy send and price live calls as.
 */
export const CURRENT: Record<string, CurrentModel[]> = {
  Anthropic: [
    { line: 'claude-fable', model: 'claude-fable-5.2' },
    { line: 'claude-mythos', model: 'claude-mythos-5.2', limited: true },
    { line: 'claude-opus', model: 'claude-opus-5.6' },
    { line: 'claude-sonnet', model: 'claude-sonnet-5.6' },
    { line: 'claude-haiku', model: 'claude-haiku-5.5' },
  ],
  OpenAI: [
    { line: 'gpt-astra', model: 'gpt-6.3-astra' },
    { line: 'gpt-sol', model: 'gpt-6.2-sol' },
    { line: 'gpt-terra', model: 'gpt-6.1-terra' },
    { line: 'gpt-luna', model: 'gpt-6-luna' },
  ],
  Google: [
    { line: 'gemini-carbon', model: 'gemini-4-carbon' },
    { line: 'gemini-neon', model: 'gemini-4-neon' },
    { line: 'gemini-helium', model: 'gemini-helium' },
    { line: 'gemini-hydrogen', model: 'gemini-4-hydrogen' },
    { line: 'gemini-flash-lite', model: 'gemini-3.5-flash-lite' },
    { model: 'gemini-3.1-flash-lite' }, // still stable, and Google's lowest price
    { line: 'gemini-flash', model: 'gemini-3.8-flash', nameOnly: true },
    { line: 'gemini-pro', model: 'gemini-3.1-pro-preview', nameOnly: true },
  ],
  xAI: [
    { line: 'grok', model: 'grok-4.7' },
    { model: 'grok-4.3' }, // xAI's lower-priced model; nothing newer at its tier
  ],
  Nebius: [
    { line: 'nemotron-ultra', model: 'nemotron-3-ultra' },
    { line: 'nemotron-lightning', model: 'nemotron-3.5-lightning' },
    { line: 'nemotron-nano', model: 'nemotron-3-nano' },
  ],
};

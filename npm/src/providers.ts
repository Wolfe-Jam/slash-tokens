import { canonicalModel } from './models.js';
import { CATALOG } from './catalog.js';
/**
 * Provider groups — single source of truth.
 *
 * Slash routing is always SAME-PROVIDER. Opus 5 → Haiku 4.5, Sol → Luna,
 * Grok 4.6 → 4.3, Gemini 3.1 Pro → 3.5 Flash-Lite, Nemotron Ultra → Lightning.
 * Never cross-provider.
 *
 * Order inside a group matters when two models share a price: the first
 * strictly-cheaper hit wins (findCheapestRoute / preflightRoute).
 */

export const PROVIDER_MODELS: Record<string, string[]> = {
  Anthropic: [
    'claude-fable-5.2', 'claude-mythos-5.2',
    'claude-fable-5.1', 'claude-fable-5', 'claude-mythos-5.1', 'claude-mythos-5',
    'claude-opus-5', 'claude-opus', 'claude-opus-4.8', 'claude-opus-4.7',
    'claude-opus-4.6', 'claude-opus-4.5', 'claude-opus-5.6', 'claude-opus-5.5',
    'claude-sonnet-4.6', 'claude-sonnet-4.5',
    'claude-sonnet-5.6', 'claude-sonnet-5.5', 'claude-sonnet-5', 'claude-sonnet',
    'claude-haiku', 'claude-haiku-4.5', 'claude-haiku-5.5',
  ],
  OpenAI: [
    'gpt-6.3-astra', 'gpt-6.2-astra', 'gpt-6-astra',
    'gpt-5.6-sol', 'gpt-5.6-terra',
    'gpt-5.4', 'gpt-6.2-sol', 'gpt-6.1-sol', 'gpt-6-sol', 'gpt-6.1-terra', 'gpt-5.4-mini', 'gpt-5.4-nano',
    'gpt-5.6-luna', 'gpt-6-luna',
  ],
  xAI: ['grok-4.7', 'grok-4.6', 'grok-4.5', 'grok-4.3', 'grok-4.20', 'grok-4-1-fast', 'grok-build-0.1'],
  Google: [
    'gemini-4-carbon', 'gemini-4-neon', 'gemini-helium', 'gemini-4-hydrogen',
    'gemini-3.1-pro', 'gemini-3.1-pro-preview',
    'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash',
    'gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-3.1-flash-lite',
  ],
  // NVIDIA Nemotron on Nebius Token Factory. Lightning and Nano share a price;
  // Lightning is listed first (larger context), so it wins the tie.
  Nebius: ['nemotron-3-ultra', 'nemotron-3-super', 'nemotron-3.5-lightning', 'nemotron-3-nano'],
};

// A catalog entry not placed above joins the end of its provider's group, so a
// new model needs no line here.
for (const [model, { provider }] of Object.entries(CATALOG)) {
  const group = (PROVIDER_MODELS[provider] ??= []);
  if (!group.includes(model)) group.push(model);
}

/**
 * Priced and grouped, but never a routing TARGET: specialised models a general
 * call shouldn't be moved to (grok-build-0.1 is a coding-agent model).
 */
export const NOT_ROUTE_TARGETS: ReadonlySet<string> = new Set(['grok-build-0.1']);

/**
 * Models `slash-tokens/auto` may rewrite a live request TO. Frozen at the
 * 1.6.5 set so a release never changes where production calls go by itself:
 * models added since (GPT-6, Gemini 3.1 Flash-Lite / 3.6–3.8 Flash, Grok
 * 4.7 / 4.5, Claude 5.5 / Fable, Nemotron …) are priced and shown by
 * preflight() / preflightRoute() / decide(). Kept frozen in 1.7.0 (decided
 * 2026-10-08); moving it is its own, announced release.
 */
export const AUTO_ROUTE_TARGETS: ReadonlySet<string> = new Set([
  'claude-opus-5', 'claude-opus', 'claude-opus-4.7', 'claude-sonnet-5', 'claude-sonnet',
  'claude-haiku', 'claude-haiku-4.5',
  'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.4', 'gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-5.6-luna',
  'grok-4.6', 'grok-4.3', 'grok-4.20', 'grok-4-1-fast',
  'gemini-3.1-pro', 'gemini-3.5-flash-lite', 'gemini-2.5-flash',
]);

export function providerOf(model: string): string | null {
  const id = canonicalModel(model);
  for (const [provider, models] of Object.entries(PROVIDER_MODELS)) {
    if (models.includes(id)) return provider;
  }
  return null;
}

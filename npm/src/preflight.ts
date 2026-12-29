import { slash, calibrate } from './slash.js';
import { getModel, MODELS, effectiveRate, type ModelInfo, isDeprecated } from './models.js';
import { PROVIDER_MODELS, NOT_ROUTE_TARGETS } from './providers.js';
import { shouldRoute } from './config.js';
import { LINES, isAllowed, isLimited, resolveModel, unknownModelMessage } from './lines.js';

export interface Alternative {
  model: string;
  cost: number;
  salvaged: number;
  salvagePercent: number;
}

export interface PreflightResult {
  tokens: number;
  cost: number;
  fits: boolean;
  model: string;
  context: number;
  utilization: number;
  options: Alternative[];
  /** The model priced: a plain name (`claude-opus`) resolves to the recommended one. */
  resolved: string;
  /** Set when the model isn't in the price table: the cost is an estimate, and no options are compared. */
  estimated?: string;
}

/**
 * Compute cost of a prompt of `tokens` tokens on the given ModelInfo.
 * Uses input-token price only (output is not known at preflight time).
 * Rounded to 6 decimals. Goes through effectiveRate() so a long-context
 * model (currently only Grok, over 200K tokens) isn't silently costed at
 * its base rate — fixed 2026-08-23.
 */
function computeCost(tokens: number, info: ModelInfo): number {
  const rate = effectiveRate(tokens, info);
  return Math.round(((tokens / 1_000_000) * rate.input) * 1_000_000) / 1_000_000;
}

function buildAlternative(model: string, originalCost: number, tokens: number, info: ModelInfo): Alternative {
  const altCost = computeCost(tokens, info);
  return {
    model,
    cost: altCost,
    salvaged: Math.round((originalCost - altCost) * 1_000_000) / 1_000_000,
    salvagePercent:
      originalCost > 0 ? Math.round(((originalCost - altCost) / originalCost) * 10000) / 100 : 0,
  };
}

/**
 * Analysis tool — returns ALL cheaper models across ALL providers.
 *
 * Use this to SHOW developers what their alternatives are, regardless of
 * whether Slash would actually route there. For the cheapest same-provider
 * model that fits, use `preflightRoute()`.
 *
 * TEST-NOTE (critical):
 *   - `options` is intentionally cross-provider — this is an analysis tool.
 *   - `options[0]` is NOT the routing decision. Using it as such is a bug.
 *   - See `preflightRoute()` for the same-provider routing decision.
 *   - A test should assert that preflight().options may contain cross-provider
 *     entries (e.g. given model='claude-opus', options[0]?.model CAN be 'grok-...').
 */
export function preflight(content: string, model: string): PreflightResult {
  const found = resolveModel(model);
  if (!found) throw new Error(unknownModelMessage(model));
  const { model: resolved, entry: info, estimated } = found;
  const raw = slash(content);
  const tokens = calibrate(raw, resolved);

  const cost = computeCost(tokens, info);
  const fits = estimated !== undefined || tokens <= info.context;
  const utilization = Math.round((tokens / info.context) * 10000) / 10000;

  const options: Alternative[] = estimated ? [] : Object.entries(MODELS)
    .filter(([m]) => m !== model && m !== resolved)
    .map(([m, v]): [string, ModelInfo] => [m, LINES[m] ? MODELS[LINES[m]] : v])
    .map(([m, v]) => ({ m, v, t: calibrate(raw, LINES[m] ?? m) })) // each model on its own count
    .filter(({ v, t }) => v.context >= t)
    .map(({ m, v, t }) => buildAlternative(m, cost, t, v))
    .filter(o => o.salvaged > 0)
    .sort((a, b) => a.cost - b.cost);

  return { tokens, cost, fits, model, context: info.context, utilization, options, resolved, ...(estimated && { estimated }) };
}

/**
 * Routing decision — the cheapest same-provider model that fits.
 *
 * Returns the single cheapest SAME-PROVIDER alternative that fits the prompt,
 * or null if no cheaper same-provider option exists (or model unknown,
 * or model's provider unknown).
 *
 * It considers every priced model. `slash-tokens/auto` and the mcpaas-cf proxy
 * rewrite live calls only to their frozen 1.6.5 targets (AUTO_ROUTE_TARGETS),
 * so for newer models this can name a cheaper model than /auto would use
 * (e.g. gpt-5.6-sol → gpt-6-luna here, gpt-5.4-nano in /auto).
 *
 * TEST-NOTE (critical, must never regress):
 *   - Same-provider only. `preflightRoute('hello', 'claude-opus')` must NEVER
 *     return a model outside Anthropic. Add a test that asserts this for every
 *     canonical model in PROVIDER_MODELS.
 *   - Returns null when: model unknown, provider unknown, or no cheaper same-
 *     provider alternative exists. Null is a valid result ("PASS, no route").
 *   - Cheapest SAME-PROVIDER alternative that fits the prompt, by cost for
 *     this prompt. When two costs round to the same value (tiny prompts),
 *     the lower input list price wins.
 *   - Respects the same init() config gates as intercept.ts findCheapestRoute: shouldRoute()
 *     (init({route: false}) must make this always return null, matching
 *     patchFetch() never routing) and isModelAllowed() (init({models: [...]})
 *     must exclude any candidate not in that list, matching
 *     findCheapestRoute's real filtering). Fixed 2026-08-23 — this
 *     function used to ignore both, so a call site previewing "what will
 *     Slash route to" via preflightRoute() would show a route recommendation
 *     that real traffic through patchFetch() would never actually take
 *     under the same config, silently breaking the "matches exactly" promise.
 */
export function preflightRoute(content: string, model: string): Alternative | null {
  if (!shouldRoute()) return null;

  const found = resolveModel(model);
  if (!found || found.estimated) return null; // no checked price to compare with
  const { model: self, entry: info } = found;
  const raw = slash(content);
  const tokens = calibrate(raw, self);

  const providerModels = PROVIDER_MODELS[info.provider];
  if (!providerModels) return null;

  const originalCost = computeCost(tokens, info);

  let cheapest: Alternative | null = null;
  for (const m of providerModels) {
    if (m === self) continue;
    if (NOT_ROUTE_TARGETS.has(m)) continue;        // specialised: never a target
    if (LINES[m]) continue;                       // a plain name, listed under its version
    if (isLimited(m)) continue;                   // not every account can call it
    if (!isAllowed(m)) continue;                  // user excluded this model
    if (isDeprecated(m)) continue;                // the provider no longer prices it
    const altInfo = getModel(m);
    if (!altInfo) continue;
    const altTokens = calibrate(raw, m);          // its own count: a long prompt can cross its higher rate
    if (altTokens > altInfo.context) continue;    // doesn't fit
    if (altInfo.input >= info.input) continue;    // not cheaper

    const alt = buildAlternative(m, originalCost, altTokens, altInfo);
    if (alt.cost > originalCost) continue;        // more tokens can cost more at a lower list price
    // Tiny prompts round costs to the same value; break ties on the list price
    // so the genuinely cheaper model wins (gpt-5.6-sol → gpt-6-luna, not 5.4-nano).
    if (!cheapest || alt.cost < cheapest.cost ||
        (alt.cost === cheapest.cost && altInfo.input < (getModel(cheapest.model)?.input ?? Infinity))) {
      cheapest = alt;
    }
  }

  return cheapest;
}

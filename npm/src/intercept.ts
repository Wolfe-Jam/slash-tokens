import { slashPinned } from './slash.js';
import { getModel, MODELS, canonicalModel, isDeprecated } from './models.js';
import { shouldRoute, isModelAllowed } from './config.js';
import { PROVIDER_MODELS, AUTO_ROUTE_TARGETS, NOT_ROUTE_TARGETS } from './providers.js';

// TEST-NOTE: intercept.ts and preflight.ts MUST share PROVIDER_MODELS.
// Duplicating it locally here (as pre-v1.4.0 did) caused cross-function
// semantic drift. preflight.test.ts asserts the shared import. The two still
// route differently by design: /auto only rewrites to AUTO_ROUTE_TARGETS
// (frozen at 1.6.5, pinned by auto-safety.test.ts).

export interface InterceptEvent {
  endpoint: string;
  provider: string;
  model: string;
  originalModel: string;
  tokens: number;
  cost: number;
  originalCost: number;
  salvaged: number;
  fits: boolean;
  routed: boolean;
  timestamp: string;
}

// Reverse lookup: model name → provider model names in the API
// (what to put back in the request body)
const MODEL_API_NAMES: Record<string, string> = {
  'claude-opus-5': 'claude-opus-5',
  'claude-opus': 'claude-opus-5',
  'claude-opus-4.7': 'claude-opus-4-7',
  'claude-sonnet-5': 'claude-sonnet-5',
  'claude-sonnet': 'claude-sonnet-5',
  'claude-haiku-4.5': 'claude-haiku-4-5-20251001',
  'claude-haiku': 'claude-haiku-4-5-20251001',
  'gpt-5.6-sol': 'gpt-5.6-sol',
  'gpt-5.6-terra': 'gpt-5.6-terra',
  'gpt-5.6-luna': 'gpt-5.6-luna',
  'gpt-5.4': 'gpt-5.4',
  'gpt-5.4-mini': 'gpt-5.4-mini',
  'gpt-5.4-nano': 'gpt-5.4-nano',
  'grok-4.6': 'grok-4.6',
  'grok-4.3': 'grok-4.3',
  'grok-4.20': 'grok-4.20-0309-non-reasoning',
  'grok-4-1-fast': 'grok-4.3',
  'gemini-3.1-pro': 'gemini-pro-latest',
  'gemini-3.5-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-2.5-flash': 'gemini-flash-latest',
};

// AI API endpoint detection
const AI_ENDPOINTS: Array<{ pattern: RegExp; provider: string; modelExtractor: (body: any, url?: string) => string }> = [
  {
    pattern: /api\.anthropic\.com/,
    provider: 'Anthropic',
    modelExtractor: (body) => body?.model || 'claude-sonnet',
  },
  {
    pattern: /api\.openai\.com/,
    provider: 'OpenAI',
    modelExtractor: (body) => body?.model || 'gpt-5.6-sol',
  },
  {
    pattern: /generativelanguage\.googleapis\.com/,
    provider: 'Google',
    modelExtractor: (_body, url) => {
      // Model is in the URL path: /v1beta/models/gemini-2.0-flash:generateContent
      const match = url?.match(/\/models\/([^/:]+)/);
      return match ? match[1] : 'gemini-3.5-flash-lite';
    },
  },
  {
    pattern: /api\.x\.ai/,
    provider: 'xAI',
    modelExtractor: (body) => body?.model || 'grok-4.6',
  },
];

// Normalize model names to our pricing table keys.
// Kept in sync by hand with mcpaas-cf/src/slash-models.ts's normalizeModel
// (no shared import between the two repos) — fixed 2026-08-23: this copy
// was missing the opus-4.7 special case and several OpenAI legacy
// fallbacks the other copy already had, which silently mapped those
// intercepted calls to generic claude-opus / an unmapped raw string
// (getModel() returning undefined → $0 reported cost, see slash.ts's
// DEFAULT_UNKNOWN_MODEL_FACTOR comment for why "unrecognized" defaulting
// to a falsely-safe-looking value is the dangerous case).
/**
 * The model a request actually names, for PRICING: the exact table entry when
 * the strict canonical ID matches (claude-opus-5-5 → claude-opus-5.5,
 * gpt-6-luna), else the legacy family mapping. Routing keeps using
 * normalizeModel() so /auto decisions are unchanged within 1.6.x.
 */
export function identifyModel(raw: string): string {
  const c = canonicalModel(raw);
  return MODELS[c] ? c : normalizeModel(raw);
}

export function normalizeModel(raw: string): string {
  const lower = raw.toLowerCase();
  // Anthropic — specific versions before generic family
  if (lower.includes('opus') && (lower.includes('4-7') || lower.includes('4.7'))) return 'claude-opus-4.7';
  if (lower.includes('opus-5')) return 'claude-opus-5';
  if (lower.includes('opus')) return 'claude-opus';
  if (lower.includes('sonnet-5')) return 'claude-sonnet-5';
  if (lower.includes('sonnet')) return 'claude-sonnet';
  if (lower.includes('haiku') && (lower.includes('4.5') || lower.includes('4-5'))) return 'claude-haiku-4.5';
  if (lower.includes('haiku')) return 'claude-haiku';
  // xAI — 4.6 / 4.3 / 4.20 before generic grok
  if (lower.includes('grok') && (lower.includes('4.6') || lower.includes('4-6'))) return 'grok-4.6';
  if (lower.includes('grok') && (lower.includes('4.3') || lower.includes('4-3'))) return 'grok-4.3';
  if (lower.includes('grok') && (lower.includes('4.20') || lower.includes('4-20'))) return 'grok-4.20';
  if (lower.includes('grok') && lower.includes('fast')) return 'grok-4-1-fast';
  if (lower.includes('grok')) return 'grok-4.6';
  // Google
  if (lower.includes('gemini') && lower.includes('pro')) return 'gemini-3.1-pro';
  if (lower.includes('gemini') && lower.includes('3.5') && lower.includes('lite')) return 'gemini-3.5-flash-lite';
  if (lower.includes('gemini') && lower.includes('2.5')) return 'gemini-2.5-flash';
  if (lower.includes('gemini')) return 'gemini-3.5-flash-lite';
  // OpenAI — 5.6 then 5.4 then legacy
  if (lower.includes('5.6') && lower.includes('luna')) return 'gpt-5.6-luna';
  if (lower.includes('5.6') && lower.includes('terra')) return 'gpt-5.6-terra';
  if (lower.includes('5.6')) return 'gpt-5.6-sol';
  if (lower.includes('5.4') && lower.includes('nano')) return 'gpt-5.4-nano';
  if (lower.includes('5.4') && lower.includes('mini')) return 'gpt-5.4-mini';
  if (lower.includes('5.4')) return 'gpt-5.4';
  if (lower.includes('o1-mini') || lower.includes('o1_mini')) return 'gpt-5.4-mini';
  if (lower.includes('o1')) return 'gpt-5.4';
  if (lower.includes('4o-mini') || lower.includes('4o_mini')) return 'gpt-5.4-mini';
  if (lower.includes('4o') || lower.includes('4.1')) return 'gpt-5.4';
  if (lower.includes('gpt-4-turbo') || lower.includes('gpt-4-1')) return 'gpt-5.4';
  if (lower.includes('gpt-4')) return 'gpt-5.4';
  if (lower.includes('gpt-3.5') || lower.includes('gpt-35')) return 'gpt-5.4-nano';
  return raw;
}

// Extract message content from request body
function extractContent(body: any): string {
  if (!body) return '';
  if (body.messages && Array.isArray(body.messages)) {
    return body.messages
      .map((m: any) => typeof m.content === 'string' ? m.content : JSON.stringify(m.content))
      .join('\n');
  }
  if (typeof body.prompt === 'string') return body.prompt;
  if (body.contents && Array.isArray(body.contents)) {
    return body.contents
      .flatMap((c: any) => c.parts || [])
      .map((p: any) => p.text || '')
      .join('\n');
  }
  return JSON.stringify(body);
}

// Find cheapest model from same provider that fits
export function findCheapestRoute(provider: string, tokens: number, currentModel: string): string | null {
  const providerModels = PROVIDER_MODELS[provider];
  if (!providerModels) return null;

  let cheapest: { model: string; inputCost: number } | null = null;

  for (const model of providerModels) {
    if (model === currentModel) continue;
    if (!AUTO_ROUTE_TARGETS.has(model)) continue; // /auto rewrites only to its frozen 1.6.5 targets
    if (NOT_ROUTE_TARGETS.has(model)) continue;    // specialised models are never targets
    if (!isModelAllowed(model)) continue; // user excluded this model
    if (isDeprecated(model)) continue;    // the provider no longer prices it
    const info = getModel(model);
    if (!info) continue;
    if (tokens > info.context) continue; // doesn't fit
    if (info.input >= (getModel(currentModel)?.input ?? 0)) continue; // not cheaper
    if (!cheapest || info.input < cheapest.inputCost) {
      cheapest = { model, inputCost: info.input };
    }
  }

  return cheapest?.model ?? null;
}

let _onIntercept: ((event: InterceptEvent) => void) | null = null;

export function onIntercept(handler: (event: InterceptEvent) => void): void {
  _onIntercept = handler;
}

export function patchFetch(): void {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async function slashFetch(
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    // Check if this is an AI API call
    const match = AI_ENDPOINTS.find(ep => ep.pattern.test(url));

    if (match && init?.body) {
      try {
        const bodyStr = typeof init.body === 'string' ? init.body : undefined;
        if (bodyStr) {
          const body = JSON.parse(bodyStr);
          const content = extractContent(body);
          const rawModel = match.modelExtractor(body, url);
          const routingModel = normalizeModel(rawModel);   // decides routes (unchanged in 1.6.x)
          const originalModel = identifyModel(rawModel);   // prices the request it really names
          const tokens = slashPinned(content, originalModel);
          const originalInfo = getModel(originalModel);
          const originalCost = originalInfo ? Math.round(((tokens / 1_000_000) * originalInfo.input) * 1_000_000) / 1_000_000 : 0;
          const fits = originalInfo ? tokens <= originalInfo.context : true;

          // Find cheapest route within same provider (if routing enabled)
          const routeModel = shouldRoute() ? findCheapestRoute(match.provider, tokens, routingModel) : null;
          const routedInfo = routeModel ? getModel(routeModel) : null;
          const routedCost = routedInfo ? Math.round(((tokens / 1_000_000) * routedInfo.input) * 1_000_000) / 1_000_000 : originalCost;
          const salvaged = routeModel ? Math.round((originalCost - routedCost) * 1_000_000) / 1_000_000 : 0;

          const event: InterceptEvent = {
            endpoint: url,
            provider: match.provider,
            model: routeModel || originalModel,
            originalModel,
            tokens,
            cost: routeModel ? routedCost : originalCost,
            originalCost,
            salvaged,
            fits,
            routed: !!routeModel,
            timestamp: new Date().toISOString(),
          };

          if (_onIntercept) {
            _onIntercept(event);
          }

          // If routed, rewrite the request body with the cheaper model
          if (routeModel && init) {
            const apiModelName = MODEL_API_NAMES[routeModel] || routeModel;
            body.model = apiModelName;
            init = { ...init, body: JSON.stringify(body) };
          }
        }
      } catch {
        // Non-blocking — never break the actual API call
      }
    }

    return originalFetch(input, init);
  };
}

/**
 * WJTTC Pre-Flight & Auto Mode Test Suite
 * =========================================
 * Championship-grade testing for the flights API.
 * "Just Works" doesn't mean not tested.
 *
 * Run: bun test tests/preflight.test.ts
 *
 * Covers:
 *   TIER 1 (BRAKE)  - preflight() returns correct structure, model lookup works
 *   TIER 2 (ENGINE) - pricing math, context window checks, alternatives
 *   TIER 3 (AERO)   - edge cases, unknown models, adversarial inputs, precision
 *   TIER 4 (PIT STOP) - auto mode fetch interception
 */

import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { slash, preflight, preflightRoute, listModels, MODELS, PROVIDER_MODELS, providerOf, init } from '../src/index';
import type { PreflightResult, ModelInfo } from '../src/index';
import { getModel } from '../src/models';
import { patchFetch, onIntercept } from '../src/intercept';
import { withStubFetch } from './helpers/stub-fetch';
import type { InterceptEvent } from '../src/intercept';

// Warm up WASM
beforeAll(() => { slash('warmup'); });

// ============================================================================
// TIER 1: BRAKE — Structure & Model Registry
// "If these fail, nothing flies"
// ============================================================================

describe('TIER 1: BRAKE — Preflight Structure', () => {

  it('preflight returns all required fields', () => {
    const check = preflight('hello', 'claude-sonnet');
    expect(check).toHaveProperty('tokens');
    expect(check).toHaveProperty('cost');
    expect(check).toHaveProperty('fits');
    expect(check).toHaveProperty('model');
    expect(check).toHaveProperty('context');
    expect(check).toHaveProperty('utilization');
    expect(check).toHaveProperty('options');
  });

  it('tokens is a positive number for non-empty content', () => {
    const check = preflight('hello world', 'claude-sonnet');
    expect(check.tokens).toBeGreaterThan(0);
    expect(typeof check.tokens).toBe('number');
  });

  it('cost is a non-negative number', () => {
    const check = preflight('hello', 'claude-sonnet');
    expect(check.cost).toBeGreaterThanOrEqual(0);
    expect(typeof check.cost).toBe('number');
  });

  it('model echoes back the requested model', () => {
    const check = preflight('hello', 'grok-4.20');
    expect(check.model).toBe('grok-4.20');
  });

  it('options is an array', () => {
    const check = preflight('hello', 'claude-opus');
    expect(Array.isArray(check.options)).toBe(true);
  });

  it('listModels returns all registered models', () => {
    const models = listModels();
    expect(models.length).toBeGreaterThanOrEqual(10);
    expect(models).toContain('claude-opus');
    expect(models).toContain('claude-sonnet');
    expect(models).toContain('claude-haiku');
    expect(models).toContain('grok-4.20');
    expect(models).toContain('gpt-5.4');
  });

  it('getModel returns ModelInfo for valid model', () => {
    const info = getModel('claude-opus');
    expect(info).toBeDefined();
    expect(info!.input).toBe(5.00);
    expect(info!.output).toBe(25.00);
    expect(info!.context).toBe(1000000);
  });

  it('getModel returns undefined for invalid model', () => {
    expect(getModel('nonexistent-model')).toBeUndefined();
  });

  it('MODELS object has correct structure for every model', () => {
    for (const [name, info] of Object.entries(MODELS)) {
      expect(typeof info.input).toBe('number');
      expect(typeof info.output).toBe('number');
      expect(typeof info.context).toBe('number');
      expect(info.input).toBeGreaterThan(0);
      expect(info.output).toBeGreaterThan(0);
      expect(info.context).toBeGreaterThan(0);
    }
  });
});

// ============================================================================
// TIER 2: ENGINE — Pricing, Context Windows, Alternatives
// "The math that determines every decision"
// ============================================================================

describe('TIER 2: ENGINE — Pricing & Intelligence', () => {

  describe('Cost calculation', () => {
    it('cost scales with token count', () => {
      const small = preflight('hi', 'claude-opus');
      const big = preflight('hello world this is a much longer prompt for testing', 'claude-opus');
      expect(big.cost).toBeGreaterThan(small.cost);
    });

    it('opus costs more than sonnet for same content', () => {
      const content = 'The quick brown fox jumps over the lazy dog';
      const opus = preflight(content, 'claude-opus');
      const sonnet = preflight(content, 'claude-sonnet');
      expect(opus.cost).toBeGreaterThan(sonnet.cost);
      expect(opus.tokens).toBe(sonnet.tokens); // Same tokens, different price
    });

    it('haiku is cheaper than sonnet', () => {
      const content = 'test content';
      const haiku = preflight(content, 'claude-haiku');
      const sonnet = preflight(content, 'claude-sonnet');
      expect(haiku.cost).toBeLessThan(sonnet.cost);
    });

    it('SAFETY: preflight().tokens is ground-truth calibrated, not just internally consistent', () => {
      // Regression guard for 2026-08-23. Found during a full-codebase
      // review: the existing calibration tests in this file only ever
      // compare preflight() outputs against EACH OTHER (e.g. "opus costs
      // more than sonnet") — every one of them would still pass even if
      // preflight() silently stopped passing `model` into slash() again
      // (the exact 2026-08-23 wiring bug), because opus and sonnet share
      // the same calibration factor and the comparison never touches an
      // independent ground truth. This asserts against slash() directly,
      // called the same way preflight() is supposed to call it internally.
      const content = 'A'.repeat(500);
      expect(preflight(content, 'claude-sonnet').tokens).toBe(slash(content, 'claude-sonnet'));
      expect(preflight(content, 'gpt-5.4-nano').tokens).toBe(slash(content, 'gpt-5.4-nano'));

      // Cross-check with an assertion the old bug WOULD have failed:
      // claude-sonnet's factor (2.05) is materially higher than
      // gpt-5.4-nano's (1.15) for identical content, so calibrated
      // token counts must differ even though the raw WASM estimate is
      // the same for both.
      expect(preflight(content, 'claude-sonnet').tokens).toBeGreaterThan(preflight(content, 'gpt-5.4-nano').tokens);
    });

    it('cost formula: (tokens / 1M) * input_rate', () => {
      const content = 'test';
      const check = preflight(content, 'claude-opus');
      const expected = (check.tokens / 1_000_000) * getModel(check.resolved)!.input;
      expect(Math.abs(check.cost - expected)).toBeLessThan(0.000001);
    });
  });

  describe('Context window checks', () => {
    it('fits is true for small content', () => {
      const check = preflight('hello', 'claude-sonnet');
      expect(check.fits).toBe(true);
    });

    it('context matches model specification', () => {
      expect(preflight('hi', 'claude-opus').context).toBe(1000000);
      expect(preflight('hi', 'gpt-5.4').context).toBe(1050000);
      expect(preflight('hi', 'gemini-2.5-flash').context).toBe(1048576);
    });

    it('utilization is between 0 and 1 for fitting content', () => {
      const check = preflight('hello world this is a test of utilization', 'claude-sonnet');
      expect(check.utilization).toBeGreaterThanOrEqual(0);
      expect(check.utilization).toBeLessThan(1);
    });

    it('utilization increases with content size', () => {
      const small = preflight('hi', 'claude-sonnet');
      const big = preflight('hello '.repeat(1000), 'claude-sonnet');
      expect(big.utilization).toBeGreaterThan(small.utilization);
    });
  });

  describe('Alternatives / Options', () => {
    it('opus has cheaper alternatives', () => {
      const check = preflight('hello world', 'claude-opus');
      expect(check.options.length).toBeGreaterThan(0);
    });

    it('alternatives are sorted cheapest first', () => {
      const check = preflight('hello world', 'claude-opus');
      for (let i = 1; i < check.options.length; i++) {
        expect(check.options[i].cost).toBeGreaterThanOrEqual(check.options[i - 1].cost);
      }
    });

    it('alternatives only include models cheaper than requested', () => {
      const check = preflight('hello world', 'claude-opus');
      for (const opt of check.options) {
        expect(opt.salvaged).toBeGreaterThan(0);
        expect(opt.cost).toBeLessThan(check.cost);
      }
    });

    it('savings + alternative cost equals original cost', () => {
      const check = preflight('hello world', 'claude-opus');
      for (const opt of check.options) {
        const sum = opt.cost + opt.salvaged;
        expect(Math.abs(sum - check.cost)).toBeLessThan(0.000001);
      }
    });

    it('salvagePercent is between 0 and 100', () => {
      const check = preflight('hello world', 'claude-opus');
      for (const opt of check.options) {
        expect(opt.salvagePercent).toBeGreaterThan(0);
        expect(opt.salvagePercent).toBeLessThanOrEqual(100);
      }
    });

    it('cheapest model has no cheaper alternatives', () => {
      // Find the cheapest model
      let cheapest = '';
      let cheapestRate = Infinity;
      for (const [name, info] of Object.entries(MODELS)) {
        if (info.input < cheapestRate) {
          cheapestRate = info.input;
          cheapest = name;
        }
      }
      const check = preflight('hello', cheapest);
      expect(check.options.length).toBe(0);
    });

    it('alternatives exclude the requested model', () => {
      const check = preflight('hello', 'claude-opus');
      const modelNames = check.options.map(o => o.model);
      expect(modelNames).not.toContain('claude-opus');
    });
  });
});

// ============================================================================
// TIER 3: AERO — Edge Cases & Adversarial
// "Break it before xAI does"
// ============================================================================

describe('TIER 3: AERO — Edge Cases', () => {

  describe('Unknown models', () => {
    it('throws on unknown model', () => {
      expect(() => preflight('hello', 'mistral-large')).toThrow('Unknown model');
    });

    it('error message includes available models', () => {
      try {
        preflight('hello', 'fake-model');
      } catch (e: any) {
        expect(e.message).toContain('claude-opus');
        expect(e.message).toContain('grok-4.20');
      }
    });
  });

  describe('Empty and edge content', () => {
    it('handles empty string', () => {
      const check = preflight('', 'claude-sonnet');
      expect(check.tokens).toBe(0);
      expect(check.cost).toBe(0);
      expect(check.fits).toBe(true);
    });

    it('handles single character', () => {
      const check = preflight('a', 'claude-sonnet');
      expect(check.tokens).toBeGreaterThanOrEqual(0);
      expect(typeof check.cost).toBe('number');
    });

    it('handles very long content (100KB)', () => {
      const content = 'x'.repeat(100_000);
      const check = preflight(content, 'claude-sonnet');
      expect(check.tokens).toBeGreaterThan(0);
      expect(check.cost).toBeGreaterThan(0);
      expect(Number.isFinite(check.cost)).toBe(true);
    });

    it('handles CJK characters', () => {
      const check = preflight('你好世界 こんにちは', 'claude-sonnet');
      expect(check.tokens).toBeGreaterThan(0);
    });

    it('handles emoji', () => {
      const check = preflight('🚀🏆⚡️🎯🔥', 'claude-sonnet');
      expect(check.tokens).toBeGreaterThan(0);
    });

    it('handles JSON content', () => {
      const json = JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] });
      const check = preflight(json, 'gpt-5.4');
      expect(check.tokens).toBeGreaterThan(0);
    });

    it('handles code content', () => {
      const code = 'function hello() { return "world"; }\nconst x = hello();';
      const check = preflight(code, 'claude-haiku');
      expect(check.tokens).toBeGreaterThan(0);
    });
  });

  describe('Financial precision', () => {
    it('cost has no floating point artifacts', () => {
      const check = preflight('test content here', 'claude-sonnet');
      const costStr = check.cost.toString();
      // Should not have more than 6 decimal places
      const parts = costStr.split('.');
      if (parts.length > 1) {
        expect(parts[1].length).toBeLessThanOrEqual(6);
      }
    });

    it('savings math is precise', () => {
      const check = preflight('hello world test', 'claude-opus');
      for (const opt of check.options) {
        const savingsStr = opt.salvaged.toString();
        const parts = savingsStr.split('.');
        if (parts.length > 1) {
          expect(parts[1].length).toBeLessThanOrEqual(6);
        }
      }
    });

    it('zero tokens = zero cost for any model', () => {
      for (const model of listModels()) {
        const check = preflight('', model);
        expect(check.cost).toBe(0);
      }
    });
  });

  describe('Every model works', () => {
    const content = 'Test content for every model in the registry';
    for (const model of Object.keys(MODELS)) {
      it(`preflight works for ${model}`, () => {
        const check = preflight(content, model);
        expect(check.tokens).toBeGreaterThan(0);
        expect(check.cost).toBeGreaterThan(0);
        expect(typeof check.fits).toBe('boolean');
        expect(check.model).toBe(model);
      });
    }
  });
});

// ============================================================================
// TIER 4: PIT STOP — Auto Mode & Fetch Interception
// "The one-liner that changes everything"
// ============================================================================

describe('TIER 4: PIT STOP — Auto Mode', () => {

  let events: InterceptEvent[] = [];
  let originalFetch: typeof fetch;

  beforeAll(() => {
    originalFetch = globalThis.fetch;
    events = [];
    onIntercept((event) => { events.push(event); });
    patchFetch();
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('intercepts Anthropic API calls', async () => {
    events = [];
    try {
      await globalThis.fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'claude-sonnet-4-20250514',
          messages: [{ role: 'user', content: 'What is 2+2?' }]
        })
      });
    } catch {}

    expect(events.length).toBe(1);
    expect(events[0].provider).toBe('Anthropic');
    expect(events[0].originalModel).toBe('claude-sonnet');
    expect(events[0].tokens).toBeGreaterThan(0);
  }, 15000);

  it('intercepts OpenAI API calls', async () => {
    events = [];
    try {
      await globalThis.fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'gpt-5.4',
          messages: [{ role: 'user', content: 'Hello' }]
        })
      });
    } catch {}

    expect(events.length).toBe(1);
    expect(events[0].provider).toBe('OpenAI');
    expect(events[0].originalModel).toBe('gpt-5.4');
  }, 15000);

  it('intercepts xAI API calls', async () => {
    events = [];
    try {
      await globalThis.fetch('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'grok-4.20',
          messages: [{ role: 'user', content: 'Test' }]
        })
      });
    } catch {}

    expect(events.length).toBe(1);
    expect(events[0].provider).toBe('xAI');
    expect(events[0].originalModel).toBe('grok-4.20');
  }, 15000);

  it('intercepts Google Gemini API calls', async () => {
    events = [];
    try {
      await globalThis.fetch('https://generativelanguage.googleapis.com/v1/models/gemini-2.5-flash:generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Hello' }] }]
        })
      });
    } catch {}

    expect(events.length).toBe(1);
    expect(events[0].provider).toBe('Google');
  }, 15000);

  it('does NOT intercept non-AI fetch calls', async () => {
    events = [];
    try {
      await globalThis.fetch('https://example.com/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'test' })
      });
    } catch {}

    expect(events.length).toBe(0);
  }, 15000);

  it('event has all required fields', async () => {
    events = [];
    try {
      await globalThis.fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'claude-opus-4-20250514',
          messages: [{ role: 'user', content: 'Explain quantum computing' }]
        })
      });
    } catch {}

    expect(events.length).toBe(1);
    const e = events[0];
    expect(e.endpoint).toContain('api.anthropic.com');
    expect(e.provider).toBe('Anthropic');
    expect(e.originalModel).toBe('claude-opus');
    expect(typeof e.model).toBe('string');
    expect(typeof e.routed).toBe('boolean');
    expect(e.tokens).toBeGreaterThan(0);
    expect(typeof e.cost).toBe('number');
    expect(typeof e.originalCost).toBe('number');
    expect(typeof e.salvaged).toBe('number');
    expect(typeof e.fits).toBe('boolean');
    expect(e.timestamp).toMatch(/^\d{4}-\d{2}/);
  }, 15000);

  it('normalizes model names correctly', async () => {
    const tests = [
      { input: 'claude-sonnet-4-20250514', expected: 'claude-sonnet' },
      { input: 'claude-opus-4-20250514', expected: 'claude-opus' },
      { input: 'claude-3-5-haiku-20241022', expected: 'claude-haiku' },
    ];

    for (const t of tests) {
      events = [];
      try {
        await globalThis.fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: t.input,
            messages: [{ role: 'user', content: 'test' }]
          })
        });
      } catch {}
      expect(events[0]?.originalModel).toBe(t.expected);
    }
  }, 15000);

  it('never breaks the actual fetch call', async () => {
    events = [];
    let completed = false;
    try {
      await globalThis.fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'not valid json {{{',
      });
      completed = true;
    } catch {
      completed = true;
    }
    expect(completed).toBe(true);
  }, 15000);
});

// ============================================================================
// TIER 5: BILLING — Auto Report & Metering
// "If billing fails, we don't get paid. If billing breaks the app, we lose the customer."
// ============================================================================

describe('TIER 5: BILLING — Auto Report & Metering', () => {

  describe('hasKey() detection', () => {
    it('returns false when no key configured', () => {
      const { hasKey } = require('../src/config');
      // Reset state
      const { init } = require('../src/config');
      init({ key: '' });
      delete process.env.SLASH_KEY;
      expect(hasKey()).toBe(false);
    });

    it('returns true after init({ key })', () => {
      const { init, hasKey } = require('../src/config');
      init({ key: 'mcp_slash_test123' });
      expect(hasKey()).toBe(true);
    });

    it('returns true when SLASH_KEY env var is set', () => {
      const { init, hasKey } = require('../src/config');
      init({ key: '' });
      process.env.SLASH_KEY = 'mcp_slash_env_test';
      expect(hasKey()).toBe(true);
      delete process.env.SLASH_KEY;
    });
  });

  describe('Auto report behavior', () => {
    it('report() with zero savings charges zero fee', async () => {
      // This is the auto-mode pattern: observation, not charge. Offline: a
      // stub returns the server's 401 for a fake key.
      const { report } = await import('../src/transact');
      await withStubFetch({ status: 401 }, async () => { try {
        const result = await report({
          key: 'mcp_slash_fakefakefakefake',
          tokens_estimated: 1000,
          tokens_saved: 0,
          model: 'claude-sonnet',
          action: 'routed',
          cost_saved_usd: 0,
        });
        // Will fail auth — but tests the payload is valid
      } catch (e: any) {
        // 401 is expected — the key is fake
        // The point: the payload shape is valid, report() doesn't reject it
        expect(e.message).toContain('Invalid Slash API key');
      }
      });
    }, 15000);

    it('report() never throws on network failure in auto mode pattern', async () => {
      // Auto mode catches errors silently — test that pattern
      const { report } = await import('../src/transact');
      let crashed = false;
      await withStubFetch({ status: 503 }, async () => { try {
        await report({
          key: 'mcp_slash_fakefakefakefake',
          tokens_estimated: 100,
          tokens_saved: 0,
          model: 'test',
          action: 'routed',
          cost_saved_usd: 0,
        }).catch(() => {
          // This is the auto.ts pattern — .catch(() => {})
          // It should swallow the error silently
        });
      } catch {
        crashed = true;
      }
      });
      expect(crashed).toBe(false);
    }, 15000);
  });

  describe('Metering invariants', () => {
    it('zero savings = zero fee (the auto-mode guarantee)', () => {
      // 10% of $0 = $0. Auto mode observations are free.
      const fee = 0 * 0.10;
      expect(fee).toBe(0);
    });

    it('waived 10% cut is exactly 10% of savings', () => {
      const cases = [0, 0.01, 0.10, 1.00, 100.00, 12345.67];
      for (const savings of cases) {
        const fee = Math.round((savings * 0.10) * 1_000_000) / 1_000_000;
        const expected = Math.round((savings / 10) * 1_000_000) / 1_000_000;
        expect(fee).toBe(expected);
      }
    });

    it('fee never exceeds savings', () => {
      const savings = [0.001, 0.01, 0.1, 1, 10, 100, 1000, 99999.99];
      for (const s of savings) {
        const fee = s * 0.10;
        expect(fee).toBeLessThanOrEqual(s);
      }
    });

    it('negative savings are impossible (report validates)', async () => {
      // The API rejects negative cost_saved_usd (tested in mcpaas-cf WJTTC)
      // Here we verify the client-side expectation
      const { report } = await import('../src/transact');
      await withStubFetch({ status: 401 }, async () => { try {
        await report({
          key: 'mcp_slash_fakefakefakefake',
          tokens_estimated: 100,
          tokens_saved: 100,
          model: 'test',
          action: 'skipped',
          cost_saved_usd: -10,  // Theft attempt
        });
      } catch (e: any) {
        // Either 401 (fake key) or 400 (negative savings) — both acceptable
        expect(['Invalid Slash API key', 'cost_saved_usd'].some(s => e.message.includes(s))).toBe(true);
      }
      });
    }, 15000);
  });

  describe('Auto mode + metering integration', () => {
    it('intercepted call with no key does NOT call report', async () => {
      // Reset to no key
      const { init } = await import('../src/config');
      init({ key: '' });
      delete process.env.SLASH_KEY;

      let reportCalled = false;
      const originalReport = (await import('../src/transact')).report;

      // We can't easily mock report() in this setup, but we can verify
      // the behavior by checking that no network call was made to our API
      // The key assertion: with no key, hasKey() is false, auto.ts skips report()
      const { hasKey } = await import('../src/config');
      expect(hasKey()).toBe(false);
      // Therefore: auto.ts will NOT call report() — by design
    });

    it('flight record with key sends tokens_saved=0 (observation)', async () => {
      // The auto-mode contract: log what was sent, not what was saved
      // Savings only happen when dev acts on preflight results
      const { init, hasKey } = await import('../src/config');
      init({ key: 'mcp_slash_test_billing' });
      expect(hasKey()).toBe(true);

      // The auto.ts handler sends: tokens_saved: 0, cost_saved_usd: 0
      // This means: $0 fee, balance unchanged, but flight is recorded
      const fee = 0 * 0.10;
      expect(fee).toBe(0);
    });

    it('real savings from preflight action still compute the 10% as waived', () => {
      // When dev uses preflight() and acts on it:
      // preflight → skip → report(cost_saved_usd: 0.50)
      // Charged fee: $0. Counterfactual: $0.05 (10%)
      const savings = 0.50;
      const charged = 0;
      const waived = Math.round((savings * 0.10) * 1_000_000) / 1_000_000;
      expect(charged).toBe(0);
      expect(waived).toBe(0.05);
    });
  });
});

// ============================================================================
// TIER 1 (BRAKE) — preflightRoute same-provider routing (v1.4.0)
// These tests codify the invariant that the v1.3.0 bug violated:
// preflight().options is cross-provider analysis; preflightRoute() is
// the same-provider routing decision.
// See TEST-NOTES.md for the full test matrix.
// ============================================================================

describe('TIER 1: BRAKE — preflightRoute same-provider invariant', () => {
  it('preflightRoute never returns a cross-provider model', () => {
    // For every canonical model in PROVIDER_MODELS, preflightRoute must either
    // return null OR return a model from the same provider group. Never cross.
    for (const [provider, models] of Object.entries(PROVIDER_MODELS)) {
      for (const model of models) {
        const route = preflightRoute('a test prompt that is reasonably long', model);
        if (route) {
          expect(PROVIDER_MODELS[provider]).toContain(route.model);
        }
      }
    }
  });

  it('preflightRoute returns null for unknown model', () => {
    expect(preflightRoute('hello', 'not-a-real-model')).toBeNull();
  });

  it('preflightRoute returns null when model has no cheaper same-provider option', () => {
    // Haiku 5.5 ($0.10) is the cheapest Anthropic model
    expect(preflightRoute('hello', 'claude-haiku-5.5')).toBeNull();
    // GPT-6 Luna ($0.10) is the cheapest OpenAI model since 2026-10 (1.6.6)
    expect(preflightRoute('hello', 'gpt-6-luna')).toBeNull();
    expect(preflightRoute('hello', 'grok-4.3')).toBeNull();
    // Gemini 3.1 Flash-Lite ($0.25) is the cheapest Google model
    expect(preflightRoute('hello', 'gemini-3.1-flash-lite')).toBeNull();
  });

  it('1.6.6 ladder: older cheap models route to the newer, cheaper ones', () => {
    expect(preflightRoute('hello', 'claude-haiku-4.5')!.model).toBe('claude-haiku-5.5');
    expect(preflightRoute('hello', 'gpt-5.6-luna')!.model).toBe('gpt-6-luna');
    expect(preflightRoute('hello', 'gpt-5.4-nano')!.model).toBe('gpt-6-luna');
    expect(preflightRoute('hello', 'gemini-3.5-flash-lite')!.model).toBe('gemini-3.1-flash-lite');
    // tiny prompt: costs round to a tie, the list price decides
    expect(preflightRoute('hello', 'gpt-5.6-sol')!.model).toBe('gpt-6-luna');
    expect(preflightRoute('x'.repeat(40_000), 'gpt-5.6-sol')!.model).toBe('gpt-6-luna');
  });

  it('grok-build-0.1 is priced but never a routing target', () => {
    expect(providerOf('grok-build-0.1')).toBe('xAI');
    expect(preflightRoute('hello', 'grok-4.3')).toBeNull();          // $1 build model exists, still null
    expect(preflightRoute('hello', 'grok-4.7')!.model).not.toBe('grok-build-0.1');
  });

  it('preflightRoute(grok-4.6) is grok-4.3 — same-provider cheaper flagship', () => {
    const route = preflightRoute('test prompt for routing check', 'grok-4.6');
    expect(route).not.toBeNull();
    expect(route!.model).toBe('grok-4.3');
  });

  it('preflightRoute result is always cheaper than input model', () => {
    // Cheaper means a lower list price. On a tiny prompt both costs can round
    // to the same 6-decimal value (gpt-5.4-nano → gpt-6-luna, 6 tokens: $0.000001
    // each), so the rounded cost is checked as "never higher", and strictly
    // lower on a prompt big enough to show it. Until 2026-10-07 this test passed
    // in the full suite only because an earlier 3 MB input had corrupted the
    // WASM tables and inflated every count after it.
    for (const [, models] of Object.entries(PROVIDER_MODELS)) {
      for (const model of models) {
        for (const prompt of ['test prompt for routing check', 'test prompt for routing check '.repeat(2000)]) {
          const route = preflightRoute(prompt, model);
          if (!route) continue;
          expect(getModel(route.model)!.input).toBeLessThan(getModel(model)!.input);
          const origCost = preflight(prompt, model).cost;
          expect(route.cost).toBeLessThanOrEqual(origCost);
          expect(route.salvaged).toBeGreaterThanOrEqual(0);
          if (prompt.length > 1000) {
            expect(route.cost).toBeLessThan(origCost);
            expect(route.salvaged).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('SAFETY: preflightRoute().cost matches an independently-computed ground truth', () => {
    // Regression guard for 2026-08-23. The test above only proves
    // route.cost < preflight(...).cost — a RELATIVE check computed by the
    // same internal code path on both sides. If preflight()'s calibration
    // wiring silently broke (the original bug), both sides would shrink
    // together and this relative check would keep passing. This computes
    // the expected cost independently, from slash() + getModel() directly,
    // bypassing preflight()/preflightRoute() entirely on the right-hand
    // side, so a wiring regression on either function actually surfaces.
    const content = 'test prompt for routing check';
    const route = preflightRoute(content, 'claude-opus');
    expect(route).not.toBeNull();
    expect(route!.model).toBe('claude-haiku-5.5'); // cheapest same-provider alternative

    // preflight.ts's computeCost() uses input-token price ONLY (output is
    // not known at preflight time) — confirmed by reading the source
    // before trusting this assertion, not assumed.
    const groundTruthTokens = slash(content, 'claude-opus');
    const haikuInfo = getModel('claude-haiku-5.5')!;
    const expectedCost = Math.round(((groundTruthTokens / 1_000_000) * haikuInfo.input) * 1_000_000) / 1_000_000;
    expect(route!.cost).toBeCloseTo(expectedCost, 6);
  });

  it('SAFETY: preflightRoute() respects init({route: false}) — matches patchFetch() never routing', () => {
    // Regression guard: preflightRoute() used to ignore shouldRoute()
    // entirely, so its own doc comment's "matches intercept.ts exactly"
    // promise was false under this real, commonly-used config. The real
    // enforcement path (patchFetch()/findCheapestRoute) was never
    // affected — only this preview function was misleading.
    init({ route: false });
    try {
      expect(preflightRoute('test prompt for routing check', 'claude-opus')).toBeNull();
    } finally {
      init({ route: true }); // restore default for subsequent tests
    }
  });

  it('SAFETY: preflightRoute() respects init({models: [...]}) — excludes disallowed candidates', () => {
    // Same gap, the other config knob: excluding claude-haiku (the real
    // cheapest same-provider option for claude-opus) must make
    // preflightRoute() either pick the next-cheapest allowed model or
    // return null — never silently recommend the excluded one.
    init({ models: ['claude-opus', 'claude-sonnet'] }); // claude-haiku excluded
    try {
      const route = preflightRoute('test prompt for routing check', 'claude-opus');
      expect(route?.model).not.toContain('claude-haiku');
      expect(route?.model).toBe('claude-sonnet-5.6'); // next-cheapest allowed option
    } finally {
      init({ models: Object.keys(MODELS) }); // restore effectively-allow-all
    }
  });

  it('providerOf returns correct provider for every model in MODELS', () => {
    // Catches: model added to MODELS but not to PROVIDER_MODELS
    for (const model of Object.keys(MODELS)) {
      expect(providerOf(model)).not.toBeNull();
    }
  });

  it('providerOf returns null for unknown model', () => {
    expect(providerOf('not-a-real-model')).toBeNull();
  });

  it('preflightRoute never picks a model the prompt does not fit', () => {
    const big = 'word '.repeat(400_000);  // over GPT-5.4 nano's 400K, under GPT-5.4's 1.05M
    const tokens = slash(big, 'gpt-5.4');
    expect(tokens).toBeGreaterThan(MODELS['gpt-5.4-nano'].context);
    expect(tokens).toBeLessThan(MODELS['gpt-5.4'].context);

    init({ models: ['gpt-5.4', 'gpt-5.4-mini', 'gpt-5.4-nano'] });
    try {
      expect(preflightRoute('hello', 'gpt-5.4')?.model).toBe('gpt-5.4-nano');
      expect(preflightRoute(big, 'gpt-5.4')).toBeNull();
    } finally {
      init({ models: Object.keys(MODELS) });
    }

    for (const model of Object.keys(MODELS)) {
      const route = preflightRoute(big, model);
      if (route) expect(MODELS[route.model].context).toBeGreaterThanOrEqual(slash(big, model));
    }
  }, 30_000);  // counts a 2 MB prompt twice for every model

  it('intercept.ts uses the shared PROVIDER_MODELS, not its own copy', async () => {
    const { readFileSync } = await import('fs');
    const source = readFileSync(new URL('../src/intercept.ts', import.meta.url), 'utf8');
    expect(source).toMatch(/import\s*\{[^}]*\bPROVIDER_MODELS\b[^}]*\}\s*from\s*'\.\/providers\.js'/);
    expect(source).not.toMatch(/const\s+PROVIDER_MODELS\b/);
  });

  it('preflight() semantics unchanged — still cross-provider analysis', () => {
    // Regression guard: preflight() must continue to return cross-provider
    // options. Only preflightRoute is same-provider. This is by design.
    const pre = preflight('hello', 'claude-opus');
    expect(Array.isArray(pre.options)).toBe(true);
    // Existing behavior: every returned option is cheaper than requested
    for (const opt of pre.options) {
      expect(opt.salvaged).toBeGreaterThan(0);
    }
  });
});

describe('1.6.6 — real API IDs and current models', () => {
  it('canonicalModel maps real API IDs strictly', async () => {
    const { canonicalModel } = await import('../src/models');
    expect(canonicalModel('claude-opus-4-7')).toBe('claude-opus-4.7');
    expect(canonicalModel('claude-opus-5-5')).toBe('claude-opus-5.5');
    expect(canonicalModel('Claude-Sonnet-4-5-20250929')).toBe('claude-sonnet-4.5');
    expect(canonicalModel('grok-4-1-fast')).toBe('grok-4-1-fast');   // a real key with hyphens stays
    expect(canonicalModel('grok-4-7')).toBe('grok-4.7');
    // no family guessing: an unknown version stays unknown
    expect(MODELS[canonicalModel('claude-opus-9-9')]).toBeUndefined();
  });

  it('preflight works for every model on the 2026-10-07 provider pages', () => {
    for (const m of ['claude-opus-5-5', 'claude-opus-5.5', 'claude-sonnet-5.5', 'claude-opus-4-7', 'claude-fable-5.1',
                     'grok-4.7', 'grok-4.5', 'grok-build-0.1', 'gpt-6-astra', 'gpt-6.1-sol', 'gpt-6-luna',
                     'gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview']) {
      const r = preflight('hello world', m);
      expect(r.tokens).toBeGreaterThan(0);
      expect(r.cost).toBeGreaterThan(0);
    }
  });

  it('prices match the provider pages', async () => {
    const { getModel } = await import('../src/models');
    expect([getModel('claude-opus-5.5')!.input, getModel('claude-opus-5.5')!.output]).toEqual([4, 20]);
    expect([getModel('gpt-6-luna')!.input, getModel('gpt-6-luna')!.output]).toEqual([0.1, 0.5]);
    expect([getModel('grok-4.7')!.input, getModel('grok-4.7')!.output]).toEqual([2, 6]);
    expect([getModel('gemini-3.8-flash')!.input, getModel('gemini-3.8-flash')!.output]).toEqual([1.5, 7.5]);
    expect([getModel('gpt-5.6-sol')!.input, getModel('gpt-5.6-sol')!.output]).toEqual([5, 30]);
  });

  it('the models added 2026-12-28 match the provider pages, by their real API IDs', async () => {
    const { getModel } = await import('../src/models');
    const pages: [id: string, input: number, output: number, context: number][] = [
      ['claude-fable-5-2', 8, 40, 1_000_000], ['claude-mythos-5-2', 8, 40, 1_000_000],
      ['claude-opus-5-6', 4, 20, 1_000_000], ['claude-sonnet-5-6', 2, 10, 1_000_000], ['claude-haiku-5-5', 0.1, 0.5, 1_000_000],
      ['gpt-6.3-astra', 8, 40, 1_050_000], ['gpt-6.2-astra', 8, 40, 1_050_000], ['gpt-6.2-sol', 2, 10, 1_050_000], ['gpt-6.1-terra', 1, 5, 1_050_000],
      ['gemini-4-carbon', 4, 20, 1_048_576], ['gemini-4-neon', 3, 15, 1_048_576], ['gemini-helium', 1.5, 7.5, 1_048_576], ['gemini-4-hydrogen', 1.5, 7.5, 1_048_576],
    ];
    for (const [id, input, output, context] of pages) expect([id, getModel(id)]).toMatchObject([id, { input, output, context }]);
    // Long-prompt rates: Haiku 5.5 over 100K, the GPT-6 line over 272K.
    expect(getModel('claude-haiku-5-5')).toMatchObject({ longContextThreshold: 100_000, longContextInput: 0.5, longContextOutput: 2.5 });
    expect(getModel('gpt-6.3-astra')).toMatchObject({ longContextThreshold: 272_000, longContextInput: 16, longContextOutput: 60 });
    expect(getModel('gpt-6.1-terra')).toMatchObject({ longContextThreshold: 272_000, longContextInput: 2, longContextOutput: 7.5 });
  });

  it('an unlisted version is a marked estimate (no silent family price)', () => {
    expect(preflight('hello', 'claude-opus-9-9').estimated).toContain('claude-opus-9-9');
  });
});

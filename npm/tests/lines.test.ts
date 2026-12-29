/**
 * WJTTC — a model never blocks: plain names mean the recommended model today,
 * an unlisted model gets a marked estimate, decide() moves only to current ones.
 */
import { describe, it, expect } from 'bun:test';
import { quote, decide, preflight, preflightRoute, reconcile, hire, slash, init, CATALOG, CURRENT, MODELS, PROVIDER_MODELS } from '../src/index';
import { LINES, isCurrent, lineOf, resolveModel } from '../src/lines';
import { identifyModel, findCheapestRoute } from '../src/intercept';
import { slashPinned } from '../src/slash';
import { newModels } from '../scripts/check-new-models';

const task = { input: 'Write the release notes for this diff.', maxOutputTokens: 1500 };

describe('CURRENT — one place for the recommended models', () => {
  it('every entry is priced, under its own provider, and not deprecated', () => {
    for (const [provider, list] of Object.entries(CURRENT)) for (const { model } of list) {
      expect([model, CATALOG[model]?.provider, CATALOG[model]?.deprecated]).toEqual([model, provider, undefined]);
    }
  });

  it('a line points at the newest model we price in it', () => {
    for (const [line, model] of Object.entries(LINES)) {
      const gens = Object.entries(CATALOG).filter(([k, e]) => lineOf(k) === line && !e.deprecated).map(([, e]) => e.gen);
      expect([line, CATALOG[model].gen]).toEqual([line, Math.max(...gens)]);
    }
  });

  it('every catalog model is in its provider group without being listed by hand', () => {
    for (const [m, e] of Object.entries(CATALOG)) expect(PROVIDER_MODELS[e.provider]).toContain(m);
  });
});

describe('plain names', () => {
  it('mean the recommended model, with or without -latest', () => {
    expect(quote({ ...task, model: 'claude-opus' }).model).toBe(LINES['claude-opus']);
    expect(quote({ ...task, model: 'gpt-sol' }).model).toBe(LINES['gpt-sol']);
    expect(quote({ ...task, model: 'Gemini-Flash-Latest' }).model).toBe(LINES['gemini-flash']);
    expect(preflight('hello', 'claude-haiku').resolved).toBe(LINES['claude-haiku']);
    expect(slash('hello world test', 'claude-haiku')).toBe(slash('hello world test', LINES['claude-haiku']));
  });

  it('exact versions and dated snapshots keep their own price', () => {
    expect(quote({ ...task, model: 'claude-opus-5' }).model).toBe('claude-opus-5');
    expect(quote({ ...task, model: 'claude-haiku-4-5-20251001' }).model).toBe('claude-haiku-4.5');
    expect(quote({ ...task, model: 'gpt-5.4-2026-03-05' }).model).toBe('gpt-5.4');
    expect(quote({ ...task, model: 'grok-4.3-latest' }).model).toBe('grok-4.3');
  });

  it('slash-tokens/auto and the hosted proxy keep their pinned versions', () => {
    expect(MODELS['claude-opus'].input).toBe(MODELS['claude-opus-5'].input);
    expect(MODELS['claude-haiku'].input).toBe(MODELS['claude-haiku-4.5'].input);
    expect(identifyModel('claude-3-haiku-20240307')).toBe('claude-haiku');
    expect(findCheapestRoute('Anthropic', 1000, 'claude-opus')).toBe('claude-haiku');
    expect(slashPinned('hello world test', 'claude-haiku')).toBe(slash('hello world test', 'claude-haiku-4.5'));
  });
});

describe('a model we do not list', () => {
  it('is priced at the highest rate in its line, and says it is an estimate', () => {
    const q = quote({ ...task, model: 'claude-opus-9-9' });
    const line = Object.entries(CATALOG).filter(([k, e]) => lineOf(k) === 'claude-opus' && !e.deprecated).map(([, e]) => e);
    const { entry } = resolveModel('claude-opus-9-9')!;
    expect(entry.input).toBe(Math.max(...line.map(e => e.input)));
    expect(entry.output).toBe(Math.max(...line.map(e => e.output)));
    expect(q).toMatchObject({ model: 'claude-opus-9-9', provider: 'Anthropic', tier: 3, fits: true });
    expect(q.estimated).toContain('claude-opus');
  });

  it("in a new line gets the provider's highest price", () => {
    for (const [name, provider] of [['gpt-99-nova', 'OpenAI'], ['gemini-9-argon', 'Google'], ['grok-9', 'xAI'], ['nvidia/Nemotron-9-Mega', 'Nebius']]) {
      const { entry, estimated } = resolveModel(name)!;
      expect([name, entry.provider, Boolean(estimated)]).toEqual([name, provider, true]);
      for (const e of Object.values(CATALOG)) if (e.provider === provider && !e.deprecated) expect(entry.output).toBeGreaterThanOrEqual(e.output);
    }
  });

  it('listed models are never marked as estimates', () => {
    for (const model of Object.keys(CATALOG)) expect([model, quote({ ...task, model }).estimated]).toEqual([model, undefined]);
  });

  it('runs as asked: no swap and no saving claimed, even at floor 1', () => {
    for (const model of ['gpt-5.5', 'claude-opus-9-9', 'grok-9']) {
      const d = decide({ ...task, model }, { floor: 1 });
      expect([d.action, d.chosen?.model, d.saved]).toEqual(['go', model, 0]);
      expect(d.reason).toContain('estimated');
    }
    expect(preflight('hello', 'gpt-99-nova').options).toEqual([]);
    expect(preflightRoute('hello', 'gpt-99-nova')).toBeNull();
  });

  it('a budget the estimate breaks still holds, and claims no saving', () => {
    const d = decide({ ...task, model: 'claude-opus-9-9' }, { floor: 1, budget: 0.002 });
    expect(d.action).toBe('downgrade');
    expect(d.chosen!.cost.high).toBeLessThanOrEqual(0.002);
    expect(d.saved).toBe(0);
  });

  it('is estimated from the closest line, so a small model fits a small budget', () => {
    const d = decide({ input: 'hello world', maxOutputTokens: 4096, model: 'gpt-6.3-nano' }, { budget: 0.05 });
    expect([d.action, d.chosen?.model, d.requested.tier]).toEqual(['go', 'gpt-6.3-nano', 1]);
    expect(d.requested.estimated).toContain('gpt-nano');
    expect(d.requested.estimated).toContain('may be higher');
  });

  it('over budget, a name moves the same way with or without a version; blocked when nothing fits', () => {
    const job = { input: 'hello world', maxOutputTokens: 4096 };
    for (const model of ['claude-nova', 'claude-nova-1']) {
      expect(decide({ ...job, model }, { budget: 0.18 }).chosen?.model).toBe(LINES['claude-fable']);
      expect(decide({ ...job, model }, { budget: 0.0000001, floor: 1 }).action).toBe('block');
    }
  });

  it('hire() runs it and marks the receipt', async () => {
    const res = await hire({ baseline: 'claude-opus' }).run({ ...task, model: 'claude-sonnet-9', call: async (m) => ({ output: m, usage: { input_tokens: 10, output_tokens: 10 } }) });
    expect(res.output).toBe('claude-sonnet-9');
    expect(res.receipt).toMatchObject({ saved: 0, fee: { amount: 0 } });
    expect(res.receipt!.estimated).toBeTruthy();
  });

  it('a provider we do not price still fails clearly: there is nothing to estimate from', () => {
    for (const model of ['mistral-large', 'constructor', '__proto__', 'toString']) {
      expect(() => quote({ ...task, model })).toThrow('Unknown model');
      expect(slash('hello', model)).toBeGreaterThan(0);
    }
    const q = quote({ ...task, model: 'gpt-sol' });
    expect(() => reconcile(q, { prompt_tokens: 1 }, { baseline: 'mistral-large' })).toThrow('Unknown baseline');
  });
});

describe('decide() — the lowest price that is current', () => {
  it('every swap lands on a current model, at every floor', () => {
    for (const model of Object.keys(CATALOG)) for (const floor of [1, 2, 3, 4] as const) {
      const d = decide({ ...task, model }, { floor });
      if (d.action === 'downgrade') expect([model, floor, d.chosen!.model, isCurrent(d.chosen!.model)]).toEqual([model, floor, d.chosen!.model, true]);
    }
  });

  it('GPT-6.3 Astra goes to Terra, not GPT-5.4 mini; allowOlder lifts it', () => {
    expect(decide({ ...task, model: 'gpt-6.3-astra' }, { floor: 2 }).chosen?.model).toBe('gpt-6.1-terra');
    expect(decide({ ...task, model: 'gpt-6.3-astra' }, { floor: 2, allowOlder: true }).chosen?.model).toBe('gpt-5.4-mini');
  });

  it('a plain baseline means the recommended model', () => {
    const q = quote({ ...task, model: 'claude-opus-5' });
    expect(reconcile(q, { input_tokens: 1000, output_tokens: 100 }, { baseline: 'claude-opus' }).baseline.model).toBe(LINES['claude-opus']);
  });

  it('Gemini Carbon goes to a Gemini 4 sibling', () => {
    expect(decide({ ...task, model: 'gemini-carbon' }, { floor: 3 }).chosen?.model).toBe('gemini-4-neon');
  });

  it('never moves a job to Mythos (limited availability)', () => {
    init({ models: ['claude-fable-5.1', 'claude-mythos-5.2'] });
    try {
      for (const allowOlder of [false, true]) expect(decide({ ...task, model: 'claude-fable-5.1' }, { allowOlder }).action).toBe('go');
      expect(preflightRoute('word '.repeat(1000), 'claude-fable-5.1')).toBeNull();
    } finally {
      init({ models: Object.keys(MODELS) });
    }
  });

  it('a Mythos job stays on Mythos unless a smaller tier is allowed', () => {
    for (const model of ['claude-mythos-5.1', 'claude-mythos']) {
      expect(decide({ ...task, model }).action).toBe('go');
      expect(decide({ ...task, model }, { floor: 3 }).chosen?.model).toBe(LINES['claude-opus']);
    }
  });

  it('init({ models }) accepts a line name', () => {
    init({ models: ['claude-opus', 'claude-sonnet'] });
    try {
      expect(decide({ ...task, model: 'claude-opus' }, { floor: 1 }).chosen?.model).toBe(LINES['claude-sonnet']);
    } finally {
      init({ models: Object.keys(MODELS) });
    }
  });
});

describe('preflight() and preflightRoute() count each candidate on its own tokens', () => {
  it('a prompt over 100K tokens on Haiku 5.5 is shown at its long-prompt rate', () => {
    const big = 'The quick brown fox jumps over the lazy dog. '.repeat(7_200);
    const real = slash(big, 'claude-haiku-5.5');
    expect(slash(big, 'claude-haiku-4.5')).toBeLessThan(100_000);
    expect(real).toBeGreaterThan(100_000);
    const input = (real / 1e6) * MODELS['claude-haiku-5.5'].longContextInput!;
    expect(preflightRoute(big, 'claude-haiku-4.5')!.cost).toBeCloseTo(input, 5);
    expect(preflight(big, 'gpt-5.6-sol').options.find(o => o.model === 'claude-haiku-5.5')!.cost).toBeCloseTo(input, 5);
  });

  it('never names a route that costs more than the model asked for', () => {
    const text = 'word '.repeat(5_000);
    for (const model of Object.keys(CATALOG)) {
      const route = preflightRoute(text, model);
      if (route) expect([model, route.salvaged >= 0]).toEqual([model, true]);
    }
  });
});

describe('weekly new-model check', () => {
  it('flags a new text model, not known, older or non-text ones', () => {
    expect(newModels('Anthropic', 'claude-opus-5-6 claude-opus-5-9 claude-opus-4-1')).toEqual(['claude-opus-5-9']);
    expect(newModels('OpenAI', '/models/gpt-7-sol.md /models/gpt-6-luna.md /models/gpt-4o.md /models/gpt-6.2-cyber.md')).toEqual(['gpt-7-sol']);
    expect(newModels('Google', '/docs/models/gemini-xenon /docs/models/gemini-helium /docs/models/gemini-4-live')).toEqual(['gemini-xenon']);
    expect(newModels('Nebius', 'Nemotron-3-Ultra-550b-a55b Nemotron-3_5-Lightning Nemotron-3.5-Super-VL Nemotron-4-Ultra')).toEqual(['nemotron-4-ultra']);
  });
});

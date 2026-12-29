#!/usr/bin/env bun
// check-new-models.ts — tells us when a provider lists a model we don't price.
//
// Reads each provider's public model list and fails (exit 1) on a text model
// that isn't in the catalog and isn't older than the oldest one we call
// current. Runs weekly (.github/workflows/freshness.yml) and on demand. It
// never blocks a release: users of an unlisted model get an estimate meanwhile.

import { CATALOG, CURRENT } from '../src/catalog';
import { canonicalModel } from '../src/models';
import { genOf } from '../src/lines';

export const PAGES: Record<string, { url: string; ids: RegExp }> = {
  Anthropic: { url: 'https://platform.claude.com/docs/en/about-claude/models/overview.md', ids: /\bclaude-[a-z]+-\d+(?:-\d{1,2})?\b/g },
  OpenAI: { url: 'https://developers.openai.com/api/docs/models/all.md', ids: /(?<=\/models\/)gpt-[a-z0-9.-]+(?=\.md)/g },
  Google: { url: 'https://ai.google.dev/gemini-api/docs/models', ids: /(?<=\/docs\/models\/)gemini-[a-z0-9.-]+/g },
  xAI: { url: 'https://docs.x.ai/developers/models', ids: /\bgrok-\d(?!\d)(?:\.\d+)?(?:-[a-z]+)*\b/g },
  Nebius: { url: 'https://nebius.com/services/token-factory/models/nvidia-nemotron-models-inference', ids: /\bnemotron-\d[a-z0-9_.-]*/gi },
};

// Not general text models: slash-tokens doesn't price these.
const OTHER_KINDS = /image|imagine|audio|live|realtime|tts|transcri|translate|whisper|embedding|robotics|omni|banana|computer-use|decision|cyber|daybreak|rosalind|oss|multi-agent|(^|-)vl(-|$)/;

export function newModels(provider: string, page: string): string[] {
  const oldest = Math.min(...CURRENT[provider].map((c) => CATALOG[c.model].gen));
  const ids = new Set((page.match(PAGES[provider].ids) ?? []).map((id) => id.toLowerCase().replace(/_/g, '.').replace(/-latest$/, '')));
  return [...ids].filter((id) => {
    if (OTHER_KINDS.test(id)) return false;
    const key = canonicalModel(id);
    // Nebius writes the size into the ID: nemotron-3-ultra-550b-a55b.
    if (CATALOG[key] || CATALOG[key.replace(/-\d+b-a\d+b$|-preview$/, '')]) return false;
    return genOf(key) >= oldest;
  }).sort();
}

if (import.meta.main) {
  const results = await Promise.all(Object.entries(PAGES).map(async ([provider, { url, ids }]) => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) return `${provider}: could not read ${url} (HTTP ${res.status})`;
      const page = await res.text();
      if (!page.match(ids)) return `${provider}: no model names found on ${url}; the page may have changed`;
      const found = newModels(provider, page);
      return found.length ? `${provider}: not in the catalog: ${found.join(', ')}` : null;
    } catch (err) {
      return `${provider}: could not read ${url} (${(err as Error).message})`;
    }
  }));
  const problems = results.filter(Boolean);
  if (problems.length) {
    console.error('✗ model lists need a look:');
    for (const p of problems) console.error(`  ${p}`);
    console.error('Add the model to CATALOG and point its line in CURRENT (src/catalog.ts).');
    process.exit(1);
  }
  console.log(`✓ every current text model on ${Object.keys(PAGES).length} provider lists is in the catalog`);
}

import { CATALOG, CURRENT, type CatalogEntry } from './catalog.js';
import { canonicalModel } from './models.js';
import { isModelAllowed } from './config.js';

const ALL_CURRENT = Object.values(CURRENT).flat();

/** Plain line name → the model it means today. */
export const LINES: Record<string, string> = Object.assign(
  Object.create(null), // no inherited keys: `constructor` is not a line
  Object.fromEntries(ALL_CURRENT.filter((c) => c.line).map((c) => [c.line, c.model])),
);
const RECOMMENDED = new Set(ALL_CURRENT.filter((c) => !c.nameOnly && !c.limited).map((c) => c.model));

/** True for a model its provider recommends today: what decide() may move a job to. */
export function isCurrent(model: string): boolean {
  return RECOMMENDED.has(model);
}

/** A model name without its version, date or channel: `gpt-6.2-sol` → `gpt-sol`. */
export function lineOf(name: string): string {
  return name.toLowerCase().split('-').filter((p) => !/^\d+(\.\d+)*$/.test(p) && p !== 'latest' && p !== 'preview').join('-');
}

const LIMITED = new Set(ALL_CURRENT.filter((c) => c.limited).map((c) => c.line));

/** True for every version of a line only some accounts can call (Claude Mythos). */
export function isLimited(model: string): boolean {
  return LIMITED.has(lineOf(model));
}

/** init({ models }) may name a model or its line. */
export function isAllowed(model: string): boolean {
  return isModelAllowed(model) || ALL_CURRENT.some((c) => c.model === model && c.line !== undefined && isModelAllowed(c.line));
}

export interface Resolved {
  /** Catalog key, or the name as given when it isn't in the catalog. */
  model: string;
  entry: CatalogEntry;
  /** Set when the price is an estimate: says what it was based on. */
  estimated?: string;
}

const FAMILIES: [RegExp, string][] = [
  [/^claude(-|$)/, 'Anthropic'],
  [/^(gpt|chatgpt)-|^o\d/, 'OpenAI'],
  [/^gemini(-|$)/, 'Google'],
  [/^grok(-|$)/, 'xAI'],
  [/^(nvidia\/.*)?nemotron(-|$)/, 'Nebius'],
];

/** `claude-opus-5-7` → 5.7. A name with no version counts as newer than anything listed. */
export function genOf(name: string): number {
  const m = name.match(/(?:^|-)(\d{1,2})(?:[.-](\d{1,2}))?[a-z]?(?=-|$)/);
  return m ? Number(m[2] === undefined ? m[1] : `${m[1]}.${m[2]}`) : Infinity;
}

/**
 * The highest rate among `pool`, field by field. Only as high as the models we
 * list: the real price can still be higher (GPT-5.5 Pro, Claude Opus 4.1).
 * A long-context rate anywhere in the pool applies from the lowest threshold.
 */
function highest(pool: CatalogEntry[], gen: number): CatalogEntry {
  const top = pool.reduce((a, b) => (b.output > a.output ? b : a));
  const max = (f: (e: CatalogEntry) => number) => Math.max(...pool.map(f));
  const thresholds = pool.flatMap((e) => e.longContextThreshold ?? []);
  return {
    provider: top.provider, tier: top.tier, gen, asOf: top.asOf,
    input: max((e) => e.input), output: max((e) => e.output), context: max((e) => e.context),
    ...(thresholds.length && {
      longContextThreshold: Math.min(...thresholds),
      longContextInput: max((e) => e.longContextInput ?? e.input),
      longContextOutput: max((e) => e.longContextOutput ?? e.output),
    }),
  };
}

/**
 * What a requested name means today:
 *   a plain line name (`claude-opus`, `gemini-flash-latest`) → the recommended model;
 *   a listed version or API ID → that model;
 *   an unlisted one from a provider we price → an estimate at the highest price
 *   in its line, or the provider's highest when the line is new too.
 * Null when the provider isn't one we price: there is nothing to base a price on.
 */
export function resolveModel(name: string): Resolved | null {
  const n = name.trim().toLowerCase();
  const plain = n.replace(/-latest$/, '');
  if (LINES[plain]) return { model: LINES[plain], entry: CATALOG[LINES[plain]] };

  // Exact names and API IDs, then a dated snapshot (`gpt-5.4-2026-03-05`) or `-latest`.
  for (const id of [canonicalModel(name), canonicalModel(plain.replace(/-\d{4}-\d{2}-\d{2}$/, ''))]) {
    if (Object.prototype.hasOwnProperty.call(CATALOG, id)) return { model: id, entry: CATALOG[id] };
  }

  const provider = FAMILIES.find(([re]) => re.test(n))?.[1];
  if (!provider) return null;
  const listed = Object.entries(CATALOG).filter(([, e]) => e.provider === provider && !e.deprecated);
  const line = lineOf(n.replace(/^nvidia\//, ''));
  // `gpt-6.3-nano` is priced from GPT-5.4 nano. A bare `gpt` names no line.
  const sameLine = LINES[line] || line.includes('-') ? listed.filter(([id]) => lineOf(id) === line) : [];
  const pool = (sameLine.length ? sameLine : listed).map(([, e]) => e);
  const basis = sameLine.length ? line : provider;
  return {
    model: name.trim(),
    entry: highest(pool, genOf(n)),
    estimated: `${name.trim()} isn't in the price table; estimated at the highest ${basis} price we list, and the real price may be higher`,
  };
}

export function unknownModelMessage(name: string): string {
  return `Unknown model: "${name}". Available: ${Object.keys(CATALOG).join(', ')}`;
}

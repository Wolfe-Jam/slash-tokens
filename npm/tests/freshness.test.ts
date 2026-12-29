/**
 * WJTTC — price freshness alarm (scripts/check-freshness.ts). Fixed dates, so
 * this test never goes red by itself; the weekly workflow runs it on today.
 */
import { describe, it, expect } from 'bun:test';
import { freshnessProblems, MAX_AGE_DAYS, WARN_DAYS } from '../scripts/check-freshness';
import { CATALOG, MODELS } from '../src/index';

describe('freshness alarm', () => {
  it('the catalog is fresh on its own asOf date', () => {
    expect(freshnessProblems(CATALOG, '2026-12-28')).toEqual([]);
  });

  it(`flags prices checked more than ${MAX_AGE_DAYS} days ago`, () => {
    const priced = Object.values(CATALOG).filter(e => !e.deprecated).length;
    const age = (today: string) => freshnessProblems(CATALOG, today).filter(p => p.includes('days ago'));
    // Prices checked 2026-12-28: 30 days old on 2027-01-27 (fine), 31 on 2027-01-28.
    expect(age('2027-01-27')).toEqual([]);
    expect(age('2027-01-28').length).toBe(priced);
    expect(age('2027-01-28')[0]).toContain('31 days ago');
  });

  it('skips deprecated entries (no longer priced by the provider)', () => {
    const retired = Object.entries(CATALOG).filter(([, e]) => e.deprecated).map(([k]) => k);
    expect(retired.sort()).toEqual(['gemini-2.5-flash', 'gemini-3.1-pro', 'gemini-3.5-flash', 'gemini-3.7-flash', 'grok-4-1-fast', 'grok-build-0.1', 'nemotron-3-super']);
    const flagged = freshnessProblems(CATALOG, '2027-06-01').map(p => p.split(':')[0]);
    for (const k of retired) expect(flagged).not.toContain(k);
  });

  it(`flags an announced price change ${WARN_DAYS} days out`, () => {
    // No listed price has an end date today, so give one model an end date.
    const model = 'gemini-3.8-flash';
    const announced = { [model]: { ...CATALOG[model], asOf: '2026-12-10', priceUntil: '2026-12-31' } };
    expect(freshnessProblems(announced, '2026-12-17')).toEqual([]);
    expect(freshnessProblems(announced, '2026-12-18')).toEqual([`${model}: price holds until 2026-12-31 (13 days left)`]);
  });

  it('priceUntil stays out of MODELS (the proxy parity table)', () => {
    for (const price of Object.values(MODELS)) expect(price).not.toHaveProperty('priceUntil');
  });
});

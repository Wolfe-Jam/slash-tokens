# Changelog

## [Unreleased]

### Added
- **13 newer models**, prices and context windows from the providers' own pages on 2026-12-28:
  - **Claude:** Fable 5.2 and Mythos 5.2 ($8/$40), Opus 5.6 ($4/$20), Sonnet 5.6 ($2/$10), Haiku 5.5 ($0.10/$0.50; $0.50/$2.50 when the prompt is over 100K tokens).
  - **OpenAI:** GPT-6.3 Astra and GPT-6.2 Astra ($8/$40), GPT-6.2 Sol ($2/$10), GPT-6.1 Terra ($1/$5); over 272K input tokens, 2x input and 1.5x output.
  - **Google:** Gemini Carbon ($4/$20), Neon ($3/$15), Helium and Hydrogen ($1.50/$7.50).

- **A new model never stops the job.** `quote()`, `decide()`, `hire()` and `preflight()` threw on a model they didn't list. One from a provider we price is now an estimate, at the highest rate we list in its line (or its provider when the line is new), marked with `estimated`; the real price may be higher. It runs as asked, and no saving is claimed. A budget is still the limit: an estimate over it moves the job to a listed model that fits, or blocks it. A provider we don't price still throws.
- **`CURRENT`**: each provider's recommended models, in one place.
- **A weekly check** that says when a provider lists a model we don't price.

### Changed
- **Plain names mean the recommended model today, so their results change.** In `quote()`, `decide()`, `hire()`, `preflight()`, `preflightRoute()` and `slash()`, `claude-opus` was Opus 5 and is now Opus 5.6; `claude-sonnet` was Sonnet 5, now 5.6; `claude-haiku` was Haiku 4.5, now 5.5. `gpt-sol`, `gemini-flash`, `grok` and the other lines work too. `reconcile()` and `hire()` read `baseline` the same way, so savings against `claude-opus` now compare with Opus 5.6. Ask for a version (`claude-opus-5`) to stay on it. `MODELS`, `CATALOG` and `slash-tokens/auto` keep the versions they had.
- **`decide()` and `hire()` move a job only to current models.** GPT-6.3 Astra at `floor: 2` goes to GPT-6.1 Terra, not GPT-5.4 mini; `allowOlder` lifts it. Mythos has limited availability, so they never move a job to it, and a Mythos job stays there unless `floor` allows a smaller tier.
- **`preflight()` options and `preflightRoute()` count each model on its own tokens**, as `quote()` does. Before, they used the requested model's count, so a long prompt could show Haiku 5.5 at its short-prompt rate.
- **`decide()`, `hire()` and `preflightRoute()` can now pick these models.** Haiku 5.5 is Anthropic's cheapest, so `preflightRoute()` returns it where it returned `claude-haiku`, and Opus at `floor: 2` goes to Sonnet 5.6. `slash-tokens/auto` is unchanged: its targets stay frozen.
- **Token counts for the new models are not measured yet.** Fable, Mythos, Opus and Sonnet carry the 2.05 factor of the earlier Claude models; the others use the same 2.05 as any unmeasured model, so their estimates run high.

### Fixed
- **Every price re-checked against the providers' own pages on 2026-12-28.** Changed:
  - **GPT-5.6 Sol:** $4/$20 → $5/$30 ($10/$45 over 272K input tokens). OpenAI's promotion has ended.
  - **Gemini 3.6, 3.7 and 3.8 Flash:** $0.75/$3.75 → $1.50/$7.50, Google's price from 2027-01-01.
  - **Gemini 2.5 Flash** is marked deprecated: Google routes it to Gemini 3.5 Flash-Lite, at the same $0.30/$2.50. `decide()` no longer picks it, even with `allowOlder`.
  - **grok-4-1-fast** is marked deprecated: xAI retired it and routes it to Grok 4.3, at the same $1.25/$2.50.
- **The scan no longer counts a file that only imports from `ai` (Vercel AI SDK) as a call site.** Files importing types, errors or helpers (`import type { ModelMessage }`, `import { tool }`) each counted as one call; an agent built with `new ToolLoopAgent(` / `new Agent(` did not count at all. On goose's ask-ai bot this read 5 sites where there is 1, so a scan of the goose repo now shows 3 sites ($101.51/mo at the default assumptions) instead of 7 ($208.82). Only requests count for Vercel AI now (`callsOnly` in `patterns.ts`).
- **A link to x.ai in text is no longer a Grok call.** The Grok rule matched `x.ai/api` anywhere, so a pricing table citing `https://x.ai/api#pricing` counted 11 calls in firecrawl. It now matches the API host `api.x.ai`.
- **Example code is skipped like test code** (`examples/`, `example/`; `--include-tests` counts it). Demo scripts are not production traffic; firecrawl has about 30 call sites in `examples/`.
- **A deprecated model is never a route target.** `decide()`, `preflightRoute()` and `slash-tokens/auto` skip catalog entries marked `deprecated`, so a price change can't move a call onto a model the provider no longer prices (`/auto`'s frozen 1.6.5 targets include `gemini-3.1-pro`). Before, they skipped them only because those models cost more. Asking for one by name still works, and `decide()`'s reason now ends with "<model> is deprecated (<why>)".
- This includes `nemotron-3-super` (its price can't be read on a Nebius page): Nemotron Ultra with `floor: 2` now stays on Ultra instead of downgrading to Super. The README's `hire()` example now uses Claude (Opus 5.6 → Sonnet 5.6 at `floor: 2`).

## [1.8.2] — The Merge Gate Edition

*2026-11-23*

Every price re-checked against the providers' own pages on 2026-11-20: OpenAI's long-context rates, five context windows, and retired models marked deprecated.

No change to `quote()`, `decide()`, `reconcile()` or `hire()` beyond the prices they read.

### Fixed
- **Catalog re-checked against the providers' own pages on 2026-11-20.** No base input or output price changed. Corrected:
  - **OpenAI long-context rates**, missing until now: over 272K input tokens the whole request is billed at 2x input and 1.5x output (GPT-6 Astra $20/$75, GPT-6 / 6.1 Sol $4/$15, GPT-6 Luna $0.20/$0.75, GPT-5.6 Sol $8/$30, Terra $4/$18, Luna $0.40/$1.80, GPT-5.4 $5/$22.50). GPT-5.4 mini and nano take at most 272K input tokens and have none.
  - **Context windows:** Claude Opus 4.5 and Sonnet 4.5 1M → 200K; GPT-5.4 1M → 1.05M; GPT-5.4 mini and nano 128K → 400K; Gemini 1M → 1,048,576 (Google's figure).
  - **GPT-5.6 Sol:** its $4/$20 is promotional until 2026-11-30 (`priceUntil`); OpenAI hasn't published the price after it.

### Added
- **`deprecated`** on a catalog entry the provider no longer prices: it keeps its last checked price and date, and the freshness check skips it. Five entries: `gemini-3.5-flash` (routed to 3.6 Flash), `gemini-3.7-flash` (routed to 3.8 Flash), `gemini-3.1-pro` (not a Google ID; `gemini-3.1-pro-preview` is), `grok-build-0.1` (no longer on xAI's pages), `nemotron-3-super` (not priced on a Nebius page we can read). Nothing is removed.

### CI
- **npm publishing moves to GitHub Actions** (`publish-npm.yml`, OIDC Trusted Publishing): a published GitHub release builds, tests and publishes, with no npm token in the repo and a provenance statement on the package.

## [1.8.1] — The Merge Gate Edition

*2026-10-11*

Count what ships: the scan and diff measure the code you deploy, not your tests.

No change to `quote()`, `decide()`, `reconcile()`, `hire()`, `/auto` or prices.

### Fixed
- **The scan and `diff` skip test code by default.** Test files mock LLM calls; counting them as production traffic inflated the monthly estimate. slash-tokens' own repo read 29 call sites and $1,263.72/mo, all of them test fixtures or the scanner's own patterns; it now reads 0. Skipped: `test/`, `tests/`, `__tests__/`, `__mocks__/`, `spec/`, `fixtures/`, `*.test.*`, `*.spec.*`, `test_*.py`, `*_test.py`. `--include-tests` scans them again. The scan says how many paths it skipped.

- **`diff` text output shows short SHAs** (7 characters) when given full ones, as CI does. `--json` keeps them whole.

### Added
- **`.slashignore`** at the scan root: paths that aren't production LLM calls (generated code, demos, a scanner's own patterns). One path per line, `#` comments, a trailing `/` for a folder, `*` within a segment, `**` across. `diff` reads each ref's own `.slashignore`.

## [1.8.0] — The Merge Gate Edition

*2026-10-11*

Know what a change will cost before it merges.

New: `slash-tokens diff`, a quality floor per job, the output cap passed to your client, and no older-generation swaps by default. `/auto` routing is unchanged. No price change.

### Added
- **`slash-tokens diff <base> [head] [--json]`**: what a git change does to the scan's monthly LLM cost. It scans both refs of the repo in the current folder (head defaults to the working tree, so uncommitted edits count), and reports call sites and monthly cost at each, the change, and each file whose LLM calls or cost moved, largest first. Same assumptions as the scan (100 calls a site a day, output twice the input). `--json` is for CI. CLI only: it uses git, so it isn't in the library entry (which runs in browsers and Workers).
- **`hire().run()` tells your client the job's output cap.** `call(model, input, { maxOutputTokens })`: send it as the provider's max-tokens so the bill can't pass the quote. Two-argument clients keep working.
- **A quality floor per job.** `run({ …, floor })` overrides the agent's floor for that job, so one agent can plan on the flagship (floor 3) and edit on a mid-tier model (floor 2).
- The diff's per-file line reads "0 → 1 site" (was "sites").
- `estimateMonthly(sites)` in `report.ts`: the scan's monthly cost as one function, shared by the scan report and `diff`. The scan's numbers are unchanged.

### Changed
- **`decide()` won't swap in an older generation of the same line by default.** A tier is the vendor's product line, not its generation, so "same tier" alone didn't mean "as good": at the default floor Gemini 3.8 Flash was swapped for 2.5 Flash. Each catalog model now has a `gen` (Claude 4.5 < 5 < 5.5, Gemini 2.5 < 3.8, GPT-5.4 < 6, Grok 4.3 < 4.7, Nemotron 3 < 3.5; aliases take the generation they resolve to), and a substitute in the same tier must be the same generation or newer. A smaller current line is still fair game at a lower floor (Opus 5.5 → Haiku, Gemini 3.8 Flash → 3.1 Flash-Lite). `decide(task, { allowOlder: true })` brings back the old behaviour. Newer-generation swaps are unchanged: Opus 4.8 → 5.5, GPT-5.6 Sol → GPT-6 Luna, Nemotron Ultra → 3.5 Lightning. `preflightRoute()` and `/auto` are unchanged.
- **OSS savings study re-run** (`bench/oss/RESULTS.md`): floor 1 is unchanged (pooled 71%); the default floor reads 29% pooled (was 34%) because Google's 34% was the 3.8 Flash → 2.5 Flash swap this release stops. The study now fails loudly without `rg` instead of writing zeros.

## [1.7.1] — The Hired Agent Edition

*2026-10-10*

The scan counts each real LLM request once.

No change to `quote()`, `decide()`, `reconcile()`, `hire()`, `/auto` or prices.

### Fixed
- **The scan (`npx slash-tokens`) counts each LLM request once.** It counted every import, client constructor and request line as its own call site, so one `client.messages.create(...)` behind `import Anthropic` and `new Anthropic()` was reported as two sites (and the request itself wasn't matched unless the client variable was named `anthropic`). The monthly estimate is per site, so it came out inflated: a two-request sample project read 4 sites and $35.77/mo in 1.7.0, and reads 2 sites and $17.89/mo now. A request is now one site; a file that only imports or builds a client counts once. Requests on any client variable are matched (`.messages.create(`, `.chat.completions.create(`, `.responses.create(`, `generateText(` …), in Python too.
- **The scan no longer counts look-alike calls.** Matching any client variable made `.messages.create(` also catch Twilio's SMS API and `.invoke(` catch Tauri / Electron IPC. A request now counts only in a file that uses that SDK (an import or a client: `import anthropic`, `from openai import`, `new Anthropic()`, `AsyncOpenAI()` …), unless the call names the provider itself (`fetch` to an AI API URL, `x.ai/api`, `cohere.chat`). Python Gemini (`generate_content`) is matched too.
- The scan's footnote reads "1 call site uses an assumed price" (was "use").

### Docs
- **Accuracy claims now say what was measured.** Request framing is measured on Nebius only; xAI comes from the Grok bench, OpenAI from its tiktoken cookbook, Anthropic and Google are allowances. The npm README's accuracy line, the root README's accuracy gate (GPT-5.x, not all GPT; GPT-6 takes the conservative default) and the `quote()` / `FRAMING` doc comments now say so. The 1.7.0 entry below called all framing "measured" and its live check didn't name Nebius; both are corrected in place.
- **`TEST-NOTES.md` is current.** It was the v1.4.0 plan: retired models, and a "preflightRoute agrees with /auto" invariant that has been false by design since 1.6.6 (`/auto` is frozen at its 1.6.5 targets). It now maps each invariant to the test that holds it and lists what isn't tested yet. Two of its invariants had no test and now do: `preflightRoute()` never picks a model the prompt doesn't fit, and `intercept.ts` uses the shared `PROVIDER_MODELS`. The `preflightRoute()` tie-break comment now matches the code (lower list price, not list order).

## [1.7.0] — The Hired Agent Edition

*2026-10-08*

Quote the job, book the right model, prove it with a receipt.

New: `quote()`, `decide()`, `reconcile()`, `hire().run()`, `slash-tokens quote`, and NVIDIA Nemotron on Nebius. `/auto` routing is unchanged. No price change.

### Added
- **`quote(task)`** prices a job before it runs: input tokens (calibrated, never under-reports), an output band (`minOutputTokens`–`maxOutputTokens`, default 0–4,096 and the quote says when it assumed the ceiling), a low–high USD cost, whether input plus max output fits the context window, and the date the price was checked. Accepts a string or chat messages; real API IDs are accepted.
- **`decide(task, { budget, floor })`** returns `go`, `downgrade` or `block`. Candidates are the requested model and its same-provider siblings at or above the quality floor; the cheapest one that fits and stays within budget (on the high end) wins. The default floor is the requested model's own tier, so nothing is swapped for a smaller line unless you allow it. A substitute always costs less than the requested model; it respects `init({ route: false })` and `init({ models })` like `preflightRoute()`.
- **`reconcile(quote, usage, { baseline, feeRate, waived })`** writes the receipt after a call: estimated vs actual tokens and cost (from the provider's own `usage`, OpenAI-style or Anthropic-style), `underReported` (the estimate counted fewer input tokens than were billed — Slash should never do this), whether the cost stayed within the quote, what was saved against a baseline model, and the agent's fee (10% of measured savings by default, shown and waived by default, never charged on a loss). Cached input is priced at the full input rate, so a cached call's cost is an upper bound.
- **`hire({ budget, baseline, floor, feeRate, waived }).run(job)`**: the agent you hire. Each job is quoted, booked on the cheapest model the policy allows (or blocked), run through your own `call(model, input)`, and reconciled into a receipt. The budget covers all jobs: each one may spend only what earlier jobs left. Blocked jobs never call the model. `agent.spent`, `agent.remaining`, `agent.receipts`.
- **`slash-tokens quote --model M [--file F | --text T | stdin] [--max-output N] [--min-output N] [--budget USD] [--floor 1-4] [--json]`** prints the quote and the decision (`--json` for pipelines). Exit 0 for go, downgrade and block (read `action`); 1 for bad input.
- **Quotes include each provider's request framing.** A provider bills the chat template and system preamble on top of your content. Content-only counting quoted 12 input tokens for a real Nebius call billed 23. `quote()` now adds framing: Nebius 16 per request + 7 per extra message, measured (real Token Factory calls, recorded in `bench/results-nemotron-requests.json`), xAI's 193-token system preamble (the Grok bench baseline), OpenAI's 3-per-message rule (its tiktoken cookbook), and a conservative allowance for Anthropic and Google. Two live Nebius calls after the fix: 4% and 8% over the bill, never under. `tests/request-framing.test.ts` holds every recorded bill. `preflight()` stays a content-only go/no-go.
- **`reconcile()` reads Nebius cache hits** (`prompt_cache_hit_tokens`).
- **npm metadata:** description now says what 1.7.0 does; keywords add nemotron, nvidia, nebius, agent, cost.
- **The catalog** (`CATALOG`): one source for every model's prices, context, provider, capability tier (1 small · 2 mid · 3 flagship · 4 frontier — the vendor's own line position, compared within one provider only) and `asOf` date. `MODELS` is now derived from it, with the same keys, order and fields.
- **NVIDIA Nemotron on Nebius Token Factory:** Nemotron 3 Ultra ($1.00/$3.00, 1,048,576 context), 3 Super ($0.30/$0.90, 262,144), 3 Nano ($0.06/$0.24, 262,144) and 3.5 Lightning ($0.06/$0.24, 1,048,576), in a `Nebius` provider group. Prices and context windows are what the Token Factory API reports (`/v1/models?verbose=true`, 2026-10-08). Its four API IDs (`nvidia/Nemotron-3-Ultra-550b-a55b`, `nvidia/nemotron-3-super-120b-a12b`, `nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B`, `nvidia/Nemotron-3_5-Lightning`) resolve to catalog keys. Token counts use the Nemotron factor below.

- **Nemotron calibration: 1.30**, measured against the real Nemotron tokenizer (Hugging Face, run locally; the four models share it). The worst case on the 29-sample corpus (a large JSON API response) needs ≥ 1.208; 1.30 leaves 7.6% headroom. Nemotron previously took the unknown-model default (2.05), 70% above what even the worst sample needs. `npm run bench:nemotron` reproduces it; `bench/REPORT-nemotron.md`.
- **Accuracy gate in CI** (`tests/accuracy-gate.test.ts`): every calibrated estimate must be at least the provider's real count on all 29 corpus samples, for the Claude, Gemini, Grok and Nemotron families (recorded bench results) and GPT-5.x (o200k_base, computed in the test). A change that breaks "never under-report" now fails CI.
- **Price-freshness alarm** (`npm run check:freshness`, weekly `freshness.yml`): fails when any catalog price is more than 30 days old, or an announced price change (`priceUntil`, e.g. Gemini 3.6–3.8 Flash on 2026-12-31) is within 14 days. Runs even when mcpaas.live is down.

### Changed
- `preflight()` options (the cross-provider analysis) now include the Nemotron models, so the cheapest option can be a Nemotron model. `preflightRoute()` is unchanged: same-provider only.
- **`slash-tokens/auto` stays frozen at its 1.6.5 routing targets.** 1.6.6 said /auto would start routing to the newer models in 1.7.0; we've decided against changing where live production calls go inside a feature release. The newer models are priced and recognised in /auto events, and `preflightRoute()` and `decide()` use them. Moving /auto's targets will be its own release, announced first.
- Root README: the `report()` example now uses the real `action` values (`'prevented' | 'routed' | 'pass'`).

## [1.6.7] — The Fixed Deal Edition

*2026-10-08*

One very large request (about 1 MB of text) no longer skews every count after it.

Solo $20 mailbox, 10% waived. Team $39 for the data.

### Fixed
- **A single request over ~1.04 MB of text no longer skews every later estimate in the same process.** Input was written into WASM memory from byte 4096, so a big one ran over the module's stack and lookup tables (at 1 MiB), and later estimates came out wrong — a 14-token prompt read as 28. Input now starts above them (byte 1,114,112). Estimates for inputs under the threshold are unchanged (checked against 1.6.6 on the 29-sample corpus and five models). Older versions are affected too (any version that writes input at byte 4096, including 1.6.6).
- **The test suite now passes file by file.** `preflight.test.ts` failed when run alone: on a tiny prompt the routed model's cost rounds to the same 6-decimal value as the original's. It passed in the full suite only because the bug above had already inflated the counts. The test now checks a lower list price, and strictly lower cost on a prompt big enough to show it.

No Team/Solo price change. No routing or pricing change.

## [1.6.6] — The Fixed Deal Edition

*2026-10-07*

`--version` / `--help` answer, and today's models price correctly.

Solo $20 mailbox, 10% waived. Team $39 for the data.

### Fixed
- **`slash-tokens --version` and `--help` print and exit.** In 1.6.5 every flag fell through to a full scan of the current folder, so `--version` run from `~` scanned the home folder. An empty `bunx` run now tells you to run it in an app.
- **`preflight()` no longer throws on current models or real API IDs.** IDs are canonicalised strictly (`claude-opus-4-7` → `claude-opus-4.7`, date stamps dropped). There is no family guessing: an unknown version still fails with "Unknown model", so a new model never silently gets an older model's price.
- **`npm publish` always builds first** (`prepublishOnly`), so a stale `dist/` can't ship again (1.6.4).
- **`report()` sends numbers only.** A test pins its payload to `tokens_estimated`, `tokens_saved`, `model`, `action`, `cost_saved_usd`; prompt content never leaves the machine.
- **`npm test` runs offline.** The live integration suite (`tests/z-integration.test.ts`, which registers keys on mcpaas.live) runs only with `SLASH_LIVE=1`; the weekly `integration.yml` sets it.

### Changed
- **Model table, prices as of 2026-10-07** (checked against the Anthropic, OpenAI, xAI and Google pricing pages). Added Claude Opus 5.5 ($4/$20), Sonnet 5.5 ($2/$10), Opus 4.8 / 4.6 / 4.5, Sonnet 4.6 / 4.5, Fable 5 / 5.1 and Mythos 5 / 5.1 ($10/$50); Grok 4.7 and 4.5 ($2/$6, doubling above 200K), grok-build-0.1 ($1/$2); GPT-6 Astra ($10/$50), GPT-6.1 Sol and GPT-6 Sol ($2/$10), GPT-6 Luna ($0.10/$0.50); Gemini 3.8 / 3.7 / 3.6 Flash ($0.75/$3.75 launch price through 2026-12-31), 3.5 Flash ($1.50/$9), 3.1 Flash-Lite ($0.25/$1.50), 3.1 Pro Preview.
- **`slash-tokens/auto` routing is unchanged within 1.6.x.** `/auto` rewrites live requests only to the models it routed to in 1.6.5 (`AUTO_ROUTE_TARGETS`), using the same identification, so a patch upgrade never changes where production calls go. New models are now recognised and priced correctly in `/auto` events (`identifyModel`: `claude-opus-5-5` at $4/$20, `gpt-6-astra` at $10/$50); /auto starts routing to them in 1.7.0.
- **Routing (`preflightRoute`) follows the new ladder.** Cheapest same-provider is now GPT-6 Luna for OpenAI and Gemini 3.1 Flash-Lite for Google (Anthropic and xAI unchanged). grok-build-0.1 is priced but never a routing target (`NOT_ROUTE_TARGETS`): it's a coding-agent model. When two alternatives' costs round to the same value (tiny prompts), the lower list price wins.
- **Calibration:** new Claude, Grok and Gemini models use their family's measured factor. GPT-6 is a new generation with an unbenchmarked tokenizer, so it takes the conservative default until a bench run adds it (slash never under-reports).

No Team/Solo price change.

## [1.6.5] — The Fixed Deal Edition

*2026-08-25*

Solo $20 mailbox, 10% waived. Team $39 for the data.

Rebuilt tarball. 1.6.4 packed a stale gitignored `dist/` (`bun test` runs `src/`). This tarball contains the live ladder: Grok **4.6** / **4.3**, GPT-5.6 **Sol / Terra / Luna**, Claude **Opus 5 / Sonnet 5 / Haiku 4.5**, Gemini **3.5 Flash-Lite**.

No Team/Solo price change.

## [1.6.4] — The Fixed Deal Edition

*2026-08-25*

Live model ladder in source. **Tarball packed stale `dist/`** — `bun test` never rebuilds it. Use **1.6.5**.

No Team/Solo price change.

## [1.6.3] — The Fixed Deal Edition

*2026-08-25*

Solo $20 mailbox, 10% waived. Team $39 for the data.

Tarball first screen is the try path (`bunx` / `npx`). `preflight` is analysis (all providers); `preflightRoute` is the same-provider route. SPDX MIT; brand reservation lives in NOTICE. Empty-folder CLI is a normal no-sites result, not a hang.

No price or fee change.

## [1.6.2] — The Fixed Deal Edition

*2026-08-25*

Solo $20 mailbox, 10% waived. Team $39 for the data.

Worker already returns `fee_usd` 0. This patch is the tarball identity. House `$20` is the mailbox — we show savings, we don't skim. 10% is the comparison, waived. Team is `$39` for the data (`$390`/year). Free forever is `bunx` — no account. No `$5` house credit for Solo.

Dropped the CLI scanner's invented second 10% ("gate efficiency"). One 10% = the savings cut, waived.

## [1.6.1] — The Fixed Deal Edition

*2026-08-24*

Team/Pro is the live cart; 10% of savings shows on the weekly number as the comparison, not as what Team is charged.

1.6.0 put `counterfactual_fee_usd` on npm without Doc Gate (the tarball README still headlined v1.4). This patch is the public identity for that ship. At ship, trial metered 10% on a $5 credit (superseded the same day: house credit is $20). Team `fee_usd` is 0.

**Not claimed:** a walked Team checkout (cart unbought). 10% is postponed until-further-notice, not dropped. CLI scanner “10% gate efficiency” is a different 10% (salvage rate).

**Verification:** `cd npm && bun test` (157 pass, 2 skip). Worker: `npx vitest run tests/wjttc/slash-usage-counterfactual.test.ts tests/wjttc/slash-statement-comparison.test.ts`.

## 1.6.0 (2026-08-24)

### Fixed Deal — 10% on the report, not the Team invoice

Team/Pro is the live cart ($39/mo or $390/yr). 10% of measured savings is postponed UFN; it still appears on the weekly number as the comparison (what the meter would have been vs the plan). Trial keys still pay 10%. `report()` may return `counterfactual_fee_usd` from the worker. Site copy unchanged.

## 1.5.7 (2026-08-24)

Punch-list cleanup from the full-codebase review after calibration shipped.

## 1.5.6 (2026-08-23)

`preflightRoute()` respects `init({ route, models })`.

## 1.5.5 (2026-08-23)

CLI scanner/report calibrate and price per-provider, not one flat rate.

## 1.5.4 (2026-08-23)

Claude Sonnet 5 pricing corrected to $2/$10. Doc drift.

## 1.5.3 (2026-08-23)

WASM no longer silently truncates input above ~1.06 MB.

## 1.5.2 (2026-08-23)

Gemini and Grok factors re-verified against the 29-sample corpus.

## 1.5.1 (2026-08-23)

Corpus 9→29 samples. Claude factor 1.85→2.05 (Spanish under-report).

## 1.5.0 (2026-08-23)

Per-model calibration wired into every real call site. Gemini and Grok calibrated. Retired API IDs fixed.

## 1.4.1 (2026-04-20)

### Polish release — no code changes

**FAF 100% 🏆 · synced with a lean CLAUDE.md.** Documentation and brand consistency pass ahead of wider distribution. No SDK surface changes; all code identical to 1.4.0.

`project.faf` now scores a full 🏆 Trophy (12/12 slots). CLAUDE.md is intentionally lean — a one-line `<!-- faf: ... -->` meta-stamp and a bi-sync status line, nothing more. Every piece of context has exactly one home: structured facts in `project.faf`, narrative in `README.md`, the sync pointer in `CLAUDE.md`. Token-frugal by design — which is on-brand for a token optimization SDK.

### Changed
- **License/Brand language rewritten.** Merged the prior separate `Brand` and `License` sections into one. Leads with "Code: MIT. Fork it, ship it, change it, show it, share it, sell it." — six verbs, because *show* and *share* are community drivers. Brand protection follows in plain language ("don't represent your app as Slash") instead of the prior "violators will get a takedown request" phrasing. Consistent across the ecosystem (slash-nextjs, RadioFAF).
- **v1.4 and v1.3 callouts now stacked** at the top of both READMEs — newest first, with the 🆕 badge on v1.4. The Opus 4.7 story (v1.3) keeps its visibility, not erased by the newer release.
- **"Know the cost before the call leaves your machine."** subtitle added to `npm/README.md` so both READMEs read identically below the headline.
- **WASM badge now shows 4.8 KB** (the raw WASM engine size, matching every other surface) instead of the 5.1 KiB minzipped package total. Both numbers are true; the brand claim ("4.8 KB WASM") is the one users recognize.
- **Signature sign-off added:** 🏎️ *Don't go to the Corner Shop in a Ferrari.* — the line we've been using everywhere else now appears on both READMEs.
- **shields.io badge URLs refreshed** to the newer (`?style=flat`) format so GitHub's camo image proxy re-fetches under fresh URLs (fixes the intermittent "rate limited by upstream service" render on the bundle-size badge).

### Why
The npm package page bakes the README into the tarball at publish time. After v1.4.0 shipped, several improvements landed on GitHub but couldn't reach the npm landing page without a new publish. With the launch X post about to fire, the page visitors land on first needs to reflect the current brand and language.

---

## 1.4.0 (2026-04-19)

### The Single-Source-of-Truth Edition

Extracted `PROVIDER_MODELS` to a shared module and added `preflightRoute()` — the exact routing decision the Slash proxy makes (same-provider only). Fixes a class of downstream bug where consumers used `preflight().options[0]` as a routing decision (cross-provider analysis) instead of the actual routing. Also caught a latent bug: `claude-opus-4.7` was in `MODELS` but missing from the Anthropic provider group, making it an orphan to the routing algorithm.

### New
- **`preflightRoute(content, model)`** — returns the single cheapest same-provider `Alternative | null`. Matches mcpaas-cf proxy's `findCheapestRoute` semantics exactly. This is what downstream consumers should use to show "what Slash would route to," not `preflight().options[0]`.
- **`PROVIDER_MODELS`** and **`providerOf(model)`** — exported from the new `providers.ts` shared module. Single source of truth for same-provider grouping.

### Changed
- **`intercept.ts` refactored** — no longer maintains its own `PROVIDER_MODELS` copy; imports from `providers.ts`. Removes drift risk between `preflight.ts` and `intercept.ts`.
- **`claude-opus-4.7` added to Anthropic provider group** — was already in `MODELS` but orphaned from `PROVIDER_MODELS`, caught by the new test suite.

### Clarified (not changed)
- **`preflight().options` is cross-provider analysis** — returns cheapest models globally, sorted by price. Use it to *show alternatives*. Do not use it as a routing decision.
- **`preflightRoute()` is the routing decision** — same-provider only. Use it to show *"what would Slash route to right now."*

### Testing
- 127 pass, 0 fail, 432 assertions (up from 118 / 386 in v1.3.0)
- 7 new TIER 1 BRAKE tests asserting the same-provider invariant, null return semantics, and `providerOf` hygiene
- See `TEST-NOTES.md` for the full test matrix and WJTTC tier plan

### Docs
- `TEST-NOTES.md` — new living doc collecting invariants and WJTTC tier plan

### Non-breaking
- `preflight()` behavior unchanged
- All existing exports retained
- Only additions + one internal refactor

---

## 1.3.0 (2026-04-16)

### The Opus 4.7 Edition

Same-day support for Claude Opus 4.7 — the new flagship — with measured token calibration and proxy-ready benchmarking. Plus a Gemini URL-extraction fix.

### New
- **Opus 4.7 support** — pricing + calibration layer. Measured 1.16–1.51x token increase vs prior Opus generations
- **Benchmark harness** — now supports custom proxy + auth headers, so you can benchmark Slash against direct upstream
- **Gemini URL model extraction** fix — proxy path correctly identifies model from `/v1beta/models/:model:generateContent`
- **Cross-repo integration** — Gemini proxy path covered by integration tests

### Model Registry
- `claude-opus-4.7` with confirmed API ID `claude-opus-4-7`
- All 4 providers routable through Slash proxy (Anthropic, OpenAI, xAI, Google)

### Testing
- 118 pass, 0 fail, 386 assertions

### Docs
- Honest production analysis — $75.98 saved, $7.60 collected (real numbers, not projections)

---

## 1.2.1 (2026-04-15)

### Fixes
- Add `pass` action type to `ReportOptions` — SDK types now match server (`prevented | routed | pass`)

### Testing
- Cross-repo integration suite: 17 tests verifying SDK ↔ mcpaas-cf contract
- Self-registering test keys, no secrets needed
- TIER 5 proxy-path tests (Anthropic gateway, OpenAI, txn counting)
- 118 tests total, 374 assertions

---

## 1.2.0 (2026-04-14)

### The Next.js Edition

Session summary on exit — every time you stop your dev server, Slash prints how much you saved that session:
```
[slash] Session: 47 calls | 23 routed | $0.89 salvaged — The more you build, the more you save
```
Fires on `exit`, `SIGINT` (Ctrl+C), and `SIGTERM`. Zero calls = silent.

### New
- `auto` mode: session summary on process exit
- Dashboard: 90-day transaction history (History panel, show all)
- Dashboard: live feed now scrollable, shows `$saved` instead of raw token counts

### Testing
- 99 pass, 0 fail, 326 assertions

---

## 1.1.2 (2026-04-13)

### Fixes
- Fix Haiku model ID — `claude-haiku-4-5-20251001` (was wrong, routing would fail)
- Action types aligned to Gate vocabulary — `prevented | routed` (was `skipped | reduced | routed`)

### Testing
- 99 pass, 0 fail, 326 assertions

## 1.1.1 (2026-04-08)

Token Optimization for Context Engineers.

### Auto Mode — Routes to Cheapest Model
- `import 'slash-tokens/auto'` — one import, every call optimized
- Routes within same provider: Opus → Haiku, GPT-5.4 → Nano, Grok → Fast
- Rewrites request body before fetch — the API gets the cheaper model
- Verbose by default — new users see every call, every route, every save
- Nudges at $5/$10/$25/$50/$100 thresholds: `⚡ $5 salvaged — keep building`

### Configuration
- `init({ route: true })` — route to cheapest model (default)
- `init({ route: false })` — track only, don't touch my models
- `init({ models: ['claude-haiku', 'claude-sonnet'] })` — model-level control
- `init({ quiet: true })` — nudges only, no per-call logging

### CLI
- Evaluator doesn't charge — `bunx slash-tokens` is free
- "Token optimization analysis" (not "burn analysis")
- "TOKENS SALVAGED" (not "savings")
- "DAILY TOKEN VOLUME" (not "daily burn")
- Single "Next" link to setup page

### API
- `salvaged` / `salvagePercent` (replaces `savings` / `savingsPercent`)
- npm description: "Token Optimization for Context Engineers"

### Testing
- 99 pass, 0 fail, 326 assertions

## 1.1.0 (2026-04-07)

Token Optimization for Context Engineering.

### Features
- `preflight(content, model)` — tokens, cost, fits, cheaper alternatives
- `import 'slash-tokens/auto'` — one import, every LLM call pre-flighted
- 10 models with verified April 2026 pricing (Claude, Grok, Gemini, GPT)
- `report()` — metered savings reporting, 10% of what you save
- `init()` — key configuration with 3-layer resolution
- `MODELS` — full pricing table exported for direct access
- `listModels()` — enumerate all supported models

### Models (April 2026)
- Anthropic: claude-opus ($5/M), claude-sonnet ($3/M), claude-haiku ($1/M)
- xAI: grok-4.20 ($2/M), grok-4-1-fast ($0.20/M)
- Google: gemini-3.1-pro ($2/M), gemini-2.5-flash ($0.30/M)
- OpenAI: gpt-5.4 ($2.50/M), gpt-5.4-mini ($0.75/M), gpt-5.4-nano ($0.20/M)

### Auto mode
- Intercepts fetch() to Anthropic, OpenAI, xAI, Google endpoints
- Model name normalization (handles full API IDs + legacy names)
- Non-blocking, sub-millisecond

### Testing
- 323 tests: 172 Zig, 101 TypeScript, 50 API

## 1.0.0 (2026-04-07)

Initial v1 release. Superseded by 1.1.0 (pricing corrections).

## 0.3.0 (2026-04-06)

Deprecated. Added preflight + auto mode with outdated pricing.

## 0.2.0 (2026-04-06)

Deprecated. Added report() + init() SDK integration.

## 0.1.0 (2026-04-04)

Deprecated. Token estimation + CLI scanner.

## 0.0.1 (2026-04-02)

Initial placeholder.

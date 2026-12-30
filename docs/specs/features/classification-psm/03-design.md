# Design: Classification PSM

**Linked issue:** #6 — https://github.com/commonkads/engine/issues/6

## New files

- `src/knowledge/psm/classification-psm.ts` — `ClassificationPsm`, `CategoryMatch`, `ClassificationResult`.
- `src/knowledge/psm/classification-psm.test.ts` — unit tests for the template with default hooks.
- `src/knowledge/psm/__fixtures__/apple-classification/`
  - `types.ts` — `AppleInput`.
  - `apple-classification-psm.ts` — subclass of `ClassificationPsm`.
  - `wiring.ts` — builds the `TaskConfig` and a `LocalFileStore`, mirroring the vital-signs wiring.
  - `apple-classification-psm.test.ts` — end-to-end run through `RuntimeEngine` with a fake inference provider, loading knowledge from the `@commonkads/knowledge-examples` package as the vital-signs test does.

## New knowledge domain (separate repository)

The apple knowledge lives in the `knowledge-examples` repository (`@commonkads/knowledge-examples`), under `knowledge/apple-classification/`, in the CML three-layer layout used by the other examples:

- `knowledge-model.yml` — `name: apple-classification`.
- `domain/schema.yml` — ontology: the apple attributes (color, taste, firmness, size) and their allowed values.
- `inference/varieties.yml` — the candidate category model (about four varieties and their typical attribute values); the `categories` role.
- `inference/matching.md` — instructions for matching feature values against a variety; the `matching` role.
- `task/apple-classification.yml` — `template: classification`, `role-mappings` for `categories`, `ontology`, `matching`, plus input and output schemas.

This is its own feature in that repository (own branch, review, changeset, and release, a minor bump to 3.1.0). The engine then raises its dependency to `^3.1.0`. The engine's PR cannot pass CI until that version is published. During engine development, the sibling checkout is linked locally with `npm install --no-save ../knowledge-examples`, which leaves `package.json` and the lockfile untouched.

## Changed files

- `src/lang/inference-type.ts` — add `'generate'` to the union.
- `src/knowledge/psm/index.ts` — export `classification-psm.js`.
- `src/knowledge/psm-factory.ts` — add `'classification'` to `BuiltInTemplateName` and `BUILT_IN_TEMPLATES`. Its test (if present for the factory) gains one case.
- Docs: `docs/specs/requirements.md` (new REQ section after REQ-5), `docs/specs/design.md`, `CLAUDE.md` (template names), `README.md`, `CHANGELOG.md`, `package.json` version (minor bump).

## Template structure

`ClassificationPsm extends BasePsm` and follows the shape of `CausalCoveringPsm`:

- `STEP_NAMES = ['generate', 'specify', 'obtain', 'match'] as const`.
- `initializeState(input)` returns `{ rawInput: input }`.
- `isDeterministic(step)` is `step !== 'match'`.
- `operationTypeFor` maps each step name to the same-named `InferenceType`; an unknown name throws.
- `inputRoles`: `generate` → `['categories']`; `match` → `['ontology', 'matching']`; others `undefined`.
- `dynamicInputRoles`: `specify` → `['candidatesText']`; `obtain` → `['attributesText']`; `match` → `['candidatesText', 'attributesText', 'featureValues']`; `generate` `undefined`.
- `outputRoles`: `generate` → `['candidatesText']`; `specify` → `['attributesText']`; `obtain` → `['featureValues']`; `match` → `['categoryMatches', 'result']`.

## Data flow

State keys, in order of writing:

1. `rawInput` — set by `initializeState`.
2. `generate`: the engine fetches the `categories` knowledge text and passes it as `output`. `updateGenerate` returns it as `state.candidatesText`.
3. `specify`: no knowledge text. The step's `dynamicInputRoles` makes the engine verify `candidatesText` exists. `updateSpecify` reads `state.candidatesText` and returns `state.attributesText`.
4. `obtain`: same pattern; `updateObtain` returns `state.rawInput` as `state.featureValues`.
5. `match`: the engine fetches `ontology` and `matching` knowledge, routes the three dynamic inputs into `buildPrompt`, calls the provider, and passes the raw output to `applyStep`, which sets `state.categoryMatches = updateMatch(output, state)` and then `state.result = buildResult(state.categoryMatches, state)`.
6. `mapOutput` returns `state.result`.

For deterministic steps the hook's `output` argument is the step's knowledge text (empty for `specify` and `obtain`). The deterministic hooks that depend on earlier steps therefore read `state`, not `output`. This is the same arrangement `AssessmentWithAbstractionPsm.updateObtain` already uses.

## Hooks and defaults

All `protected`, synchronous, no inference reference.

| Hook | Signature | Default |
|---|---|---|
| `updateGenerate` | `(output: unknown, state) => string` | Requires a string (throws `TypeError` otherwise, like `CausalCoveringPsm.updateHypothesise`); returns it unchanged. |
| `updateSpecify` | `(output: unknown, state) => string` | Returns `String(state.candidatesText)`. |
| `updateObtain` | `(output: unknown, state) => unknown` | Returns `state.rawInput`. |
| `updateMatch` | `(output: unknown, state) => CategoryMatch[]` | `parseJsonArray(output)`, then validates every entry (below). |
| `buildResult` | `(matches: CategoryMatch[], state) => ClassificationResult` | Returns `{ matches }`, order preserved, nothing dropped. |

**Entry validation in `updateMatch`.** Each entry must be an object with a string `category` and a `result` of `'match' | 'no-match' | 'unknown'`; `reason`, if present, must be a string. Any violation throws a `TypeError` naming the entry index, which the engine wraps in `TaskExecutionError` for the `match` step. The other templates cast without checking; here the truth value is the entire output, so a typo such as `"matched"` should fail loudly rather than flow to callers. The check does not require every candidate to appear, because candidates are opaque text at this level. A domain subclass that parses candidates can override `updateMatch` to add that check.

## Prompt

`buildPrompt` handles `match` only and throws `ClassificationPsm has no prompt for non-deterministic step "<name>"` otherwise. Layout, joined with blank lines, following the existing templates:

1. `knowledgeText` (ontology and matching instructions)
2. `## Candidate Categories` + `candidatesText`
3. `## Attributes Examined` + `attributesText`
4. `## Observed Feature Values` + pretty-printed `featureValues`
5. `## Instructions`: evaluate every candidate; return ONLY a JSON array of `{"category", "result": "match" | "no-match" | "unknown", "reason"}`, one per candidate, without omitting or ranking any; use `unknown` when the feature values cannot decide it. Followed by `buildExplainInstruction(explain)`.

## Fixture

Apple-variety classification with a small category model (about four varieties; attributes such as color, taste, firmness). The subclass `AppleClassificationPsm` overrides `updateSpecify` to restrict attributes to those the input actually reports, using plain code and no LLM, which demonstrates the override-hooks pattern as `VitalSignsAssessmentPsm` does. The fake inference provider in the fixture test derives its answer deterministically from the prompt's feature values, so the test checks the engine path without a live model.

## Tests

`classification-psm.test.ts` uses a fake in-memory store and a canned inference function, as `causal-covering-psm.test.ts` does, so the template tests do not depend on knowledge-examples; only the apple fixture test does. Cases map one-to-one to the requirement 12 list:

- Sequence and termination: run through `RuntimeEngine.execute`; assert step order via `context.timings`/audit log and that `getNextStep` returns `null` afterwards.
- Determinism: `getNextStep` returns `deterministic: true` for `generate`, `specify`, `obtain`, `false` for `match`.
- Default hooks: each hook with representative state → expected value; `updateGenerate` rejects a non-string.
- `updateMatch`: valid array accepted; fenced or prose-wrapped JSON accepted (via `parseJsonArray`); non-array rejected; entry with bad `result`, missing `category`, or non-string `reason` rejected.
- `buildResult`: keeps `match`, `no-match`, and `unknown` entries, in order.
- `buildPrompt`: `match` prompt contains the three sections and the explain instruction when `explain` is true; a deterministic step name throws.
- Role declarations: end-to-end run succeeds, proving `outputRoles` and `dynamicInputRoles` are satisfied; a subclass whose `updateObtain` returns `undefined` fails at `obtain` with `TaskExecutionError`.
- Factory: `'classification'` yields a `ClassificationPsm`.

## Decisions and trade-offs

- **Result built inside `match`.** Matches the canon (no concluding step) at the cost of departing from the other three templates' trailing `conclude`. `match` therefore declares two output roles.
- **Strict `updateMatch` validation.** Slightly stricter than sibling templates; justified above. Easy to relax by overriding.
- **Fixture knowledge in knowledge-examples.** Matches how the vital-signs fixture works and gives users a real, reusable example domain. The cost is a cross-repository dependency: knowledge-examples must be released first, and the engine's PR waits on it.
- **Opaque candidates.** Candidates and attributes stay text, consistent with `normsText` and `hypothesesText`. Structured candidates (needed to enforce completeness) are left to domain subclasses.
- **No change to `BasePsm`, the engine, `Method`, or `Inference`.**
- **Versioning.** Additive change: minor version bump.

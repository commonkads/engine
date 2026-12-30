# Tasks: Classification PSM

**Linked issue:** #6 — https://github.com/commonkads/engine/issues/6

Verification commands (engine repo root): type-check = `npx tsc --noEmit -p tsconfig.test.json`; lint = `npx eslint <files>`; tests = `node --no-warnings --import tsx/esm --test <file>`.

Conventions for every task: American English; no `console.*`; imports use `.js` suffixes; hooks are `protected`, synchronous, no `IInferenceProvider`; follow `src/knowledge/psm/causal-covering-psm.ts` for structure and `src/knowledge/psm/causal-covering-psm.test.ts` for test setup (`FakeFileStore`, `catalog`, `RuntimeContext`, `RuntimeEngine`).

## Part A — knowledge-examples repository (separate feature, own workflow)

Done first; the engine's fixture test depends on it. Runs in `/home/robpr/projects/commonkads/knowledge-examples` on branch `feature/apple-classification`, following that repo's `docs/feature-workflow.md` (its own requirements, review, changeset, commit, PR). Releasing it (merge and publish) needs your explicit go-ahead.

### A1. Add `knowledge/apple-classification/`

Create, mirroring `knowledge/car-diagnosis/`:

- `knowledge-model.yml`: `name: apple-classification`
- `domain/schema.yml`: ontology. `attributes:` list of `{name, description, values}` for `color` (red, green, yellow, mixed), `taste` (sweet, tart, balanced), `firmness` (soft, medium, firm), `size` (small, medium, large).
- `inference/varieties.yml`: header comment saying the generate step passes this file verbatim. `varieties:` list of exactly four entries `{name, typical: {color, taste, firmness, size}}`: Granny Smith (green, tart, firm, medium), Fuji (mixed, sweet, firm, large), Gala (mixed, sweet, medium, medium), Red Delicious (red, sweet, soft, large).
- `inference/matching.md`: heading "Apple Variety Matching". Rules: for each variety, return `match` when every observed attribute equals the variety's typical value, `no-match` when any observed attribute differs, `unknown` when no attribute was observed or the observed ones are not enough to decide. Every variety must be returned.
- `task/apple-classification.yml`: `name: apple-classification`, `goal`, `roles: {input: [case-data], output: [classification]}`, `template: classification`, `role-mappings: {categories: inference/varieties.yml, ontology: domain/schema.yml, matching: inference/matching.md}`, input schema (object with optional string properties `color`, `taste`, `firmness`, `size`), output schema (object with `matches`: array of objects with `category`, `result` enum `[match, no-match, unknown]`, `reason`).
- Add a changeset (`.changeset/*.md`) marking `@commonkads/knowledge-examples` minor. Update that repo's README list of examples if it has one.

Verify: files parse as YAML (`node -e "require('yaml')..."` is unavailable there, so use `python3 -c "import yaml,sys;yaml.safe_load(open(sys.argv[1]))" <file>` for each `.yml`).

## Part B — engine repository (branch `feature/classification-psm`)

### B0. Local link for development

Run `npm install --no-save ../knowledge-examples` so `@commonkads/knowledge-examples` resolves to the sibling checkout, which already contains A1. Do not commit `package.json` or lockfile changes from this step. Verify: `ls node_modules/@commonkads/knowledge-examples/knowledge/apple-classification/task/apple-classification.yml`.

### B1. Add `generate` to `InferenceType`

Edit `src/lang/inference-type.ts`: add `| 'generate'` to the union. No other change. Verify: type-check.

### B2. `ClassificationPsm`

Create `src/knowledge/psm/classification-psm.ts`. Export:

```ts
export type CategoryResult = 'match' | 'no-match' | 'unknown';
export interface CategoryMatch { category: string; result: CategoryResult; reason?: string }
export interface ClassificationResult { matches: CategoryMatch[] }
```

`export class ClassificationPsm extends BasePsm`, `STEP_NAMES = ['generate','specify','obtain','match'] as const`, constructor `(roleMappings)` calling `super`.

- `initializeState(input)` → `{ rawInput: input }`.
- `isDeterministic(step)` → `step !== 'match'`.
- `operationTypeFor(step)` → the same-named `InferenceType` for the four steps; any other name throws `Error('ClassificationPsm has no operation type for step "<name>"')`.
- `inputRoles`: generate `['categories']`; match `['ontology','matching']`; else `undefined`.
- `dynamicInputRoles`: specify `['candidatesText']`; obtain `['attributesText']`; match `['candidatesText','attributesText','featureValues']`; else `undefined`.
- `outputRoles`: generate `['candidatesText']`; specify `['attributesText']`; obtain `['featureValues']`; match `['categoryMatches','result']`; else `undefined`.
- `applyStep(state, step, output)`: generate → `state.candidatesText = this.updateGenerate(output, state)`; specify → `state.attributesText = this.updateSpecify(output, state)`; obtain → `state.featureValues = this.updateObtain(output, state)`; match → `state.categoryMatches = this.updateMatch(output, state)` then `state.result = this.buildResult(state.categoryMatches as CategoryMatch[], state)`; default throws `Error('ClassificationPsm has no handler for step "<name>"')`.
- Hooks (protected, with doc comments saying what the default does and when to override):
  - `updateGenerate(output, _state): string` — if `typeof output !== 'string'` throw `TypeError('ClassificationPsm.updateGenerate: expected string, got <typeof>')`; else return it.
  - `updateSpecify(_output, state): string` — `return String(state.candidatesText)`.
  - `updateObtain(_output, state): unknown` — `return state.rawInput`.
  - `updateMatch(output, _state): CategoryMatch[]` — `parseJsonArray(output)`, then for each entry at index `i`: must be a non-null non-array object, `category` a string, `result` one of the three literals, `reason` absent or a string; otherwise `throw new TypeError('ClassificationPsm.updateMatch: invalid entry at index <i>: <what is wrong>')`. Return the entries as `CategoryMatch[]`. Do not require completeness.
  - `buildResult(matches, _state): ClassificationResult` — `return { matches }` (same order, nothing dropped).
- `buildPrompt(step, _state, knowledgeText, explain, inputs)`: for any step other than `match` throw `Error('ClassificationPsm has no prompt for non-deterministic step "<name>"')`. Otherwise return, joined by `'\n\n'`: `knowledgeText`, `'## Candidate Categories'`, `String(inputs.candidatesText)`, `'## Attributes Examined'`, `String(inputs.attributesText)`, `'## Observed Feature Values'`, `JSON.stringify(inputs.featureValues, null, 2)`, `'## Instructions'`, and the instruction string: `'Evaluate every candidate category against the observed feature values. Return ONLY a JSON array with exactly one object per candidate: {"category": <candidate name>, "result": "match" | "no-match" | "unknown", "reason": <short reason>}. Do not omit, rank, or select candidates; use "unknown" when the feature values cannot decide.'` + `buildExplainInstruction(explain)`.
- `mapOutput(state)` → `state.result`.

Edit `src/knowledge/psm/index.ts`: add `export * from './classification-psm.js';`. Verify: type-check; lint the two files.

### B3. Unit tests for the template

Create `src/knowledge/psm/classification-psm.test.ts` (no knowledge-examples dependency). Cases (input → expected):

1. Full run through `RuntimeEngine` with a fake store and an inference stub returning `[{"category":"A","result":"match"},{"category":"B","result":"no-match"},{"category":"C","result":"unknown"}]`: result `{matches: [...]}` all three in order; steps ran in order generate, specify, obtain, match (check via `context.timings` or an audit log); `getNextStep` after completion is `null`.
2. `getNextStep` on a fresh state: `generate` has `deterministic: true`; after each update, `specify` and `obtain` true, `match` false. Operation types are `generate`, `specify`, `obtain`, `match`.
3. Defaults: `updateGenerate('text')` returns `'text'`; `updateGenerate(5)` throws `TypeError`; `updateSpecify` returns `candidatesText`; `updateObtain` returns `rawInput`. (Expose protected hooks via a tiny test subclass.)
4. `updateMatch`: valid array accepted; JSON in a ```json fence accepted; `'{}'` rejected; entries with `result: 'matched'`, missing `category`, non-string `reason`, or a non-object entry each rejected with a message containing the index.
5. `buildResult` keeps match, no-match, unknown entries in order.
6. `buildPrompt`: `match` prompt contains the three section headings and the explain wrapper text when `explain` is true; `buildPrompt` for step `generate` throws.
7. A subclass whose `updateObtain` returns `undefined` makes `engine.execute` throw `TaskExecutionError` naming step `obtain`.
8. `loadTaskFromTaskDefinition` with `template: 'classification'` returns a `TaskConfig` whose `psm` is a `ClassificationPsm`.

Verify: run the test file; type-check; lint.

### B4. Register in the factory

Edit `src/knowledge/psm-factory.ts`: import `ClassificationPsm`; add `'classification'` to `BuiltInTemplateName`; add `'classification': (rm) => new ClassificationPsm(rm)` to `BUILT_IN_TEMPLATES`. Verify: B3 case 8 passes; type-check.

### B5. Apple fixture

Create under `src/knowledge/psm/__fixtures__/apple-classification/`:

- `types.ts`: `export interface AppleInput { color?: string; taste?: string; firmness?: string; size?: string }`.
- `apple-classification-psm.ts`: `AppleClassificationPsm extends ClassificationPsm`, overriding `updateSpecify(_output, state)` to parse `state.candidatesText` with `parse` from `yaml`, collect the attribute names that appear in the varieties' `typical` maps and are present (non-empty) in `state.rawInput`, and return them as `- <name>` lines (one per line, in order color, taste, firmness, size). Import the base class from `../../index.js`.
- `wiring.ts`: like the vital-signs wiring: `roleMappings = { categories: 'inference/varieties.yml', ontology: 'domain/schema.yml', matching: 'inference/matching.md' }`; return `{ task, fileStore }` using `LocalFileStore(knowledgeRoot)`; function `createAppleClassification(knowledgeRoot)`.
- `apple-classification-psm.test.ts`: knowledge root from `require.resolve('@commonkads/knowledge-examples/package.json')` + `knowledge/apple-classification`, as in the vital-signs test. Fake inference computes, from the `## Observed Feature Values` JSON in the prompt, a `match`/`no-match` per variety per the table in A1 (`unknown` when nothing was observed). Cases: input `{color:'green',taste:'tart',firmness:'firm',size:'medium'}` → Granny Smith `match`, the other three `no-match`, four matches total; input `{}` → four `unknown` entries; `specify` output lists only attributes present in the input (assert on `state` via the prompt text or on the subclass's hook through a test subclass).

Verify: run the fixture test; type-check; lint.

### B6. Docs, version, changelog

(Phase 7 does the final pass; list here so nothing is missed.) Update `docs/specs/requirements.md` (new REQ section after REQ-5, same format), `docs/specs/design.md`, `CLAUDE.md` (template names in the architecture section), `README.md` Features bullet, `CHANGELOG.md` entry and `package.json` minor bump, `07-changes.md`. Raise `package.json`'s `@commonkads/knowledge-examples` dependency to `^3.1.0` (or the version actually published) once released; then `npm install` to refresh the lockfile.

### B7. Final checks

`npm run compile` (includes lint fixes and type-check) and the full suite `npm test`. All must pass with the dependency pointing at the published knowledge-examples version.

## Order and gates

A1 → (A released, with your approval) in parallel with B1–B5 using the local link → B6 → B7. B5's test cannot pass in CI until A is published; B0's link is only for local runs.

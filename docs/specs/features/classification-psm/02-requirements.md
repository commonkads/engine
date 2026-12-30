# Requirements: Classification PSM

**Linked issue:** #6 — https://github.com/commonkads/engine/issues/6

## In scope

1. **New template.** `ClassificationPsm` in `src/knowledge/psm/classification-psm.ts`, extending `BasePsm` and exported from `src/knowledge/psm/index.ts`.
2. **Step sequence.** Fixed order, one pass each, all candidates handled together (linearized loop; see #29):

   | Step | Mode | Operation type | State key written |
   |------|------|----------------|-------------------|
   | `generate` | deterministic | `generate` | `candidatesText` |
   | `specify` | deterministic | `specify` | `attributesText` |
   | `obtain` | deterministic | `obtain` | `featureValues` |
   | `match` | LLM | `match` | `categoryMatches`, `result` |

3. **Case input.** `initializeState(input)` stores the raw input as `rawInput`, as in Assessment. There is no separate initial `obtain`; `generate` and `obtain` read `rawInput` through their hooks.
4. **Hooks.** Each is `protected`, synchronous, and has no reference to `IInferenceProvider`:
   - `updateGenerate(output, state)` — default: returns the category model's knowledge text unchanged.
   - `updateSpecify(output, state)` — default: returns the candidates text unchanged (all candidates, all attributes).
   - `updateObtain(output, state)` — default: returns `state.rawInput`.
   - `updateMatch(output, state)` — default: parses the LLM output as a JSON array of `CategoryMatch`.
   - `buildResult(matches, state)` — default: wraps the matches in a `ClassificationResult`.

   A domain subclass overrides only the hook(s) it needs.
5. **Types**, defined in `classification-psm.ts`:
   - `CategoryMatch`: `category: string`, `result: 'match' | 'no-match' | 'unknown'`, `reason?: string`. No numeric score.
   - `ClassificationResult`: `matches: CategoryMatch[]`, one per candidate, in the order the LLM returned them. No ranking, no selection, no verdict.
6. **Result.** `mapOutput` returns `state.result`. `buildResult` runs as part of the `match` step's state update (no separate `conclude` step). It never drops, ranks, or selects candidates.
7. **Knowledge roles.**
   - Static `inputRoles`: `generate` → `categories`; `match` → `ontology`, `matching`. `specify` and `obtain` declare none.
   - `dynamicInputRoles`: `specify` → `candidatesText`; `obtain` → `attributesText`; `match` → `candidatesText`, `attributesText`, `featureValues`.
   - `outputRoles`: each step declares the state key(s) in the table above, so the engine's output validation applies.
8. **Prompt.** `buildPrompt` handles `match` only and throws for any other step. The prompt asks for ONLY a JSON array of `{"category", "result", "reason"}`, one entry per candidate, and honors the `explain` instruction as other templates do.
9. **`InferenceType`.** Add `'generate'` to `src/lang/inference-type.ts`. No other `lang` changes.
10. **Factory.** Register the template as `'classification'` in `src/knowledge/psm-factory.ts` (`BuiltInTemplateName` and `BUILT_IN_TEMPLATES`).
11. **Fixture domain.** An apple-variety classification example. The knowledge files live in the `knowledge-examples` repository as `knowledge/apple-classification/` (released as a minor version, then adopted by raising the engine's dependency). The engine holds a fixture under `src/knowledge/psm/__fixtures__/apple-classification/`: a subclass that overrides at least one hook (e.g. `updateSpecify` to restrict attributes), plus wiring and a test like the vital-signs fixture.
12. **Tests.** Unit tests in `src/knowledge/psm/classification-psm.test.ts` and the fixture's test file, with a stubbed inference provider (no live LLM):
    - the full step sequence runs in order and then `getNextStep` returns `null`
    - `generate`, `specify`, `obtain` are deterministic; `match` is not
    - each default hook (input → expected state)
    - default `updateMatch` parses a valid array and rejects non-array or malformed output
    - `buildResult` keeps every candidate, including `no-match` and `unknown`, in order
    - `buildPrompt` for `match` includes candidates, attributes, and feature values; throws for a deterministic step
    - `outputRoles` and `dynamicInputRoles` declarations pass engine validation end to end
    - a subclass override of one hook changes only that step's behavior
    - factory resolves `'classification'`
13. **Docs.** Update `docs/specs/requirements.md` (new template section) and `docs/specs/design.md`, the CLAUDE.md template lists, the README feature list, and the CHANGELOG (minor version bump).

## Out of scope

- True iteration over candidates and early stopping (tracked in #29).
- Selecting, ranking, or scoring categories. Choosing one category is a separate task that can be chained.
- An `abstract` step or any feature derivation by an LLM.
- Multi-step or hierarchical classification (class taxonomies walked top-down).
- Changes to `BasePsm`, the engine, `Method`, or `Inference`.
- Type checking of category model contents; the category model is opaque knowledge text unless a subclass interprets it.
- Cloud providers or live-LLM integration tests.
- Publishing a release of knowledge-examples is a separate step in that repository's own workflow.

## Open points (proposed, for sign-off)

- **Role names.** `categories`, `ontology`, `matching`, and the state keys in the table are proposals. They follow the naming style of the existing templates.
- **Default `specify`.** Passing all candidates and attributes through unchanged is the simplest default. Domain subclasses narrow it, as `VitalSignsAssessmentPsm` does for norms.
- **Template name.** `'classification'` (shorter than the `assessment-with-abstraction` style because there is only one classification variant).
- **Fixture domain.** Apple varieties, a small classic classification example. Knowledge lives in knowledge-examples (agreed).

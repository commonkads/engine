# Design: wire Inference.outputRoles in the engine

**Linked issue:** #24 — https://github.com/commonkads/engine/issues/24

## New files

None in `src/`.

## Changed files

| File | Change |
|---|---|
| `src/lang/inference.ts` | Add `dynamicInputRoles?: string[]` with a doc comment contrasting it with static `inputRoles`. Document `outputRoles` as enforced. |
| `src/lang/method.ts` | `buildPrompt(step, state, knowledgeText, explain, inputs: Record<string, unknown>)` — `inputs` appended as the last parameter. |
| `src/core/engine.ts` | Routing and validation steps in `executeStep` (below). |
| `src/knowledge/psm/base-psm.ts` | Protected hooks `outputRoles(stepName)` and `dynamicInputRoles(stepName)`, default `undefined`; `getNextStep` includes them on the `Step`; abstract `buildPrompt` gains `inputs`. |
| The three PSM templates | Declare roles (table below); `buildPrompt` reads `inputs.<role>` instead of `state.<key>`. |
| `src/core/engine.test.ts` | Fake PSMs updated to the new signature; new cases. |
| PSM tests, vital-signs fixture | New signature; assertions that `getNextStep` returns declared roles. |
| CLAUDE.md, README, CHANGELOG, `docs/specs/requirements.md`, `docs/specs/design.md` | Updated in Phase 7. |

## Data flow in `executeStep`

All inside the existing `try`, so failures are wrapped in `TaskExecutionError(step.name, …)`.

1. **Resolve dynamic inputs** — for each `step.dynamicInputRoles` entry read `state[role]`; `undefined` throws an error naming the step and role. Collect values into `inputs`. Runs before any catalog or inference work.
2. **Fetch knowledge** — unchanged.
3. **Get output** — deterministic: knowledge text; otherwise `infer`, which passes `inputs` to `psm.buildPrompt`.
4. **`psm.updateState`** — unchanged.
5. **Validate outputs** — collect every `step.outputRoles` entry where `state[role] === undefined`; if any, throw one error listing all of them.
6. **Record** audit log and timings — unchanged.

Deterministic steps never call `buildPrompt`, so their routed inputs are only checked for presence.

## Role declarations (state keys the PSMs already write)

| PSM | Step | dynamicInputRoles | outputRoles |
|---|---|---|---|
| Assessment | obtain | — | `caseData` |
| | specify | — | `normsText` |
| | abstract | `caseData` | `derivedValues` |
| | evaluate | `normsText`, `caseData`, `derivedValues` | `normAssessments` |
| | conclude | `normAssessments` | `result` |
| Causal covering | observe | — | `observations` |
| | hypothesize | — | `hypothesesText` |
| | verify | `hypothesesText`, `observations` | `hypotheses` |
| | conclude | `hypotheses` | `result` |
| Monitoring | observe | — | `observations` |
| | compare | — | `normsText` |
| | evaluate | `normsText`, `observations` | `deviations` |
| | conclude | `deviations` | `result` |

`conclude` steps read their input in `applyStep`, not a prompt; their declarations add only the fail-fast check.

## Decisions

- New failures are plain `Error`s (matches the existing "requires knowledge refs" error); `TaskExecutionError` carries the step name.
- `inputs` is the last `buildPrompt` parameter, preserving existing argument order.
- Strict validation is a small behavior change: `AssessmentWithAbstractionPsm.updateObtain` returns `state.rawInput`, so an `undefined` task input now fails `obtain`. Noted in the CHANGELOG.
- Validation is presence-only; it cannot tell whether a step wrote a key or it already existed. Detecting that needs state snapshots and is out of scope.
- The `state.caseData ?? state.rawInput` fallback in the abstraction prompt is dropped; `abstract` declares `caseData` as an input.

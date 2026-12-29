# Changes: wire Inference.outputRoles in the engine

**Linked issue:** #24 — https://github.com/commonkads/engine/issues/24

Version 0.7.0.

## New

| File | Purpose |
|---|---|
| `src/knowledge/psm/base-psm.test.ts` | Tests for the new `BasePsm` role hooks |
| `src/knowledge/psm/assessment-with-abstraction-psm.test.ts` | Role declaration and prompt tests (no test file existed) |

## Modified

| File | Reason |
|---|---|
| `src/lang/inference.ts` | Add `dynamicInputRoles`; document `outputRoles` as enforced |
| `src/lang/method.ts` | `buildPrompt` gains `inputs`, documented |
| `src/core/engine.ts` | Resolve dynamic inputs before each step; validate output roles after `updateState`; own-property lookups |
| `src/core/engine.test.ts` | New routing and validation cases, including inherited property names |
| `src/knowledge/psm/base-psm.ts` | `outputRoles()` / `dynamicInputRoles()` hooks; roles set on `getNextStep` |
| The three PSM templates | Declare roles; prompts read `inputs` (assessment `?? state.rawInput` fallback dropped) |
| Causal-covering and monitoring PSM tests | Role and prompt tests |
| `README.md`, `CLAUDE.md`, `docs/specs/requirements.md`, `docs/specs/design.md`, `CHANGELOG.md`, `package.json` | Docs and version 0.7.0 |

## Deviations from design

- Added `assessment-with-abstraction-psm.test.ts`, since none existed.
- The vital-signs fixture needed no change (its PSM does not override `buildPrompt`).
- Review advisories fixed: own-property role lookups (`Object.hasOwn`), `inputs` doc comment, CHANGELOG notes.

## Follow-ups

- Diagram generation from declared roles: #26.

# Changes: Classification PSM

**Linked issue:** #6 — https://github.com/commonkads/engine/issues/6

Version 0.8.0.

## New

| File | Purpose |
|---|---|
| `src/knowledge/psm/classification-psm.ts` | `ClassificationPsm` template (`generate → specify → obtain → match`), `CategoryMatch` and `ClassificationResult` types, strict `updateMatch` validation |
| `src/knowledge/psm/classification-psm.test.ts` | Step sequence, hooks, validation, role declarations, explain mode |
| `src/knowledge/psm/__fixtures__/apple-classification/` | Apple variety fixture: PSM subclass (`updateSpecify`), wiring (task YAML input schema), types, tests |
| `docs/specs/features/classification-psm/` | Brainstorm, requirements, design, tasks, review, progress, and this changes doc |

## Modified

| File | Reason |
|---|---|
| `src/lang/inference-type.ts` | Add `generate` operation type |
| `src/knowledge/psm/index.ts` | Export `ClassificationPsm` |
| `src/knowledge/psm-factory.ts` | Register the `classification` built-in template |
| `package.json`, `package-lock.json` | Version 0.8.0; `@commonkads/knowledge-examples` dev dependency `^3.1.0` |
| `README.md`, `CLAUDE.md`, `docs/specs/requirements.md`, `docs/specs/design.md`, `CHANGELOG.md` | Docs and changelog |

## Deviations from design

- The result is built inside the `match` step (`buildResult` runs in its state update), so there is no trailing `conclude` step. `match` declares `categoryMatches` and `result` as output roles.
- The apple fixture's knowledge lives in `@commonkads/knowledge-examples` 3.1.0, not in the engine.
- Fixture wiring loads the task YAML's `input` schema, so the task file is the single source of input validation.
- Review advisories (6) fixed: `updateMatch` rejects an empty array and duplicate category names; domain types `Apple` and `Variety` plus the task input schema; `updateSpecify` in the fixture hardened with clear errors; tests added; docs added.

## Follow-ups

- True candidate loops (one LLM call per candidate): #29.
- Engine accepts a bare array in explain mode without recording an explanation. Pinned by a test; engine untouched.
- `tsconfig.test.json` excludes `*.test.ts`, so `compile` does not type-check test files (pre-existing).
- `docs/coding-standards.md` says no `.js` import suffixes, but the repo uses them (pre-existing).

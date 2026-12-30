# Progress: Classification PSM

## 2026-12-30

- Decision: Canonical CommonKADS classification steps (`generate`, `specify`, `obtain`, `match`) replace the issue's original `obtain/specify/abstract/match/classify`, which had been adapted from Assessment. Loop is linearized; true loops tracked in #29. Issue #6 body updated to match.
- Decision: Apple example knowledge lives in the `knowledge-examples` repository (branch `feature/apple-classification`, minor changeset), not in-memory in the engine. Engine uses a local link (`npm install --no-save ../knowledge-examples`) until that version is published; the engine's CI cannot pass before then.
- Decision: Strict `updateMatch` entry validation (stricter than sibling templates) because the truth value is the whole output.
- Deviation: `operationTypeFor` returns explicit literals per case rather than `return stepName`, because `string` does not narrow to `InferenceType`. Same behavior.
- Deviation: Test case "no next step after completion" drives the PSM state machine by hand, since `RuntimeEngine.execute` does not expose final state.
- Blocker: `tsconfig.test.json` excludes `**/*.test.ts`, so the test-file type-check pass does not cover test files (pre-existing, out of scope) -> new tests were type-checked with a temporary config outside the repo.
- Note: `docs/coding-standards.md` says not to use `.js` local import suffixes, but the repo does (pre-existing); the new code follows the repo.
- Test failure: none. Prettier flagged four new/changed files -> formatted with `prettier --write`.

## 2026-12-30 (review fixes)

- Decision: Phase 6 advisories 1-6 all fixed. Advisory 1 is solved at the knowledge layer: the domain schema defines `Apple` and `Variety` as types, the task YAML input schema is the single source for validation, and fixture wiring loads it as `inputSchema`.
- Decision: `updateMatch` now rejects an empty array and duplicate category names (an empty result usually means a refused or truncated LLM answer).
- Decision: Engine behavior in explain mode with a bare-array LLM response (no `{result, _explanation}` wrapper) is accepted with no explanation recorded; pinned by a test rather than changed (engine out of scope).
- Deviation: the `Variety.name` uniqueness rule is documented in the schema description only; enforced at match time by the duplicate check.

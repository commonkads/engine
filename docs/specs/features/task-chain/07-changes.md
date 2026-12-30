# Task Chain — changes (v0.9.0)

Linked issue: #12

## New
- `src/core/stage-tag.ts` — `StageTag { index, name, parent? }`
- `src/core/delegating-method.ts` — `DelegatingMethod`, `isDelegatingMethod`
- `src/core/task-chain.ts` — `TaskChain`, `ChainStage`
- `src/core/task-chain.test.ts` (18 tests), `src/core/errors.test.ts` (7 tests)

## Modified
- `src/core/engine.ts` — optional `{ stage }` option, delegation to `DelegatingMethod`, stage stamping, stage-prefixed explanation keys
- `src/core/errors.ts` — `ChainExecutionError extends TaskExecutionError`
- `src/core/audit-log-entry.ts`, `src/core/step-timing.ts` — optional `stage`
- `src/core/task.ts` — `TaskConfig.psm` is `EngineMethod | DelegatingMethod`
- `src/core/index.ts` — exports
- `src/core/engine.test.ts` — 7 new tests
- `CLAUDE.md`, `README.md`, `docs/specs/requirements.md` (REQ-12), `docs/specs/design.md`, `CHANGELOG.md`, `package.json` / `package-lock.json` (0.9.0)

## Deviations from design
- `TaskConfig.psm` widened to a union (a `DelegatingMethod`'s `getNextStep` type is not assignable to `EngineMethod`).
- `ChainExecutionError` message unwraps a plain `TaskExecutionError` cause so the step is not named twice (added after Phase 5).

## Known advisories (06-review.md)
Explanation keys use stage names only (duplicate stage names collide); duplicated `captureError` test helper.

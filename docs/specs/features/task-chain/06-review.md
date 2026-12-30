# Task Chain — review

Reviewed `git diff main...HEAD` plus untracked files against `02-requirements.md`. Blockers: 0. Advisories: 3.

## Requirements
All in-scope items 1–8 are met and covered by tests. Item 9 (requirements.md, design.md, README, CHANGELOG) is Phase 7 work.

## Security
No findings. No new user-controlled paths, no secrets, no new I/O. Input schemas are still validated by the engine before delegation.

## Findings

1. **advisory** — `src/core/engine.ts` `explanationKey`: keys use stage *names* only. Duplicate stage names are allowed by requirement 1,
   so two stages with the same name (for example the same `TaskConfig` used twice) and a same-named step overwrite each other's explanation.
   Suggestion: document it, or include the stage index in the key (e.g. `1:diag/llm`) in a follow-up.
2. **advisory** — `src/core/engine.test.ts` and `src/core/task-chain.test.ts`: the `captureError` helper is duplicated. Extract it to a shared test helper.
3. **advisory** — `src/core/task.ts`: `TaskConfig.psm` is widened to `EngineMethod | DelegatingMethod`. A future consumer that calls `task.psm.getNextStep`
   directly would hit a `TaskChain`'s throwing stubs. No such consumer exists today (checked with grep); keep in mind for new code.

## Documentation
Public types and the new engine option have doc comments; the CLAUDE.md architecture note is present. System docs to follow in Phase 7.

**Resolution (0.9.1):** advisory 1 fixed — colliding explanation keys get a `#N` suffix.

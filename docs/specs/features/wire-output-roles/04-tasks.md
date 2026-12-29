# Tasks: wire Inference.outputRoles in the engine

**Linked issue:** #24 — https://github.com/commonkads/engine/issues/24

Order keeps `npm run compile` green after every task (a `buildPrompt` with fewer parameters still satisfies the new `Method` signature). Verify each task with `npm run compile && npx tsx --test <test files>`. For every task: do not change static `inputRoles` or catalog behavior; add no exports beyond the new field; use American English in comments and docs.

## Task 1 — Types, engine, engine tests

Files: `src/lang/inference.ts`, `src/lang/method.ts`, `src/core/engine.ts`, `src/core/engine.test.ts`.

- `inference.ts`: add `dynamicInputRoles?: string[]` with a doc comment contrasting it with static `inputRoles`; document `outputRoles` as enforced.
- `method.ts`: add `inputs: Record<string, unknown>` as the last `buildPrompt` parameter.
- `engine.ts`:
  - private `resolveDynamicInputs(step, state)`: for each `step.dynamicInputRoles` role read `state[role]`; `undefined` throws `Error("Step '<name>' requires dynamic input role '<role>' but TaskState has no value for it")`; returns the `Record<string, unknown>`.
  - private `validateOutputs(step, state)`: collect `step.outputRoles` where `state[role] === undefined`; if any, throw `Error("Step '<name>' did not produce declared output role(s): a, b")`.
  - `executeStep`: call the resolver first inside the `try`, before `fetchKnowledge`; pass `inputs` through `infer` into `psm.buildPrompt`; call `validateOutputs` right after `updateState`, before the audit log.
- Tests: dynamic input routed into `buildPrompt` (`inputs` is `{ x: 5 }` when `state.x = 5`); missing dynamic input rejects with `TaskExecutionError`, cause message names step and role, `infer` and catalog never called; missing output role rejects, message lists every missing role; `null`, `false`, `0`, `''`, `[]` outputs pass; step with neither field behaves as before and `buildPrompt` gets `{}`; a deterministic step is validated too. Update existing fake `buildPrompt` signatures.

## Task 2 — BasePsm hooks

Files: `src/knowledge/psm/base-psm.ts`, new `src/knowledge/psm/base-psm.test.ts`.

- Add protected `outputRoles(_stepName, _state)` and `dynamicInputRoles(_stepName, _state)` returning `string[] | undefined`, default `undefined`.
- `getNextStep` sets `outputRoles` and `dynamicInputRoles` on the returned `Step`.
- Abstract `buildPrompt` gains `inputs: Record<string, unknown>`.
- Tests: a minimal subclass overriding both hooks shows the roles on `getNextStep`; one overriding neither shows both `undefined`.

## Task 3 — AssessmentWithAbstractionPsm

Files: `src/knowledge/psm/assessment-with-abstraction-psm.ts`, its test, and the vital-signs fixture under `src/knowledge/psm/__fixtures__/vital-signs/`.

- Override the hooks per `03-design.md` (obtain→`caseData`; specify→`normsText`; abstract: in `caseData`, out `derivedValues`; evaluate: in `normsText`, `caseData`, `derivedValues`, out `normAssessments`; conclude: in `normAssessments`, out `result`).
- `buildPrompt` reads `inputs.caseData`, `inputs.normsText`, `inputs.derivedValues` instead of `state`; drop the `?? state.rawInput` fallback.
- Tests: `getNextStep` returns declared roles for every step; prompts are byte-identical to before given the same values as `inputs`; a full vital-signs fixture run still passes.

## Task 4 — CausalCoveringPsm

Files: `src/knowledge/psm/causal-covering-psm.ts`, `causal-covering-psm.test.ts`. Same pattern; `verify` prompt reads `inputs.hypothesesText` and `inputs.observations`. Roles per `03-design.md`.

## Task 5 — DataDrivenMonitoringPsm

Files: `src/knowledge/psm/data-driven-monitoring-psm.ts`, `data-driven-monitoring-psm.test.ts`. Same pattern; `evaluate` prompt reads `inputs.normsText` and `inputs.observations`. Roles per `03-design.md`.

## Task 6 — Full verification

`npm run compile && npm test`. Grep `src/` for any `buildPrompt` implementation or call not taking `inputs`. Log decisions, blockers, test failures, and deviations in `progress.md`.

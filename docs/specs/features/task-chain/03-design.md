# Task Chain — design (agreed)

Hybrid: `TaskChain` orchestrates stages via `RuntimeEngine.execute`; a small engine delegation hook lets a
chain act as a `Method` (the engine's step loop cannot run a whole chain, so a `Method` that can run itself
is delegated to).

## New files
- `src/core/stage-tag.ts` — `StageTag { index, name, parent? }`
- `src/core/delegating-method.ts` — `DelegatingMethod` (`Method` + `runDelegated(input, context, engine, stage?)`), `isDelegatingMethod`
- `src/core/task-chain.ts` — `ChainStage { taskConfig, name?, mapOutput? }`, `TaskChain implements DelegatingMethod`
- `src/core/task-chain.test.ts`

## Changed files
- `errors.ts` — `ChainExecutionError extends TaskExecutionError` (`stageIndex`, `stageName`, `step`; message overwritten)
- `audit-log-entry.ts`, `step-timing.ts` — optional `stage?: StageTag`
- `engine.ts` — `execute(task, input, context, options?: { stage? })`; delegate when `isDelegatingMethod(task.psm)`;
  stamp stage on audit/timing entries; prefix explanation keys with the stage path
- `core/index.ts` — exports

## Flow
For each stage i with tag `{ index: i, name, parent }`: `engine.execute(taskConfig, current, context, { stage })`;
engine failure → `ChainExecutionError(i, name, e, e.step)`; non-last stage: `mapOutput` (throw →
`ChainExecutionError(i, name, e)`); return the last stage's output.

## Decisions
- `chain.execute(input, context, engine)` takes the engine as an argument (deviates from the issue sketch, which omitted it).
- Stage tags travel via the `options` parameter, not `RuntimeContext`.
- `Method` members on `TaskChain` throw; the engine delegates before reaching them.
- Stage name = `stage.name ?? taskConfig.name`; explanation key = stage path joined with `/` + `/` + step, only when tagged.
- Nested failure: outer wraps the inner `ChainExecutionError` as cause, copies its `step`.

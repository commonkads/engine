## 2026-12-30

- Decision: `TaskConfig.psm` widened to `EngineMethod | DelegatingMethod` in `src/core/task.ts`. `TaskChain.getNextStep` is typed as returning `Step | null` (never returns), but `DelegatingMethod` inherits `Method.getNextStep` returning `Inference | null`, which is not assignable to `EngineMethod`, so the union was needed.
- Decision: `runDelegated` is called with `options.stage` after schema validation, so an invalid input to a delegating task still throws `TaskInputValidationError` before delegation.
- Deviation: `ChainExecutionError` messages embed the wrapped engine message because the raw engine error is passed as `cause` (per spec). A stage failure reads `Chain stage 1 "second" failed at step "llm": Task execution failed at step "llm": inference boom`. Left as specified; the redundant prefix could be trimmed later by unwrapping `TaskExecutionError` causes.
- Test failure: task-chain test for stage-2 failure initially matched the message exactly and failed on the nested prefix above. Relaxed the assertion to match the stage, step, and underlying message.
- Decision: `ChainExecutionError` unwraps a plain `TaskExecutionError` cause to its own cause message so the step is not named twice; a nested `ChainExecutionError` keeps its full message so the stage path stays visible. `cause` itself is unchanged.

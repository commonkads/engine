# Task Chain — tasks (agreed)

1. Stage tag type (`src/core/stage-tag.ts`); optional `stage?: StageTag` on `AuditLogEntry` and `StepTiming`.
2. `ChainExecutionError extends TaskExecutionError` in `errors.ts` + `errors.test.ts`.
3. `delegating-method.ts`; engine `execute(..., options?: { stage? })` with delegation, stage stamping, explanation key prefixing + engine tests.
4. `task-chain.ts` (`TaskChain`, `ChainStage`, `toTaskConfig`) + `task-chain.test.ts`.
5. Exports in `core/index.ts`; tsc / eslint / prettier / full `npm test`; one-paragraph CLAUDE.md note.

`progress.md` is appended throughout. Order: 1 → 2 → 3 → 4 → 5.

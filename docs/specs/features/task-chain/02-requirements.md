# Task Chain — requirements (agreed)

## In scope

1. `TaskChain` takes an ordered list of stages `{ taskConfig, name?, mapOutput? }`. Throws on an empty list.
   Stage name defaults to `taskConfig.name`; duplicate names are allowed (index disambiguates).
2. `execute` runs stages sequentially, each via `RuntimeEngine.execute` (no duplicated step logic).
   Stage N output → `mapOutput` (or unchanged) → stage N+1 input. Result is the final stage's output
   (its `mapOutput` is not applied). Each stage's `inputSchema` is validated by the engine as usual.
3. One shared `RuntimeContext` spans all stages (`auditLog`, `timings`, `explanations`).
4. `AuditLogEntry` and `StepTiming` gain an optional stage tag; the engine stamps it when given one.
   Explanation keys become `<stageName>/<stepName>` for chain runs only.
5. `ChainExecutionError extends TaskExecutionError` with `stageIndex`, `stageName`, optional `step`;
   wraps the engine's error as `cause`. A throwing `mapOutput` is a failure of the stage that produced
   the output (no step). Message names the stage and, when known, the step.
6. `Method` adapter: a chain can be used as a PSM (as a stage's `taskConfig.psm`, or passed to any caller
   of `RuntimeEngine.execute`). Nested stages are tagged with the outer stage plus their own.
7. Exports from `src/core/index.ts`.
8. Tests (fixture PSMs, no live LLM): two- and three-stage chains, default pass-through, `mapOutput`,
   audit/timing tags, explanation prefixing, failing stage with step name, throwing `mapOutput`,
   empty chain, nested chain.
9. Docs: `docs/specs/requirements.md`, `docs/specs/design.md`, README, CHANGELOG (Phase 7).

## Out of scope

- Parallel fan-out, branching, conditional stages
- Retry/resume of a failed chain
- Per-stage context overrides (catalog, `explain`)
- Output schema enforcement between stages
- Declarative (file-based) chain loading
- Changes to `Method` or `Inference`

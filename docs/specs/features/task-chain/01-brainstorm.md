**Linked issue:** #12 — https://github.com/commonkads/engine/issues/12

# Task Chain — brainstorm

## Direction chosen

Hybrid: `TaskChain` is a standalone orchestrator that drives each stage through
`RuntimeEngine.execute`, plus a thin `Method` adapter so a chain can be nested.

## Decisions

- Stage shape: `{ taskConfig, name?, mapOutput? }` — stages are `TaskConfig`s.
- Errors: new `ChainExecutionError` carrying stage name and index.
- A throwing `mapOutput` counts as a failure of the stage that produced the output.
- Audit log / timings tagging: the engine accepts an optional stage tag (cleaner than
  slicing the context arrays after the fact).
- `context.explanations` keys are prefixed with the stage name to avoid collisions.
- An empty chain throws at construction.
- The `Method` adapter is in scope.

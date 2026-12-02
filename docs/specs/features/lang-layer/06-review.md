# Review — lang-layer

Review ran against the full diff on `feature/lang-layer`. All quality gates (compile, lint, 109 tests) pass.

## Requirements

All in-scope requirements met. `outputRoles` present on `Inference` with no engine wiring.

## Security

No concerns. Pure structural refactor — no new I/O, no logic changes.

## Documentation

Two advisories found and fixed inline:

1. **`TaskConfig.outputSchema`** (advisory — fixed): The original `Task.outputSchema` carried a "not enforced at runtime" comment (a non-obvious invariant). It was dropped during the rename. Restored.

2. **`Method` interface** (advisory — fixed): The original `PsmTemplate` had a docstring explaining it drives the Task Execution Loop. `Method` had none. Added a one-liner.

## Outcome

No blockers. Advisories fixed. Ready for Phase 7 — Log Changes.

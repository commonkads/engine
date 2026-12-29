# Review: wire Inference.outputRoles in the engine

**Linked issue:** #24 — https://github.com/commonkads/engine/issues/24

Reviewed `git diff main...HEAD` plus untracked files against `02-requirements.md` and the system docs. Checks run: `npm run lint` (clean), `npm run compile` (clean), `npm test` (126 pass, 0 fail).

Blockers: 0. Advisories: 3.

## Requirements check

All eight in-scope items are met: new field (1), strict output validation with `undefined`-only failure (2), input routing before any fetch or inference (3), `Method.buildPrompt` gains `inputs` (4), validation and routing for deterministic steps (5), built-in PSM declarations matching the design table (6), tests (7). Docs (8) are deferred to Phase 7 by design. No out-of-scope changes found.

## Security check

No findings. No new external input, I/O, or secrets. Role names come from developer-authored PSM code, not user input.

## Advisories

1. **advisory** — `src/core/engine.ts` (`resolveDynamicInputs`, `validateOutputs`): role lookup is `state[role]`, which also reads inherited properties. A role named `constructor` or `toString` would count as present even if no step wrote it. The requirement says the role must be a key of `TaskState`. Suggestion: use `Object.hasOwn(state, role) && state[role] !== undefined` in both places, with a test for an inherited name.
2. **advisory** — `src/lang/method.ts`: the new `inputs` parameter is undocumented on `Method.buildPrompt`. Suggestion: add a short doc comment saying it holds the routed `dynamicInputRoles` values keyed by role name, empty when none are declared.
3. **advisory** — behavior change to record in the CHANGELOG: `obtain`/`observe` steps return `state.rawInput`, so an `undefined` task input now fails the step (as noted in the design). Make sure the Phase 7 entry says so, and that the entry flags the `Method.buildPrompt` breaking change.

## Resolutions

1. Fixed: `resolveDynamicInputs` and `validateOutputs` use `Object.hasOwn`; two tests cover inherited names (`constructor`, `toString`).
2. Fixed: doc comment added to `Method.buildPrompt`.
3. Fixed: the 0.7.0 CHANGELOG entry flags the breaking signature change and the `undefined`-input behavior change.

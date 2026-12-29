# Requirements: wire Inference.outputRoles in the engine

**Linked issue:** #24 — https://github.com/commonkads/engine/issues/24

## In scope

1. **New field.** `dynamicInputRoles?: string[]` on `Inference` (`src/lang/inference.ts`). Names roles whose values are read from `TaskState`. `inputRoles` keeps its meaning: static knowledge resolved through `roleMappings` and the catalog.
2. **Strict output validation.** In `src/core/engine.ts`, after `updateState` for a step, each of its `outputRoles` must be a key of `TaskState` with a value other than `undefined`.
   - `null`, `false`, `0`, `''`, and `[]` count as present.
   - A missing role fails the step with `TaskExecutionError`, naming the step and every missing role.
   - A step without `outputRoles` is not checked.
3. **Input routing.** Before a step runs, the engine resolves each `dynamicInputRoles` entry from `TaskState[role]` (direct role-to-key mapping).
   - An `undefined` value fails the step with `TaskExecutionError`, naming the step and role.
   - This happens before any knowledge fetch or inference call.
4. **`Method` interface change.** `buildPrompt` gains `inputs: Record<string, unknown>`, holding the routed values keyed by role name (empty when none are declared). Built-in PSMs, the vital-signs fixture, and tests are updated. This is a breaking change: minor version bump with a CHANGELOG note.
5. **Deterministic steps.** Validation and routing apply to deterministic and non-deterministic steps alike.
6. **Built-in PSM declarations.** Built-in PSMs declare `outputRoles` and `dynamicInputRoles` for their steps, using the state keys they already write. Behavior is unchanged.
7. **Tests.** Unit tests in `src/core/engine.test.ts` cover: output role missing from state; output role present with a falsy value; dynamic input missing from state; dynamic input routed into `buildPrompt`; a step with neither field behaves as before.
8. **Docs.** Update the CLAUDE.md architecture section, `docs/specs/requirements.md`, `docs/specs/design.md`, the README feature list, and the CHANGELOG.

## Out of scope

- Diagram generation (#26).
- A role-to-state-key mapping layer (mapping stays direct for now).
- Cross-step graph validation (that each dynamic input is declared as an earlier step's output). Presence in `TaskState` is the only check.
- Use of `KnowledgeRole.type` or `domainMapping`.
- Type checking of role values.
- Changes to static `inputRoles` and catalog behavior.
- Validation of `Task.roles`.

## Open points (resolved)

- Field name `dynamicInputRoles` accepted as proposed.
- Built-in PSMs declare roles (requirement 6) as proposed.

**Linked issue:** #24 — https://github.com/commonkads/engine/issues/24

# Brainstorm: wire Inference.outputRoles in the engine

## Direction chosen

- **Validation + routing** in one feature. Diagram generation split out to #26 (https://github.com/commonkads/engine/issues/26).
- **Validation is strict:** after `updateState`, every declared `outputRoles` entry must be present in `TaskState`, otherwise the step fails (wrapped in `TaskExecutionError`).
- **Role-to-state mapping is direct:** a role name is the `TaskState` key (no mapping layer for now).

## Observations

- `Inference.inputRoles` is currently consumed by `fetchKnowledge` as *static* knowledge roles, resolved through `TaskConfig.roleMappings` to catalog models.
- Routing concerns *dynamic* roles (data produced by an earlier inference), so it needs a way to tell the two kinds apart without breaking existing PSMs.
- `BasePsm.getNextStep` builds each `Step` per call; existing PSMs declare no `outputRoles` yet, and they write state keys in `applyStep`.

## Decision: static vs dynamic input roles

Separate field. `inputRoles` stays static (catalog knowledge via `roleMappings`); a new `Inference` field carries dynamic roles routed from `TaskState`. Rejected: classifying by `KnowledgeRole.type` (needs role definitions in the engine, larger breaking change) and classifying by `roleMappings` lookup (a typo silently becomes a dynamic role).

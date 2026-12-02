# Design — lang-layer

## Layer hierarchy

```
src/lang/     — pure CML types; no imports from other src/ layers
src/core/     — engine types and runtime; imports from src/lang/
src/catalog/  — YAML loaders; imports from src/lang/
src/knowledge/— PSM implementations; imports from src/core/, src/lang/
src/provider/ — inference providers; imports from src/core/
```

## New files in src/lang/

| File | Exports |
|---|---|
| `inference-type.ts` | `InferenceType` (renamed from `InferenceOperationType`) |
| `knowledge-role.ts` | `KnowledgeRole` (moved from `src/core/`) |
| `task-state.ts` | `TaskState` (moved from `src/core/`) |
| `inference.ts` | `Inference { name, operationType?, id?, inputRoles?, outputRoles? }` |
| `method.ts` | `Method` (renamed `PsmTemplate`; `getNextStep` returns `Inference \| null`) |
| `task.ts` | `Task` (the YAML spec: `goal`, `roles`, `template`, `roleMappings`) |
| `knowledge-model.ts` | `KnowledgeModel`, `KnowledgeCatalog`, `CatalogEntry` |
| `index.ts` | re-exports all of the above |

## Changes in src/core/

- **New** `step.ts`: `Step extends Inference { deterministic: boolean; knowledgeSearches?: string[] }`
- **Updated** `task.ts`: `Task` → `TaskConfig`; `psm` field typed as unexported `EngineMethod extends Method` with `getNextStep(state): Step | null` — keeps engine code typed without casts; boundary is not violated because `EngineMethod` lives in `src/core/`
- **Updated** `index.ts`: remove deleted exports, add `step.ts`
- **Deleted**: `psm-template.ts`, `inference-operation-type.ts`, `knowledge-role.ts`, `task-state.ts`, `step-definition.ts`

## Changes in src/catalog/

- `task-definition.ts` split: `Task` interface → `src/lang/task.ts`; file renamed to `task-loader.ts` keeping `parseTaskDefinition`, `loadTaskDefinition`, `TaskDefinitionError`; test file renamed accordingly
- `knowledge-model.ts`: 3 interfaces extracted to `src/lang/`; loaders remain; file imports from `src/lang/`
- `index.ts`: update to reference `task-loader.ts`

## Changes in src/knowledge/psm/

- `base-psm.ts`: `StepDefinition` → `Step`, `InferenceOperationType` → `InferenceType`, `knowledgeRefs` → `inputRoles` in built step; `getNextStep` return `Step | null`
- All PSM subclasses: same import/rename updates; `operationTypeFor` return type → `InferenceType`

## Changes in src/core/engine.ts

- `step.knowledgeRefs` → `step.inputRoles`; parameter types use `Step`

## Changes in src/index.ts

- Add `export * from './lang/index.js'`

## Field rename summary

| Old field | New location | New field |
|---|---|---|
| `StepDefinition.knowledgeRefs` | `Inference.inputRoles` | `inputRoles` |
| `StepDefinition.inferenceId` | `Inference.id` | `id` |
| `StepDefinition.operationType` | `Inference.operationType` | `operationType` (type changes to `InferenceType`) |
| `StepDefinition.deterministic` | `Step.deterministic` | `deterministic` |
| `StepDefinition.knowledgeSearches` | `Step.knowledgeSearches` | `knowledgeSearches` |

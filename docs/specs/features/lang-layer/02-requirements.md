# Requirements — lang-layer

## In scope

- Create `src/lang/` with 7 pure CML type files and an `index.ts`
- `InferenceOperationType` → `InferenceType` in `src/lang/inference-type.ts`
- `KnowledgeRole` moved from `src/core/` to `src/lang/knowledge-role.ts`
- `TaskState` moved from `src/core/` to `src/lang/task-state.ts`
- New `Inference` interface in `src/lang/inference.ts`: fields `name`, `operationType?`, `id?`, `inputRoles?`, `outputRoles?`
- `PsmTemplate` → `Method` in `src/lang/method.ts`; `getNextStep` returns `Inference | null`
- `TaskDefinition` interface → `Task` in `src/lang/task.ts`; parser/loader stays as `src/catalog/task-loader.ts`
- `KnowledgeModel`, `KnowledgeCatalog`, `CatalogEntry` interfaces → `src/lang/knowledge-model.ts`; loaders stay in `src/catalog/knowledge-model.ts`
- New `Step extends Inference` in `src/core/step.ts`: adds `deterministic: boolean`, `knowledgeSearches?: string[]`
- `Task` (core runtime record) → `TaskConfig` in `src/core/task.ts`
- Delete `src/core/{psm-template,inference-operation-type,knowledge-role,task-state,step-definition}.ts`
- `outputRoles?: string[]` added to `Inference` as declarative metadata only (no engine wiring)
- Update all imports across the codebase
- Export lang types from `src/index.ts`

## Out of scope

- Wiring `outputRoles` in the engine (deferred to follow-on issue)
- Any behavior changes to the Task Execution Loop

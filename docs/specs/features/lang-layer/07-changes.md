# Changes — lang-layer

## New files

- `src/lang/inference-type.ts` — `InferenceType`
- `src/lang/knowledge-role.ts` — `KnowledgeRole`
- `src/lang/task-state.ts` — `TaskState`
- `src/lang/inference.ts` — `Inference`
- `src/lang/method.ts` — `Method`
- `src/lang/task.ts` — `Task` (the YAML spec type)
- `src/lang/knowledge-model.ts` — `KnowledgeModel`, `KnowledgeCatalog`, `CatalogEntry`
- `src/lang/index.ts` — re-exports all of the above
- `src/core/step.ts` — `Step extends Inference`

## Modified files

| File | Reason |
|---|---|
| `src/core/task.ts` | `Task` → `TaskConfig`; `psm` typed via internal `EngineMethod extends Method` |
| `src/core/engine.ts` | `Step` replaces `StepDefinition`; `inputRoles` replaces `knowledgeRefs`; `id` replaces `inferenceId` |
| `src/core/context.ts` | Doc comment updated: `knowledgeRefs` → `inputRoles` |
| `src/core/index.ts` | Removed deleted files; added `step.js` |
| `src/catalog/task-definition.ts → task-loader.ts` | Interface extracted to lang; file renamed |
| `src/catalog/knowledge-model.ts` | 3 interfaces extracted to lang; re-exported for backward compat |
| `src/catalog/index.ts` | `task-definition` → `task-loader` |
| `src/catalog/i-catalog.ts` | `Task` → `TaskConfig` |
| `src/catalog/composite-catalog.ts` | `Task` → `TaskConfig` |
| `src/catalog/local-catalog.ts` | `Task` → `TaskConfig`; imports from lang and task-loader |
| `src/knowledge/psm/base-psm.ts` | `Step` replaces `StepDefinition`; `inputRoles` replaces `knowledgeRefs` |
| `src/knowledge/psm/assessment-with-abstraction-psm.ts` | `InferenceType`, `Step`, `inputRoles` |
| `src/knowledge/psm/causal-covering-psm.ts` | Same |
| `src/knowledge/psm/data-driven-monitoring-psm.ts` | Same |
| `src/knowledge/psm-factory.ts` | `TaskConfig`, lang `Task`; `TemplateBuilder` uses `TaskConfig['psm']` |
| `src/knowledge/psm/__fixtures__/vital-signs/wiring.ts` | `TaskConfig` |
| `src/knowledge/psm/__fixtures__/vital-signs/vital-signs-assessment-psm.ts` | `TaskState` from lang |
| `src/core/engine.test.ts` | Updated for all renames |
| `src/catalog/task-loader.test.ts` | Renamed from `task-definition.test.ts` |
| `src/index.ts` | Exports `src/lang/index.js` |

## Deleted files

- `src/core/psm-template.ts`
- `src/core/step-definition.ts`
- `src/core/inference-operation-type.ts`
- `src/core/knowledge-role.ts`
- `src/core/task-state.ts`

## Deviations from design

None. The implementation matched the design exactly.
Implementation also updated `src/catalog/i-catalog.ts`, `composite-catalog.ts`, `local-catalog.ts`, and `psm-factory.ts` — these were not listed in the design as needing changes but were implied by the `Task → TaskConfig` rename, which propagates to any file referencing `ICatalog.getTask`.

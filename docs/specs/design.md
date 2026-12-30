# Design — @commonkads/engine

## 1. Component Overview

| Layer | Component | File |
|-------|-----------|------|
| CML language types | `InferenceType`, `Inference`, `Method`, `Task`, `KnowledgeRole`, `TaskState`, `KnowledgeModel`, etc. | `src/lang/*.ts` |
| Core engine types | `Step`, `TaskConfig`, `InferenceProvider`, `ModelContent`, etc. | `src/core/*.ts` |
| Execution | `RuntimeEngine` | `src/core/engine.ts` |
| Execution | `RuntimeContext` | `src/core/context.ts` |
| Catalog | `ICatalog`, `IStorageBackend`, `IKnowledgeStore` | `src/catalog/i-*.ts` |
| Catalog | `LocalCatalog`, `CompositeCatalog` | `src/catalog/local-catalog.ts`, `src/catalog/composite-catalog.ts` |
| Catalog | `LocalFileStore` | `src/catalog/local-file-store.ts` |
| Catalog | `FileStoreKnowledgeAdapter` | `src/catalog/file-store-knowledge-adapter.ts` |
| Catalog | task loader | `src/catalog/task-loader.ts` |
| PSM templates | `BasePsm` | `src/knowledge/psm/base-psm.ts` |
| PSM templates | `AssessmentWithAbstractionPsm`, `CausalCoveringPsm`, `DataDrivenMonitoringPsm`, `ClassificationPsm` | `src/knowledge/psm/` |
| PSM factory | `loadTaskFromTaskDefinition` | `src/knowledge/psm-factory.ts` |
| Registry | `registerProvider`, `buildInference` | `src/provider/factory.ts` |
| Utilities | `createDiagnosticsLogger` | `src/utils/diagnostics.ts` |
| Utilities | `StreamLogger`, `LevelFilterLogger` | `src/utils/logger.ts` |

## 2. Task Execution Loop

```
RuntimeEngine.execute(psm, input, context)
  │
  ├─ psm.initializeState(input) → TaskState
  │
  └─ loop: psm.getNextStep(state) → Step | null
       │
       ├─ resolve dynamicInputRoles from TaskState → inputs (fail if missing)
       │
       ├─ fetch inputRoles via context.catalog.getModel(ref)     ┐ parallel
       ├─ knowledgeSearches → empty stubs (semantic search, #18)  ┘
       │
       ├─ if deterministic
       │    └─ psm.updateState(state, step, knowledgeText)
       │
       └─ if LLM step
            ├─ psm.buildPrompt(step, state, knowledgeText, explain, inputs)
            ├─ InferenceProvider.infer(prompt, options)
            ├─ unwrapExplanation (if explain active)
            └─ psm.updateState(state, step, result)
       │
       └─ validate outputRoles present in TaskState (fail if missing)
  │
  └─ psm.mapOutput(state) → output
```

Errors from any step are wrapped in `TaskExecutionError(step, cause)`.

**Roles.** `Inference.inputRoles` are static knowledge roles resolved through the catalog. `Inference.dynamicInputRoles` are `TaskState` keys routed into `buildPrompt` as `inputs[role]`, so PSM prompts no longer reach into state by field name. `Inference.outputRoles` are `TaskState` keys the step must write; the engine checks them after `updateState`. Role names map directly to `TaskState` keys. Both checks use own-property presence only. `BasePsm` exposes `outputRoles()` and `dynamicInputRoles()` hooks (default `undefined`), and the built-in PSMs declare them using the state keys they already write.

**Delegation.** If `task.psm` is a `DelegatingMethod` (has `runDelegated`), the engine validates the input schema and then calls `runDelegated(input, context, engine, stage?)` instead of looping; errors propagate unwrapped. `execute` takes an optional fourth argument `{ stage?: StageTag }`; when present the engine stamps `stage` on audit and timing entries and prefixes explanation keys with the stage path.

## 2a. Task Chain

```
TaskChain.execute(input, context, engine)  →  runDelegated(input, context, engine, parentTag?)
  for stage i (tag = { index: i, name, parent: parentTag }):
    ├─ engine.execute(stage.taskConfig, current, context, { stage: tag })
    │     └─ failure → ChainExecutionError(i, name, cause, step)
    └─ if not last: current = mapOutput?.(output) ?? output
          └─ mapOutput throws → ChainExecutionError(i, name, cause)
  return output of the last stage
```

`TaskChain` implements `DelegatingMethod`; its `Method` members throw because the engine delegates before reaching them. The engine is passed to `execute` (not held by the chain) so one chain definition can run on any engine, and nested chains reuse the calling engine. `ChainExecutionError` unwraps a plain `TaskExecutionError` cause in its message so the step is not named twice; a nested `ChainExecutionError` keeps its full message so the stage path shows. `TaskConfig.psm` is typed `EngineMethod | DelegatingMethod`.

## 3. PSM Step Sequences

### Assessment
| Step | Mode | Hook |
|------|------|------|
| obtain | deterministic | `updateObtain` |
| specify | deterministic | `updateSpecify` |
| abstract | LLM | `updateAbstract` |
| evaluate | LLM | `updateEvaluate` |
| conclude | deterministic | `buildResult` |

### Diagnosis
| Step | Mode | Hook |
|------|------|------|
| observe | deterministic | `updateObserve` |
| hypothesise | deterministic | `updateHypothesise` |
| verify | LLM | `updateVerify` |
| conclude | deterministic | `buildResult` |

### Monitoring
| Step | Mode | Hook |
|------|------|------|
| observe | deterministic | `updateObserve` |
| compare | deterministic | `updateCompare` |
| evaluate | LLM | `updateEvaluate` |
| conclude | deterministic | `buildResult` |

### Classification
| Step | Mode | Hook |
|------|------|------|
| generate | deterministic | `updateGenerate` |
| specify | deterministic | `updateSpecify` |
| obtain | deterministic | `updateObtain` |
| match | LLM | `updateMatch` |

Unlike the other templates, there is no trailing `conclude` step: the `match` step's state update calls `buildResult` and writes `result` itself. `match` returns a `CategoryMatch[]` (one verdict per candidate: `match`, `no-match` or `unknown`), and `buildResult` wraps it as `ClassificationResult { matches }`. Nothing is ranked or selected. The canonical loop over candidates is linearized (one LLM call); true loops are tracked in #29.

## 4. Override-Hooks Pattern

```ts
// Domain subclass only overrides the hook(s) it needs:
class VitalSignsAssessmentPsm extends AssessmentWithAbstractionPsm {
  protected override updateSpecify(output: string, state: TaskState): void {
    // deterministic norm selection — no LLM needed
    state.norms = filterNorms(output, state.input);
  }
}
```

The base hook implementations in `AssessmentWithAbstractionPsm`, `CausalCoveringPsm`, `DataDrivenMonitoringPsm`, and `ClassificationPsm` cover the common case (hooks per template are listed in section 3). `BasePsm` itself only owns step sequencing (the counter in `TaskState`).

## 5. Provider Registry

```ts
// At startup — third-party package
import { registerProvider } from '@commonkads/engine';
registerProvider('claude', (opts) => new ClaudeTextInference(opts.model, { apiKey: opts.apiKey }));

// At runtime
const inference = buildInference({ type: 'claude', model: 'claude-sonnet-5-5', apiKey: '...' });
```

The registry is a `Map<string, ProviderBuilder>`. All entries come from caller code at startup; the engine never hard-codes any provider.

## 6. Catalog Layer

- **`ICatalog` is the engine's single point of contact for knowledge model retrieval.** `RuntimeEngine` calls `context.catalog.getModel(ref)` for each `inputRole`. The engine holds no storage reference. `RuntimeContext.catalog` is optional; a step that declares roles with no catalog wired fails at execution.
- **`LocalCatalog` reads `catalog.yml` through `IStorageBackend`.** `LocalCatalog.load(backend)` parses the manifest and exposes `taskIds`. `getTask(id)` builds a `TaskConfig` from the domain's task YAML. `getModel(id)` treats `id` as a file path in the backend. This is a compatibility shim that stays until the manifest shape changes (#19).
- **`CompositeCatalog` fans out across child catalogs.** It validates task ID uniqueness at construction, so a collision fails at startup rather than at lookup. Fan-out catches only `CatalogError` and rethrows anything else immediately, so a real I/O or parse failure is not masked as "not found".
- **`IStorageBackend` replaces `IFileStore`.** The shape is unchanged; the rename reflects that storage is a catalog concern, not a provider concern.
- **Placement rule.** `src/catalog/` is the home for all storage backend implementations (`LocalFileStore`, future `S3Catalog` and `GCSCatalog`). `src/provider/` is for inference providers only.

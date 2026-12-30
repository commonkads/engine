# Changelog

All notable changes to this project are documented in this file.

## Versions

- [0.11.0 — 2026-12-30](#0110--2026-12-30)
- [0.10.0 — 2026-12-30](#0100--2026-12-30)
- [0.9.2 — 2026-12-30](#092--2026-12-30)
- [0.9.1 — 2026-12-30](#091--2026-12-30)
- [0.9.0 — 2026-12-30](#090--2026-12-30)
- [0.8.0 — 2026-12-30](#080--2026-12-30)
- [0.7.0 — 2026-12-29](#070--2026-12-29)
- [0.6.0 — 2026-12-02](#060--2026-12-02)
- [0.5.0 — 2026-11-28](#050--2026-11-28)
- [0.4.0 — 2026-11-27](#040--2026-11-27)
- [0.3.0 — 2026-11-26](#030--2026-11-26)
- [0.2.0 — 2026-11-26](#020--2026-11-26)
- [0.1.0 — 2026-11-26](#010--2026-11-26)

---

## [0.11.0] — 2026-12-30

Stricter validation throughout, from a code review of the engine. Several changes turn runs that used to pass silently into explicit failures; the **Breaking** items below are the ones to check before upgrading.

**Fixed**

- Assessment and Diagnosis no longer fail open. `evaluate` (`AssessmentWithAbstractionPsm`) and `verify` (`CausalCoveringPsm`) validate the LLM's verdicts the way Classification already did: a non-empty array of `{name, result | status, reason?}` objects with unique names and an exact, case-sensitive status. Before, an empty array or a mis-cased status such as `"FAIL"` was dropped silently and produced a `Pass` or `Healthy` verdict
- Imported role mappings (`alias::path`) now resolve relative to the storage root instead of the process working directory, and an import that climbs out of the root throws
- `CompositeCatalog.getModel` now falls through to the next catalog when a `LocalCatalog` does not have the file. `LocalCatalog.getModel` throws `CatalogError` (with the original error as `cause`) for a missing file instead of `FileNotFoundError`
- Explain mode no longer discards data: only an object whose keys are `result` and `_explanation` is unwrapped, so derived values such as `{result: 5, unit: "bpm"}` stay intact
- JSON extraction from LLM text skips brace- or bracket-bearing prose before the answer (for example `{name}` placeholders) instead of failing; truncated or malformed values still throw. A citation like `[1]` is itself valid JSON and is still picked up
- Task schema compilation is cached, so `inputSchema` and `outputSchema` are compiled once per task rather than on every run

**Breaking**

- `outputSchema` is now enforced. A result that does not match throws the new `TaskOutputValidationError` (with the Ajv `errors`; inside a `TaskChain` it is wrapped in a `ChainExecutionError` naming the stage). Tasks whose declared `output:` schema does not match what they return will start failing
- Assessment and Diagnosis reject malformed verdicts (see Fixed). Subclasses that override `updateEvaluate` or `updateVerify` are unaffected; LLM output with loose statuses is not
- A task that declares `role-mappings` must map every role its steps use; an unmapped role now fails with `Step 'x' needs role 'y' but task 'z' does not map it in role-mappings`. Before, it silently read a file named after the role. A task with no mapping table at all keeps the old behavior
- `LocalCatalog.load` throws a `CatalogError` naming both files when two task definitions share a name, within one model or across models. Before, the later one silently replaced the earlier
- `catalog.yml` and `knowledge-model.yml` are validated: an empty or non-mapping `catalog.yml`, a non-object domain entry, or a malformed `imports` or `layers` section now throws `KnowledgeCatalogError` or `KnowledgeModelError` instead of a raw `TypeError` (or, for a bad `imports`/`layers`, passing through unchecked)

**Added**

- `TaskOutputValidationError`
- A failed step is now recorded: `context.auditLog` and `context.timings` get an entry for the step that threw, with a new optional `error` field holding the message (and the knowledge refs fetched before the failure, for the audit entry). Entries for steps that succeed are unchanged
- `CatalogError` accepts an `ErrorOptions` argument, so it can carry a `cause`

**Changed**

- Task discovery (`layers.task` or the `task/*.yml` convention) is implemented once and shared by `discoverTaskPaths` and `LocalCatalog`; the public API is unchanged
- `FileStoreKnowledgeAdapter` is deprecated. The engine reads knowledge through `ICatalog` and nothing uses the adapter; it will be removed in a future breaking release

---

## [0.10.0] — 2026-12-30

- **Breaking:** the Diagnosis step `hypothesise` is renamed `hypothesize` (American English, matching the docs). This affects `CausalCoveringPsm`, the protected hook `updateHypothesise` (now `updateHypothesize`; subclasses that override it must be renamed), and every place the step name surfaces: the audit log `step`, step timings, `context.explanations[stepName]`, and `TaskExecutionError.step`. Consumers that match on `'hypothesise'` must switch to `'hypothesize'`

---

## [0.9.2] — 2026-12-30

- Docs: `CLAUDE.md`, `README.md`, and `docs/specs/design.md` now use the current names (`Method`, `Step`, `Inference`, `IStorageBackend`, `InferenceProvider`, `inputRoles`, and the real template class names), and dangling references to `src/core/interfaces/` and `docs/developer-guide.md` are fixed
- Internal: `tsconfig.test.json` no longer excludes `*.test.ts`, so `npm run compile` now type-checks test files; two type errors this surfaced in existing tests are fixed

---

## [0.9.1] — 2026-12-30

- Fixed: in a task chain, explanations from stages that share a name no longer overwrite each other; later ones are keyed with a `#2`, `#3`, ... suffix

---

## [0.9.0] — 2026-12-30

- New `TaskChain`: run several tasks in sequence, with each stage's output (optionally reshaped by `mapOutput`) feeding the next stage's input
- One shared `RuntimeContext` across stages: audit log and timing entries are tagged with the stage index and name, and explanations are keyed by stage
- Failures surface as `ChainExecutionError` (a `TaskExecutionError`) that names the failing stage and step
- A chain can be nested as a stage of another chain, or passed to `RuntimeEngine.execute` like any task

[Full change log →](docs/specs/features/task-chain/07-changes.md)

---

## [0.8.0] — 2026-12-30

- New built-in `classification` template (`ClassificationPsm`): `generate → specify → obtain → match`, where `match` is the only LLM step
- Classification returns `ClassificationResult { matches: CategoryMatch[] }`, one verdict (`match`, `no-match` or `unknown`) per candidate category; it never ranks or selects
- `generate` operation type added to `InferenceType`
- `updateMatch` rejects an empty array and duplicate category names, and checks every entry strictly
- Example domain `apple-classification` ships in `@commonkads/knowledge-examples` 3.1.0; the engine's dev dependency is bumped to `^3.1.0`

[Full change log →](docs/specs/features/classification-psm/07-changes.md)

## [0.7.0] — 2026-12-29

- **Breaking:** `Method.buildPrompt` takes a new last parameter, `inputs: Record<string, unknown>`, holding the values routed for the step's `dynamicInputRoles`; update custom PSM implementations
- New `dynamicInputRoles` on `Inference`: `TaskState` keys the engine routes into `buildPrompt` before a step runs; a missing value fails the step
- `outputRoles` is now enforced: after a step's state update, every declared output role must be present in `TaskState`, otherwise the step fails with `TaskExecutionError` naming the missing roles
- Built-in PSMs declare their roles and read prompt data from `inputs`; behavior is otherwise unchanged
- Behavior change: an `undefined` task input now fails the `obtain`/`observe` step of the built-in PSMs, because their declared output is `undefined`

[Full change log →](docs/specs/features/wire-output-roles/07-changes.md)

## [0.6.0] — 2026-12-02

- **Breaking:** `PsmTemplate` renamed to `Method` (now in `src/lang/`); update all `implements PsmTemplate` declarations and imports
- **Breaking:** `StepDefinition` split: CML fields (`name`, `operationType`, `id`, `inputRoles`, `outputRoles`) are on the new `Inference` type; engine fields (`deterministic`, `knowledgeSearches`) are on `Step extends Inference`. PSM subclasses use `Step` where they previously used `StepDefinition`
- **Breaking:** `knowledgeRefs` on `StepDefinition` renamed to `inputRoles` on `Inference`
- **Breaking:** `inferenceId` on `StepDefinition` renamed to `id` on `Inference`
- **Breaking:** `InferenceOperationType` renamed to `InferenceType`
- **Breaking:** `Task` (the wired runtime record) renamed to `TaskConfig`; the new `Task` is the YAML spec type (previously `TaskDefinition`)
- **Breaking:** `TaskDefinition` renamed to `Task`; `task-definition.ts` renamed to `task-loader.ts`
- `KnowledgeRole` and `TaskState` moved from `src/core/` to `src/lang/`; still exported from `@commonkads/engine`
- New `src/lang/` layer for pure CML type definitions; all types in it are exported from the package root
- `outputRoles?: string[]` added to `Inference` as declared metadata (no engine wiring yet)

[Full change log →](docs/specs/features/lang-layer/07-changes.md)

---

## [0.5.0] — 2026-11-28

- **Breaking:** `DomainManifest` replaced by `KnowledgeModel`; `loadDomainManifest` and `loadDomainManifestFromStore` replaced by `loadKnowledgeModel` and `loadKnowledgeModelFromStore`. `domain.yml` must be renamed to `knowledge-model.yml` and migrated to the new schema
- **Breaking:** `PsmType` renamed to `BuiltInTemplateName`
- **Breaking:** PSM constructors take `roleMappings: Record<string, string>` instead of path-property objects. `knowledgeRefs` returns role names, resolved through `Task.roleMappings`
- **Breaking:** `LocalCatalog.taskIds` returns task names (from `TaskDefinition.name`) instead of model IDs; use e.g. `vital-signs-assessment` instead of `vital-signs`
- New `TaskDefinition` loaded from `task/*.yml` files (`TaskDefinitionError`, `parseTaskDefinition`, `loadTaskDefinition`, `loadTaskFromTaskDefinition`)
- New `KnowledgeRole` and `InferenceOperationType` types; `StepDefinition.operationType` is populated by the built-in PSMs
- `Task.roleMappings` is optional; the engine falls back to the literal ref when no mapping exists
- `KnowledgeRef.id` in the audit log is the role name (e.g. `norms`), not the resolved path

## [0.4.0] — 2026-11-27

- **Breaking:** `IInferenceProvider` renamed to `InferenceProvider` — update imports and type annotations
- **Breaking:** `IPsmTemplate` renamed to `PsmTemplate` — update imports and type annotations
- **Breaking:** `IFileStore` renamed to `IStorageBackend` and moved from `src/core/interfaces/` to `src/catalog/` — update imports
- **Breaking:** `IKnowledgeStore` moved from `src/core/interfaces/` to `src/catalog/` — update imports
- **Breaking:** `RuntimeEngine` constructor no longer accepts `IKnowledgeStore` — wire a catalog via `RuntimeContext.catalog` instead
- New `ICatalog` interface: wire a `LocalCatalog` or `CompositeCatalog` to `RuntimeContext.catalog` to supply knowledge models to the engine
- New `LocalCatalog` reads a `catalog.yml` manifest from any `IStorageBackend` and resolves tasks and knowledge models by ID
- New `CompositeCatalog` fans out across multiple `LocalCatalog` instances with duplicate-task-ID detection
- `LocalFileStore` moved to `src/catalog/`; import path changed from `src/provider/local/` to `src/catalog/`
- `FileStoreKnowledgeAdapter` moved to `src/catalog/`
- `loadProviderConfig`/`ProviderFileConfig` moved from `src/utils/` to `src/provider/`

[Full change log →](docs/specs/features/catalog-layer/07-changes.md)

## [0.3.0] — 2026-11-26

- Added living system docs at `docs/specs/requirements.md` and `docs/specs/design.md`; removed stale `specs/` directory carried over from the strata-engine era

[Full change log →](docs/specs/features/cleanup-legacy-specs/07-changes.md)

## [0.2.0] — 2026-11-26

- `OllamaTextInference` and `OllamaProviderOptions` moved to the new `@commonkads/provider-ollama` package — install and call `registerOllamaProviders()` at startup to continue using Ollama

[Full change log →](docs/specs/features/extract-ollama-provider/07-changes.md)

## [0.1.0] — 2026-11-26

- **Core runtime** — `RuntimeEngine` running the Task Execution Loop against pluggable `IStorageBackend`, `IKnowledgeStore`, and `InferenceProvider` interfaces. `RuntimeContext` carries engine logging, explain mode, the audit log, and per-step timings.
- **CommonKADS PSM templates** — `AssessmentPsm` (`obtain → specify → abstract → evaluate → conclude`), `DiagnosisPsm` (`observe → hypothesise → verify → conclude`), and `MonitoringPsm` (`observe → compare → evaluate → conclude`). Each is reusable across domains by swapping knowledge file paths only — no PSM code changes.
- **Storage providers** — `LocalFileStore` implementing `IStorageBackend`; `BedrockKnowledgeStore` implementing `IKnowledgeStore` for semantic retrieval against a Bedrock Knowledge Base.
- **Inference providers** — `BedrockTextInference`, `ClaudeTextInference` (Anthropic Messages API), and `GeminiTextInference` (Google Gemini API) — all implementing `InferenceProvider` and interchangeable without any engine or PSM code change.
- **Provider registry** — `registerProvider(type, builder)` and `buildInference({type, ...options})`; third-party packages extend the registry without forking the engine.
- **`StepDefinition.inferenceId`** — steps can select a named inference provider; `RuntimeEngine` accepts `InferenceProvider | Record<string, InferenceProvider>`.
- **Vital signs assessment example** — an illustrative knowledge base (ontology, norms, abstraction, selection, evaluation) wired up via `VitalSignsAssessmentPsm` and `createVitalSignsAssessment()`.
- **Explain mode** — per-step `{result, _explanation}` JSON wrapper requested from the LLM on non-deterministic steps, unwrapped by the engine into `context.explanations`.
- **Audit log and step timings** — `context.auditLog` records which knowledge document and version was used per step; `context.timings` records per-step duration.
- **Two logging facilities** — `ILogger`/`StreamLogger`/`LevelFilterLogger` for PSM step execution (via `RuntimeContext.logger`); `createDiagnosticsLogger(namespace)` for general application code, backed by `pino` or `debug`.
- **Tests** — 46 unit tests covering the engine, all three PSM templates, the local file store, LLM-output parsing helpers, the diagnostics logger, and the full vital-signs scenario matrix, all without network calls.

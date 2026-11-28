# Changes: Align Knowledge Model with CML Three-Layer Structure

## Breaking changes

- `domain.yml` replaced by `knowledge-model.yml`; no compatibility shim for the old name.
- `src/catalog/domain-manifest.ts` replaced by `src/catalog/knowledge-model.ts` (deleted, along with `domain-manifest.test.ts`).
- `DomainManifest` renamed to `KnowledgeModel`. Its flat `task`, `psm`, `knowledge`, `input`, and `output` fields are removed; those move to `TaskDefinition`.
- `DomainManifestError` renamed to `KnowledgeModelError`.
- `loadDomainManifest` / `loadDomainManifestFromStore` replaced by `loadKnowledgeModel` / `loadKnowledgeModelFromStore`.
- `loadTaskFromManifest(manifest)` replaced by `loadTaskFromTaskDefinition(def)`.
- `PsmType` renamed to `BuiltInTemplateName`.
- PSM constructors no longer take `*Paths` objects (e.g. `AssessmentWithAbstractionPsmPaths`, `VitalSignsAssessmentPsmPaths`). They take `roleMappings: Record<string, string>`.
- PSM `knowledgeRefs` return role names (e.g. `norms`) instead of file paths.
- `LocalCatalog.taskIds` returns task names (`TaskDefinition.name`) instead of model IDs. `getTask` takes a task name.
- Engine version `0.4.0` → `0.5.0`.

## New types and functions

| Name | File | Purpose |
|------|------|---------|
| `KnowledgeModel` | `src/catalog/knowledge-model.ts` | Parsed `knowledge-model.yml`: `name`, optional `imports`, optional `layers` |
| `KnowledgeModelError` | `src/catalog/knowledge-model.ts` | Error for invalid manifests, unresolved imports, and circular imports |
| `loadKnowledgeModel` | `src/catalog/knowledge-model.ts` | Sync filesystem loader for `knowledge-model.yml` |
| `loadKnowledgeModelFromStore` | `src/catalog/knowledge-model.ts` | Async loader over `IStorageBackend` |
| `discoverTaskPaths` | `src/catalog/knowledge-model.ts` | Returns `layers.task` paths, or globs `task/*.yml` by convention |
| `loadCatalog`, `KnowledgeCatalog`, `CatalogEntry`, `KnowledgeCatalogError` | `src/catalog/knowledge-model.ts` | Moved from `domain-manifest.ts`; same public export path |
| `TaskDefinition` | `src/catalog/task-definition.ts` | Interface for a `task/*.yml` file |
| `TaskDefinitionError` | `src/catalog/task-definition.ts` | Error for invalid task definitions and unknown templates |
| `parseTaskDefinition` | `src/catalog/task-definition.ts` | String-based parser; used by `LocalCatalog` to avoid a temp-file round-trip |
| `loadTaskDefinition` | `src/catalog/task-definition.ts` | Filesystem loader; delegates to `parseTaskDefinition` |
| `loadTaskFromTaskDefinition` | `src/knowledge/psm-factory.ts` | Builds a `Task` from a `TaskDefinition`, resolving imports and built-in templates |
| `BuiltInTemplateName` | `src/knowledge/psm-factory.ts` | Union of built-in template names (renamed from `PsmType`) |
| `KnowledgeRole` | `src/core/knowledge-role.ts` | Declaration type for PSM role structures; exported from `src/core/index.ts`; not enforced at runtime |
| `InferenceOperationType` | `src/core/inference-operation-type.ts` | Union of CML operation types; exported from `src/core/index.ts` |
| `StepDefinition.operationType` | `src/core/step-definition.ts` | Optional metadata set by built-in PSMs; not read by the engine loop |
| `Task.roleMappings` | `src/core/task.ts` | Optional role-name → path map used by the engine to resolve `knowledgeRefs` |

## Behavior changes

- `LocalCatalog.taskIds` and `getTask()` use task names. Example: `vital-signs` → `vital-signs-assessment`.
- `StepDefinition.knowledgeRefs` contains role names. The engine resolves them through `task.roleMappings`; unknown names fall back to being used as literal paths.
- `executeStep` receives the full `Task` instead of `PsmTemplate`, so it can read `task.roleMappings`. `execute()`'s `while` loop is unchanged.
- Audit log `KnowledgeRef.id` is the role name (e.g. `norms`), not the resolved file path (e.g. `inference/norms.yml`).
- Each built-in PSM populates `StepDefinition.operationType` for every step. This is metadata only.
- Task discovery is by convention when `layers` is absent: `domain/schema.yml`, `inference/*.yml|*.md`, and `task/*.yml`.
- `imports:` aliases: `alias::path` in `roleMappings` resolves under the imported model root. `alias::name` in `template` resolves via the imported model's `exports.templates` or `<root>/templates/<name>.yml`.
- Circular imports and self-referencing aliases raise `KnowledgeModelError`.
- Known limitation: an aliased template (`alias::name`) always fails with `Unknown template` because the fallback path never matches a built-in name. Exports-first resolution is out of scope for this release.

## Migration guide

Upgrading from 0.4.x to 0.5.0:

1. Rename `domain.yml` to `knowledge-model.yml`. Keep only `name` and optional `imports`/`layers`; remove `task`, `psm`, `knowledge`, `input`, and `output`.
2. Move the domain ontology to `domain/schema.yml` and inference knowledge files to `inference/`. Convention discovery picks them up without `layers:`.
3. Create one `task/<name>.yml` per task with `name`, `goal`, `roles`, `template`, `role-mappings`, and optionally `input`/`output` JSON Schemas. Copy the schemas from the old `domain.yml`; they are not implied by the new structure.
4. Rename imports: `DomainManifest` → `KnowledgeModel`, `DomainManifestError` → `KnowledgeModelError`, `loadDomainManifest` → `loadKnowledgeModel`, `loadDomainManifestFromStore` → `loadKnowledgeModelFromStore`, `loadTaskFromManifest` → `loadTaskFromTaskDefinition`, `PsmType` → `BuiltInTemplateName`.
5. Update PSM construction: pass `roleMappings` instead of a `*Paths` object.
6. Update `catalog.getTask(...)` calls from model IDs to task names.
7. If you assert on audit log entries, expect role names in `KnowledgeRef.id`.

## Review fixes

- **Bug 1: `resolveRef` ignored `modelRoot`** (`src/knowledge/psm-factory.ts`). Relative paths were returned unprefixed, so `LocalCatalog`-backed tasks received model-relative paths (`domain/schema.yml`) that `getModel` could not find for models not at the catalog root. Fixed: `resolveRef` returns `path.join(modelRoot, value)` when `modelRoot` is set. `src/catalog/local-catalog.test.ts` updated to expect `vital-signs/...` paths.
- **Bug 2: `engine/package.json` pinned `@commonkads/knowledge-examples` to `1.0.0`** while the local repo was at `2.0.0`. The implementation had replaced the registry copy in `node_modules` with a symlink, which is not reproducible. Fixed: devDependency changed to `"file:../knowledge-examples"` and the lockfile regenerated.

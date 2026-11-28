---
"@commonkads/engine": major
---

Align manifest and engine types with CML three-layer structure.

**Breaking changes:**
- `DomainManifest` renamed to `KnowledgeModel`; `loadDomainManifest`/`loadDomainManifestFromStore` renamed accordingly
- `PsmType` renamed to `BuiltInTemplateName`
- PSM constructors now accept `roleMappings: Record<string, string>` instead of path-property objects
- `LocalCatalog.taskIds` now returns task names (from `TaskDefinition.name`) instead of model IDs
- `domain.yml` manifest files must be renamed to `knowledge-model.yml` and migrated to the new schema

**New exports:** `KnowledgeModel`, `KnowledgeModelError`, `TaskDefinition`, `TaskDefinitionError`, `KnowledgeRole`, `InferenceOperationType`, `BuiltInTemplateName`, `loadKnowledgeModel`, `loadKnowledgeModelFromStore`, `loadTaskDefinition`, `loadTaskFromTaskDefinition`

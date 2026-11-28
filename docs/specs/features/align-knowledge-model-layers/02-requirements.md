# Requirements: Align Knowledge Model with CML Three-Layer Structure

## In scope

### REQ-1 — Rename manifest file and types (breaking)

- File `domain.yml` → `knowledge-model.yml` across all callers (engine fixture, knowledge-examples)
- `src/catalog/domain-manifest.ts` → `src/catalog/knowledge-model.ts`
- Exported type `DomainManifest` → `KnowledgeModel`
- Exported functions `loadDomainManifest` / `loadDomainManifestFromStore` → `loadKnowledgeModel` / `loadKnowledgeModelFromStore`
- Error class `DomainManifestError` → `KnowledgeModelError`
- `PsmType` renamed to `BuiltInTemplateName` to reflect its new meaning
- Engine version bump: `0.4.0` → `0.5.0` (breaking change to public API)
- No backward-compat shim for the old `domain.yml` name

### REQ-2 — `KnowledgeModel` schema: multi-task via layer structure

Top-level `knowledge-model.yml` shape:

```yaml
name: <string>
imports:                           # optional — alias → model root path
  <alias>: <path>
layers:                            # optional — explicit overrides; discovery when absent
  domain: <path>                   # single file (or list)
  inference: [<path>, ...]         # list of files
  task: [<path>, ...]              # list of task definition files
```

Convention discovery when `layers` is absent (applied per sub-layer):
- **domain** — `domain/schema.yml` if present
- **inference** — all `*.yml` and `*.md` files in `inference/` if present
- **task** — all `*.yml` files in `task/` if present

A minimal manifest (no tasks, just domain knowledge) needs only `name` and optionally `imports`.  
The existing top-level `task`/`psm`/`knowledge`/`input`/`output` flat fields are removed.

### REQ-3 — `TaskDefinition` interface and YAML schema

New TypeScript interface in `src/catalog/task-definition.ts`:

```ts
export interface TaskDefinition {
  name: string;
  goal: string;
  roles: { input: string[]; output: string[] };
  template: string;              // built-in name or "alias::template-name"
  roleMappings: Record<string, string>;  // role name → path (or alias::path)
  input?: object;                // JSON Schema for task input
  output?: object;               // JSON Schema for task output
}
```

Corresponding `task/<name>.yml` format:

```yaml
name: vital-signs-assessment
goal: "Assess whether vital sign readings are within clinically acceptable ranges."
roles:
  input: [case-data]
  output: [assessment-result]
template: assessment-with-abstraction
role-mappings:
  ontology: ontology/health-domain.yml
  norms: inference/norms.yml
  abstraction: inference/abstraction.md
  evaluation: inference/evaluation.md
  selection: inference/selection.md
input:
  type: object
  ...
output:
  type: object
  ...
```

The `TaskDefinition` replaces the flat fields that were on `DomainManifest` (`task`, `psm`, `knowledge`, `input`, `output`).  
`PsmTemplate` interface is unchanged — `realizes` from CML is expressed as `template` in the YAML.

### REQ-4 — `InferenceOperationType` and `StepDefinition.operationType`

New type in `src/core/step-definition.ts`:

```ts
export type InferenceOperationType =
  | 'abstract' | 'select' | 'match' | 'specify' | 'generalize'
  | 'obtain' | 'present' | 'verify' | 'decompose' | 'compare';
```

Add optional `operationType?: InferenceOperationType` field to `StepDefinition`.  
Each built-in PSM populates it for every step it declares (e.g., AssessmentPsm sets `obtain` → `'obtain'`, `specify` → `'specify'`, `abstract` → `'abstract'`, etc.).  
The engine execution loop does not read or act on `operationType` — it is metadata for tooling and audit logs.

### REQ-5 — `KnowledgeRole` interface

New type in `src/core/knowledge-role.ts`:

```ts
export interface KnowledgeRole {
  name: string;
  type: 'dynamic' | 'static';
  domainMapping?: string;
}
```

Exported from `src/core/index.ts`. Not enforced at runtime in this iteration; it is a declaration type that PSM templates can expose to document their role structures.

### REQ-6 — PSMs use role names; engine resolves via `task.roleMappings`

- PSM constructors change: the `Paths` parameter objects (`AssessmentWithAbstractionPsmPaths`, etc.) are removed. Constructors now take `roleMappings: Record<string, string>` (passed in from the `TaskDefinition` at wiring time; stored on `BasePsm` for use in `getNextStep`).
- The internal protected `knowledgeRefs(stepName, state)` method on each PSM returns **role names** (e.g. `['norms']`, `['ontology', 'evaluation']`), not file paths.
- `BasePsm.getNextStep` returns `StepDefinition` with role names in `knowledgeRefs` — it does **not** resolve them to paths. The engine sees role names.
- `BasePsm.getNextStep` also sets `operationType` on the returned `StepDefinition`, using a new abstract method `operationType(stepName: string): InferenceOperationType`.
- `VitalSignsAssessmentPsm` fixture in the engine repo is updated to use role names instead of paths.

### REQ-6b — `Task` gains `roleMappings`; `engine.ts` resolves roles before fetching

- `Task` interface: add `roleMappings?: Record<string, string>`
- `engine.ts`: `executeStep` receives the full `Task` (instead of just `psm: PsmTemplate`) so it can pass `task.roleMappings` to `fetchKnowledge`
- `fetchKnowledge` resolves each ref via `task.roleMappings?.[ref] ?? ref` before calling `catalog.getModel` — unknown role names fall back to being treated as literal paths
- Audit log records the **role name** as `KnowledgeRef.id` (not the resolved file path), making audit entries semantically meaningful (e.g. `norms` rather than `inference/norms.yml`)
- The core `while (step !== null)` loop in `execute()` is unchanged

### REQ-7 — `psm-factory.ts`: build Task from `TaskDefinition`

- New function: `loadTaskFromTaskDefinition(def: TaskDefinition): Task`
- Replaces `loadTaskFromManifest(manifest: DomainManifest)`
- Built-in template registry (private): maps `BuiltInTemplateName` to PSM constructor functions, injecting `def.roleMappings`
- `LocalCatalog` updated to load tasks via `TaskDefinition` files discovered from the manifest's layer structure

### REQ-8 — `imports:` resolver for cross-model file references

- `knowledge-model.yml` supports an `imports:` block mapping aliases to model root paths (relative to the manifest file)
- In `role-mappings`, a value of `alias::relative/path` resolves to `<imported-model-root>/relative/path`
- In `template:`, a value of `alias::template-name` resolves by: (1) looking for an `exports.templates[name]` field in the imported model's manifest, then (2) falling back to `<imported-model-root>/templates/<name>.yml`
- Built-in template names (`assessment-with-abstraction`, `causal-covering`, `data-driven-monitoring`) always resolve without an import
- Circular imports are detected and produce a `KnowledgeModelError`
- Self-referencing aliases are an error

### REQ-9 — Migrate knowledge-examples

All three examples in `commonkads/knowledge-examples` are migrated to the new structure:

| Example | Old manifest | New structure |
|---------|-------------|---------------|
| `vital-signs` | `domain.yml` (flat) | `knowledge-model.yml` + `task/vital-signs-assessment.yml`; knowledge files moved to `inference/` subdirectory |
| `car-diagnosis` | `domain.yml` (flat) | `knowledge-model.yml` + `task/car-fault-diagnosis.yml`; knowledge files moved to `inference/` subdirectory |
| `server-monitoring` | `domain.yml` (flat) | `knowledge-model.yml` + `task/server-health-monitoring.yml`; knowledge files moved to `inference/` subdirectory |

Convention discovery is used (no explicit `layers:` required since the structure matches conventions).

### REQ-10 — Migrate engine vital-signs fixture

- `src/knowledge/psm/__fixtures__/vital-signs/wiring.ts` updated: no longer passes explicit path strings; constructs a `TaskDefinition` and uses `loadTaskFromTaskDefinition`
- `VitalSignsAssessmentPsm` constructor updated: takes `roleMappings` instead of `VitalSignsAssessmentPsmPaths`

### REQ-11 — Update `docs/architecture.md` and `docs/concepts.md`

- `architecture.md` (in `docs/` repo): update the knowledge layer diagram to show the new `knowledge-model.yml` + `task/` + `inference/` + `domain/` structure; replace `domain.yml` references
- `concepts.md` (in `docs/` repo): update "Model structure" section to reflect three-layer layout and `knowledge-model.yml`; keep "Incremental formalization" and "Auditability" sections intact

---

## Out of scope

- The core `while`-step loop in `RuntimeEngine.execute` is unchanged; only `executeStep`'s signature (receives `Task` instead of `PsmTemplate`) and `fetchKnowledge`'s role-resolution line change
- No changes to `IInferenceProvider`, `IFileStore`, `IKnowledgeStore`, `IStorageBackend`, or `ICatalog` — role resolution happens before the catalog is called, so all provider interfaces are untouched
- New PSM template types beyond the three existing ones
- Semantic search / `IKnowledgeStore` implementation (tracked separately as #18)
- Template authoring tooling or validation beyond what `loadKnowledgeModel` already provides
- Cross-model template imports that themselves declare further sub-imports (depth > 1 for `imports:` chain is out of scope)
- Catalog YAML (`catalog.yml`) format changes — the catalog still maps IDs to model root paths

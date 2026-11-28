# Design: Align Knowledge Model with CML Three-Layer Structure

## New and changed files

### New files — `engine`
| File | Purpose |
|------|---------|
| `src/catalog/knowledge-model.ts` | Replaces `domain-manifest.ts`; loads `knowledge-model.yml`, discovers layer files, loads `TaskDefinition` YAMLs |
| `src/catalog/task-definition.ts` | `TaskDefinition` interface + YAML loader |
| `src/core/knowledge-role.ts` | `KnowledgeRole` interface |
| `src/core/inference-operation-type.ts` | `InferenceOperationType` union |
| `src/catalog/knowledge-model.test.ts` | Replaces `domain-manifest.test.ts` |

### Changed files — `engine`
| File | Change |
|------|--------|
| `src/core/step-definition.ts` | Add `operationType?: InferenceOperationType` |
| `src/core/task.ts` | Add `roleMappings?: Record<string, string>` |
| `src/core/index.ts` | Export `KnowledgeRole`, `InferenceOperationType` |
| `src/core/engine.ts` | `executeStep` takes `Task` not `PsmTemplate`; `fetchKnowledge` resolves roles |
| `src/catalog/index.ts` | Export new manifest types; remove `domain-manifest.ts` exports |
| `src/catalog/local-catalog.ts` | Load tasks via layer discovery |
| `src/knowledge/psm/base-psm.ts` | Constructor takes `roleMappings`; add abstract `operationTypeFor()`; `getNextStep` returns role names |
| `src/knowledge/psm/assessment-with-abstraction-psm.ts` | Constructor takes `roleMappings`; `knowledgeRefs` returns role names; implement `operationTypeFor` |
| `src/knowledge/psm/causal-covering-psm.ts` | Same |
| `src/knowledge/psm/data-driven-monitoring-psm.ts` | Same |
| `src/knowledge/psm-factory.ts` | Replace `loadTaskFromManifest` with `loadTaskFromTaskDefinition`; add built-in template registry |
| `src/knowledge/psm/__fixtures__/vital-signs/wiring.ts` | Construct `Task` manually with `roleMappings` |
| `src/knowledge/psm/__fixtures__/vital-signs/vital-signs-assessment-psm.ts` | Constructor takes `roleMappings` |
| `src/core/engine.test.ts` | Update `FakePsm` and `Task` literals for new `Task` shape |

### Deleted files — `engine`
- `src/catalog/domain-manifest.ts` (replaced by `knowledge-model.ts`)
- `src/catalog/domain-manifest.test.ts` (replaced by `knowledge-model.test.ts`)

### New and changed files — `knowledge-examples`
Each example gets a full restructure (see Knowledge-examples layout section below).

### Changed files — `docs`
- `architecture.md` — knowledge layer diagram, manifest structure
- `concepts.md` — "Model structure" section

---

## Key interfaces

### `KnowledgeModel` (`src/catalog/knowledge-model.ts`)
```
{
  name: string
  imports?: Record<string, string>   // alias → model root path (relative to manifest)
  layers?: {
    domain?: string | string[]
    inference?: string | string[]
    task?: string | string[]
  }
}
```
No `psm`, `task`, `knowledge`, `input`, `output` — those move to `TaskDefinition`.

### `TaskDefinition` (`src/catalog/task-definition.ts`)
```
{
  name: string
  goal: string
  roles: { input: string[]; output: string[] }
  template: string            // built-in name, or "alias::template-name"
  roleMappings: Record<string, string>  // role name → path (or "alias::path")
  input?: object              // JSON Schema
  output?: object             // JSON Schema
}
```

### `KnowledgeRole` (`src/core/knowledge-role.ts`)
```
{
  name: string
  type: 'dynamic' | 'static'
  domainMapping?: string
}
```
Exported; not runtime-enforced in this iteration.

### `InferenceOperationType` (`src/core/inference-operation-type.ts`)
```
'abstract' | 'select' | 'match' | 'specify' | 'generalize'
  | 'obtain' | 'present' | 'verify' | 'decompose' | 'compare'
```

### `StepDefinition` (updated)
```
{
  name: string
  deterministic: boolean
  knowledgeRefs?: string[]        // role names (not file paths)
  knowledgeSearches?: string[]
  inferenceId?: string
  operationType?: InferenceOperationType   // NEW
}
```

### `Task` (updated)
```
{
  name: string
  psm: PsmTemplate
  inputSchema?: object
  outputSchema?: object
  roleMappings?: Record<string, string>   // NEW — role name → resolved file path
}
```

### `BuiltInTemplateName` (renamed from `PsmType`)
```
'assessment-with-abstraction' | 'causal-covering' | 'data-driven-monitoring'
```

---

## PSM role name declarations

Each built-in PSM's `knowledgeRefs` returns role names. The manifest's `role-mappings` resolves them.

### `AssessmentWithAbstractionPsm`
| Step | Role names | `operationType` |
|------|-----------|-----------------|
| `obtain` | `undefined` | `'obtain'` |
| `specify` | `['norms']` | `'specify'` |
| `abstract` | `['abstraction']` | `'abstract'` |
| `evaluate` | `['ontology', 'evaluation']` | `'match'` |
| `conclude` | `undefined` | `'select'` |

### `CausalCoveringPsm`
| Step | Role names | `operationType` |
|------|-----------|-----------------|
| `observe` | `undefined` | `'obtain'` |
| `hypothesise` | `['norms']` | `'specify'` |
| `verify` | `['ontology', 'abstraction', 'fault-model']` | `'verify'` |
| `conclude` | `undefined` | `'select'` |

### `DataDrivenMonitoringPsm`
| Step | Role names | `operationType` |
|------|-----------|-----------------|
| `observe` | `undefined` | `'obtain'` |
| `compare` | `['norms']` | `'compare'` |
| `evaluate` | `['ontology', 'abstraction', 'tolerance']` | `'match'` |
| `conclude` | `undefined` | `'select'` |

---

## `BasePsm` changes

The constructor gains `roleMappings: Record<string, string>` (passed down from `TaskDefinition.roleMappings` via the PSM factory). `getNextStep` now returns role names in `knowledgeRefs` and populates `operationType` via a new abstract method `operationTypeFor(stepName)`.

The key point: **`BasePsm.getNextStep` does not resolve role names to paths**. The engine receives role names and resolves them itself. This keeps role names visible in `StepDefinition` and therefore in the audit log.

---

## `engine.ts` data flow (Option B)

### `execute` — unchanged loop
```
execute(task, input, context):
  validate input against task.inputSchema
  state = task.psm.initializeState(input)
  while (step = task.psm.getNextStep(state)) !== null:
    executeStep(task, state, step, context)   ← task replaces psm here
  return task.psm.mapOutput(state)
```

### `executeStep` — signature change only
```
executeStep(task, state, step, context):
  fetch knowledge via fetchKnowledge(step, context, task)
  if deterministic: output = knowledgeText
  else: output = infer(task.psm, state, step, knowledgeText, context)
  task.psm.updateState(state, step.name, output)   ← task.psm, not psm
  record audit log / timings
```

### `fetchKnowledge` — adds role resolution
```
fetchKnowledge(step, context, task):
  refs = step.knowledgeRefs ?? []
  resolvedPaths = refs.map(role → task.roleMappings?.[role] ?? role)
    // unknown role names fall back to literal paths — preserves backward compat
  fetch each resolvedPath from catalog
  knowledgeRefs for audit = refs.map((role, i) → { id: role, version: results[i].version })
    // audit records the role name, not the resolved path
  return { knowledgeText, knowledgeRefs }
```

---

## `knowledge-model.ts` — loader design

### `loadKnowledgeModel(modelRoot)` (sync, filesystem)
1. Read and parse `knowledge-model.yml`
2. Validate top-level shape
3. Return `KnowledgeModel`; does not discover or load tasks (caller's responsibility)

### `loadKnowledgeModelFromStore(backend, modelPath)` (async, storage backend)
Equivalent async version for `IStorageBackend`.

### `discoverTaskPaths(manifest, modelRoot)` (sync)
If `manifest.layers?.task` is present: return those paths.
Otherwise: glob `task/*.yml` relative to `modelRoot`.
Returns `string[]` of absolute (or store-relative) paths.

### `loadTaskDefinition(taskPath)` (sync, filesystem)
Read and parse a single `task/*.yml` file → `TaskDefinition`.
Validation: `name`, `goal`, `roles`, `template`, `role-mappings` are required.

---

## `psm-factory.ts` — template registry

```
BUILT_IN_TEMPLATES = {
  'assessment-with-abstraction': (roleMappings) → new AssessmentWithAbstractionPsm(roleMappings),
  'causal-covering': (roleMappings) → new CausalCoveringPsm(roleMappings),
  'data-driven-monitoring': (roleMappings) → new DataDrivenMonitoringPsm(roleMappings),
}

loadTaskFromTaskDefinition(def, modelRoot?, imports?):
  resolvedRoleMappings = resolveRoleMappings(def.roleMappings, imports, modelRoot)
  resolvedTemplate = resolveTemplate(def.template, imports, modelRoot)
  builder = BUILT_IN_TEMPLATES[resolvedTemplate]
  if not found: throw TaskDefinitionError
  return Task {
    name: def.name,
    psm: builder(resolvedRoleMappings),
    roleMappings: resolvedRoleMappings,
    inputSchema: def.input,
    outputSchema: def.output,
  }
```

---

## `imports:` resolver

Lives in `src/catalog/knowledge-model.ts` as internal helpers (no separate file needed).

### Path resolution (`alias::rest`)
```
resolveRef(value, imports, modelRoot):
  if '::' not in value: return value unchanged (local path)
  alias = value before '::'
  rest = value after '::'
  importedRoot = imports[alias] — error if not found
  return path.join(path.resolve(modelRoot, importedRoot), rest)
```

### Template resolution (`alias::name`)
```
resolveTemplate(templateName, imports, modelRoot):
  if '::' not in templateName: return templateName (built-in)
  [alias, name] = split on '::'
  importedRoot = imports[alias] — error if not found
  absImportedRoot = path.resolve(modelRoot, importedRoot)
  // exports-first: check imported model's manifest for exports.templates[name]
  //   (requires loading that manifest — depth-1 load)
  // convention fallback: <importedRoot>/templates/<name>.yml
  return resolved template name or path
```

### Circular import detection
Before processing `imports:`, check that no alias's resolved absolute path equals the current model's `modelRoot`. Throw `KnowledgeModelError` if detected. (Depth > 1 chains are out of scope; we do not recursively check imported models' own imports.)

---

## `LocalCatalog` changes

Currently `taskIds` holds domain IDs and `getTask(domainId)` loads one manifest per domain.

After the change:
1. On `load(backend)`: for each catalog entry, load its `knowledge-model.yml`, discover task files, load each `TaskDefinition`, build an in-memory map of `taskName → { def, modelPath }`
2. `taskIds` = all task names across all models
3. `getTask(taskName)` = look up in the map, call `loadTaskFromTaskDefinition(def, modelPath, manifest.imports)`

**Breaking behavior change**: callers previously used model IDs (e.g. `'vital-signs'`) as task IDs. After the change they use task names (e.g. `'vital-signs-assessment'`). Document in CHANGELOG.

---

## `vital-signs` fixture wiring

The fixture manually constructs a `Task` (not via `loadTaskFromTaskDefinition`) because it uses the domain-specific `VitalSignsAssessmentPsm` subclass, which overrides `updateSpecify`. The factory only knows about built-in templates.

```
wiring.ts:
  roleMappings = {
    ontology: 'domain/schema.yml',
    norms: 'inference/norms.yml',
    abstraction: 'inference/abstraction.md',
    evaluation: 'inference/evaluation.md',
    selection: 'inference/selection.md',
  }
  psm = new VitalSignsAssessmentPsm(roleMappings)
  task = { name: 'vital-signs-assessment', psm, roleMappings }
  fileStore = new LocalFileStore(knowledgeRoot)
```

`VitalSignsAssessmentPsmPaths` interface is removed. The constructor takes `roleMappings: Record<string, string>` and passes it to `super()`.

---

## Knowledge-examples file restructuring

Convention discovery is used for all three examples — no explicit `layers:` needed.

### `vital-signs`
```
Before                                        After
----------------------------------------------|-----------------------------------------
domain.yml                                    knowledge-model.yml  (name only)
ontology/health-domain.yml                    domain/schema.yml
health/vital-signs-assessment/norms.yml       inference/norms.yml
health/vital-signs-assessment/abstraction.md  inference/abstraction.md
health/vital-signs-assessment/evaluation.md   inference/evaluation.md
health/vital-signs-assessment/selection.md    inference/selection.md
                                              task/vital-signs-assessment.yml  (new)
```

### `car-diagnosis`
```
Before                   After
-------------------------|------------------------------
domain.yml               knowledge-model.yml
ontology/car-domain.yml  domain/schema.yml
hypotheses.yml           inference/hypotheses.yml
abstraction.md           inference/abstraction.md
fault-model.md           inference/fault-model.md
                         task/car-fault-diagnosis.yml  (new)
```

### `server-monitoring`
```
Before                      After
----------------------------|------------------------------
domain.yml                  knowledge-model.yml
ontology/server-domain.yml  domain/schema.yml
norms.yml                   inference/norms.yml
abstraction.md              inference/abstraction.md
tolerance.md                inference/tolerance.md
                            task/server-health-monitoring.yml  (new)
```

Role names used by each task's template map to the files in `inference/` and `domain/`.

---

## Non-obvious decisions

**Role name fallback in `fetchKnowledge`**: `task.roleMappings?.[ref] ?? ref` means refs that are not role names (or when `roleMappings` is absent) fall through as literal file paths. This preserves backward compat for `FakePsm` tests and direct-wiring callers without any code change on their side.

**Audit log records role names, not paths**: `KnowledgeRef.id` is set to the role name (e.g., `'norms'`), not the resolved path (`'inference/norms.yml'`). This is more semantically meaningful in a CML-aligned audit trail. The resolved path is derivable from the manifest's `role-mappings`.

**`VitalSignsAssessmentPsm` fixture bypasses the factory**: PSM subclasses that override step hooks are always wired manually. The factory only produces standard template instances. This is by design — the factory is for manifest-driven assembly; direct subclassing remains the extension point for domain-specific behavior.

**Task IDs change**: `LocalCatalog.taskIds` lists task names, not model IDs. All callers that do `catalog.getTask('vital-signs')` must change to `catalog.getTask('vital-signs-assessment')`. This is the one behavior change callers outside the engine will notice.

**`KnowledgeCatalog` / `CatalogEntry` move to `knowledge-model.ts`**: They move from `domain-manifest.ts` to the new file but remain exported at the same path in the index. No behavior change.

**Version bump**: `@commonkads/engine` goes from `0.4.0` to `0.5.0`. The breaking changes are: `DomainManifest` removed, `loadDomainManifest` / `loadDomainManifestFromStore` removed, `PsmType` renamed to `BuiltInTemplateName`, PSM constructor signatures changed.

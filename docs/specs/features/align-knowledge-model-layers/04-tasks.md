# Tasks: Align Knowledge Model with CML Three-Layer Structure

## Execution notes

Complete tasks in sequence — each depends on the previous. Every task is self-contained: it lists exact files, interfaces, and a shell verification command.

**Repository roots:**
- Engine: `/home/robpr/projects/commonkads/engine`
- Knowledge examples: `/home/robpr/projects/commonkads/knowledge-examples`
- Docs: `/home/robpr/projects/commonkads/docs`

**Coding standards** (applies to all engine tasks):
- TypeScript `strict: true` — no `any`; use `unknown` with narrowing
- No `.js` extensions on local imports (Vite bundler resolution)
- Import order: Node built-ins → third-party → local, each group separated by a blank line
- No comments unless the why would surprise a future reader

**Verification after every engine task:**
```bash
cd /home/robpr/projects/commonkads/engine && npm run typecheck
```

---

## T1 — Core types: `InferenceOperationType`, `KnowledgeRole`; update `StepDefinition`, `Task`, `src/core/index.ts`

**Repo:** engine

### Files to create

**`src/core/inference-operation-type.ts`** — new file, full content:
```ts
export type InferenceOperationType =
  | 'abstract'
  | 'select'
  | 'match'
  | 'specify'
  | 'generalize'
  | 'obtain'
  | 'present'
  | 'verify'
  | 'decompose'
  | 'compare';
```

**`src/core/knowledge-role.ts`** — new file, full content:
```ts
export interface KnowledgeRole {
  name: string;
  type: 'dynamic' | 'static';
  domainMapping?: string;
}
```

### Files to modify

**`src/core/step-definition.ts`:**
1. Add import: `import { InferenceOperationType } from './inference-operation-type';`
2. Add optional field to the `StepDefinition` interface: `operationType?: InferenceOperationType;`
   The existing fields (`name`, `deterministic`, `knowledgeRefs?`, `knowledgeSearches?`, `inferenceId?`) are unchanged.

**`src/core/task.ts`:**
Add optional field to the `Task` interface: `roleMappings?: Record<string, string>;`
The existing fields (`name`, `psm`, `inputSchema?`, `outputSchema?`) are unchanged.

**`src/core/index.ts`:**
Add two export lines (follow the existing export style in the file):
```ts
export * from './inference-operation-type';
export * from './knowledge-role';
```

### Verify
```bash
cd /home/robpr/projects/commonkads/engine && npm run typecheck
```
Expected: no errors.

---

## T2 — `BasePsm`: constructor takes `roleMappings`; add abstract `operationTypeFor`; `getNextStep` populates `operationType`

**Repo:** engine

### File to modify: `src/knowledge/psm/base-psm.ts`

Read the file first to understand its current structure before making changes.

**Change 1 — Import:**
Add import at top of the file:
```ts
import { InferenceOperationType } from '../../core/inference-operation-type';
```

**Change 2 — Constructor:**
The constructor currently takes no arguments (or takes a configuration object). Change it to:
```ts
constructor(protected readonly roleMappings: Record<string, string>) {}
```
The field must be `protected readonly` so subclasses can reference `this.roleMappings` directly.

**Change 3 — Abstract method:**
Add this abstract method declaration to the class body (do not implement it here — each concrete PSM subclass implements it):
```ts
protected abstract operationTypeFor(stepName: string): InferenceOperationType;
```

**Change 4 — `getNextStep` returns `operationType`:**
Find the place in `getNextStep` (or its helper) where the `StepDefinition` object is assembled and returned. Add `operationType: this.operationTypeFor(currentStepName)` to that object, where `currentStepName` is whatever variable holds the name of the current step at that point.

The existing `knowledgeRefs` abstract method signature does not change. Its semantics change (subclasses will return role names instead of paths) but that is enforced in T3.

### Verify
```bash
cd /home/robpr/projects/commonkads/engine && npm run typecheck
```
Expected: TypeScript errors for each concrete PSM subclass that now must implement `operationTypeFor`. That is correct — they are fixed in T3.

---

## T3 — Built-in PSMs: `knowledgeRefs` returns role names; `operationTypeFor` implemented; tests updated

**Repo:** engine

### Files to modify

**`src/knowledge/psm/assessment-with-abstraction-psm.ts`**
**`src/knowledge/psm/causal-covering-psm.ts`** + **`src/knowledge/psm/causal-covering-psm.test.ts`**
**`src/knowledge/psm/data-driven-monitoring-psm.ts`** + **`src/knowledge/psm/data-driven-monitoring-psm.test.ts`**

Read each source file before modifying it.

---

### `AssessmentWithAbstractionPsm`

**Constructor:** Remove the `AssessmentWithAbstractionPsmPaths` interface and any private `paths` field. Change the constructor to:
```ts
constructor(roleMappings: Record<string, string>) {
  super(roleMappings);
}
```

**`knowledgeRefs(stepName, state)` — return role names, not paths:**

| `stepName` | Return value |
|------------|-------------|
| `'obtain'` | `undefined` |
| `'specify'` | `['norms']` |
| `'abstract'` | `['abstraction']` |
| `'evaluate'` | `['ontology', 'evaluation']` |
| `'conclude'` | `undefined` |

**`operationTypeFor(stepName)` — new method:**

| `stepName` | Return value |
|------------|-------------|
| `'obtain'` | `'obtain'` |
| `'specify'` | `'specify'` |
| `'abstract'` | `'abstract'` |
| `'evaluate'` | `'match'` |
| `'conclude'` | `'select'` |

Throw an error (or return a sensible default) for any unrecognized step name — check how the existing PSMs handle unknown step names and follow that pattern.

---

### `CausalCoveringPsm`

**Constructor:** Remove `CausalCoveringPsmPaths` interface. Change constructor to:
```ts
constructor(roleMappings: Record<string, string>) {
  super(roleMappings);
}
```

**`knowledgeRefs(stepName, state)`:**

| `stepName` | Return value |
|------------|-------------|
| `'observe'` | `undefined` |
| `'hypothesise'` | `['norms']` |
| `'verify'` | `['ontology', 'abstraction', 'fault-model']` |
| `'conclude'` | `undefined` |

**`operationTypeFor(stepName)`:**

| `stepName` | Return value |
|------------|-------------|
| `'observe'` | `'obtain'` |
| `'hypothesise'` | `'specify'` |
| `'verify'` | `'verify'` |
| `'conclude'` | `'select'` |

**`causal-covering-psm.test.ts`:** Read the test file first.

Change every PSM instantiation from the old `paths`-object style to `roleMappings` style:
```ts
// Before (old style):
const paths = { ontologyPath: 'ontology.txt', normsPath: 'norms.txt', abstractionPath: 'abstraction.md', faultModelPath: 'fault-model.md' };
const psm = new CausalCoveringPsm(paths);

// After (new style):
const roleMappings = { ontology: 'ontology.txt', norms: 'norms.txt', abstraction: 'abstraction.md', 'fault-model': 'fault-model.md' };
const psm = new CausalCoveringPsm(roleMappings);
```

If any test asserts on `step.knowledgeRefs` and expects the old path strings (`'ontology.txt'` etc.), update those assertions to expect role name strings (`'ontology'` etc.).

---

### `DataDrivenMonitoringPsm`

**Constructor:** Remove `DataDrivenMonitoringPsmPaths` interface. Change constructor to:
```ts
constructor(roleMappings: Record<string, string>) {
  super(roleMappings);
}
```

**`knowledgeRefs(stepName, state)`:**

| `stepName` | Return value |
|------------|-------------|
| `'observe'` | `undefined` |
| `'compare'` | `['norms']` |
| `'evaluate'` | `['ontology', 'abstraction', 'tolerance']` |
| `'conclude'` | `undefined` |

**`operationTypeFor(stepName)`:**

| `stepName` | Return value |
|------------|-------------|
| `'observe'` | `'obtain'` |
| `'compare'` | `'compare'` |
| `'evaluate'` | `'match'` |
| `'conclude'` | `'select'` |

**`data-driven-monitoring-psm.test.ts`:** Same update pattern as CausalCovering:
```ts
// Before:
const paths = { ontologyPath: '...', normsPath: '...', abstractionPath: '...', tolerancePath: '...' };
const psm = new DataDrivenMonitoringPsm(paths);

// After:
const roleMappings = { ontology: '...', norms: '...', abstraction: '...', tolerance: '...' };
const psm = new DataDrivenMonitoringPsm(roleMappings);
```

Update any assertions on `step.knowledgeRefs` to expect role names.

### Verify
```bash
cd /home/robpr/projects/commonkads/engine && npm run typecheck && npm test -- --testPathPattern="causal-covering|data-driven"
```
Expected: type checks pass, both test files pass.

---

## T4 — Vital-signs fixture: `VitalSignsAssessmentPsm`, `wiring.ts`, and test

**Repo:** engine

### Files to modify
- `src/knowledge/psm/__fixtures__/vital-signs/vital-signs-assessment-psm.ts`
- `src/knowledge/psm/__fixtures__/vital-signs/wiring.ts`
- `src/knowledge/psm/__fixtures__/vital-signs/vital-signs-assessment-psm.test.ts`

Read all three files before making changes.

---

### `vital-signs-assessment-psm.ts`

1. Remove the `VitalSignsAssessmentPsmPaths` interface (it is no longer used).
2. Change the constructor:
   ```ts
   constructor(roleMappings: Record<string, string>) {
     super(roleMappings);
   }
   ```
3. If the class body or the overridden `updateSpecify` or other step hooks reference `this.paths.ontologyPath` or similar path properties, change them to use `this.roleMappings['ontology']` etc. using the role name as the key.
4. If `AssessmentWithAbstractionPsm`'s `operationTypeFor` is not abstract but is defined in the base class already (after T3), the subclass does not need to override it. If the base still requires it because it is abstract, implement it by delegating to the parent or returning the same values as `AssessmentWithAbstractionPsm`.

---

### `wiring.ts`

The function `createVitalSignsAssessment(knowledgeRoot: string)` currently returns `{ psm, fileStore }`. Change it to return `{ task, fileStore }`.

New interface (replace the old one):
```ts
export interface VitalSignsAssessmentSetup {
  task: Task;
  fileStore: LocalFileStore;
}
```

New function body:
```ts
export function createVitalSignsAssessment(knowledgeRoot: string): VitalSignsAssessmentSetup {
  const roleMappings = {
    ontology: 'domain/schema.yml',
    norms: 'inference/norms.yml',
    abstraction: 'inference/abstraction.md',
    evaluation: 'inference/evaluation.md',
    selection: 'inference/selection.md',
  };
  const psm = new VitalSignsAssessmentPsm(roleMappings);
  const task: Task = { name: 'vital-signs-assessment', psm, roleMappings };
  const fileStore = new LocalFileStore(knowledgeRoot);
  return { task, fileStore };
}
```

Add the `Task` import from `../../../../core/task` (adjust the relative path to match the actual directory depth — count up from the fixture location to `src/core/task`). Keep existing imports for `LocalFileStore` and `VitalSignsAssessmentPsm`.

---

### `vital-signs-assessment-psm.test.ts`

Change every destructuring that uses `psm` to use `task` instead:
```ts
// Before:
const { psm, fileStore } = createVitalSignsAssessment(knowledgeRoot);
// ...
await engine.execute({ name: 'assessment', psm }, input, context);

// After:
const { task, fileStore } = createVitalSignsAssessment(knowledgeRoot);
// ...
await engine.execute(task, input, context);
```

Also update the `context` construction to use `fileStore` under whatever variable name the test uses — the variable name changes from `psm` to `task` only; `fileStore` stays the same.

If the test accesses `psm` directly (e.g., to call `psm.getNextStep` or inspect state), use `task.psm` instead.

### Verify
```bash
cd /home/robpr/projects/commonkads/engine && npm run typecheck
```

---

## T5 — Create `knowledge-model.ts` and test; delete `domain-manifest.ts`

**Repo:** engine

### Files to create
- `src/catalog/knowledge-model.ts`
- `src/catalog/knowledge-model.test.ts`

### Files to delete
```bash
cd /home/robpr/projects/commonkads/engine
rm src/catalog/domain-manifest.ts
rm src/catalog/domain-manifest.test.ts
```

---

### `src/catalog/knowledge-model.ts`

Read `src/catalog/domain-manifest.ts` before deleting it — copy the import style, YAML parsing boilerplate, error handling pattern, and `KnowledgeCatalog`/`CatalogEntry` definitions from it. The key changes are renaming and replacing the manifest shape.

**Exports:**

```ts
export interface KnowledgeModel {
  name: string;
  imports?: Record<string, string>;
  layers?: {
    domain?: string | string[];
    inference?: string | string[];
    task?: string | string[];
  };
}

export class KnowledgeModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KnowledgeModelError';
  }
}
```

Move `KnowledgeCatalog` and `CatalogEntry` from `domain-manifest.ts` to this file unchanged.

**`loadKnowledgeModel(modelRoot: string): KnowledgeModel`** (sync, filesystem):
1. Read `path.join(modelRoot, 'knowledge-model.yml')` using `fs.readFileSync`
2. Parse YAML (use the same YAML library as `domain-manifest.ts`)
3. Validate: `name` must be a non-empty string; throw `KnowledgeModelError` if not
4. Return the parsed object typed as `KnowledgeModel`
5. Wrap `readFileSync` in try/catch; throw `KnowledgeModelError('Failed to load knowledge-model.yml: <original message>')`

**`loadKnowledgeModelFromStore(backend: IStorageBackend, modelPath: string): Promise<KnowledgeModel>`** (async):
Same logic, using the backend's async read method instead of `readFileSync`. Follow the pattern from `loadDomainManifestFromStore` in `domain-manifest.ts`.

**`discoverTaskPaths(manifest: KnowledgeModel, modelRoot: string): string[]`** (sync, filesystem):
```
if manifest.layers?.task is a string:
  return [path.join(modelRoot, manifest.layers.task)]
if manifest.layers?.task is an array:
  return manifest.layers.task.map(p => path.join(modelRoot, p))
// convention discovery:
const taskDir = path.join(modelRoot, 'task')
if (!fs.existsSync(taskDir)): return []
return fs.readdirSync(taskDir)
  .filter(f => f.endsWith('.yml'))
  .map(f => path.join(taskDir, f))
```

---

### `src/catalog/knowledge-model.test.ts`

Use `fs.mkdtempSync(path.join(os.tmpdir(), 'km-test-'))` to create real temporary directories. Write actual YAML files into them. Do not mock the filesystem.

**Test cases for `loadKnowledgeModel`:**

| Scenario | Input | Expected |
|----------|-------|----------|
| Happy path — name only | `knowledge-model.yml` with `name: test-model` | Returns `{ name: 'test-model' }` |
| Happy path — with imports and layers | Full YAML with `imports`, `layers.task` | Parses and returns correctly typed object |
| File not found | No `knowledge-model.yml` in directory | Throws `KnowledgeModelError` |
| `name` missing | YAML with no `name` field | Throws `KnowledgeModelError` |
| `name` is not a string | `name: 42` | Throws `KnowledgeModelError` |

**Test cases for `discoverTaskPaths`:**

| Scenario | Input | Expected |
|----------|-------|----------|
| Explicit string in `layers.task` | `manifest.layers.task = 'custom/my.yml'` | `[path.join(modelRoot, 'custom/my.yml')]` |
| Explicit array in `layers.task` | `manifest.layers.task = ['a.yml', 'b.yml']` | Both paths joined with modelRoot |
| Convention — `task/` has two YMLs | No `layers.task`; `task/a.yml` and `task/b.yml` on disk | Returns both paths (sort before asserting) |
| Convention — no `task/` directory | No `layers.task`; no `task/` directory | Returns `[]` |

### Verify
```bash
cd /home/robpr/projects/commonkads/engine && npm run typecheck
```
Expected: TypeScript errors in files that import from `domain-manifest`. Those are fixed in T8 and T10.

---

## T6 — `task-definition.ts`: `TaskDefinition` interface and loader

**Repo:** engine

### File to create: `src/catalog/task-definition.ts`

```ts
import fs from 'fs';

import yaml from 'js-yaml';   // or whichever YAML library the codebase uses — check knowledge-model.ts

export interface TaskDefinition {
  name: string;
  goal: string;
  roles: { input: string[]; output: string[] };
  template: string;
  roleMappings: Record<string, string>;
  input?: object;
  output?: object;
}

export class TaskDefinitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TaskDefinitionError';
  }
}

export function loadTaskDefinition(taskPath: string): TaskDefinition {
  // Read and parse
  // Map YAML's kebab-case 'role-mappings' → camelCase 'roleMappings'
  // Validate required fields; throw TaskDefinitionError for any missing or wrong-type field
  // Return TaskDefinition
}
```

**`loadTaskDefinition` implementation notes:**

The YAML file uses `role-mappings` (kebab-case). The TypeScript interface uses `roleMappings` (camelCase). After parsing the raw YAML, extract `raw['role-mappings']` and assign it to `roleMappings` in the returned object.

Required fields and validation:
- `name`: non-empty string
- `goal`: non-empty string
- `roles`: object with `input` (array) and `output` (array)
- `template`: non-empty string
- `role-mappings`: object (after parsing; becomes `roleMappings`)

For each missing or wrong-type required field, throw `TaskDefinitionError('TaskDefinition at <taskPath> is missing required field: <fieldName>')`.

**Example YAML that must parse correctly:**
```yaml
name: vital-signs-assessment
goal: "Assess whether vital sign readings are within clinically acceptable ranges."
roles:
  input: [case-data]
  output: [assessment-result]
template: assessment-with-abstraction
role-mappings:
  ontology: domain/schema.yml
  norms: inference/norms.yml
  abstraction: inference/abstraction.md
  evaluation: inference/evaluation.md
  selection: inference/selection.md
```

Expected `TaskDefinition` after parsing:
```ts
{
  name: 'vital-signs-assessment',
  goal: 'Assess whether vital sign readings are within clinically acceptable ranges.',
  roles: { input: ['case-data'], output: ['assessment-result'] },
  template: 'assessment-with-abstraction',
  roleMappings: {
    ontology: 'domain/schema.yml',
    norms: 'inference/norms.yml',
    abstraction: 'inference/abstraction.md',
    evaluation: 'inference/evaluation.md',
    selection: 'inference/selection.md',
  },
}
```

**No test file** is required for this task. The function is exercised end-to-end through T8's `local-catalog.test.ts`.

### Verify
```bash
cd /home/robpr/projects/commonkads/engine && npm run typecheck
```

---

## T7 — `psm-factory.ts`: `loadTaskFromTaskDefinition`, built-in template registry, imports resolver

**Repo:** engine

### File to modify: `src/knowledge/psm-factory.ts`

Read the file before modifying it.

---

### Remove

Remove `loadTaskFromManifest` and any import of `DomainManifest` from `domain-manifest`. (The function is replaced by `loadTaskFromTaskDefinition`.)

If `PsmType` is defined in this file, rename it to `BuiltInTemplateName`:
```ts
export type BuiltInTemplateName =
  | 'assessment-with-abstraction'
  | 'causal-covering'
  | 'data-driven-monitoring';
```

If `PsmType` is defined in `domain-manifest.ts` (which is being deleted), define `BuiltInTemplateName` here.

---

### Add: built-in template registry (private, not exported)

```ts
const BUILT_IN_TEMPLATES: Record<string, (roleMappings: Record<string, string>) => PsmTemplate> = {
  'assessment-with-abstraction': (rm) => new AssessmentWithAbstractionPsm(rm),
  'causal-covering': (rm) => new CausalCoveringPsm(rm),
  'data-driven-monitoring': (rm) => new DataDrivenMonitoringPsm(rm),
};
```

---

### Add: imports resolver helpers (private functions)

**`resolveRef`** — resolves a single value that may contain `alias::rest`:
```ts
function resolveRef(
  value: string,
  imports: Record<string, string> | undefined,
  modelRoot: string | undefined,
): string {
  if (!value.includes('::')) return value;
  const sepIdx = value.indexOf('::');
  const alias = value.slice(0, sepIdx);
  const rest = value.slice(sepIdx + 2);
  if (!imports || !(alias in imports)) {
    throw new TaskDefinitionError(`Unknown import alias: ${alias}`);
  }
  const importedRoot = imports[alias];
  if (!modelRoot) return path.join(importedRoot, rest);
  return path.join(path.resolve(modelRoot, importedRoot), rest);
}
```

**`resolveRoleMappings`** — applies `resolveRef` to every value:
```ts
function resolveRoleMappings(
  roleMappings: Record<string, string>,
  imports: Record<string, string> | undefined,
  modelRoot: string | undefined,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(roleMappings).map(([role, ref]) => [role, resolveRef(ref, imports, modelRoot)])
  );
}
```

**`resolveTemplate`** — resolves a template name that may contain `alias::name`:
```ts
function resolveTemplate(
  templateName: string,
  imports: Record<string, string> | undefined,
  modelRoot: string | undefined,
): string {
  if (!templateName.includes('::')) return templateName;
  const [alias, name] = templateName.split('::', 2);
  if (!imports || !(alias in imports)) {
    throw new TaskDefinitionError(`Unknown import alias in template: ${alias}`);
  }
  const importedRoot = imports[alias];
  const absImportedRoot = modelRoot
    ? path.resolve(modelRoot, importedRoot)
    : importedRoot;
  // convention fallback: <importedRoot>/templates/<name>.yml
  return path.join(absImportedRoot, 'templates', `${name}.yml`);
}
```

**`detectCircularImport`** — checks that no alias resolves to the current model root:
```ts
function detectCircularImport(
  imports: Record<string, string>,
  modelRoot: string,
): void {
  const resolvedModelRoot = path.resolve(modelRoot);
  for (const [alias, importedPath] of Object.entries(imports)) {
    if (path.resolve(modelRoot, importedPath) === resolvedModelRoot) {
      throw new KnowledgeModelError(`Circular import: alias '${alias}' resolves to current model root`);
    }
  }
}
```

Import `KnowledgeModelError` from `../catalog/knowledge-model` and `path` from Node's `path` module.

---

### Add: `loadTaskFromTaskDefinition`

```ts
export function loadTaskFromTaskDefinition(
  def: TaskDefinition,
  modelRoot?: string,
  imports?: Record<string, string>,
): Task {
  if (modelRoot && imports) detectCircularImport(imports, modelRoot);
  const resolvedRoleMappings = resolveRoleMappings(def.roleMappings, imports, modelRoot);
  const resolvedTemplate = resolveTemplate(def.template, imports, modelRoot);
  const builder = BUILT_IN_TEMPLATES[resolvedTemplate];
  if (!builder) throw new TaskDefinitionError(`Unknown template: ${resolvedTemplate}`);
  return {
    name: def.name,
    psm: builder(resolvedRoleMappings),
    roleMappings: resolvedRoleMappings,
    inputSchema: def.input,
    outputSchema: def.output,
  };
}
```

Add imports for `TaskDefinition`, `TaskDefinitionError` from `../catalog/task-definition` and `Task` from `../core/task`.

### Verify
```bash
cd /home/robpr/projects/commonkads/engine && npm run typecheck
```

---

## T8 — `LocalCatalog`: layer discovery, task-name-based `taskIds`; update test

**Repo:** engine

### Files to modify
- `src/catalog/local-catalog.ts`
- `src/catalog/local-catalog.test.ts`

Read both files before modifying them.

---

### `src/catalog/local-catalog.ts`

**Overview of changes:**

The catalog previously loaded `domain.yml` per entry and built tasks from `DomainManifest`. It now:
1. Loads `knowledge-model.yml` per entry
2. Discovers `task/*.yml` files (or uses explicit `layers.task`)
3. Loads each `TaskDefinition`
4. Builds an in-memory map of `taskName → { def, modelPath, imports }`
5. Exposes task names as `taskIds`; builds `Task` objects on demand via `loadTaskFromTaskDefinition`

**Update `load(backend: IStorageBackend)`:**

For each `CatalogEntry`:
1. Load `knowledge-model.yml` using `loadKnowledgeModelFromStore(backend, entry.path)` → `manifest: KnowledgeModel`
2. Discover task files:
   - If `manifest.layers?.task` is set: use those paths (resolved against `entry.path`)
   - Otherwise (convention): use the backend to list files in `<entry.path>/task/` and filter for `*.yml` endings
     (use whatever `IStorageBackend` method lists directory contents — read the interface definition to find the right method)
3. For each task file path, load the file content via the backend and call `loadTaskDefinition(content)`:
   - `loadTaskDefinition` currently reads from the filesystem path directly — if the backend read returns a string, you may need to either: (a) write the content to a temp file and pass the path, or (b) add an overload `loadTaskDefinitionFromString(content: string): TaskDefinition` in `task-definition.ts`. Use whichever approach fits the existing backend usage pattern for YAML files in `local-catalog.ts`.
4. Store each result: `this.taskMap.set(def.name, { def, modelPath: entry.path, imports: manifest.imports })`

**Update `taskIds` getter:**
```ts
get taskIds(): string[] {
  return Array.from(this.taskMap.keys());
}
```

**Update `getTask(taskName: string): Task`:**
```ts
getTask(taskName: string): Task {
  const entry = this.taskMap.get(taskName);
  if (!entry) throw new KnowledgeCatalogError(`Task not found: ${taskName}`);
  return loadTaskFromTaskDefinition(entry.def, entry.modelPath, entry.imports);
}
```

**Remove** all imports of `DomainManifest`, `loadDomainManifestFromStore`, `loadTaskFromManifest` and replace with:
```ts
import { loadKnowledgeModelFromStore, KnowledgeCatalogError } from './knowledge-model';
import { loadTaskDefinition } from './task-definition';
import { loadTaskFromTaskDefinition } from '../knowledge/psm-factory';
```

(Keep `KnowledgeModel` imported if needed as a type.)

---

### `src/catalog/local-catalog.test.ts`

**Fix 1 — Import source:**
```ts
// Before:
import { KnowledgeCatalogError } from './domain-manifest';
// After:
import { KnowledgeCatalogError } from './knowledge-model';
```

**Fix 2 — Fake backend YAML content:**

Replace the `validDomain` YAML string (old flat format) with two new strings:

```ts
const validKnowledgeModel = `
name: vital-signs
`.trim();

const validTaskDefinition = `
name: vital-signs-assessment
goal: "Test assessment."
roles:
  input: [case-data]
  output: [assessment-result]
template: assessment-with-abstraction
role-mappings:
  ontology: domain/schema.yml
  norms: inference/norms.yml
  abstraction: inference/abstraction.md
  evaluation: inference/evaluation.md
  selection: inference/selection.md
`.trim();
```

Update the fake `IStorageBackend` stub to respond to:
- Reading `<modelPath>/knowledge-model.yml` → returns `validKnowledgeModel`
- Listing `<modelPath>/task/` directory → returns `['<modelPath>/task/vital-signs-assessment.yml']`
- Reading `<modelPath>/task/vital-signs-assessment.yml` → returns `validTaskDefinition`

(Check `IStorageBackend`'s method signatures — do not guess method names. Read the interface definition in the codebase.)

**Fix 3 — Assertions:**
- `expect(catalog.taskIds).toEqual(['vital-signs-assessment'])` (was `['vital-signs']`)
- `expect(task.name).toBe('vital-signs-assessment')` (was `'assessment'`)
- Add: `expect(task.roleMappings).toEqual({ ontology: 'domain/schema.yml', norms: 'inference/norms.yml', abstraction: 'inference/abstraction.md', evaluation: 'inference/evaluation.md', selection: 'inference/selection.md' })`

### Verify
```bash
cd /home/robpr/projects/commonkads/engine && npm run typecheck && npm test -- --testPathPattern="local-catalog"
```
Expected: type checks pass, all local-catalog tests pass.

---

## T9 — `engine.ts`: `executeStep` takes `Task`; `fetchKnowledge` resolves roles; add role-resolution test

**Repo:** engine

### Files to modify
- `src/core/engine.ts`
- `src/core/engine.test.ts`

Read both files before modifying them.

---

### `src/core/engine.ts`

**Change 1 — `executeStep` signature:**

The private `executeStep` method currently takes something like `(psm: PsmTemplate, state: S, step: StepDefinition, context: ExecutionContext)`. Change the first parameter to the full `Task`:
```ts
private async executeStep(task: Task, state: S, step: StepDefinition, context: ExecutionContext): Promise<void>
```

Inside the method body, change every reference to `psm` to `task.psm` (e.g., `psm.updateState(...)` → `task.psm.updateState(...)`).

Also update the call site in `execute(task, input, context)` where `executeStep` is invoked — it previously may have passed `task.psm`; now pass `task`.

**Change 2 — `fetchKnowledge` role resolution:**

The private `fetchKnowledge` method currently resolves `step.knowledgeRefs` directly as file paths. Add `task: Task` to its parameter list and add the resolution step:

```ts
// Before (conceptual):
const paths = step.knowledgeRefs ?? [];
// fetch each path ...

// After:
const refs = step.knowledgeRefs ?? [];
const resolvedPaths = refs.map(role => task.roleMappings?.[role] ?? role);
// fetch each resolvedPath ...
```

Update the call site(s) of `fetchKnowledge` to pass `task`.

**Change 3 — Audit log uses role names:**

Where `KnowledgeRef` objects are built for the audit log, use the original role name (the value from `refs` before resolution) as the `id`, not the resolved file path:
```ts
// knowledgeRefs for audit log:
refs.map((role, i) => ({ id: role, version: fetchResults[i].version }))
```

If `fetchKnowledge` currently derives audit refs from the resolved paths array, update it to derive them from `refs`.

---

### `src/core/engine.test.ts`

**Existing tests:** The `FakePsm` test double uses literal path strings like `['a.txt']` as `knowledgeRefs`. Since `task.roleMappings?.[ref] ?? ref` falls back to literal paths for unknown role names, existing tests continue to pass. No changes are required to the existing tests.

However, verify that every `Task` literal in the existing tests now satisfies the updated `Task` interface. If any test constructs `{ name: ..., psm: ... }` without `roleMappings`, confirm the TypeScript compiles — `roleMappings` is optional (`roleMappings?: Record<string, string>`) so this is fine.

**Add one new test: role resolution via `task.roleMappings`**

Follow the existing test file's patterns exactly (describe block name, `it(...)` style, how `context` and catalog are constructed). Add a test like:

```
describe('<existing test suite for engine>'):
  it('resolves role names to file paths before fetching knowledge'):
    // Arrange: a FakePsm whose knowledgeRefs returns ['norms']
    // Task has roleMappings: { norms: 'actual/norms.txt' }
    // Execute the task
    // Assert: the catalog (or file store) was called with 'actual/norms.txt', not 'norms'
```

The exact assertion style depends on how the existing tests spy on catalog calls — read the file and match the pattern.

### Verify
```bash
cd /home/robpr/projects/commonkads/engine && npm run typecheck && npm test -- --testPathPattern="engine.test"
```
Expected: type checks pass, all engine tests pass including the new role-resolution test.

---

## T10 — `catalog/index.ts` exports; version bump; changeset

**Repo:** engine

### File to modify: `src/catalog/index.ts`

Read the file first.

1. Remove any `export * from './domain-manifest'` line
2. Add: `export * from './knowledge-model'`
3. Add: `export * from './task-definition'`
4. Keep all other exports unchanged

If `BuiltInTemplateName` (renamed from `PsmType`) is not already exported from `src/catalog/index.ts`, add it. Check `psm-factory.ts` to see whether `BuiltInTemplateName` is exported from there and re-export it via catalog if the existing pattern re-exports factory types through the catalog index.

### File to modify: `package.json`

Bump `"version"` from `"0.4.0"` to `"0.5.0"`.

### File to create: `.changeset/<slug>.md`

Create `.changeset/align-knowledge-model-layers.md`:

```md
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
```

### Verify
```bash
cd /home/robpr/projects/commonkads/engine && npm run typecheck && npm test
```
This is the first full test run. Expect all tests to pass except the vital-signs fixture test, which depends on knowledge-examples files that are not migrated until T11.

---

## T11 — Migrate knowledge-examples to new structure

**Repo:** knowledge-examples  
**Root:** `/home/robpr/projects/commonkads/knowledge-examples`

For each of the three examples, the approach is:
1. Create new directories (`domain/`, `inference/`, `task/`)
2. Copy existing file content into the new paths
3. Create new manifest and task definition YAMLs
4. Delete old directories and files

Do not alter the content of knowledge files — only their paths change.

---

### `knowledge/vital-signs/`

**New `knowledge-model.yml`** (replaces `domain.yml`):
```yaml
name: vital-signs
```

**Move files:**
- `ontology/health-domain.yml` → `domain/schema.yml` (same content)
- `health/vital-signs-assessment/norms.yml` → `inference/norms.yml` (same content)
- `health/vital-signs-assessment/abstraction.md` → `inference/abstraction.md` (same content)
- `health/vital-signs-assessment/evaluation.md` → `inference/evaluation.md` (same content)
- `health/vital-signs-assessment/selection.md` → `inference/selection.md` (same content)

**New `task/vital-signs-assessment.yml`:**
```yaml
name: vital-signs-assessment
goal: "Assess whether vital sign readings are within clinically acceptable ranges."
roles:
  input: [case-data]
  output: [assessment-result]
template: assessment-with-abstraction
role-mappings:
  ontology: domain/schema.yml
  norms: inference/norms.yml
  abstraction: inference/abstraction.md
  evaluation: inference/evaluation.md
  selection: inference/selection.md
```

**Delete:**
- `domain.yml`
- `ontology/` directory (and all contents)
- `health/` directory (and all contents)

---

### `knowledge/car-diagnosis/`

**New `knowledge-model.yml`:**
```yaml
name: car-diagnosis
```

**Move files:**
- `ontology/car-domain.yml` → `domain/schema.yml` (same content)
- `hypotheses.yml` → `inference/hypotheses.yml` (same content)
- `abstraction.md` → `inference/abstraction.md` (same content)
- `fault-model.md` → `inference/fault-model.md` (same content)

**New `task/car-fault-diagnosis.yml`:**
```yaml
name: car-fault-diagnosis
goal: "Identify the most likely root cause of reported car faults."
roles:
  input: [case-data]
  output: [diagnosis]
template: causal-covering
role-mappings:
  norms: inference/hypotheses.yml
  ontology: domain/schema.yml
  abstraction: inference/abstraction.md
  fault-model: inference/fault-model.md
```

Note: the `CausalCoveringPsm` calls the hypothesis file via the role name `'norms'`. Map `norms → inference/hypotheses.yml`.

**Delete:**
- `domain.yml`
- `ontology/` directory
- `hypotheses.yml` (top-level, now in `inference/`)
- `abstraction.md` (top-level, now in `inference/`)
- `fault-model.md` (top-level, now in `inference/`)

---

### `knowledge/server-monitoring/`

**New `knowledge-model.yml`:**
```yaml
name: server-monitoring
```

**Move files:**
- `ontology/server-domain.yml` → `domain/schema.yml` (same content)
- `norms.yml` → `inference/norms.yml` (same content)
- `abstraction.md` → `inference/abstraction.md` (same content)
- `tolerance.md` → `inference/tolerance.md` (same content)

**New `task/server-health-monitoring.yml`:**
```yaml
name: server-health-monitoring
goal: "Determine the health status of server metrics against defined thresholds."
roles:
  input: [case-data]
  output: [monitoring-result]
template: data-driven-monitoring
role-mappings:
  norms: inference/norms.yml
  ontology: domain/schema.yml
  abstraction: inference/abstraction.md
  tolerance: inference/tolerance.md
```

**Delete:**
- `domain.yml`
- `ontology/` directory
- `norms.yml` (top-level)
- `abstraction.md` (top-level)
- `tolerance.md` (top-level)

---

### Version bump and changeset for knowledge-examples

Bump `package.json` `"version"` from `"1.0.0"` to `"2.0.0"` (breaking: file paths reorganized).

Create `.changeset/align-knowledge-model-layers.md`:
```md
---
"@commonkads/knowledge-examples": major
---

Restructure all example knowledge bases to the CML three-layer layout.

Each example now uses `knowledge-model.yml` (was `domain.yml`), with knowledge files organized into `domain/`, `inference/`, and `task/` subdirectories. The old flat `domain.yml` and `ontology/` paths no longer exist.
```

### Verify
```bash
ls /home/robpr/projects/commonkads/knowledge-examples/knowledge/vital-signs/
# Expected: knowledge-model.yml  domain/  inference/  task/

ls /home/robpr/projects/commonkads/knowledge-examples/knowledge/vital-signs/domain/
# Expected: schema.yml

ls /home/robpr/projects/commonkads/knowledge-examples/knowledge/vital-signs/inference/
# Expected: norms.yml  abstraction.md  evaluation.md  selection.md

ls /home/robpr/projects/commonkads/knowledge-examples/knowledge/vital-signs/task/
# Expected: vital-signs-assessment.yml
```

---

## T12 — Update `docs/architecture.md` and `docs/concepts.md`

**Repo:** docs  
**Root:** `/home/robpr/projects/commonkads/docs`

Read both files before editing them.

---

### `docs/architecture.md`

Find sections that reference `domain.yml`, `DomainManifest`, or the old manifest structure. Update:

1. Replace `domain.yml` → `knowledge-model.yml` throughout
2. Replace `DomainManifest` → `KnowledgeModel` throughout
3. If there is a manifest field table showing old fields (`task`, `psm`, `knowledge`), replace it with:

   | Field | Required | Description |
   |-------|----------|-------------|
   | `name` | Yes | Model identifier |
   | `imports` | No | Alias → model root path map for cross-model references |
   | `layers` | No | Explicit overrides for layer file discovery |

4. If there is a directory tree showing model structure, update it to:
   ```
   <model-root>/
   ├── knowledge-model.yml
   ├── domain/
   │   └── schema.yml
   ├── inference/
   │   └── *.yml / *.md
   └── task/
       └── *.yml
   ```

---

### `docs/concepts.md` — "Model structure" section

The section currently shows a directory tree with `model.yml` (or `domain.yml`). Update:

**Replace the manifest file reference:** Change `model.yml` or `domain.yml` to `knowledge-model.yml` in both prose and the directory tree.

**Update the directory tree** to show the new layout:
```
<model-root>/
├── knowledge-model.yml
├── domain/
│   └── schema.yml
└── inference/
    └── *.yml / *.md
```

(Task definitions are listed in the `task/` subdirectory; show that too if the existing tree shows `task/`.)

**Update the `ontology/` → `domain/` rename** in the prose: the section that describes `ontology/` should be updated to describe `domain/` instead. Keep the paragraph about supported formats (Markdown, YAML, Turtle, SBVR) intact; just rename the directory reference.

**Keep intact:**
- "Incremental formalization" section
- "Auditability" section
- "Provider independence" section
- "Why CommonKADS?" section
- "Problem-Solving Methods (PSMs)" section

### Verify

No compilation step. Visual review is sufficient.

---

## T13 — Final verification

Run all checks in sequence. All must pass.

```bash
# Engine — full type check and test suite
cd /home/robpr/projects/commonkads/engine && npm run typecheck && npm run lint && npm test

# Engine — build
cd /home/robpr/projects/commonkads/engine && npm run build

# Vital-signs integration test (exercises engine + knowledge-examples together)
cd /home/robpr/projects/commonkads/engine && npm test -- --testPathPattern="vital-signs-assessment"
```

**Common failure causes to check if tests fail:**

| Symptom | Likely cause |
|---------|-------------|
| `vital-signs-assessment-psm.test.ts` fails with file not found | `wiring.ts` paths (`domain/schema.yml` etc.) do not match the new knowledge-examples layout from T11 |
| `local-catalog.test.ts` asserts `['vital-signs']` instead of `['vital-signs-assessment']` | Old assertion not updated in T8 |
| `engine.test.ts` fails on `FakePsm` | `task.roleMappings` is `undefined` but `FakePsm` refs are not role names — the fallback `?? ref` should handle this; check that `task` objects in the tests have the correct shape |
| TypeScript error on `task.psm` in engine | `executeStep` signature not fully updated in T9 |
| `KnowledgeCatalogError` import error in `local-catalog.test.ts` | Import not updated from `domain-manifest` to `knowledge-model` in T8 |

If all checks pass, T13 is complete and the feature is implemented.

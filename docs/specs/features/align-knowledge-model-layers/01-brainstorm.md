# Brainstorm: Align Knowledge Model with CML Three-Layer Structure

GitHub issue: commonkads/engine#21

## Context

The CML spec (`docs/cml.md`) defines knowledge models in three distinct layers — Domain, Inference, and Task. The current engine maps to these implicitly: `domain.yml` is a flat manifest with a single PSM type, explicit file paths embedded in PSM constructor arguments, and no declared knowledge roles. This feature aligns the manifest, TypeScript types, and example knowledge bases with CML's explicit three-layer structure.

## Key angles

### 1. Backward compatibility with `domain.yml`

The current `domain.yml` format is used by all three examples and by the fixture in the engine repo. Options:

- **Hard break** — rename to `knowledge-model.yml` and migrate all callers. Clean slate, no dual-path code.
- **Soft migration** — `knowledge-model.yml` is the new name; a deprecated `domain.yml` loader still works with a warning.

**Leading direction from the issue**: hard break. The issue says "Rename `DomainManifest` to `KnowledgeModelManifest`" with no mention of backward compat. All callers are in-repo (engine fixture + knowledge-examples), so the migration is contained.

### 2. How PSMs declare roles

Currently PSMs are instantiated with explicit path objects: `new AssessmentWithAbstractionPsm({ ontologyPath: '...', normsPath: '...' })`. After the change, `knowledgeRefs(stepName)` returns role *names* (e.g. `'ontology'`, `'norms'`), and the manifest's `role-mappings` resolves those names to actual file paths.

This is the core coupling change. The PSM no longer owns the file paths — the manifest does. The PSM declares what *kind* of knowledge it needs; the manifest declares where that knowledge lives.

**Open question**: Does the PSM constructor lose its `Paths` argument entirely, or does it still take a configuration object with role names? The issue says "PSMs return role names from `knowledgeRefs`" and "Update PSM templates to declare their own role structures" — suggesting roles become an intrinsic property of the template, not a constructor parameter.

### 3. Separating `TaskDefinition` from `PsmTemplate`

CML distinguishes between a *Task* (the goal and I/O signature) and a *Task Method / PSM* (the how: decomposition and control flow). The issue proposes a `TaskDefinition` interface that links to a `PsmTemplate` via `realizes`. This maps cleanly to CML: `TASK-METHOD REALIZES: <task-name>`.

This is a type-level separation only — the execution loop in `engine.ts` does not change.

### 4. Convention-based layer discovery

The issue proposes: if no explicit `layers:` in the manifest, discover `domain/schema.yml`, `inference/*.yml`, `task/*.yml` by convention. A minimal model only declares `imports:`. This reduces boilerplate for simple models.

**Risk**: Convention-based discovery adds complexity to the manifest loader and may be surprising. The issue lists this as an explicit item, so it is in scope.

### 5. Cross-model `imports:` and template resolution

The most complex part of the proposal: an `imports:` section with `alias::path` syntax for cross-model references, plus a template registry for built-in templates. The issue says "Built-in templates need no import. Imported templates resolve through explicit exports first, then a `templates/<name>.yml` convention."

**Question**: Is the full `imports:` / cross-model resolver in scope for this iteration, or is the simpler step (role-mappings within a single model) the right first cut?

## Leading direction

The issue is already a detailed design document. The leading direction is to implement it in full as described, with one open question: whether to include the `imports:` / cross-model resolver in this iteration or treat it as a follow-on. Everything else (rename, role-based `knowledgeRefs`, `KnowledgeRole`, `InferenceOperationType`, `TaskDefinition`, convention-based discovery, example migration, docs update) is clearly scoped.

What scope do you want for `imports:` and cross-model references — in this iteration, or deferred?

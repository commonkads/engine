# Review: Align Knowledge Model with CML Three-Layer Structure

## Verdict

**Pass with two fixes applied.** Both correctness issues were fixed during review and all tests re-verified (109/109). No blocking findings remain.

---

## Requirements coverage

| REQ | Status | Notes |
|-----|--------|-------|
| REQ-1 Rename manifest, types, functions | ✓ | `DomainManifest` → `KnowledgeModel`, loaders renamed, `PsmType` → `BuiltInTemplateName`, version bumped to 0.5.0 |
| REQ-2 `KnowledgeModel` schema + convention discovery | ✓ | `knowledge-model.ts` with `discoverTaskPaths`; convention correctly falls back to `task/*.yml` glob |
| REQ-3 `TaskDefinition` interface and YAML | ✓ | `task-definition.ts`; kebab `role-mappings` → camelCase `roleMappings` mapping verified |
| REQ-4 `InferenceOperationType`, `operationType` on `StepDefinition` | ✓ | Each PSM implements `operationTypeFor`; `BasePsm.getNextStep` populates `operationType` |
| REQ-5 `KnowledgeRole` interface | ✓ | `src/core/knowledge-role.ts`; exported from `src/core/index.ts` |
| REQ-6 PSMs return role names; engine resolves | ✓ | **Fixed during review** — `resolveRef` now prefixes relative paths with `modelRoot` so `LocalCatalog`-backed tasks get catalog-root-relative paths (see Bug 1) |
| REQ-6b `Task.roleMappings`; `fetchKnowledge` resolves | ✓ | Fallback `task.roleMappings?.[role] ?? role` preserves backward compat; audit log records role name, not path |
| REQ-7 `psm-factory.ts`: `loadTaskFromTaskDefinition` | ✓ | Built-in template registry; `resolveRef`, `resolveRoleMappings`, `resolveTemplate`, `detectCircularImport` all present |
| REQ-8 `imports:` resolver | ✓ | `alias::rest` path resolution and `alias::template-name` convention fallback implemented; circular import detection present |
| REQ-9 Migrate knowledge-examples | ✓ | All three examples: `domain/schema.yml`, `inference/`, `task/*.yml` structure; old `ontology/` and flat files removed |
| REQ-10 Migrate engine vital-signs fixture | ✓ | **Fixed during review** — `package.json` changed from pinned `1.0.0` to `file:../knowledge-examples`; symlink dependency removed (see Bug 2) |
| REQ-11 Update docs | ✓ | `architecture.md` shows new directory tree; `concepts.md` updated with `knowledge-model.yml` and `domain/` rename |

---

## Bugs found and fixed

### Bug 1 — `resolveRef` did not prefix relative paths with `modelRoot` (correctness)

**File:** `src/knowledge/psm-factory.ts:33`

`resolveRef` returned relative paths unchanged regardless of whether `modelRoot` was provided:
```ts
// Before (wrong):
if (!value.includes('::')) return value;

// After (fixed):
if (!value.includes('::')) return modelRoot ? path.join(modelRoot, value) : value;
```

**Impact:** When `LocalCatalog.getTask` called `loadTaskFromTaskDefinition(def, 'vital-signs/', imports)`, the returned `task.roleMappings` contained model-relative paths (`'domain/schema.yml'`) rather than catalog-root-relative paths (`'vital-signs/domain/schema.yml'`). At runtime, `catalog.getModel('domain/schema.yml')` would fail with "no such file" for any model not at the catalog root.

The vital-signs fixture test did not catch this because it bypasses `loadTaskFromTaskDefinition` — it constructs the `Task` manually in `wiring.ts` and uses a `LocalFileStore` rooted at the model directory.

**Also updated:** `src/catalog/local-catalog.test.ts` — the `roleMappings` assertion updated from unprefixed to `'vital-signs/...'` paths.

---

### Bug 2 — `engine/package.json` still pinned to knowledge-examples `1.0.0` (build reproducibility)

**File:** `package.json`

`@commonkads/knowledge-examples` was pinned to `1.0.0` in `devDependencies` while the local package had been migrated to `2.0.0`. The implementation subagent worked around this by manually replacing the registry copy in `node_modules` with a symlink — a non-reproducible change.

**Fix:** Changed devDependency from `"1.0.0"` to `"file:../knowledge-examples"` and ran `npm install` to regenerate the lockfile with the file reference. All tests continue to pass against the local migrated files.

---

## Security

No issues. YAML parsing uses the `yaml` library with no `eval` path. No user-controlled strings reach `child_process`, shell commands, or SQL. The `imports:` resolver uses `path.join`/`path.resolve`, which normalizes traversal sequences — a path like `alias::../../etc/passwd` would only escape the model root if the caller constructed that alias, and callers control the catalog YAML.

---

## Documentation

`architecture.md` and `concepts.md` both updated correctly. The directory tree in `architecture.md` matches the new structure (`knowledge-model.yml`, `domain/`, `inference/`, `task/`). The "Model structure" section in `concepts.md` correctly renames `ontology/` to `domain/` and updates the manifest filename.

---

## Deviations from design (benign)

| Deviation | Assessment |
|-----------|------------|
| `.js` extensions on all local imports | Correct for `NodeNext` module resolution (the codebase's `tsconfig.json`). The coding standards doc's "no `.js` extensions" rule predates this project's module resolution choice. |
| `task-definition.test.ts` added despite spec saying no test needed | Good addition; covers the happy path and three error cases. |
| `loadCatalog` and `KnowledgeCatalogError` moved from `domain-manifest.ts` to `knowledge-model.ts` | Correct consolidation; still exported from same public index path. |
| `parseTaskDefinition(raw, sourcePath)` added as a string-based parser; `loadTaskDefinition` delegates to it | Clean design; `LocalCatalog` uses the string variant to avoid a temp-file round-trip. |
| CHANGELOG `0.5.0` entry written during Phase 5 | Phase 7 content written early. Content is correct; no action needed. |

---

## Verification after fixes

```
npm run compile   → pass (tsc --build + tsc --noEmit -p tsconfig.test.json)
npm test          → 109/109 pass
```

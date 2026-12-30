# Review: Classification PSM

**Linked issue:** #6 — https://github.com/commonkads/engine/issues/6

Reviewed 2026-12-30 (Sonnet) against the working-tree diff, `02-requirements.md`, and the living specs. Tests (26/26 for the new files), type-check, and ESLint were clean. Out-of-scope list respected.

**Blockers: 0. Advisories: 6.** All six advisories were fixed (see Resolution column) and re-verified: 172/172 tests, type-check, ESLint, and Prettier clean.

| # | Category | Location | Finding | Suggestion | Resolution |
|---|----------|----------|---------|------------|------------|
| 1 | advisory | `__fixtures__/apple-classification/apple-classification-psm.ts`, `knowledge-examples/.../task/apple-classification.yml` | Case input reaches the prompt unvalidated (unknown keys, free-text values); the task schema has no `enum` or `additionalProperties: false` and wiring sets no `inputSchema`. | Override `updateObtain` in the fixture to keep only known attributes with allowed values, or tighten the schema and set `inputSchema`; at minimum comment that case input is untrusted prompt content. | Fixed. In knowledge-examples the domain schema now defines `Apple` (attribute enum fields) and `Variety` (`name`, `typical: Apple`) as types; the task input schema has matching enums and `additionalProperties: false`; fixture wiring sets `inputSchema` from the task YAML so the engine validates input. Tests: unknown key and out-of-enum value rejected. |
| 2 | advisory | `classification-psm.ts` `updateMatch` | An empty array passes and yields `{matches: []}`; duplicates also pass. A refusal or truncation could look like success. | Decide the rule for empty arrays and duplicates, and pin it with tests. | Fixed. `updateMatch` rejects an empty array and duplicate category names (exact, case-sensitive); tests added. |
| 3 | advisory | `apple-classification-psm.ts` | Null or empty `varieties`, or a null `typical`, gives an opaque `TypeError`. No injection risk (`yaml` is safe by default). | Light shape check with a clear message, or note the file is trusted. | Fixed. `updateSpecify` throws clear errors for missing, null, or empty varieties and for a variety without `typical`; four tests added. |
| 4 | advisory | `classification-psm.test.ts` | No direct test of per-step `inputRoles`/`dynamicInputRoles`/`outputRoles`; no explain-mode run through the engine; no single-hook-override test. | Add those three small tests. | Fixed. Added per-step role-declaration test, explain-mode engine run (wrapped result; bare-array behavior pinned: accepted, no explanation recorded), and a single-hook-override test. |
| 5 | advisory | `classification-psm.ts` docs | Class doc omits state keys and required role names; `CategoryResult` and `ClassificationResult` lack doc comments; `rawInput` goes verbatim into the prompt. | Add a short paragraph and doc comments. | Fixed. Class doc lists roles and state keys and notes `rawInput` is untrusted prompt content; types documented. |
| 6 | advisory | `updateObtain` doc | Undefined input fails the run at `obtain`; not documented. | One sentence in the hook comment. | Fixed. `updateObtain` doc notes the `obtain`-time `TaskExecutionError` for undefined input. |

## Requirement status

Items 1-10 met. Item 11 met in code; the apple fixture test passes only because `node_modules/@commonkads/knowledge-examples` is a local symlink, and fails on a clean install until the new knowledge-examples version is released. Item 12 mostly met (gaps in advisory 4). Item 13 (docs, version, changelog) outstanding for Phase 7.

## Outstanding for Phase 7

- Docs: `docs/specs/requirements.md`, `docs/specs/design.md`, `CLAUDE.md` template lists, `README.md`, `CHANGELOG.md`, minor version bump, `07-changes.md`.
- Release knowledge-examples (changeset present), then raise the engine's `@commonkads/knowledge-examples` dependency to the published version.
- Both repos still have uncommitted changes.

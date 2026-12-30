**Linked issue:** #6 — https://github.com/commonkads/engine/issues/6

# Brainstorm: Classification PSM

## Direction chosen

Implement `ClassificationPsm` in `src/knowledge/psm/`, extending `BasePsm` with the override-hooks pattern used by `AssessmentWithAbstractionPsm`.

## Decisions

- **Canon over issue wording.** The issue's original steps (`obtain → specify → abstract → match → classify`) were adapted from Assessment, not the CommonKADS classification template. The canonical inference structure is `generate → specify → obtain → match`. `abstract` and `classify` are dropped.
- **Linearized loop.** The canon loops over candidates. `BasePsm` supports only a fixed ordered step list, and a linear pass makes one LLM call and evaluates every candidate rather than stopping early. CommonKADS is a specification, so linearization is a valid realization. True loops are tracked separately in #29.
- **Steps:** `generate` (deterministic), `specify` (deterministic), `obtain` (deterministic), `match` (LLM). Only `match` calls the LLM.
- **No selection.** The result is every candidate with its match outcome. Choosing one category is a separate chainable task, out of scope.
- **`CategoryMatch`:** `category`, truth value (`match` / `no-match` / `unknown`), optional `reason`. No numeric score (not canonical).
- **Hooks:** `updateGenerate`, `updateSpecify`, `updateObtain`, `updateMatch`, `buildResult` (shapes the `match` output; not a separate step). All synchronous, no inference provider.
- **`InferenceType`** (`src/lang/inference-type.ts`) lacks `generate`; add it.
- **Case input:** no separate initial `obtain`; `initializeState` stores the raw input as in Assessment.
- Types live in the PSM file and are exported via `psm/index.ts`, not in `lang`.

## Open for requirements

- Category model format/role names and the fixture domain.
- `psm-factory.ts` registration.

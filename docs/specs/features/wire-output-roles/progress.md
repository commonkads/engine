# Progress: wire Inference.outputRoles in the engine

## 2026-12-29

- Deviation: no `assessment-with-abstraction-psm.test.ts` existed, so Task 3 created it (role declarations and prompt checks). The vital-signs fixture needed no code change because its PSM does not override `buildPrompt`; its existing run test passes unchanged.
- Deviation: Tasks 4 and 5 add role-declaration and prompt tests to their existing test files, following the Task 3 pattern (the task text said only "same pattern").
- Decision: the new `outputRoles` / `dynamicInputRoles` hooks take `(stepName, state)`, mirroring the existing `knowledgeSearches` hook signature.

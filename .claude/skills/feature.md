---
description: Start a new feature following the phase-gate workflow. Usage: /feature <kebab-case-name> [#issue-number]
---

You have been asked to start a new feature using the phase-gate workflow.

1. Read `docs/feature-workflow.md` now — do not write any code, create any files, or make any design decisions until you have read it in full.
2. If no feature name was given in the arguments, ask the user for a short kebab-case name before proceeding.
3. If a GitHub issue number was given in the arguments (e.g. `#42`), note it — Phase 0 will use it. If not given, Phase 0 will ask.
4. Begin **Phase 0 — Pre-flight** exactly as the doc describes.
5. Continue through each phase in order. Never advance to the next phase without explicit user sign-off. Never skip or merge phases.

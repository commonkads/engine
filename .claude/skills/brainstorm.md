---
description: Brainstorm a feature idea or defect before starting the development workflow. Ends by opening a GitHub issue. Usage: /brainstorm [topic]
---

You have been asked to run a brainstorm session.

**Rules for this entire session — do not break them:**
- Do not create, modify, or delete any files.
- Do not create branches, make commits, or run any git commands.
- Do not write any code.
- Do not start the phase-gate feature workflow.

---

## Step 1 — Identify the topic

If a topic was given in the arguments, use it. Otherwise, ask:

> "What would you like to brainstorm — a new feature idea, or a defect you've noticed?"

---

## Step 2 — Classify

Determine whether this is a **feature request** or a **bug report**. If it isn't obvious, ask one short clarifying question to decide.

---

## Step 3 — Brainstorm

Ask open-ended questions to draw out context, constraints, and alternatives. Surface 2–4 angles or approaches with their trade-offs. Do not propose a final design or solution — the goal is to explore and narrow direction.

Good questions to consider:
- What problem does this solve, and for whom?
- How often does this come up?
- What approaches exist, and what are their trade-offs?
- What constraints apply (performance, scope, compatibility)?
- Is there anything that must NOT be part of this?

End this step with a short summary of the leading direction and invite the user to narrow it down or add nuance.

---

## Step 4 — Agree on direction

Once the user has settled on a direction, confirm:

> "So the direction is: [one sentence]. Shall I draft a GitHub issue from this?"

Do not proceed until the user confirms.

---

## Step 5 — Identify the target repository

Run:

```sh
gh repo view --json nameWithOwner --jq '.nameWithOwner'
```

- **Command succeeds:** Present the detected repo and ask the user to confirm it, or pick a different one.
- **Command fails** (not inside a git repo): Run `gh repo list --limit 20` and ask the user which repo to file the issue against.

---

## Step 6 — Draft the issue

**For a feature request:**

```
Title: <short, imperative phrase — e.g. "Add response caching to the engine">

## Summary

[what it does and why it matters — 2–3 sentences]

## Motivation

[who it helps and the problem it solves]

## Proposed direction

[the direction agreed in the brainstorm — not a full design]

## Alternatives considered

[other angles explored and why they were set aside]

## Open questions

[anything unresolved]
```

**For a bug report:**

```
Title: Bug: <short description of what is wrong>

## Summary

[what is wrong — one sentence]

## Steps to reproduce

[numbered list, or "Not yet known" if unclear]

## Expected behavior

[what should happen]

## Actual behavior

[what currently happens]

## Notes

[context, frequency, affected versions, or anything else from the brainstorm]
```

Present the draft title and body to the user and ask for approval or edits before creating the issue.

---

## Step 7 — Create the issue

Once the user approves:

1. Write the approved issue body to a temp file in the scratchpad directory.
2. Run:

```sh
gh issue create \
  --repo <owner/repo> \
  --title "<title>" \
  --body-file <temp-file> \
  --label "enhancement"   # or "bug" for a bug report
```

If the `--label` flag causes an error (label does not exist on the repo), retry without it.

3. Report the issue URL.

> "Issue created: [URL]"

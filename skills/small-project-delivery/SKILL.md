---
name: small-project-delivery
description: "Lightweight delivery workflow for small projects, prototypes, demos, utilities, and low-risk greenfield work. Use when Codex should move fast with a tiny on-disk brief, todo list, acceptance checks, and notes; when the work is small enough that ADRs and system design governance would be overkill; or when a short task still needs a resumable state without the full spec-driven-programming overhead."
---

# Small Project Delivery

Use this skill when the work is real but the governance should stay light.

## Good Fit

- Small internal tools
- Demo apps
- Utility scripts
- One-page sites
- Low-risk greenfield slices
- Tasks that mainly touch one or two modules

## Bad Fit

Switch to `$spec-driven-programming` instead when any of these are true:

- Multiple subsystems or cross-team boundaries are involved
- Public API compatibility matters
- Data migrations matter
- ADRs or long-term design docs are required
- The scope keeps expanding beyond a small slice

## Session Pack

Store lightweight state in `.mini-work/<slug>/`:

- `brief.md`: goal, scope, constraints, out-of-scope
- `todo.md`: concrete task list and touched paths
- `acceptance.md`: a few checks that define done
- `notes.md`: progress notes, blockers, changed files, next step
- `session.json`: machine-readable state

## Quick Start

1. Initialize a small-project session:

```bash
python3 scripts/mini_session.py init \
  --root /path/to/project \
  --slug demo-tool \
  --title "Demo Tool" \
  --goal "Ship a tiny internal helper" \
  --mode auto \
  --scope-path src/tool.py \
  --scope-path tests/test_tool.py \
  --acceptance-check "The main command runs successfully." \
  --acceptance-check "The basic happy path is covered by a test."
```

2. Fill or refresh the generated files in `.mini-work/demo-tool/`.

3. Work through the phases:

```bash
python3 scripts/mini_session.py checkpoint \
  --root /path/to/project \
  --slug demo-tool \
  --summary "Finished the build phase and kept the change inside the planned scope." \
  --changed-file src/tool.py \
  --complete-phase \
  --next-step "Run the happy-path checks."
```

4. Resume or validate at any time:

```bash
python3 scripts/mini_session.py status --root /path/to/project --slug demo-tool
python3 scripts/mini_session.py validate --root /path/to/project --slug demo-tool
```

## Workflow

1. Brief: define the goal, narrow scope, and explicit non-goals
2. Build: implement the smallest useful version
3. Verify: run the essential checks
4. Handoff: record what changed and what to do next if more work appears

## Rules

- Keep the touched surface intentionally small.
- Do not create fake process overhead just because a template exists.
- Write down acceptance checks before declaring the task done.
- If scope expands into architecture, migration, or compatibility work, stop and switch to `$spec-driven-programming`.
- Keep the pack current on disk so the task can resume without rereading the entire chat.

## Completion Standard

- The brief explains the task in a few bullets.
- The todo list reflects the actual work that happened.
- Acceptance checks are passed or explicitly deferred with reason.
- Notes explain what changed, what stayed small, and the next safe step.

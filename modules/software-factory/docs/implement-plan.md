# Implement plan

Implement plan's sessions get a Docker daemon (`docker: true` in the stack), so `serve` may
start the app with Docker. Review sessions and Verify get none. `run targeted` and `run
locked` start the app for the checks only when the session's Docker socket takes a
connection (`hasDaemon` of `skills/running-a-software-workflow/verbs/run.cjs`), so a later
workflow with `docker: true` needs no change of the harness.

This file covers why `implement-plan` loads the skill `scripting-demos` by its name.

Paths are relative to `modules/software-factory/`. `qory <path>` is a file of qory at
commit `b49421da`.

## The skill scripting-demos

`implement-plan` loads `scripting-demos` by its name, with no qory reference to the
skill (`skills/workflow-implement-plan/SKILL.md:102-104`). The skill is in the module
`browser-screens`. A qory reference, such as `${qory:skills/<name>}`, is a requirement, and
it resolves only within the composed entries of the stack
(`qory contracts/harness/v1/README.md:1973-1976`). So a reference would fail the compose of
a stack without `browser-screens`. With the name alone, such a stack still composes
`implement-plan`, and the session ends with a `run_again` point when it needs the skill
(`skills/workflow-implement-plan/SKILL.md:96-100`).

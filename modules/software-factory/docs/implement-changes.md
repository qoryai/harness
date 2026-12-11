# Implement changes

This file covers why `implement-changes` loads the skill `scripting-demos` by its name.

Paths are relative to `modules/software-factory/`. `qory <path>` is a file of qory at
commit `b49421da`.

## The skill scripting-demos

`implement-changes` loads `scripting-demos` by its name, with no qory reference to the
skill (`skills/workflow-implement-changes/SKILL.md:168-173`). The skill is in the module
`browser-screens`. A qory reference, such as `${qory:skills/<name>}`, is a requirement, and
it resolves only within the composed entries of the stack
(`qory contracts/harness/v1/README.md:1973-1976`). So a reference would fail the compose of
a stack without `browser-screens`. With the name alone, such a stack still composes
`implement-changes`, and the session ends with a `run_again` point when it needs the skill
(`skills/workflow-implement-changes/SKILL.md:154-160`).

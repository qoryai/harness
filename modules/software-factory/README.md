# software-factory

The `software-factory` module runs the work of a software-factory workspace: a Qory
workspace set up for work on code. Agents take each ticket through the stages Explore,
Shape, Build, Verify and Release. Each stage runs workflows: sessions that start agents to
write or review a document or a code change, check the result and push it. The module also
has the process template of the workspace.

## When to use it

The `software` stack has this module, with `core` and `browser-screens`. Write
`stack: software` in the `extends` block of your `qory.yaml`, as
[Extend the core stack](../../docs/extend.md) shows.

## Workflows

| Workflow | Stage | What it does |
|---|---|---|
| [`explore-a-ticket`][] | Explore | Writes a proposal and questions for the ticket. |
| [`shape-a-ticket`][] | Shape | Runs those of the next four workflows that it needs. |
| [`write-specs`][] | Shape | Writes the spec and the acceptance criteria. |
| [`write-technical-decisions`][] | Shape | Writes the decision record. |
| [`make-mockups`][] | Shape | Makes a clickable mockup of the changed screens. |
| [`write-demo-scenarios`][] | Shape | Writes the demo scenarios. |
| [`triage-review`][] | Build | Sorts a person's feedback on the change. |
| [`plan-the-build`][] | Build | Writes the build plan. |
| [`write-acceptance-checks`][] | Build | Writes the acceptance checks and locks them. |
| [`implement-changes`][] | Build | Builds the planned changes; fixes open findings. |
| [`review-changes`][] | Build | Starts the reviewers once per round, at most 3 rounds. |
| [`make-a-small-change`][] | Build | Fast track: makes the change of the proposal. |
| [`review-a-small-change`][] | Build | Fast track: starts `code-reviewer` on it. |
| [`capture-demos`][] | Verify | Films each approved demo scenario. |
| [`verify-a-ticket`][] | Verify | Marks each criterion Met or Not met. |
| [`review-verification`][] | Verify | Starts the two reviewers of the verification. |

On the fast track, the work item skips Shape, and Build runs only its two workflows. Release
has no workflow: a person on your team reviews each draft pull request and merges it.

## Other parts

| Part | What it is for |
|---|---|
| [`process.yaml`][] | The process template of a workspace: tracks, stages, gates. |
| [Other skills][skills] | 36 skills to explore, plan, write, check and change code. |
| [Agents][agents] | 32 agents: 11 write or plan, 18 review, 3 read or change code. |
| [Checks][checks] | Checks of 17 kinds of documents, and of the paths of a change. |
| [`credential-variables.json`][] | Secret names, such as `ANTHROPIC_*`, for the checks. |
| [`settings.json`][] | Claude Code permissions; no `.env` reads, no background tasks. |

## Details for maintainers

| File | What it covers |
|---|---|
| [`process.md`][] | How Qory Apiary runs the stages, gates and fast track. |
| [`check-runners.md`][] | Facts about the verbs of the checks script. |
| [`run-locked.md`][] | What the locked checks do not catch. |
| [`tool-guard.md`][] | Limits of the tool guard in a reviewer session. |
| [`settings.md`][] | Why the Claude Code settings allow and deny what they do. |
| [`read-access.md`][] | What a run may read on Claude Code and Codex. |
| [`artifact-checks.md`][] | The push check of a demo script. |
| [`decision-record.md`][] | Why the decision record has no spec version. |
| [`plan-the-build.md`][] | The answer to the limit of 7 deliverables. |
| [`implement-changes.md`][] | Why `scripting-demos` is loaded by name. |
| [`reviewers.md`][] | Why three reviewers have no `paths` key. |

[`explore-a-ticket`]: skills/workflow-explore-a-ticket/SKILL.md
[`shape-a-ticket`]: skills/workflow-shape-a-ticket/SKILL.md
[`write-specs`]: skills/workflow-write-specs/SKILL.md
[`write-technical-decisions`]: skills/workflow-write-technical-decisions/SKILL.md
[`make-mockups`]: skills/workflow-make-mockups/SKILL.md
[`write-demo-scenarios`]: skills/workflow-write-demo-scenarios/SKILL.md
[`triage-review`]: skills/workflow-triage-review/SKILL.md
[`plan-the-build`]: skills/workflow-plan-the-build/SKILL.md
[`write-acceptance-checks`]: skills/workflow-write-acceptance-checks/SKILL.md
[`implement-changes`]: skills/workflow-implement-changes/SKILL.md
[`review-changes`]: skills/workflow-review-changes/SKILL.md
[`make-a-small-change`]: skills/workflow-make-a-small-change/SKILL.md
[`review-a-small-change`]: skills/workflow-review-a-small-change/SKILL.md
[`capture-demos`]: skills/workflow-capture-demos/SKILL.md
[`verify-a-ticket`]: skills/workflow-verify-a-ticket/SKILL.md
[`review-verification`]: skills/workflow-review-verification/SKILL.md
[`process.yaml`]: process.yaml
[skills]: skills/
[agents]: agents/
[checks]: skills/running-a-software-workflow/workflow-checks.cjs
[`credential-variables.json`]: credential-variables.json
[`settings.json`]: settings/claude/settings.json
[`process.md`]: docs/process.md
[`check-runners.md`]: docs/check-runners.md
[`run-locked.md`]: docs/run-locked.md
[`tool-guard.md`]: docs/tool-guard.md
[`settings.md`]: docs/settings.md
[`read-access.md`]: docs/read-access.md
[`artifact-checks.md`]: docs/artifact-checks.md
[`decision-record.md`]: docs/decision-record.md
[`plan-the-build.md`]: docs/plan-the-build.md
[`implement-changes.md`]: docs/implement-changes.md
[`reviewers.md`]: docs/reviewers.md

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
| [`review-changes`][] | Build | Starts the reviewers, once per round, up to 3. |
| [`make-a-small-change`][] | Fast track | Makes the change that the proposal states. |
| [`review-a-small-change`][] | Fast track | Starts `code-reviewer` on that change. |
| [`capture-demos`][] | Verify | Films each approved demo scenario. |
| [`verify-a-ticket`][] | Verify | Marks each criterion Met or Not met. |
| [`review-verification`][] | Verify | Starts the two reviewers of the verification. |

On the fast track, the work item skips Shape, and Build runs only its two workflows. Release
has no workflow: a member reviews each draft at your destination and merges it.

## Other parts

| Part | What it is for |
|---|---|
| [`process.yaml`][] | The process template of a workspace: tracks, stages, gates. |
| [Writing skills][skills] | 12 skills to explore, plan, sort feedback and write. |
| [Checking skills][skills] | 19 check lists of the reviewers, such as `checking-code`. |
| [Code skills][skills] | `changing-code`, `debugging-failures`, `making-small-changes`. |
| [Run skills][skills] | The checks script and how to run checks. |
| [Writer agents][agents] | 11 agents that write or plan, such as `spec-writer`. |
| [Reviewer agents][agents] | 18 agents, such as `code-reviewer`. |
| [Code agents][agents] | `code-explorer`, `software-developer` and `software-debugger`. |
| [Push checks][checks] | Check 17 kinds of documents before qory pushes them. |
| [Scope check][checks] | Checks each changed path against the plan, and scans for keys. |
| [`credential-variables.json`][] | Keys, such as `ANTHROPIC_*`, kept out of the app. |
| [`settings.json`][] | Claude Code permissions; no `.env` reads, no background tasks. |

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

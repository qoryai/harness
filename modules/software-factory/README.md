# software-factory

The `software-factory` module runs the work of a software-factory workspace: a Qory
workspace set up for work on code. Agents take each ticket through the stages Explore,
Shape, Build, Verify and Release. Each stage runs workflows: sessions that start agents to
write or review a document or a code change, check the result and push it. The `software`
stack has this module, with `core` and `browser-screens`: write `stack: software` in the
`extends` block of your `qory.yaml`, as [Extend the core stack](../../docs/extend.md) shows.

## Workflows

- Explore: [`explore-a-ticket`][] writes a proposal and questions for the ticket.
- Shape: [`shape-a-ticket`][] runs those it needs of [`write-specs`][] (spec and criteria),
  [`write-technical-decisions`][] (decision record), [`make-mockups`][] (a clickable mockup
  of the changed screens) and [`write-demo-scenarios`][].
- Build: [`triage-review`][] sorts a person's feedback on the change. [`plan-the-build`][]
  writes the build plan, [`write-acceptance-checks`][] writes and locks the acceptance
  checks, [`implement-changes`][] builds the plan and fixes open findings, and
  [`review-changes`][] starts the reviewers once per round, at most 3 rounds.
- Fast track: the work item skips Shape, and Build runs only [`make-a-small-change`][],
  which makes the change of the proposal, and [`review-a-small-change`][], its review.
- Verify: [`capture-demos`][] films each approved demo scenario, [`verify-a-ticket`][] marks
  each criterion Met or Not met, and [`review-verification`][] starts its two reviewers.
- Release has no workflow: a person on your team reviews and merges each draft pull request.

## Other parts

| Part | What it is for |
|---|---|
| [`process.yaml`][] | The process template of a workspace: tracks, stages, gates. |
| [Other skills][skills] | 36 skills to explore, plan, write, check and change code. |
| [Agents][agents] | 32 agents: 11 write or plan, 18 review, 3 read or change code. |
| [Checks][checks] | Checks of 17 kinds of documents, and of the paths of a change. |
| [`settings.json`][] | Claude Code permissions; no `.env` reads, no background tasks. |
| [`credential-variables.json`][] | Secret names, such as `ANTHROPIC_*`, for the checks. |
| [Technology modules][technologies] | 9 modules, one per tool, each selected by its name. |

The technology modules are [`typescript`][], [`react`][], [`nextjs`][], [`pnpm`][],
[`vitest`][], [`playwright`][], [`drizzle`][], [`postgresql`][] and [`redis`][]. Each is a
separate module that no stack lists: select it under `harness.modules` in your `qory.yaml`,
as [Add a technology module](../../docs/extend.md#add-a-technology-module) shows.

## Notes for maintainers, in docs/

- The process and the checks: [`process.md`][], how Qory Apiary runs the stages, gates and
  fast track; [`check-runners.md`][], the verbs of the checks script; [`run-locked.md`][],
  what the locked checks do not catch; [`artifact-checks.md`][], the push check of a demo
  script.
- Permissions: [`settings.md`][], why the Claude Code settings allow and deny what they do;
  [`read-access.md`][], what a run may read on Claude Code and Codex; [`tool-guard.md`][],
  the limits of the tool guard in a reviewer session.
- Workflows: why the decision record has no spec version ([`decision-record.md`][]), the
  answer to the limit of 7 deliverables ([`plan-the-build.md`][]), why `scripting-demos` is
  loaded by name ([`implement-changes.md`][]) and why three reviewers have no `paths` key
  ([`reviewers.md`][]).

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
[technologies]: technologies/
[`typescript`]: technologies/typescript/README.md
[`react`]: technologies/react/README.md
[`nextjs`]: technologies/nextjs/README.md
[`pnpm`]: technologies/pnpm/README.md
[`vitest`]: technologies/vitest/README.md
[`playwright`]: technologies/playwright/README.md
[`drizzle`]: technologies/drizzle/README.md
[`postgresql`]: technologies/postgresql/README.md
[`redis`]: technologies/redis/README.md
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

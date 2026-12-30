# software-factory

The `software-factory` module runs the work of a software-factory workspace: a Qory
workspace set up for work on code. Agents take each ticket through the stages Explore,
Shape, Build, Verify and Release. Each stage runs workflows: sessions that start agents to
write or review a document or a code change, check the result and push it. The `software`
stack has this module, with `core`, `browser-screens`, `images` and `package-managers`: write
`stack: software` in the `extends` block of your `qory.yaml`, as [Extend the core
stack](../../docs/extend.md) shows.

## Workflows

Each name links to the workflow's skill, in the folder `skills/workflow-<id>`.

- Explore: [Analyze request][] writes a proposal and questions for the ticket.
- Shape: [Write specification][] runs those it needs of [Write requirements][] (spec and
  criteria), [Record technical decisions][] (decision record), [Draw mockups][] (a
  clickable mockup of the changed screens) and [Write demo scenarios][].
- Build: [Plan implementation][] writes the build plan, [Write acceptance checks][] writes
  and locks the acceptance checks, [Implement plan][] builds the plan and fixes open
  findings, and [Review implementation][] starts the reviewers once per round.
- Fast track: the work item skips Shape, and Build runs only [Implement (fast track)][],
  which makes the change of the proposal, and [Review (fast track)][], its review.
- Verify: [Record demos][] films each approved demo scenario, [Verify implementation][]
  marks each criterion Met, Not met, or yours to judge, and [Review verification][] starts
  its two reviewers.
- Release has no workflow: a person on your team reviews and merges each pull request that
  Build sends.
- Resolve conflicts: [Resolve conflicts][] resolves the conflicts of a merge of the base
  into the work item's branch. A work item that no longer fits the base goes back to Build.
- Analyze feedback: [Analyze feedback][] sorts a person's feedback, once the work item has
  reached Build. Build runs it first when feedback is open.
- Fix failed checks: [Fix failed checks][] fixes the checks that failed on the change.

## Other parts

| Part | What it is for |
|---|---|
| [`process.yaml`][] | The process template of a workspace: tracks, stages, gates. |
| [Other skills][skills] | 38 skills to explore, plan, write, check and change code. |
| [Agents][agents] | 33 agents: 11 write or plan, 18 review, 4 read, check or change code. |
| [Checks][checks] | Checks of 17 kinds of documents, and of the paths of a change. |
| [`settings.json`][] | Claude Code permissions; no `.env` reads, no background tasks. |
| [`credential-variables.json`][] | Secret names, such as `ANTHROPIC_*`, for the checks. |
| [Plugins][plugins] | 12 modules; the software stack has `images` and `package-managers`. |

The plugins of the software factory are [`typescript`][], [`react`][], [`nextjs`][],
[`pnpm`][], [`vitest`][], [`playwright`][], [`drizzle`][], [`postgresql`][], [`redis`][],
[`docker-compose`][], [`images`][] and [`package-managers`][]. Each is a separate module. The
`software` stack has `images` and `package-managers`. Select each of the others under
`harness.modules` in your `qory.yaml`, as [Use a plugin of the software factory][use] shows.

## Notes for maintainers, in docs/

- The process and the checks: [`process.md`][], how Qory Apiary runs the stages, gates and
  fast track; [`check-runners.md`][], the verbs of the checks script; [`run-locked.md`][],
  what the locked checks do not catch; [`artifact-checks.md`][], the push check of a demo
  script.
- Permissions: [`settings.md`][], why the Claude Code settings allow and deny what they do;
  [`read-access.md`][], what a run may read and which commands a read run may not run.
- Workflows: why the decision record has no spec version ([`decision-record.md`][]), how
  the build plan follows the members' answers ([`plan-implementation.md`][]), why the skill
  of the demo surface is loaded by name ([`implement-plan.md`][]) and why three reviewers
  have no `paths` key ([`reviewers.md`][]).

[Analyze request]: skills/workflow-analyze-request/SKILL.md
[Write specification]: skills/workflow-write-specification/SKILL.md
[Write requirements]: skills/workflow-write-requirements/SKILL.md
[Record technical decisions]: skills/workflow-record-technical-decisions/SKILL.md
[Draw mockups]: skills/workflow-draw-mockups/SKILL.md
[Write demo scenarios]: skills/workflow-write-demo-scenarios/SKILL.md
[Resolve conflicts]: skills/workflow-resolve-conflicts/SKILL.md
[Analyze feedback]: skills/workflow-analyze-feedback/SKILL.md
[Fix failed checks]: skills/workflow-fix-failed-checks/SKILL.md
[Plan implementation]: skills/workflow-plan-implementation/SKILL.md
[Write acceptance checks]: skills/workflow-write-acceptance-checks/SKILL.md
[Implement plan]: skills/workflow-implement-plan/SKILL.md
[Review implementation]: skills/workflow-review-implementation/SKILL.md
[Implement (fast track)]: skills/workflow-implement-fast-track/SKILL.md
[Review (fast track)]: skills/workflow-review-fast-track/SKILL.md
[Record demos]: skills/workflow-record-demos/SKILL.md
[Verify implementation]: skills/workflow-verify-implementation/SKILL.md
[Review verification]: skills/workflow-review-verification/SKILL.md
[`process.yaml`]: process.yaml
[skills]: skills/
[agents]: agents/
[checks]: skills/running-a-software-workflow/workflow-checks.cjs
[`credential-variables.json`]: credential-variables.json
[`settings.json`]: settings/claude/settings.json
[plugins]: plugins/
[use]: ../../docs/extend.md#use-a-plugin-of-the-software-factory
[`typescript`]: plugins/typescript/README.md
[`react`]: plugins/react/README.md
[`nextjs`]: plugins/nextjs/README.md
[`pnpm`]: plugins/pnpm/README.md
[`vitest`]: plugins/vitest/README.md
[`playwright`]: plugins/playwright/README.md
[`drizzle`]: plugins/drizzle/README.md
[`postgresql`]: plugins/postgresql/README.md
[`redis`]: plugins/redis/README.md
[`docker-compose`]: plugins/docker-compose/README.md
[`images`]: plugins/images/README.md
[`package-managers`]: plugins/package-managers/README.md
[`process.md`]: docs/process.md
[`check-runners.md`]: docs/check-runners.md
[`run-locked.md`]: docs/run-locked.md
[`settings.md`]: docs/settings.md
[`read-access.md`]: docs/read-access.md
[`artifact-checks.md`]: docs/artifact-checks.md
[`decision-record.md`]: docs/decision-record.md
[`plan-implementation.md`]: docs/plan-implementation.md
[`implement-plan.md`]: docs/implement-plan.md
[`reviewers.md`]: docs/reviewers.md

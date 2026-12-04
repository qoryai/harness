# harness-authoring

The `harness-authoring` module helps you write the agents and skills of a harness. It has
two skills, each with a template, and an agent that reviews a change to agents and skills.

## When to use it

Use it in a checkout where you write a harness: write `stack: authoring` in the `extends`
block of your `qory.yaml`, as [Extend the core stack](../../docs/extend.md) shows. Only the
`authoring` stack has this module, with the skill `simple-communication` of `core`. No run
composes the `authoring` stack. To compose it in the harness repository, run
`qory harness compose --runtime <runtime> -f stacks/authoring/qory-stack.yaml`.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`writing-agents`][] | skill | The agent template: front matter, tools, guardrails. |
| [`writing-skills`][] | skill | The skill template, also for a workflow's skill. |
| [`harness-reviewer`][] | agent | Reviews a change to agents and skills. |

For what each runtime lets an agent and a subagent do, read
[Runtime facts for agents and skills](docs/runtimes.md).

[`writing-agents`]: skills/writing-agents/SKILL.md
[`writing-skills`]: skills/writing-skills/SKILL.md
[`harness-reviewer`]: agents/harness-reviewer.md

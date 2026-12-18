# browser-screens

The `browser-screens` module writes the demo scripts of a product whose screens open in a
browser. In a Build run, after the last planned change, a session writes one demo script
for each approved demo scenario, runs it once and freezes it. Verify then films the demo
scenarios.

## When to use it

The `software` stack has this module. Without it, a stack has no agent for the role
`demo-author`, so no workflow starts that role. To choose a stack, read
[Extend the core stack](../../docs/extend.md).

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`scripting-demos`][] | skill | Writes, runs and freezes a demo script per scenario. |
| [`browser-demo-author`][] | agent | Writes the browser actions of one demo script. |
| [`surface-rules.json`][] | demo surface | Names the skill, the browser actions and the replay program of the demo scripts. |
| [`browser-actions.schema.json`][] | schema | The actions of a demo script: open, click, type, press and wait. |
| [`settings.json`][] | settings | Lets Claude Code use the skill and the agent. |
| [`step-roles.json`][] | data | Lists the skill and the role of a `script:` step. |

The agent `check-reviewer` of `software-factory` reviews each demo script. A change to a
frozen script is a correction, at most 2 per scenario, and `check-reviewer` reviews it too.

[`scripting-demos`]: skills/scripting-demos/SKILL.md
[`browser-demo-author`]: agents/browser-demo-author.md
[`surface-rules.json`]: surface-rules.json
[`browser-actions.schema.json`]: schemas/browser-actions.schema.json
[`settings.json`]: settings/claude/settings.json
[`step-roles.json`]: step-roles.json

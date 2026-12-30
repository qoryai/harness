# browser-screens

The `browser-screens` module is for a product whose screens open in a browser. It writes the
demo scripts and reviews the screens. In a Build run, after the last planned change, a
session writes one demo script for each approved demo scenario, runs it, has `demo-reviewer`
check its frames, and freezes it. At the end of Build, the session plays each demo script again
when the code changed after its last run, and `demo-reviewer` checks the new frames. Verify
then films the demo scenarios. In the review of the change, two reviewers start when the
change has a screen file.

## When to use it

The `software` stack has this module. Without it, a stack has no agent for the role
`demo-author`, so no workflow starts that role, and no agent reviews the screens. To
choose a stack, read [Extend the core stack](../../docs/extend.md).

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`scripting-demos`][] | skill | Writes, runs and freezes a demo script per scenario. |
| [`browser-demo-author`][] | agent | Writes the browser actions of one demo script. |
| [`interface-reviewer`][] | agent | Compares screens with the mockup; layout, states. |
| [`checking-interfaces`][] | skill | The steps of `interface-reviewer`. |
| [`accessibility-reviewer`][] | agent | Names, keyboard, focus, contrast, by WCAG 2.2 AA. |
| [`checking-accessibility`][] | skill | The steps of `accessibility-reviewer`. |
| [`surface-rules.json`][] | demo surface | Names the demo skill, actions and replay. |
| [`browser-actions.schema.json`][] | schema | The actions of a demo script. |
| [`settings.json`][] | settings | Lets Claude Code use the skills and the agents. |
| [`step-roles.json`][] | data | Lists the skill and the role of a `script:` step. |

The agent `check-reviewer` of `software-factory` reviews each demo script. A change to a
frozen script is a correction, at most 2 per scenario in one run, and `check-reviewer` reviews
it too.

## The reviewers of the screens

`interface-reviewer` and `accessibility-reviewer` are members of the group `reviewers` of
`software-factory`. Both start when the change has a file of a type in their `paths`: markup,
styles or templates, such as `.html`, `.css`, `.tsx`, `.vue`, `.erb` or `.blade.php`. The
`paths` of the two are the same list: change both together.

- A difference from the approved mockup of Shape is blocking. So is a screen on which a
  person cannot do what a criterion asks, or something else because of the change, at a
  width or by keyboard.
- At its end, a Build session takes pictures of the changed pages for them, 360, 768 and
  1280 px wide, when a changed file matches their `paths`. This needs a `serve` command and
  an `App address:` in the build plan.
- With no picture of a page, they write nothing on its layout, and the last message of the
  review names the page.
- Known limits: a screen in a plain `.ts`, `.js`, `.py` or `.go` file starts neither. A test
  or an email template of a listed type starts both. A picture shows a page as it opens, or
  after the few actions that the developer wrote for it. Contrast is judged from the colours in
  the code, because no tool measures it.

[`scripting-demos`]: skills/scripting-demos/SKILL.md
[`browser-demo-author`]: agents/browser-demo-author.md
[`interface-reviewer`]: agents/interface-reviewer.md
[`checking-interfaces`]: skills/checking-interfaces/SKILL.md
[`accessibility-reviewer`]: agents/accessibility-reviewer.md
[`checking-accessibility`]: skills/checking-accessibility/SKILL.md
[`surface-rules.json`]: surface-rules.json
[`browser-actions.schema.json`]: schemas/browser-actions.schema.json
[`settings.json`]: settings/claude/settings.json
[`step-roles.json`]: step-roles.json

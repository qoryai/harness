# nextjs

The `nextjs` module helps the agents of a software-factory workspace work on a Next.js app.
It adds role notes: skills that an agent gets at its start when a file of its work matches
the paths of the note. It also adds a reviewer of Next.js changes, the commands that build
and serve the app, and rules that mark which files are screens.

## When to use it

Use it when your app uses Next.js. No stack has this module: list it under
`harness.modules` in your `qory.yaml`, before `react` and `typescript`, as
[Use a plugin of the software
factory](../../../../docs/extend.md#use-a-plugin-of-the-software-factory) shows.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`nextjs-code`][] | role note | Server and Client Components, Server Actions, handlers. |
| [`nextjs-build-plan`][] | role note | Where a change goes, and the packages that move with Next.js. |
| [`nextjs-exploring`][] | role note | For the code explorer: which files to read first. |
| [`nextjs-reviewer`][] | agent | Reviews a change to the app, as one of the reviewers. |
| [`checking-nextjs`][] | skill | The check list of `nextjs-reviewer`. |
| [`check-commands.json`][] | checks | `build`: `next build`; `serve`: `next dev`. |
| [`surface-rules.json`][] | rules | Pages are screens; route handlers are an API. |
| [`settings.json`][] | settings | Lets Claude Code use the reviewer and its skill. |

`nextjs-code` is for the developer, the debugger, the acceptance check writer and the
reviewers. `nextjs-reviewer` starts when the change has a file in its paths, such as
`app/` or `next.config.*`. `serve` starts the app at `http://localhost:3000`. Each command
has a row for pnpm, npm and yarn, by the lockfile that your checkout tracks. For the
screens, read [Mark the files that are
screens](../../../../docs/extend.md#mark-the-files-that-are-screens).
For the files that the surface rules match and leave unknown, read
[Next.js surface rules](docs/surface-rules.md).

[`nextjs-code`]: skills/nextjs-code/SKILL.md
[`nextjs-build-plan`]: skills/nextjs-build-plan/SKILL.md
[`nextjs-exploring`]: skills/nextjs-exploring/SKILL.md
[`nextjs-reviewer`]: agents/nextjs-reviewer.md
[`checking-nextjs`]: skills/checking-nextjs/SKILL.md
[`check-commands.json`]: check-commands.json
[`surface-rules.json`]: surface-rules.json
[`settings.json`]: settings/claude/settings.json

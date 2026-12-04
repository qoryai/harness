# typescript

The `typescript` module helps the agents of a software-factory workspace work on TypeScript
code. It adds a role note: a skill that an agent gets at its start when a file of its work
matches the paths of the note. It also offers the commands that check types and lint.

## When to use it

Use it when your code is TypeScript. No stack has this module: list it under
`harness.modules` in your `qory.yaml`, as [Add a plugin of the software
factory](../../../../docs/extend.md#add-a-plugin-of-the-software-factory) shows.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`typescript-code`][] | role note | No `any`, `tsconfig.json` aliases, the types check. |
| [`check-commands.json`][] | checks | `types`: `tsc --noEmit`; `lint`: `eslint .` |

The role note is for the developer, the debugger, the acceptance check writer and the
reviewers, on `.ts` and `.tsx` files and `tsconfig*.json`. Each command has a row for pnpm,
npm and yarn, by the lockfile that your checkout tracks. `lint` applies only when the
checkout also has an ESLint configuration file.

[`typescript-code`]: skills/typescript-code/SKILL.md
[`check-commands.json`]: check-commands.json

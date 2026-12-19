# typescript

The `typescript` module helps the agents of a software-factory workspace work on TypeScript
code. It adds a role note: a skill that an agent gets at its start when a file of its work
matches the paths of the note.

## When to use it

Use it when your code is TypeScript. No stack has this module: list it under
`harness.modules` in your `qory.yaml`, as [Use a plugin of the software
factory](../../../../docs/extend.md#use-a-plugin-of-the-software-factory) shows.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`typescript-code`][] | role note | No `any`, `tsconfig.json` aliases, the types check. |

The role note is for the developer, the debugger, the acceptance check writer and the
reviewers, on `.ts` and `.tsx` files and `tsconfig*.json`. The commands that check types and
lint are those that `commands.types` and `commands.lint` of your `qory.yaml` set.

[`typescript-code`]: skills/typescript-code/SKILL.md

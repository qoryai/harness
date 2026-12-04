# react

The `react` module helps the agents of a software-factory workspace work on React
components and hooks. It adds a role note: a skill that an agent gets at its start when a
file of its work matches the paths of the note.

## When to use it

Use it when your code uses React. No stack has this module: list it under
`harness.modules` in your `qory.yaml`, as [Use a plugin of the software
factory](../../../../docs/extend.md#use-a-plugin-of-the-software-factory) shows.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`react-components`][] | role note | Rules of hooks, list keys, derived state, renders. |

The role note is for the developer, the debugger, the acceptance check writer and the
reviewers, on `.tsx` and `.jsx` files, `components/` and `hooks/` folders, and `use*.ts`.

[`react-components`]: skills/react-components/SKILL.md

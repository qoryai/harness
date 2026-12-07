# react

The `react` module helps the agents of a software-factory workspace work on React
components and hooks. It adds two role notes: skills that an agent gets at its start when a
file of its work matches the paths of the note.

## When to use it

Use it when your code uses React. No stack has this module: list it under
`harness.modules` in your `qory.yaml`, as [Use a plugin of the software
factory](../../../../docs/extend.md#use-a-plugin-of-the-software-factory) shows.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`react-components`][] | role note | Rules of hooks, list keys, derived state, renders. |
| [`react-packages`][] | role note | `react` and `react-dom` move together, at one version. |

The role note is for the developer, the debugger, the acceptance check writer and the
reviewers, on `.tsx` and `.jsx` files, `components/` and `hooks/` folders, and `use*.ts`.
`react-packages` is for the planner, the proposal writer, the proposal reviewer and the spec
writer, on `package.json`.

[`react-components`]: skills/react-components/SKILL.md
[`react-packages`]: skills/react-packages/SKILL.md

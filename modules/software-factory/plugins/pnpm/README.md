# pnpm

The `pnpm` module helps the agents of a software-factory workspace work with the packages
of a pnpm checkout. It adds a role note: a skill that an agent gets at its start when a
file of its work matches the paths of the note. It also offers the commands that install,
add and update packages.

## When to use it

Use it when your checkout tracks `pnpm-lock.yaml`. No stack has this module: list it under
`harness.modules` in your `qory.yaml`, as [Use a plugin of the software
factory](../../../../docs/extend.md#use-a-plugin-of-the-software-factory) shows.
The modules `typescript`, `nextjs`, `vitest` and `playwright` offer the check commands that
run with pnpm.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`pnpm-packages`][] | role note | Dependencies, the lockfile, filters, versions to read. |
| [`check-commands.json`][] | checks | `install`; `lint`, `types`, `build`, `test` by script. |
| [`change-commands.json`][] | changes | `add` and `update` change the packages. |

The role note is for the developer, the debugger, the planner, the reviewers, the proposal
writer, the proposal reviewer and the spec writer, on `package.json`, `pnpm-lock.yaml` and
`pnpm-workspace.yaml`. The developer and the debugger run `add` and `update` through the
checks script, with at most 5 packages per command. These commands download packages from
`registry.npmjs.org`, which the policy of the run must allow.
The `lint`, `types`, `build` and `test` rows run the `lint`, `typecheck`, `build` and `test`
scripts of `package.json`, each only when `package.json` has it. Such a row counts before the
row of a tool, such as `vitest`. For the store folder, the option before `exec` and `run`, and
the arguments of `add` and `update`, read [pnpm commands](docs/commands.md).

[`pnpm-packages`]: skills/pnpm-packages/SKILL.md
[`check-commands.json`]: check-commands.json
[`change-commands.json`]: change-commands.json

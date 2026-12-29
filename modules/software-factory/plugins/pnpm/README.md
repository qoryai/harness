# pnpm

The `pnpm` module helps the agents of a software-factory workspace work with the packages
of a pnpm checkout. It adds a role note: a skill that an agent gets at its start when a
file of its work matches the paths of the note. It also offers the command that adds
packages. The module `package-managers` of the `software` stack offers `update-pnpm` and
`lock-pnpm`.

## When to use it

Use it when your checkout tracks `pnpm-lock.yaml`. No stack has this module: list it under
`harness.modules` in your `qory.yaml`, as [Use a plugin of the software
factory](../../../../docs/extend.md#use-a-plugin-of-the-software-factory) shows.
The modules `nextjs`, `vitest` and `playwright` offer the check commands that run with pnpm.
The install command is the one that `commands.install` of your `qory.yaml` sets.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`pnpm-packages`][] | role note | Dependencies, the lockfile, filters, versions to read. |
| [`change-commands.json`][] | changes | `add` adds packages. |

The role note is for the developer, the debugger, the planner, the reviewers, the proposal
writer, the proposal reviewer and the spec writer, on `package.json`, `pnpm-lock.yaml` and
`pnpm-workspace.yaml`. The developer and the debugger run `add` through the checks script,
with at most 5 packages per command. It downloads packages from `registry.npmjs.org`, which
the policy of the run must allow.
For the store folder, the option before `exec` and the arguments of `add`, read
[pnpm commands](docs/commands.md).

[`pnpm-packages`]: skills/pnpm-packages/SKILL.md
[`change-commands.json`]: change-commands.json

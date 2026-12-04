# drizzle

The `drizzle` module helps the agents of a software-factory workspace change a database
schema with Drizzle. It adds a role note: a skill that an agent gets at its start when a
file of its work matches the paths of the note. It also offers the command that generates
a migration.

## When to use it

Use it when your checkout has a `drizzle.config.*` file. No stack has this module: list it
under `harness.modules` in your `qory.yaml`, as [Use a plugin of the software
factory](../../../../docs/extend.md#use-a-plugin-of-the-software-factory) shows.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`drizzle-migrations`][] | role note | Generated migrations, the snapshot, the journal. |
| [`change-commands.json`][] | changes | `generate` runs `drizzle-kit generate`. |

The role note is for the developer, the debugger, the planner and the reviewers, on
`drizzle.config.*`, `drizzle/` folders, `db/schema.ts` and `db/schema/`. The developer and
the debugger run `generate` through the checks script. `generate` applies when the checkout
tracks `pnpm-lock.yaml` and a `drizzle.config.*` file. A call that changes a file outside
`drizzle/` fails.

[`drizzle-migrations`]: skills/drizzle-migrations/SKILL.md
[`change-commands.json`]: change-commands.json

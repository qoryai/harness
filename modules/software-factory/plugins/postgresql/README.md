# postgresql

The `postgresql` module helps the agents of a software-factory workspace change a
PostgreSQL database. It adds a role note: a skill that an agent gets at its start when a
file of its work matches the paths of the note.

## When to use it

Use it when your app stores its data in PostgreSQL. No stack has this module: list it
under `harness.modules` in your `qory.yaml`, as [Use a plugin of the software
factory](../../../../docs/extend.md#use-a-plugin-of-the-software-factory) shows.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`postgresql-changes`][] | role note | `NOT NULL`, indexes, queries, transactions. |

The role note is for the developer, the debugger, the planner and the reviewers, on `.sql`
files and `migrations/` and `db/` folders.

[`postgresql-changes`]: skills/postgresql-changes/SKILL.md

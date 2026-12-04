# redis

The `redis` module helps the agents of a software-factory workspace work on code that uses
Redis. It adds a role note: a skill that an agent gets at its start when a file of its work
matches the paths of the note.

## When to use it

Use it when your app uses Redis. No stack has this module: list it under
`harness.modules` in your `qory.yaml`, as [Add a plugin of the software
factory](../../../../docs/extend.md#add-a-plugin-of-the-software-factory) shows.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`redis-client`][] | role note | One client, timeouts, retries, key prefixes, expiry. |

The role note is for the developer, the debugger and the reviewers, on files whose names
start with `redis` or end in `-redis` before the extension, and on `redis/` folders.

[`redis-client`]: skills/redis-client/SKILL.md

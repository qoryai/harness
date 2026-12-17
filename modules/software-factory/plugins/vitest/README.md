# vitest

The `vitest` module helps the agents of a software-factory workspace work on Vitest tests.
It adds a role note: a skill that an agent gets at its start when a file of its work
matches the paths of the note. It also offers the commands that run the tests.

## When to use it

Use it when your tests run with Vitest. No stack has this module: list it under
`harness.modules` in your `qory.yaml`, as [Use a plugin of the software
factory](../../../../docs/extend.md#use-a-plugin-of-the-software-factory) shows.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`vitest-tests`][] | role note | `vitest run`, mocks, skipped tests, a fixed time zone, the app's address. |
| [`check-commands.json`][] | checks | `targeted` runs listed test files. |

The role note is for the developer, the debugger, the acceptance check writer and the
reviewers, on `*.test.ts`, `*.test.tsx` and `vitest.config.*`. Each command has a row for
pnpm, npm and yarn, by the lockfile that your checkout tracks, and writes its result as
JUnit XML. For the result file and the test files of the rows, read
[Vitest check commands](docs/check-commands.md).

[`vitest-tests`]: skills/vitest-tests/SKILL.md
[`check-commands.json`]: check-commands.json

# Vitest check commands

This file covers the result file and the test files of the rows of `check-commands.json`.

Paths are relative to `modules/software-factory/plugins/vitest/`. Paths of other
modules start at the repository root.

## Where the rows run

The `targeted` rows run at the top of the checkout, so Vitest reads no config in a
subfolder, such as `apps/web/vitest.config.ts`. The code is in
[Where the rows run](../../playwright/docs/check-commands.md#where-the-rows-run) of the
`playwright` module.

## The result file

Each row writes its result to `node_modules/.cache/qory/junit.xml`, in the format `junit`
(`check-commands.json:2-7`). The command asks for the file with `--reporter=junit` and
`--outputFile.junit=...`, because `vitest run` writes no JUnit file unless the command asks
for one.

## The targeted rows

A `targeted` row has no placeholder, so a run adds the paths of the test files at the end of
the command. Code: `fill` of
`modules/software-factory/skills/running-a-software-workflow/lib/plan.cjs`.

The `tests` of a `targeted` row are `**/*.test.ts` and `**/*.test.tsx`
(`check-commands.json:2-4`). A `*.spec.ts` file, which the role note `playwright-tests`
covers, matches no `targeted` row of `vitest`.

`passed_file` matches the line that the `default` reporter prints when a file ends with every
test passed, such as ` ✓ tests/cart.test.ts (3 tests) 5ms`. It matches no file with a failed
or a skipped test, and no file of a named project, such as `|unit| tests/cart.test.ts`,
because another project may still run that file. The source of Vitest 5.1.2 prints these
lines in `printTestModule`.

The rows do not have `unrun_listed`: Vitest 5.1.2 ends on `SIGINT` and `SIGTERM` at once and writes
no result file. The lines of the `default` reporter are the only sign of the files that passed.

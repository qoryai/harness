# Playwright check commands

This file covers how the `targeted` rows of `check-commands.json` run Playwright, and their
limits.

Paths are relative to `modules/software-factory/plugins/playwright/`. Paths of other
modules start at the repository root.

## Where the rows run

The verb `run` runs the `targeted` rows of `playwright` and `vitest` at the top of the
checkout. So Playwright and Vitest read no config in a subfolder, such as
`apps/web/playwright.config.ts`. A locked check of the acceptance lock runs in the folder of
its repository. Code, lines 473 and 1264:
`modules/software-factory/skills/running-a-software-workflow/verbs/run.cjs`.

## The targeted rows

The `targeted` rows run `playwright test` with the paths of the test files in place of
`{path}` (`check-commands.json:2-4`). Their `tests` globs match no file that the `tests` of
`vitest` match. `fill` puts the paths in the command:
`modules/software-factory/skills/running-a-software-workflow/lib/plan.cjs:382-383`.

A build plan has a `targeted` row per test tool. So a repository with both modules gets both
rows, and `qory.yaml` needs no pick. Code, lines 7-8 and 32-34:
`modules/software-factory/skills/running-a-software-workflow/lib/check-commands.cjs`.

The command sets the reporters and the result file, so the project needs no change to
`playwright.config.*`:

- `--reporter=list,junit` replaces the reporters of the config for this run: `list` prints
  each test to the output, and `junit` writes JUnit XML.
- `PLAYWRIGHT_JUNIT_OUTPUT_FILE` and `PLAYWRIGHT_JUNIT_OUTPUT_NAME` both set the result
  file, `node_modules/.cache/qory/playwright-junit.xml`, relative to the folder that the
  command runs in. Playwright 1.44.0 and later read `PLAYWRIGHT_JUNIT_OUTPUT_FILE`, and
  earlier versions read `PLAYWRIGHT_JUNIT_OUTPUT_NAME`, as the source of versions 1.30.0 to
  1.64.0 shows.
  Without either variable, the `junit` reporter prints the XML to the output and writes no
  file.
- `--output=node_modules/.cache/qory/playwright` puts the traces and screenshots of failed
  tests there, in place of `test-results/` beside the config. So a run adds no untracked
  `test-results/` folder to the checkout.

## A run that is stopped at its limit

The rows have `unrun_listed`. On `SIGINT`, Playwright ends the run and writes the result file,
with each test that did not run as `<skipped>`. So the stop sends `SIGINT` first, and the finding
lists the files whose tests all passed. Versions 1.44.0 and 1.66.1 did so with one worker and
with several. On `SIGTERM`, Playwright writes no result file. It writes none either when the
hooks of the tests take more than 5 seconds after `SIGINT`: `SIGTERM` comes then, and the finding
lists no file. Version 1.30.0 writes the title of the test into the `classname`, so the finding
lists no file.

## Limits

- A repository whose Vitest tests are named `*.spec.ts` gets them run by the `playwright`
  row. One whose Playwright tests are named `*.test.ts` gets them run by the `vitest` row.
  Rename such files to fit the `tests` of their tool.
- Playwright reads each path after `playwright test` as a regular expression. It searches
  the expression in the full path of each test file, case-insensitive. So
  `e2e/orders.spec.ts` also runs `web/e2e/orders.spec.ts` when the config finds both.
- A path with a character that a regular expression reads in another way, such as `+`,
  matches no file: `e2e/a+b.spec.ts` finds no test, and the run is red. `fill` adds no
  quotes, and a path may contain `+`:
  `modules/software-factory/skills/running-a-software-workflow/lib/plan.cjs:374-380`.
- The JUnit XML of Playwright has no `file` attribute on a testcase. The `classname` is the
  path of the test file relative to the `testDir` of the config, such as
  `orders/list.spec.ts` for `e2e/orders/list.spec.ts` with `testDir: './e2e'`. The rows
  have no `rerun` template, so a failed test runs once more alone by its file. With no
  `file`, `run targeted` takes the file from the `classname`: the one path of the run that
  ends in it. When no path or more than one path ends in it, no failed test of the run runs
  once more alone. Code: `modules/software-factory/result-readers/lib/junit.cjs:175-176`,
  and lines 465-471 and 528-530 of
  `modules/software-factory/skills/running-a-software-workflow/lib/runner.cjs`.

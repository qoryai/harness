# playwright

The `playwright` module helps the agents of a software-factory workspace work on Playwright
tests. It adds a role note: a skill that an agent gets at its start when a file of its work
matches the paths of the note. It also offers the command that runs the tests.

## When to use it

Use it when your browser tests run with Playwright. No stack has this module: list it
under `harness.modules` in your `qory.yaml`, as [Use a plugin of the software
factory](../../../../docs/extend.md#use-a-plugin-of-the-software-factory) shows.

## Parts

| Part | Kind | What it is for |
|---|---|---|
| [`playwright-tests`][] | role note | Role locators, `baseURL` from the app's address and no fixed waits. |
| [`check-commands.json`][] | checks | `targeted` runs listed test files. |
| [`qory-module.yaml`][] | fetch | Fetches the Chromium build that the installed Playwright needs. |

The role note is for the developer, the debugger, the acceptance check writer and the
reviewers, on `*.spec.ts`, `e2e/` folders and `playwright.config.*`. The command runs
`*.spec.ts`, `*.spec.js` and `*.spec.mjs` files. It has a row for pnpm, npm and yarn, by the
lockfile that your checkout tracks, and writes its result as JUnit XML. For the result file
and the limits of the rows, read [Playwright check commands](docs/check-commands.md).

The fetch runs `node_modules/.bin/playwright install chromium` in your checkout after each
install, after an add or update that changes the lockfile, and once per session before the
first test check. It runs the Playwright that your project installed. It downloads from
`cdn.playwright.dev`, `storage.googleapis.com` and `playwright.download.prss.microsoft.com`,
which the policy of the run must allow.

[`playwright-tests`]: skills/playwright-tests/SKILL.md
[`check-commands.json`]: check-commands.json
[`qory-module.yaml`]: qory-module.yaml

---
name: vitest-tests
description: "Role note for Vitest tests."
notes_for: [developer, debugger, check-writer, check-review, reviewers]
paths: ["**/*.test.ts", "**/*.test.tsx", "**/vitest.config.*"]
---

# Vitest tests

- Run `vitest run`, never `vitest`.
- Mock a service at its module. No `.skip`, `.only` or `.todo`.
- Fix the time zone and the time in tests of dates.
- In a check, reach the app at `new URL('/<path>', process.env.QORY_APP_ADDRESS)`. When that is
  not set, use the address of the project's test config, if it has one.

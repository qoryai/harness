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

---
name: vitest-tests
description: "Role note for Vitest tests: vitest run, mocks at the module, skipped tests and a fixed time zone."
notes_for: [developer, debugger, check-writer, check-review, reviewers]
paths: ["**/*.test.ts", "**/*.test.tsx", "**/vitest.config.*"]
---

# Vitest tests

- A test command runs `vitest run`. `vitest` with no command starts watch mode, which never
  ends.
- Mock a service at its module, with `vi.mock("<module path>")`, not inside the code under
  test.
- The checks count a skipped test as red: write no `.skip`, `.only` or `.todo`.
- Set a fixed time zone for tests that format dates, such as `TZ=UTC` in the setup of
  `vitest.config.*`, and a fixed time with `vi.setSystemTime`.

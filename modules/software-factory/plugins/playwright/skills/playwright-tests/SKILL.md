---
name: playwright-tests
description: "Role note for Playwright tests."
notes_for: [developer, debugger, check-writer, check-review, reviewers]
paths: ["**/*.spec.ts", "**/e2e/**", "**/playwright.config.*"]
---

# Playwright tests

- Use role locators and `baseURL`. In a check, take it from the app's address:
  `test.use({ baseURL: process.env.QORY_APP_ADDRESS })`. When that is not set, the `baseURL` of
  the project's config applies: add no condition and no error.
- No fixed waits: wait with an assertion.
- No `test.skip` or `test.fixme`.

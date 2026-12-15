---
name: playwright-tests
description: "Role note for Playwright tests."
notes_for: [developer, debugger, check-writer, check-review, reviewers]
paths: ["**/*.spec.ts", "**/e2e/**", "**/playwright.config.*"]
---

# Playwright tests

- Use role locators and `baseURL`.
- No fixed waits: wait with an assertion.
- No `test.skip` or `test.fixme`.

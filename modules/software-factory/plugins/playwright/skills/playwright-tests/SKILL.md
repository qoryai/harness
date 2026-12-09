---
name: playwright-tests
description: "Role note for Playwright tests: role locators, baseURL and no fixed waits."
notes_for: [developer, debugger, check-writer, check-review, reviewers]
paths: ["**/*.spec.ts", "**/e2e/**", "**/playwright.config.*"]
---

# Playwright tests

- Find elements with role locators, such as `page.getByRole("button", { name: "Save" })`.
- Open pages by their path, such as `page.goto("/orders")`, with `baseURL` set in
  `playwright.config.*`.
- Write no fixed wait, such as `page.waitForTimeout(2000)`. Wait for a state with an
  assertion, such as `await expect(locator).toBeVisible()`.
- The checks count a skipped test as red: write no `test.skip` or `test.fixme`.

---
name: react-components
description: "Role note for React components and hooks: the rules of hooks, list keys, derived state, pure renders, labels and tests by role."
notes_for: [developer, debugger, check-writer, check-review, reviewers]
paths: ["**/*.tsx", "**/*.jsx", "**/components/**", "**/hooks/**", "**/use*.ts"]
---

# React components

- Follow the rules of hooks: call a hook only at the top of a component or of another hook,
  never in a condition, a loop or after an early return.
- Give each item of a list a `key` that stays the same for that item, such as its id, never
  its index in a list that changes.
- Compute a value from props or state during render. Use no effect and no extra state for
  it.
- Read no clock and no random value during render, such as `Date.now()` or
  `Math.random()`: read them in an event handler or an effect.
- Give each form control a label: a `<label>`, `aria-label` or `aria-labelledby`.
- In tests, find elements by role and name, such as
  `getByRole("button", { name: "Save" })`, before text or test ids.

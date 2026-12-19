---
name: react-components
description: "Role note for React components and hooks."
notes_for: [developer, debugger, check-writer, check-review, reviewers]
paths: ["**/*.tsx", "**/*.jsx", "**/components/**", "**/hooks/**", "**/use*.ts"]
---

# React components

- Call hooks only at the top level.
- Key list items by a stable id, never the index.
- Compute derived values during render, with no effect.
- Read no clock or random value during render.
- Label each form control. In tests, find elements by role.

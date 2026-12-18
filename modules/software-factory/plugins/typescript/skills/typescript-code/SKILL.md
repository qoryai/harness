---
name: typescript-code
description: "Role note for TypeScript code."
notes_for: [developer, debugger, check-writer, check-review, reviewers]
paths: ["**/*.ts", "**/*.tsx", "**/tsconfig*.json"]
---

# TypeScript code

- No `any`. Use the path aliases of `tsconfig.json`.
- The developer and the debugger run the `types` check after each change.

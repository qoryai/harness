---
name: typescript-code
description: "Role note for TypeScript code: no any, the path aliases of tsconfig.json, and the types check after each change."
notes_for: [developer, debugger, check-writer, check-review, reviewers]
paths: ["**/*.ts", "**/*.tsx", "**/tsconfig*.json"]
---

# TypeScript code

- Write no `any`, also not as `as any`. Use the exact type, a generic or `unknown` with a
  check before use.
- Import through the path aliases that `compilerOptions.paths` of `tsconfig.json` sets,
  such as `@/lib/orders`, where the file around the change does.
- The developer and the debugger run the `types` check of the build plan after each
  change.

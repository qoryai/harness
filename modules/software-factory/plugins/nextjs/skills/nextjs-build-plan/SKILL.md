---
name: nextjs-build-plan
description: "Role note for the plan of a build in a Next.js app."
notes_for: [planner, proposal-author, proposal-review, spec-author]
paths: ["**/app/**", "**/package.json", "**/next.config.*"]
---

# Planning a build in Next.js

- Place each change in the App Router, and list each file in the Files of its deliverable.
- Take the commands from the scripts of `package.json` first.
- `next`, `@next/env`, `eslint-config-next` and the `@next/swc-` packages share one
  release version. Other `@next/` packages may not: some, such as `@next/font`, stop at an
  older version.
- `react` and `react-dom` move into the `peerDependencies` range of the new `next`.

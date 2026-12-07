---
name: nextjs-build-plan
description: "Role note for the plan of a build in a Next.js app: where each change goes in the App Router, where the commands come from, and the packages that move with Next.js."
notes_for: [planner, proposal-author, proposal-review, spec-author]
paths: ["**/app/**", "**/package.json", "**/next.config.*"]
---

# Planning a build in Next.js

- Place each change in the App Router: a screen in `app/<route>/page.tsx`, a shared frame
  in `layout.tsx`, a loading or error state in `loading.tsx` or `error.tsx`, an endpoint in
  `app/<route>/route.ts`, and a form submit in a Server Action. List each such file in the
  Files of its deliverable.
- Take the commands from the scripts of `package.json` first. For a kind with no script,
  copy the module line of `nextjs`, `typescript` or `vitest`, as "Module commands" of
  `planning-builds` lists.

## Packages that move together

- `next`, `@next/env`, `eslint-config-next` and the `@next/swc-` packages share one
  release version: they move together, to the version of `next`.
- Check each other `@next/` package on its registry page before you move it with `next`:
  some, such as `@next/font`, stop at an older version.
- `react` and `react-dom` are inside the range that the `peerDependencies` of the new `next`
  version declare. When they are not, they move to a version inside it.

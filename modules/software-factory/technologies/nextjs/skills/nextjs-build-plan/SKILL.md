---
name: nextjs-build-plan
description: "Role note for the plan of a build in a Next.js app: where each change goes in the App Router, and where the commands come from."
notes_for: planner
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

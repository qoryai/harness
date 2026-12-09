---
name: nextjs-code
description: "Role note for the code of a Next.js app: Server and Client Components, server-only modules, Server Actions, route handlers, request APIs, proxy.ts, public variables and cached routes."
notes_for: [developer, debugger, check-writer, check-review, reviewers]
paths: ["**/app/**", "**/actions/**", "**/proxy.ts", "**/middleware.ts", "**/next.config.*"]
---

# Next.js code

- A component is a Server Component unless its file starts with `"use client"`. Put
  `"use client"` on the smallest component that needs state, effects or browser APIs, not
  on a page or a layout.
- Import `server-only` at the top of each module that reads a secret, a key or the
  database, so that the build fails when a Client Component imports it.
- A Server Action and a route handler take input from outside: validate the input, and
  check the session of the caller before any read or write.
- From Next.js 15, `cookies()`, `headers()`, `draftMode()`, `params` and `searchParams` are
  async: `await` them.
- In Next.js 16, `proxy.ts` replaces `middleware.ts`. Change the file that the app's
  version of Next.js reads, which `package.json` shows.
- A variable whose name starts with `NEXT_PUBLIC_` is part of the code that the browser
  loads. Never put a secret in such a variable.
- A route that shows data of one user is never cached: no static rendering and no shared
  cache for its data.

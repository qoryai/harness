---
name: nextjs-code
description: "Role note for the code of a Next.js app."
notes_for: [developer, debugger, check-writer, check-review, reviewers]
paths: ["**/app/**", "**/actions/**", "**/proxy.ts", "**/middleware.ts", "**/next.config.*"]
---

# Next.js code

- Put `"use client"` on the smallest component that needs it.
- Import `server-only` in each module that reads a secret, a key or the database.
- A Server Action or route handler validates its input and checks the session first.
- From Next.js 15, `await` `cookies()`, `headers()`, `params` and `searchParams`.
- In Next.js 16, change `proxy.ts`, not `middleware.ts`.
- Never put a secret in a `NEXT_PUBLIC_` variable.
- Never cache a route that shows data of one user.

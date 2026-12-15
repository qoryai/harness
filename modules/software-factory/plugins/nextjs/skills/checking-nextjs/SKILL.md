---
name: checking-nextjs
description: Load before you review a change to a Next.js app, after reviewing-changes and judging-findings. Contains what the review reads, the area it covers, the steps, and what is blocking in that area.
---

# Checking Next.js

Load `reviewing-changes` first and `judging-findings` next.

## What the review reads

- `diff`, all of it, and `commit`, the read-only copy of the change: search it with Grep and
  Glob. Read `package.json` for the version of Next.js.
- `repositories`, when it exists: the `diff` and the copy of each other folder of the change.
- `suite_result`: its `output_tail` is the source of a `failing check` proof.
- `previous_findings` and `build_report`, when they exist. A claim in the report is no
  proof.

Run no build and start no server.

## The area

What reaches the browser, what a Server Action or route handler lets a caller do, what is
cached, what the proxy lets through, and what renders differently on the server and in the
browser. Write each finding in the area that you can prove. Write no finding about code that
the change does not touch or newly call.

## Earlier findings

When `previous_findings` exists, repeat or close each finding of this area by its id, as
`judging-findings` lists. Leave the findings of other roles alone.

## Review of Next.js

1. List the changed files of the area, and where each runs: a file with `"use client"`, and
   each module that it imports, reaches the browser.
2. Secrets: a secret that a Client Component reads or imports, a module with a secret and no
   `import "server-only"`, and a secret in a `NEXT_PUBLIC_` variable.
3. Actions and handlers: for each Server Action and route handler that the change adds or
   changes, find the line that validates its input and the line that checks the session of
   the caller before any read or write. A missing line is a finding.
4. Cache: a route or fetch that the change caches or renders statically, and that reads data
   of one user.
5. Proxy: when the change touches `proxy.ts` or `middleware.ts`, or adds a protected route,
   check that the `matcher` covers each protected path.
6. Hydration: a component that renders a different value on the server and in the browser,
   such as `Date.now()` during render, with no guard.
7. The same defect in each file is a separate finding.
8. Write no finding for a red suite. You may cite the lines of `output_tail` that show a
   check fail as the `failing check` of a defect that you name. Prove other defects with a
   `failing input`.

## Blocking in this area

- `blocking`, with a `failing input` traced through the quoted lines: a secret of step 2
  that reaches the browser code; an action or handler of step 3 that a caller with no
  session, or with the session of another user, runs; data of one user that step 4 caches
  and serves to another user; a protected path of step 5 that the matcher skips; or a
  `failing check`.
- `non-blocking`: a render of step 6 that breaks no action of a person; a missing
  validation of step 3 whose input reaches no read or write; a broken rule of the
  repository, with a `broken rule` proof.
- A defect that you cannot prove by reading is `non-blocking`, or you leave it out.

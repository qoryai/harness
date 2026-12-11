---
name: checking-nextjs
description: Load before you review a change to a Next.js app, after reviewing-changes and judging-findings. Contains what the review reads, the area it covers, the steps, what is blocking in that area and the proof it needs, and the check list.
---

# Checking Next.js

Load `reviewing-changes` first and `judging-findings` next. This skill adds the area of the
review of a Next.js app: what it reads, the steps, and how each kind of finding of the area
falls under the definition of `blocking` in `judging-findings`.

## What the review reads

Each value is one of "The values of the review" of `judging-findings`.

- `diff`: the lines that the change adds and removes. Read all of it.
- `commit`: the read-only copy of the change. Search it with Grep and Glob, with its path as
  the folder. Read `package.json` for the version of Next.js, and the imports of each
  changed component: a Client Component pulls in each module that it imports.
- `repositories`, when it exists: the `diff` and the copy of each other folder of the change.
- `suite_result`: the result of the full suite. Its `output_tail`, the last lines of the
  output of the suite, is the source of a `failing check` proof. A red locked check is a
  finding that qory writes.
- `previous_findings`, when it exists, as "Earlier findings" lists.
- `build_report`, when it exists. A claim in it, such as "the action checks the session",
  is no proof. Read the code.

You run no build and start no server. Your proof comes from the lines that you read.

## The area

The `paths` of `nextjs-reviewer` are the files of `app/` and `actions/`, `proxy.ts`,
`middleware.ts`, `next.config.*` and `env.ts`, so a panel step starts this review for a
change in them. The review covers what only Next.js has: what reaches the browser, what a
Server Action or a route handler lets a caller do, what is cached, what the proxy lets
through, and what renders differently on the server and in the browser.

The reviews of the code and of security report some of these too. Write each finding that
you can prove, also when another review may write it as well: you read each of these five
points for every changed file of the area. A bug outside them, a failing test and a
criterion that is not met are outside this area: their reviewers write them. Write no
finding about code that the change does not touch and does not newly call.

## Earlier findings

When `previous_findings` exists, do "Earlier findings" of `reviewing-changes` and
`judging-findings`. This skill narrows their rule to the findings of your role, the area of
this review: repeat or close each of them by its id. Leave the findings of each other role
alone, because the reviewer of that area repeats or closes them, and a report that repeats
or closes them counts as no report.

## Review of Next.js

1. List the changed files of the area. For each, say whether it runs on the server, in the
   browser or in both: a file with `"use client"`, and each module that such a file imports,
   reaches the browser.
2. Secrets in the browser code: look for a key, a token, a database address or a server
   variable that a Client Component reads or imports, a module that holds a secret with no
   `import "server-only"`, and a secret in a variable whose name starts with
   `NEXT_PUBLIC_`.
3. Actions and handlers: for each Server Action and route handler that the change adds or
   changes, find the line that validates its input and the line that checks the session of
   the caller before any read or write. A missing line is a finding.
4. Cache: look for a route or a fetch that the change caches, statically renders or
   revalidates, and that reads data of one user, such as the session, cookies or a user id.
5. Proxy: when the change touches `proxy.ts` or `middleware.ts`, or adds a protected route,
   check that the `matcher` covers each protected path. A path that the matcher skips is
   reachable with no check.
6. Hydration: look for a component that renders a different value on the server and in
   the browser, such as `Date.now()`, `Math.random()`, `window` or the time zone during
   render, with no guard.
7. The same defect in another file of the change is a separate finding for each file.
8. The suite: write no finding for a red suite, because the run writes it. You may cite the
   lines of `output_tail` of `suite_result` that show a check fail as the `failing check`
   of a defect that you name. Prove the other defects with a `failing input`.

## Blocking in this area

These lists sort the kinds of finding of this area under the definition of `blocking` in
`judging-findings`, and add nothing to it. Write the proof as the request or the render,
the lines that it reaches, and the result.

- `blocking`, with a `failing input` traced through the quoted lines: a secret of step 2
  that reaches the browser code; an action or handler of step 3 that a caller with no
  session, or with the session of another user, runs; data of one user that step 4 caches
  and serves to another user; a protected path of step 5 that the matcher skips; or a
  `failing check`.
- `non-blocking`: a render of step 6 that differs between the server and the browser and
  breaks no action of a person; a missing validation of step 3 whose input reaches no read,
  write or call; a break of a rule of the repository, with a `broken rule` proof that
  quotes the file and the line of the rule.
- A defect that you cannot prove by reading is `non-blocking`, or you leave it out.

## Check list

- You listed each changed file of the area, and where it runs.
- Each module that a Client Component of the change imports is checked for secrets.
- Each Server Action and route handler of the change has its validation and its session
  check, or a finding.
- Each cached or static route of the change is checked for data of one user.
- Each protected path of the change is checked against the matcher of the proxy.
- Each component of the change is checked for a value that differs between the server and
  the browser.
- Each defect is a separate finding, with a proof that repeats it.
- No finding is for a red suite, a failing test or a criterion.
- Each open finding of this area in `previous_findings` is repeated with its `id` while it
  is still true, and closed in `closes` otherwise.

---
name: checking-code
description: Load before you review the code of a change, after reviewing-changes and judging-findings. Contains what the review reads, the area it covers, the steps, what is blocking in that area, and the check list.
---

# Checking code

Load `reviewing-changes` first and `judging-findings` next.

## What the review reads

- `diff`: read all of it, and each file of the diff in the copy at `commit`.
- `repositories`, when it exists: the `diff` and the copy of each other folder of the change.
- `build_report`, when it exists: a claim in it is no proof.

## The area

Every file of the change that is not a test file, a fixture or a test setup. Also a security
hole, data loss or a secret in a test file, a fixture or a test setup, such as a real key in
a fixture, and a stand-in there that production reaches. Never judge whether a change was
asked for, except a package that moved, as `managing-dependencies` lists. When a bug also
breaks a criterion, write the cause in the code. When the change skips, deletes or loosens a
failing test, write the bug in the code under that test. Where the spec and a newer
criterion differ, the criterion applies: code that follows the criterion and not the spec is
no bug.

## Review of the code

1. Read the whole diff. For each hunk, read the whole changed function or block in the
   copy.
2. For each changed signature, return value, error or default, Grep the copy for its
   callers. A caller that the change breaks is a bug.
3. Bugs: an empty input, one item, the limit and the limit plus one; an error that the code
   misses or drops; a wrong order of steps or a wrong state; a retry that repeats a side
   effect; a resource that stays open; time zones and locales.
4. Security holes: an input that reaches a query, a command, a path, a template or the
   address of a fetch; a new entry point with no access check; a secret in the code or in a
   log; a setting that widens access.
5. Data loss: a migration or a write that drops, truncates or overwrites data; a delete
   with a wider scope than its rule; a step that cannot be undone and has no guard.
6. Stand-ins: when the change adds or uses a stand-in for an outside system, such as a
   payment service, find how the repository builds and starts production. Follow the code
   from there to the line that picks the real system or the stand-in. Look for a stand-in
   that runs when a setting is missing or has an unknown value; one that a request can pick,
   by its address, a header, a cookie or a field; one that a production file of the
   repository turns on or points to; and a page, route or address of a stand-in that answers
   in production with no switch. A stand-in that runs only with a setting that no production
   file sets is no finding.
7. The same defect in another place of the change is a separate finding for each place. A
   defect in code that the change does not touch and does not newly call is no finding.

## Blocking in this area

- `blocking`: a bug of step 2 or 3 that breaks an acceptance criterion, with a `failing
  input` or a `failing check`; a security hole of step 4 or data loss of step 5, also in a
  test file, a fixture or a test setup, with any proof; a stand-in of step 6, with a
  `failing input`: the settings or the request, traced to the stand-in; a package that
  moved, as `managing-dependencies` lists.
- `non-blocking`: a bug of step 2 or 3 that breaks no acceptance criterion. Also, with a
  `broken rule` proof that quotes the file and line of the rule when a file of the
  repository contains it, such as a style guide: dead code that the change adds, an unclear
  name, duplicated code, a missing comment on a limit, and a break of such a rule.
- A bug that you cannot prove by reading is `non-blocking`, or you leave it out.

## Check list

- Each changed signature, return value, error and default has its callers checked.

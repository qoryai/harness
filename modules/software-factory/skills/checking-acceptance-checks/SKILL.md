---
name: checking-acceptance-checks
description: Load before you report the acceptance checks you wrote, and before you review them. Contains what a review of the checks reads, the steps of the review, the findings for a file outside the lock, a changed test setup, a skip mark and a call to an outside host, and the check list for writer and reviewer alike.
---

# Checking acceptance checks

A writer works through the check list before it reports. A reviewer does the section
"Review of the checks", then the check list, and reads the checks against the acceptance
criteria, the build plan and the records of their runs.

## What the review reads

The work is the draft `acceptance-lock.json` at the top of the artifact folder, the file of
each entry of its `checks` and `support` in the working folder, and the writer's report,
with one item per check that it wrote or kept under "Checks:". Each item of a check that it
wrote has the id of the record of the last run of that check, `.reports/runs/<id>.json` of
the artifact folder, and the output of its command is in the file of the record's `logs`.
Only the checks script writes those records, and the folder has only those of the runs in
this session. A run of an earlier session has no record there, and its report, such as one
in the build ledger, is no evidence of how a check ran.

No checks script reads the draft before the review: it has no `sha256` until `lock` fills
it, after the review. This document is no Markdown document of
`artifact-text`: skip the section "A Markdown document" of `reviewing-drafts`.

The reviewer reads files only, so the run passes the real changes under "Changed paths:":
the output of `git status --porcelain --untracked-files=all` and of `git diff --name-only
--no-renames <start commit>`, run in the working folder before each review, with no line of
a path under `.qory/`. A path of a `git status --porcelain` line is the text after its two
status characters and a space, and a rename lists both of its paths.

In this review, the mark `break` on every finding means that the run must not push the lock
while the finding is left, not what `reviewing-drafts` defines for it.

## Review of the checks

In change mode, a check that the writer's report lists as kept for a changed criterion has
no run in this session. Judge it against the criterion's new words: when it does not test
them as they stand, that is a finding marked `writer`, `no direction` and `break`, and the
writer writes a new check of the criterion.

A check that the writer's report lists as `- <id>: kept: <why>` is a locked check that the
writer did not change, or a new check whose entry has `"already_met": true`. Judge the why
against the goal of the criterion, not against the form of the check:

- For a cause of the run, the "Fix first:" line of the finding or point that names the
  criterion is in your input. The why holds when the check tests what the criterion asks,
  and the finding or point is about the code, not about the check. Such a check runs on the
  start commit after `lock`.
- For `kept: the start commit already meets <id>: <what the writer checked>`, the check did
  not fail on the start commit. The claim holds when the check tests what the criterion
  asks, and the code of the start commit already does it: read that code, and the records
  of the runs of the check in this session. An entry with `"already_met": true` whose
  check the report does not list with this claim is a finding marked `writer`, `no
  direction` and `break`, and so is such a check that would pass whatever the code does.

A why that does not hold is a finding marked `writer`, `no direction` and `break`: the
writer writes the check again. A kept check closes no finding and answers no point.

With the line "The check of <id> gave two results on the start commit.", you get the lines
that both runs printed for that check. A check must give one result for one commit. Read
the check and those lines for what differs between the runs, such as a time, an order, a
port or a file that an earlier run left. A check whose result depends on it is a finding
marked `writer`, `no direction` and `break`.

1. Before you read the checks, list what a person asked for in the ticket, the notes, a
   person's answer to a question about a criterion, and the newest approved acceptance
   criteria. A quote that differs from its source is a finding.
2. `lock` checks that each criterion planned as `Tests` has an entry under `checks`, and
   each entry such a criterion, and returns a break to the writer, so it is no finding.
3. Each entry's `path` is the Check cell of a row of the build plan whose Criteria cell
   lists the criterion. A check path is a relative path with no space and no `.` or `..`
   part, whose file name has an extension, such as `tests/export.test.ts`; `n/a`, `none`,
   `-`, `TBD` and a scenario id are none. The check scope of that row is its Check path, and
   each folder of its Files that is the first folder of the Check path or lies below it
   (`src/` and `src/test/resources/` for `src/test/java/x/FooTest.java`), unless the folder
   contains a Files entry of any row that is a file and no Check path, such as `src/` with
   `src/a.ts`; a Check path with no folder adds none. A code folder that contains its check,
   such as `src/export/` for `src/export/export.test.ts`, is in scope, and `check-reviewer`
   reports a write there to code under test. Each other path of "Changed paths:", but a
   Result file of a row of `## Commands` in the build plan, is a new helper or fixture below
   a folder of the check scope of such a row. A change to code under test, also one that the
   Files of the row list, to a file of another row, or to a file that exists and is no check
   is a finding marked `writer`, `no direction` and `break`.
4. Each check states the outcome of its criterion as an assertion. A test of another
   outcome, a test that passes whatever the code does, and a test that a later change that
   meets the criterion would fail, such as one that reads a private detail, are findings.
5. Each check fails on the start commit for the right reason. In the log of the record of
   its item, an assertion of the check failed because the outcome is missing. A green run
   and a failure from an error of the check itself, such as a syntax error or a wrong
   import, are findings marked `break`. `run locked` runs each new check on the start
   commit again after the lock, so a record whose values differ from the entry is no
   finding. An entry with `"not_run": "branch-commits"`
   has no run and no record: the checkout can have Build's commits, and Verify runs the
   check first. Its report item has the form "not run: Build's commits possible". A missing
   record and no failure on the start commit are no finding for such an entry. Nor are they
   for a kept check: judge its why as above. An entry with `"already_met": true` has a
   green run on the start commit and no failure there: judge its claim as above.
6. The files outside the lock: the command of a check runs, or a check imports, only the
   code under test, the locked checks, the files under `support` and the files that the
   lock leaves free. The lock leaves free each file of the start commit that is a file of a
   test tool, such as a config of the test runner, a dependency list or a lockfile, or that a
   Files cell of the build plan names or holds as a folder. A file that "Changed paths:"
   lists as new is no file of the start commit. Another file of the
   repository whose only use is the tests, such as a helper, a fixture or a setup file, that
   the command runs or a check imports, and that the draft lists neither as a check nor
   under `support`, is a finding marked `writer`, `no direction` and `break`: a later step
   could change that file and turn the locked check green with no change to the code. A
   `support` entry that is a file of a test tool of the start commit, and that the newest
   lock does not hold, is a finding marked `writer`, `no direction` and `break`: `lock`
   refuses it. This holds also when a note or a line that starts with "Fix first:" asks to
   lock it. A `support` entry that a Files cell names or holds is no finding: `lock` refuses
   it unless an earlier writer left it, and asks for such a file.
7. The test setup: a check whose command or whose files change the setup of the tests is a
   finding marked `writer`, `no direction` and `break`. Such a change is a flag or a
   variable in the command that the targeted row of the check's path lacks, a check
   that writes to a setup file or a config of the test runner, or a changed file that sets
   up the tests of other files.
8. The marks: a test of a check with a skip, xfail or only mark, or the runtime's
   equivalent, such as `test.skip`, `it.only`, `xit`, `@pytest.mark.skip`,
   `@pytest.mark.xfail`, `t.Skip()` or `@Disabled`, is a finding marked `writer`,
   `no direction` and `break`. A locked check with such a mark shows nothing about its
   criterion.
9. `lock` checks that each check path matches the Test files of exactly one targeted row of
   the build plan, writes that row's command, and returns a break to the writer, so it is no
   finding.
10. A note or a line that starts with "Fix first:" that concerns the checks is applied,
    except a request to lock a file that the lock leaves free, as rule 6 lists. A "Fix
    first:" line of a cause whose check the writer kept, with a why that holds, needs no
    change of the check. A change that nobody asked for is a finding.
11. A call of the code under test to a service on an outside host, such as error reporting,
    a shop or a captcha, that a check does not stub is a finding. Read the check, the code
    that it runs and the log of its run for such a call. Mark it `writer`, `no direction` and
    `break` when the files of the check can stub the call, such as with a mock or a route of
    the browser. When only a variable in the command or a setup file could stub it, as for a
    call of the app's server or build, mark it `writer`, `no direction` and `no break`.

Verify runs each locked check a second time, in a copy of the checkout. In the copy, each
file that the build adds, changes or deletes in the folder of a locked file, or below it, is
put back as on its base commit, unless it is locked or a Files cell of the build plan names
it or holds it as a folder. Each file that a Files cell names or holds, and each file outside
those folders, keeps the change of the build. So no finding rests on a put-back of such a
file.

## Check list

- Each check is at its Check path, and each new helper or fixture is below a folder of the
  check scope of the same row.
- Each check states its criterion's outcome as an assertion, and calls the code as its users
  do.
- Each check failed on the start commit because its outcome is missing; or it has
  `"not_run": "branch-commits"`, and it did not run; or it is kept, or has `"already_met":
  true`, with a why that holds.
- The command runs, and the checks import, no file whose only use is the tests that the
  draft does not list as a check or under `support`, other than a file that the lock leaves
  free.
- `support` has no file of a test tool that the lock leaves free, unless the newest lock
  holds it.
- No check or command changes the setup of the tests.
- No test has a skip, xfail or only mark, nor the runtime's equivalent.
- No check reaches a service on an outside host that the code under test calls.
- `criteria.version` is the approved version, `start_commit` is the start commit, and the
  draft has no `sha256` and no `repository`.
- No check and no report contains a secret.
- Each finding has its three marks, and is plain text with no backticks and no asterisks.

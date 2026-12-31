---
name: checking-acceptance-checks
description: Load before you report the acceptance checks you wrote, and before you review them. Contains what a review of the checks reads and the steps of the review.
---

# Checking acceptance checks

A writer works through "Review of the checks" before it reports, and a reviewer does it.

## What the review reads

The draft `acceptance-lock.json` at the top of the artifact folder, the file of each of its
`checks`, and the writer's report, with one item per check under "Checks:". An item of a
check that the writer wrote has the id of the record of its last run,
`.reports/runs/<id>.json` of the artifact folder, with the output in the file of its `logs`
and the test results in those of its `result_files`.
Only the checks script writes those records, for the runs of this session; no report is
evidence of how a check ran. Skip "A Markdown document" of `reviewing-drafts`.

"Changed paths:" holds the output of `git status --porcelain --untracked-files=all` and of
`git diff --name-only --no-renames <start commit>`, run in the working folder before each
review, with no line of a path under `.qory/`. A path `<name>: <path>` is in the folder
`<name>` of your line "Folders:".

Here `break` means that the run must not push the lock while the finding is left.

In the review file, a finding on a check also has the member `file`: the `path` of its entry,
after `<repository>: ` when the entry has a `repository`. The run lets the writer change each
check in that file.

## Review of the checks

Each finding below marked `writer`, `no direction` and `break` makes the writer write the
check again.

In change mode, a check kept for a changed criterion that does not test its new words is
such a finding.

A check listed as `- <id>: kept: <why>` is a locked check that the writer did not change, or
a new check whose entry has `"already_met": true`. A why that does not hold is such a
finding:

- For a cause of the run, the why holds when the check tests what the criterion asks, and
  its "Fix first:" line is about the code, or weakens what the criterion asks.
- For `kept: the start commit already meets <id>: <what the writer checked>`, the claim
  holds when the check tests what the criterion asks, and the code of the start commit
  already does it: read that code and the records of the runs. An entry with
  `"already_met": true` whose check the report does not list with this claim, or whose
  check would pass whatever the code does, is such a finding.

With the line "The check of <id> gave two results on the start commit.", you get the lines
that both runs printed. Find in them what the result depends on, and judge it by step 8.

1. A quote of a person or a criterion that differs from its source is a finding.
2. Each entry's `path` is the Check cell of a row of the build plan whose Criteria cell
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
   a folder of the check scope of such a row. With "Fast track: the plan is the approved
   proposal.", each `path` is that of a locked check or a new path that one targeted row of
   the proposal's `## Commands` matches; a row that lists a file also matches a new path in
   the same folder whose name is the same from its first dot. A change to code under test, to a
   file of another row, or to a file that exists and is no check is a finding marked `writer`, `no
   direction` and `break`.
3. Each check states the outcome of its criterion as an assertion. A test of another
   outcome, a test that passes whatever the code does, and a test that reads a private
   detail are findings. A value that a check asserts and that differs from its criterion is
   a finding marked `writer`, `no direction` and `break`: the check does not test the
   criterion. So is a check that takes the value that the work must reach only from a file
   that the work changes, such as a version from a manifest: it passes before the work too.
   In a check that the writer wrote, a hardcoded value that has a source in the project is a
   finding marked `writer`, `no direction` and `no break`. A value that the work must reach
   is no such finding when it stands once, in one constant of the check or of a shared
   helper. A version asserted as the lowest one does not differ from its criterion.
4. Each check fails on the start commit because the outcome is missing, as the log or the
   results of its record show. A green run and a failure from an error of the check itself are
   findings marked `break`. A check that opens the app fails at the freeze when no app runs
   there: that is no error of the check. When it passes, it is `already_met` like any other
   check. A record whose values differ from the entry is no finding. A missing record and no
   failure on the start commit are no finding for an entry with `"not_run":
   "branch-commits"`, nor for a kept check. Judge an entry with `"already_met": true` as above.
   The `observed` line of each entry is true of its check, in the member's words, and
   covers only the entry's criterion. In an entry that the writer wrote, it is how the
   check tests the criterion, and no result. A line that is not is a finding marked
   `writer`, `no direction` and `no break`.
   With `QORY_STEP_OUTPUT` set, a check that the writer wrote puts its result, one
   sentence of how it tested the criterion and what came out, in the file
   `<criterion>.txt` of that folder, and a picture in `<criterion>-<n>.png` when it opens a
   screen, both before it judges the result. The sentence covers only the entry's criterion.
   An error in writing these files or in taking the picture does not fail the check, and an
   error in the measurement does. A check that differs is a finding marked `writer`,
   `no direction` and `no break`. A result in the text that the check does not measure in
   the run, such as a number typed in, is a finding marked `writer`, `no direction` and
   `break`.
5. A check whose command or files change the setup of the tests, such as a flag or a
   variable in the command that the targeted row lacks, is such a finding. So is a check
   that stops without `QORY_APP_ADDRESS` though the project's test config has an address.
6. A test of a check with a skip, xfail or only mark, such as `test.skip`, `it.only`, `xit`,
   `@pytest.mark.skip`, `@pytest.mark.xfail`, `t.Skip()` or `@Disabled`, is such a finding.
7. A note or a "Fix first:" line that concerns the checks is applied, except for a kept
   check whose why holds. A check that follows a line which weakens what the criterion asks
   is such a finding. A change that nobody asked for is a finding.
8. A check whose result can change with no change to the code is such a finding: it goes red
   later by itself. Its result depends, for example, on the time, randomness, the order of
   the tests, a sleep, a port, a file that an earlier run left, or what an outside host
   answers at the time of the run. Test files run at the same time, so a check whose
   temporary folder has a fixed name, or that shares a folder or file that it writes, or a
   port that it listens on, with another test file, is such a finding too. A check that
   compares with a fixed date, or with the state of a live service on a fixed past day, is
   no such finding. A check that a later ordinary change of the project makes fail, such as
   an update of another package, is such a finding: one that compares with a copy, a hash or
   a count of the state before the change, or with an exact version in place of the lowest
   one. A "Fix first:" line on such a check weakens no criterion. A call of the code to an
   outside host that the files of the check cannot stub is a finding marked `no break`.
9. No check and no report contains a secret.

`lock` checks the path, the command and the criteria of each entry, and no finding rests on
a put-back of Verify's second run.

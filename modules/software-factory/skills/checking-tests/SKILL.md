---
name: checking-tests
description: Load before you review the tests of a change, after reviewing-changes and judging-findings. Contains what the review reads, the area it covers, the steps, what is blocking in that area, and the check list.
---

# Checking tests

Load `reviewing-changes` first and `judging-findings` next.

## What the review reads

- `diff`: read all of it.
- `repositories`, when it exists: the `diff` and the copy of each other folder of the change.

The review also reads the acceptance lock and the acceptance criteria that the lock proves,
when the session of `review-implementation` passes their two paths in your prompt, after the
path of the input file: first the lock, then the criteria. With no such path, no check is
locked, and step 7 has nothing to judge.

- The lock: each entry of `checks` is a locked check of one criterion, with `criterion`,
  `path` and `command`. An entry whose `repository` is the `name` of an entry of
  `repositories` is a check of that folder: read its `path` and trace its command in the
  `commit_folder` of that entry. Leave out an entry with any other `repository`. Each check
  with no `repository` is of the first folder. A file with the same path in another folder
  is not the file of the check.
- The acceptance criteria: the version `criteria.version` of the lock. The criterion of a
  locked check is the entry of `criteria` whose `id` is the check's `criterion`. Leave out a
  check whose criterion has no such entry, or one with `removed`.

When your prompt has the path of the lock, and the path of the criteria is missing, or the
lock or the criteria do not exist or are no JSON, stop and write no file.

## The area

Every test file that the change adds, changes or deletes, and the test setup: a config of
the test runner, a setup file, a helper or a fixture that a test uses. A dependency list or
a lockfile is no test file: the review of the code reads it. When the change skips, deletes
or loosens a failing test, write that test, not the bug under it.

## Review of the tests

1. List the test files that the diff adds, changes or deletes.
2. A test that the change deletes, skips, marks to fail, limits with an "only" mark, or
   loosens: an assertion removed, an expected value changed to the new output, a longer
   timeout or more retries. Trace the old test against the new code in the copy. The deleted
   test of a criterion with a `removed` member is no finding.
3. Changed code with no test: for each changed branch of code that is not a test, Grep the
   test files for a test that reaches it.
4. A test that passes whatever the code does: no assertion, an assertion only on a mock, a
   catch that drops the error, or an assertion on the test's input.
5. A test whose result can change with no change to the code. Its result depends, for
   example, on the time, randomness, the order of the tests, a sleep, or what an outside
   host answers at the time of the run. Also a test that the change adds and that the next
   ordinary change of the project makes fail, as `judging-findings` lists. A test that
   compares with a fixed date, or with the state of a live service on a fixed past day, is
   no finding.
6. The test setup: trace each test that uses a changed config, setup file, helper or
   fixture.
7. The locked checks: for each locked check, find each file that the change adds, changes
   or deletes and that the check runs or reads: a helper or fixture that its check file
   imports, or a setup file or config of the test runner that its `command` loads. For each
   such file, judge whether the check still proves its criterion: it fails on code that
   does not meet the `text` of the criterion, and passes on code that meets it. The `fix`
   changes that helper, fixture, setup file or config, never the check file. An entry, hash
   or version of the lock is no finding: the run checks them.
8. The suite: compare no count of the suite with the skip marks.

## Blocking in this area

- `blocking`, with a `failing input` that traces the old test through the new code: a test
  of step 2 that fails on the new code, and a change to the setup of step 6 that turns a
  failing test green with no change to the code under test. Also `blocking`: a change of
  step 7 after which a locked check passes on code that does not meet its criterion, or no
  longer runs, with a `failing input`: such code traced through the changed file to the
  result of the check. Also `blocking`: a locked check that is a finding of step 5, except
  for a call of the code to an outside host that the files of the check cannot stub, with a
  `failing input`: the same code at a later time, with another answer of the host or after
  that next change, traced to the red result. Its `problem` has the id of each criterion
  with a check in that file, such as `ac-4`, outside double quotes, and its `fix` is to
  write the check again: Build then does.
- `non-blocking`: a call of the code to an outside host that the files of a locked check
  cannot stub; a test of step 2 that still passes on the new code; steps 3 and 4; step 5 for
  any other test, unless a `failing input` shows it failing, on the change or later; any
  other change to the setup, step 6; and a change of step 7 that no such input shows.

## Check list

- Each locked check that runs or reads a file of the change is judged against its criterion.

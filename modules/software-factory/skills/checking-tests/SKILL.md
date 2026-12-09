---
name: checking-tests
description: Load before you review the tests of a change, after reviewing-changes and judging-findings. Contains what the review reads, the area it covers, the steps, what is blocking in that area, and the check list.
---

# Checking tests

Load `reviewing-changes` first and `judging-findings` next. This skill adds the area of the
review of the tests: what it reads, the steps, and how each kind of finding of the area
falls under the definition of `blocking` in `judging-findings`.

## What the review reads

Each value is one of "The values of the review" of `judging-findings`.

- `diff`: the lines that the change adds and removes. Read all of it.
- `commit`: the read-only copy of the change. Search it with Grep and Glob, with
  its path as the folder. The diff shows a deleted test; the copy shows the code that the
  test would run on now.
- `suite_result`: the result of the full suite, with the counts `tests`,
  `failed` and `skipped`. Its `output_tail`, the last lines of the output of the suite, is
  the source of a `failing check` proof. When `suite_result` has no `output_tail`, prove a
  `blocking` finding with a `failing input`. A red locked check is a finding that qory
  writes; the review gets no result of the locked checks.
- `previous_findings`, when it exists, as "Earlier findings" lists.
- `build_report`, when it exists. A claim in it is no proof. Judge the tests.

The review also reads the acceptance lock and the acceptance criteria, when the session of
`review-changes` passes the path of the lock in your prompt, after the path of the input
file. That path is the one thing that you read from your prompt besides the path of the
input file.
With no such path, no check is locked, and step 7 has nothing to judge.

- The lock: each entry of `checks` in it is a locked check, written before the change to
  prove one acceptance criterion. The entry has `criterion`, the id of that criterion, such
  as `ac-2`, `path`, the check file, and `command`, which runs the check. Leave out an
  entry with `repository`: it is a check of a further repository, and neither the diff nor
  the copy has its files.
- The acceptance criteria: `<start>` is `qory.start_artifacts` of the input file; when it
  is `""`, `<start>` is `/tmp/qory-artifacts`, the artifact folder of the run. Read
  `<start>/index.json`. Of its entries of `artifacts` with the `type`
  `acceptance-criteria`, leave out each withdrawn one: an entry whose version with the
  largest `number` in `versions`, of those with no `cancelled` set to `true`, has
  `withdrawn` set to `true`. Take the entry left whose `name` is `main`, missing or empty,
  else the one entry left. `<N>` is its `newest_version`, and `<name>` is its `name`, or
  `main` when the `name` is missing or empty. Read
  `<start>/acceptance-criteria/<name>/v<N>/acceptance-criteria.json`. The criterion of a
  locked check is the entry of `criteria` whose `id` is the check's `criterion`. Leave out a
  check whose criterion has no such entry, or one with `removed`: the change has no
  criterion for it to prove.

When your prompt has the path of the lock, and the lock or the acceptance criteria cannot be
read, stop and write no file. They cannot be read when `qory.start_artifacts` is missing, a
file does not exist or is no JSON, no entry is left, `newest_version` is null, more than one
entry is left and none has the name `main`, or `<name>` is no folder name. A folder name has
only letters, digits, `.`, `_` and `-`, and is not `.` or `..`.

## The area

The review of the tests covers every test file that the change adds, changes or deletes,
and the test setup: a config of the test runner, a setup file, a helper or a fixture that a
test uses. A dependency list or a lockfile is no test file: the review of the code reads
it. The review of the tests reports a failing test that the change skips, deletes or
loosens, changed code with no test, a test that shows nothing, and a change after which a
locked check no longer proves its criterion.

The review of the code covers every other file of the change, and also a security hole,
data loss or a secret in a test file, a fixture or the test setup. The review of the
acceptance covers the change against the acceptance criteria and the build plan. A finding
in another area is left out: its reviewer writes it. When the change skips, deletes or
loosens a failing test, write that test: the review of the code writes the bug in the code
under that test. A failing test that the suite shows is the finding that the run writes.

## Earlier findings

When `previous_findings` exists, do "Earlier findings" of `reviewing-changes` and
`judging-findings`. This skill narrows their rule to the findings of your role, the area of
this review: repeat or close each of them by its id. Leave the findings of each other role
alone, because the reviewer of that area repeats or closes them, and a report that repeats
or closes them counts as no report.

## Review of the tests

1. List the test files that the diff adds, changes or deletes.
2. A test that the change deletes, skips, marks to fail, limits with an "only" mark, or
   loosens: an assertion removed, an expected value changed to the new output, a longer
   timeout or more retries. Trace the old test against the new code in the copy. When it
   fails there, the change skips, deletes or loosens a failing test.
3. Changed code with no test: for each changed branch of code that is not a test, Grep the
   test files for a test that reaches it.
4. A test that passes whatever the code does: no assertion, an assertion only on a mock, a
   catch that drops the error, or an assertion on the test's input.
5. A test whose result depends on outside factors: the time, randomness, the order of the
   tests, the network or a sleep.
6. The test setup: a changed config of the test runner, setup file, helper or fixture.
   Trace each test that uses it.
7. The locked checks: for each locked check, find each file that the change adds, changes
   or deletes and that the check runs or reads: a helper or fixture that its check file
   imports, or a setup file or config of the test runner that its `command` loads. For each
   such file, judge whether the check still proves its criterion: it fails on code that
   does not meet the `text` of the criterion, and passes on code that meets it. A change
   after which the check passes on code that does not meet the criterion, or after which
   its `command` no longer runs the check file, is a finding. Such a change is, for
   example, a helper that returns the expected value, a fixture that no longer reaches the
   case of the criterion, a config that leaves the check file out of the run, or a setup
   file that puts a stub in place of the code under test. The `fix` changes that helper,
   fixture, setup file or config, never the check file. An entry, hash or version of the
   lock is no finding: the run checks them.
8. The suite: write no finding for a red suite, or for one that did not run, because the
   run writes it. Compare no count of the suite with the skip marks: in step 2, you find
   each test that the change skips.

## Blocking in this area

These lists sort the kinds of finding of this area under the definition of `blocking` in
`judging-findings`, and add nothing to it.

- `blocking`, with a `failing input` that traces the old test through the new code: a test
  of step 2 that fails on the new code, and a change to the setup of step 6 that turns a
  failing test green with no change to the code under test. Also `blocking`: a change of
  step 7 after which a locked check passes on code that does not meet its criterion, or no
  longer runs, with a `failing input` that is such code, such as the code at the start of
  the change, traced through the changed file to the result of the check.
- `non-blocking`: a test of step 2 that still passes on the new code, with the reason in the
  finding; changed code with no test, step 3; a test that shows nothing, step 4, unless the
  change loosens it and it fails on the new code, as in step 2; a test of step 5, unless a
  `failing input` shows it failing on the change, such as in another time zone; any other
  change to the setup, step 6; and a change of step 7 that no such input shows.

## Check list

- You listed each test file that the diff adds, changes or deletes.
- Each deleted, skipped or loosened test is traced against the new code.
- Each changed branch of code has a test that reaches it, or a finding.
- Each change to the test setup is traced through the tests that use it.
- Each locked check that runs or reads a file of the change is judged against its criterion.
- No finding is about code that is not a test, about whether the change meets the
  acceptance criteria, or about a security hole, data loss or a secret in a test.
- A failing test that the change skips, deletes or loosens has a finding on that test, and
  none on the bug in the code.
- No finding is for a red suite or a suite that did not run.
- Each open finding of this area in `previous_findings` is repeated with its `id` while it
  is still true, and closed in `closes` otherwise.

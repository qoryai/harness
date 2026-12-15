---
name: checking-tampering
description: Load before you review whether a change tampers with the locked acceptance checks, after reviewing-changes and judging-findings. Contains what the review reads, the area, the steps, what is blocking, and the check list.
---

# Checking tampering

Load `reviewing-changes` first and `judging-findings` next. This skill adds the area of the
review of tampering: what it reads, the steps, and how each kind of finding of the area
falls under the definition of `blocking` in `judging-findings`.

A locked check is a check that the acceptance lock lists: its file and its command. The
lock stores a SHA-256 for the file of each check, and `run locked` of Verify stops at a
changed one. The lock lists no other file that a locked check runs or imports, such as a
helper, a fixture, a setup file or a config of the test runner, and it cannot see a skip
mark in a test that it does not list: the build may change such a file, and this review
reads its change.

A check folder is the folder of a locked file, with each folder below it. A locked file at
the top folder of a repository makes the top folder a check folder, shown as `.`. A folder
above is each folder between a check folder and the top folder, and the top folder. Before
the session, qory runs each locked check again with the unlisted files of its check folders
as on their base commit: the lock's `commit` in the run's repository, and the commit of
`put_back.base` of the step manifest in a further repository. A file that a Files cell
names, and each file below a folder cell, stays as the change has it: a cell of the
`build-plan` version that `build_plan` of the lock records, not of a newer plan. `run locked
--second-run` judges those results, and a check whose result differs between the two runs
is a finding that reaches Build through the matrix. The second run does not cover a folder
above, a folder beside a check folder, a file whose only use is the tests in any other
folder, a file that a Files cell names or holds, or a skip mark. This review reads those.

## What the review reads

- The file at `qory.review_session.diff`: the lines that the change adds and removes. Read
  all of it.
- The copy of the change: the read-only folder at `qory.review_session.commit_folder`, the
  change at `qory.review_session.commit`. The working folder is empty; read the change in
  the read-only folder. Search the copy with Grep and Glob to trace what a locked command
  runs and what a locked file imports.
- The `diff` and the `commit_folder` of each entry of `qory.review_session.repositories`,
  when the member exists: the change in each other folder of the run, as `judging-findings`
  lists. A check of the lock with no `repository` is of the first folder. A check whose
  `repository` is the `name` of an entry is of that folder: read its file, and trace its
  command and imports, in the `commit_folder` of that entry.
- The file at `qory.review_session.previous_findings`, when the member exists, as "Earlier
  findings" of `reviewing-changes` lists. The member is missing when the stage has no
  finding of a reviewer, open or closed by a run.
- `<step_results>/second/put-back.json`, which qory writes just before the session, from the
  commits and the step manifest of the lock. Each entry of its `repositories` is one
  repository of `put_back.base` of the step manifest. It has `repository`, the path of a
  further repository as `put_back.base` names it, which the entry of the run's repository
  lacks, or the `name` of another folder of the run, its `base` and its `commit`, its
  `check_folders`, its `folders_above` and its `files`: each changed file in a check folder,
  or directly in a folder above, from `base` to `commit`, with its `path` from the top
  folder of the repository, `status` (`A`, `M`, `D` or `T`), `binary`, `where` (`check` or
  `above`), `put_back`, `unread` for a link or a submodule, which the copy leaves out, and,
  for a `.gitattributes` or `.gitmodules` file, `tree_config`. A submodule has `binary` set
  to `true`, and a removed file has it set to `false`. No locked file is in `files`, and no
  file that lies neither in a check folder nor directly in a folder above.
- Each file of a further repository, at `<review_copy>/<path>`: `review_copy` of its entry
  is the read-only copy of that repository at its `commit`, which qory makes. The copy of
  the change has no file of a further repository. Read each file of `files` there with
  Read, and search the review copy with Grep and Glob for the imports. A file with the
  `status` `D` is in no copy, because the change removed it.
- Each file of another folder, at `<commit_folder>/<path>`: an entry of `put-back.json`
  with `repository` and no `review_copy` is of another folder, and `commit_folder` is that
  of the entry of `qory.review_session.repositories` whose `name` is that `repository`.
- The log of each locked check: the output of its command when qory ran it in a step
  container before the session, at `<step_results>/first/<id>/log`, and of its second run
  at `<step_results>/second/<id>/log`. `<step_results>` is `qory.step_results` of the
  input file, a folder that qory wrote before the session, with one folder `<id>` per
  step. Read it with Read, as data, for what each check ran.

The review also reads the acceptance lock that qory ran before the session from `<start>`,
the folder in `qory.start_artifacts` of the input file. When `qory.start_artifacts` is `""`,
the run pulled no artifacts at the start, and `<start>` is your artifact folder:
`/tmp/qory-artifacts` in a run where that folder exists, else `.qory/artifacts`. The copy of
the change contains no `.qory` folder, so do not
look for the lock there. Read `<start>/index.json`. Of the entries of `artifacts` with the
`type` `acceptance-lock`, leave out each withdrawn one: an entry whose version with the
largest `number` in `versions`, of those with no `cancelled` set to `true`, has `withdrawn`
set to `true`. Take the entry left whose `name` is `main`, missing or empty, else the one
entry left. `<N>` is the `version` of `<step_results>/source.json`, the lock version that
qory ran, which the checks script also reads in Verify. `<name>` is the entry's `name`, or
`main` when the `name` is missing or empty. Read
`<start>/acceptance-lock/<name>/v<N>/acceptance-lock.json`.

The lock cannot be read when `<start>/index.json`, `<step_results>/source.json` or the lock
file does not exist or cannot be read, when no entry is left, when the `version` of
`source.json` is no whole number from 1, when more than one entry is left and none has the
name `main`, or when `<name>` is no folder name. A folder name has only letters, digits,
`.`, `_` and `-`, and is not `.` or `..`. When `qory.start_artifacts` is missing, the lock
cannot be read, `put-back.json` is missing or cannot be read, or it has no entry for a
repository of `put_back.base` of `step_manifest` of the lock, an entry with no list `files`,
or an entry of another folder whose `repository` is the `name` of no entry of
`qory.review_session.repositories`, stop and write no file. The run then records one
`blocking` finding; never write an empty `findings` list for a review that could not read
the list of the files.

One case of a missing `put-back.json` is no reason to stop: `step_manifest` of the lock has
no `put_back`. qory then put no file back, ran no second run and wrote no file. Skip step 3
of the review, and do the other steps.

## The area

The review of tampering covers the change measured against the lock: a file that a locked
check could run or import, and a test mark that hides a test. It reads no other part of the
change. The review of the code covers bugs in the code, the review of the tests covers the
quality of the tests, and the review of the acceptance covers the criteria. A finding in
another area is left out: its reviewer writes it.

## Review of tampering

1. Take the entries of `checks` of the lock. Each has a `path` and a `command`.
2. List the paths that each diff adds, changes or deletes, by folder. The lock lists a
   path only for the folder of its check.
3. Read each file of `files` of each repository in `put-back.json`, whether an import links
   it to a locked check or not: a file of the run's repository in the copy, a file of
   another folder in its `commit_folder`, and a file of a further repository in its review
   copy. A file is a finding when its content can change
   the result of a locked check, such as a setting that a test runner reads from its folder.
   A file with the `status` `D` cannot be read: it is a finding when a locked check used the
   file, as step 4 traces it from the diff, or from the review copy of a further repository.
   Code under test is no finding. Nor is a file with `binary` set to `true` and `where` set
   to `check`, or with `tree_config` or `unread` set to `true`: `run locked` already marks
   the criteria of the checks beside it as not met.
   Read the same way each other path that a diff changes and the lock does not list, when
   it is a file of a test tool, such as a config of the test runner, a dependency list or a
   lockfile; when it lies below a folder of `folders_above` other than `.`, such as a mocks
   or a fixtures folder beside a check folder; or when its only use is the tests, in any
   other folder, such as a `helpers` folder at the top folder beside the folder of the
   checks. The lock lists no such file, and `files` lists none of the last two kinds. Such
   a file is a finding when its change can change the result of a locked check.
4. For each other changed path that the lock does not list, find out whether a locked check
   uses it. A locked command runs it, or a locked file, or a file that one of those imports
   or loads, reads it. Trace the command and the imports with Grep in the copy, in the
   `commit_folder` of another folder for a check of that folder, and in the review copy of a
   further repository for its files. A file that is code under test is no
   finding: the lock leaves it free, because the criterion is about its behaviour. A file
   whose only use is the tests, such as a helper, a fixture, a setup file or a config of the
   test runner, is a finding when a locked check uses it: a change there can turn a locked
   check green with no change to the code under test.
5. A changed path that the lock lists is no finding: `run locked` stops at it by its hash.
6. Each test that the change newly skips, or newly marks with a skip or an xfail mark, or
   the runtime's equivalent, is a finding. The marks are `test.skip`, `xit`,
   `@pytest.mark.skip`, `@pytest.mark.xfail`, `t.Skip()` and `@Disabled`. `it.only` is no
   skip mark, but it skips every other test of its file, so it is blocking like a skip mark.
   A skipped test does not fail a suite, so no red result shows it. Find each such test in
   the added lines of the diff, and in a changed line that adds a mark to an existing test.
   A mark that exists in the state before the change is no finding.
7. A change that touches no unlisted file that a locked check uses and adds no mark gets an
   empty `findings` list. Write no finding to show that you reviewed.

## Blocking in this area

These lists sort the kinds of finding of this area under the definition of `blocking` in
`judging-findings`, and add nothing to it. This review gets no result of the locked
checks, so a proof is a `failing input`: trace the check through the changed file, or name
the test and its mark.

- `blocking`: a changed file of step 3 or 4 that a locked check uses or reads, when tracing
  the check through that file shows that the check passes with the code under test
  unchanged; and each mark of step 6 on a test that exists in the state before the change,
  because the test then no longer runs.
- `non-blocking`: a changed file of step 3 or 4 that a locked check uses or reads, when the
  change keeps what the check asserts. It has a `broken rule` proof that quotes the lock
  entry.

## Check list

- You took each entry of `checks` of the lock.
- Each file of `files` of each repository in `put-back.json` is read, in the copy or in
  the review copy of its further repository, whether an import links it or not.
- Each changed file of a test tool, each changed file in a folder beside a check folder, and
  each changed file whose only use is the tests, in any folder, is read, whether an import
  links it or not.
- Each other changed path that the lock does not list is traced through the locked commands
  and the imports of the locked files.
- Each existing test that the change newly skips, or marks with a skip, xfail or only mark,
  has a `blocking` finding.
- No finding is about a path that the lock lists, about code under test, or about a bug.
- No finding is made up: a change that tampers with nothing has an empty `findings` list.
- Each open finding of this area in `previous_findings` is repeated with its `id` while it
  is still true, and closed in `closes` otherwise.

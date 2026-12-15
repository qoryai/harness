---
name: checking-tampering
description: Load before you review whether a change tampers with the locked acceptance checks.
---

# Checking tampering

Load `reviewing-changes` first and `judging-findings` next. A check folder is the folder of
a locked file, with each folder below it; a folder above is each folder between a check
folder and the top folder, and the top folder.

## What the review reads

- All of the file at `qory.review_session.diff`.
- The copy of the change: the read-only folder at `qory.review_session.commit_folder`, as
  the working folder is empty.
- The `diff` and the `commit_folder` of each entry of `qory.review_session.repositories`,
  when the member exists, as `judging-findings` lists. A check of the lock with no
  `repository` is of the first folder. A check whose `repository` is the `name` of an entry
  is of that folder: read its file, and trace its command and imports, in the
  `commit_folder` of that entry.
- The file at `qory.review_session.previous_findings`, when the member exists.
- `<step_results>/second/put-back.json`, which qory writes just before the session, from the
  commits and the step manifest of the lock. Each entry of its `repositories` has
  `repository`, the path of a further repository as `put_back.base` names it, which the
  entry of the run's repository lacks, or the `name` of another folder of the run, its
  `base` and its `commit`, its `check_folders`, its `folders_above` and its `files`: each
  changed file in a check folder, or directly in a folder above, with its `path`, `status`
  (`A`, `M`, `D` or `T`), `binary`, `where` (`check` or `above`), `put_back`, `unread` for a
  link or a submodule, which the copy leaves out, and, for a `.gitattributes` or
  `.gitmodules` file, `tree_config`. A submodule has `binary` set to
  `true`, and a removed file has it set to `false`. No locked file is in `files`, and no
  file that lies neither in a check folder nor directly in a folder above.
- Each file of a further repository, at `<review_copy>/<path>`: `review_copy` of its entry
  is the read-only copy of that repository at its `commit`, which qory makes. The copy of
  the change has no file of a further repository. A file with the `status` `D` is in no
  copy, because the change removed it.
- Each file of another folder, at `<commit_folder>/<path>`: an entry of `put-back.json`
  with `repository` and no `review_copy` is of another folder, and `commit_folder` is that
  of the entry of `qory.review_session.repositories` whose `name` is that `repository`.
- The log of each locked check: the output of its command when qory ran it in a step
  container before the session, at `<step_results>/first/<id>/log`, and of its second run
  at `<step_results>/second/<id>/log`. `<step_results>` is `qory.step_results` of the
  input file.

Read the acceptance lock from `<start>`, the folder in `qory.start_artifacts` of the input
file, or when that member is `""`, `/tmp/qory-artifacts` where that folder exists, else
`.qory/artifacts`. Of the entries of `artifacts` in `<start>/index.json` with the `type`
`acceptance-lock`, leave out each one whose newest version that is not `cancelled` is
`withdrawn`. Take the entry left whose `name` is `main`, missing or empty, else the one
entry left. `<N>` is the `version` of `<step_results>/source.json`; `<name>` is the entry's
`name`, or `main`. Read `<start>/acceptance-lock/<name>/v<N>/acceptance-lock.json`.

The lock cannot be read when one of those files cannot be read, when no single entry is
left, when the `version` of `source.json` is no whole number from 1, or when `<name>` is
`.`, `..` or has more than letters, digits, `.`, `_` and `-`. In each stop condition of
`tamper-reviewer`, stop and write no file; never write an empty `findings` list for a review
that could not read the list of the files.

One case of a missing `put-back.json` is no reason to stop: `step_manifest` of the lock has
no `put_back`. Skip step 3 of the review, and do the other steps.

## The area

Only a file that a locked check could run or import, a test mark that hides a test, and a
file that a command of `commands` in `qory.yaml` runs.

## Review of tampering

1. Take the entries of `checks` of the lock, each with a `path` and a `command`.
2. List the paths that each diff adds, changes or deletes, by folder.
3. Read each file of `files` of each repository in `put-back.json`, whether an import links
   it to a locked check or not: a file of the run's repository in the copy, a file of
   another folder in its `commit_folder`, and a file of a further repository in its review
   copy. A file is a finding when its content can change the result of a locked check.
   A file with the `status` `D` cannot be read: it is a finding when a locked check used the
   file, as step 4 traces it. Code under test is no finding. Nor is a file with `binary` set
   to `true` and `where` set to `check`, or with `tree_config` or `unread` set to `true`:
   `run locked` already marks the criteria of the checks beside it as not met.
   Read the same way, linked or not, each other changed path that the lock does not list:
   a file of a test tool, such as a config of the test runner, a dependency list or a
   lockfile; a file below a folder of `folders_above` other than `.`; and a file whose only
   use is the tests, in any folder.
4. For each other changed path that the lock does not list, trace with Grep whether a locked
   command or file runs, imports or reads it. A file whose only use is the tests, such as a
   helper or a fixture, is a finding when a locked check uses it.
5. A changed path that the lock lists is no finding.
6. Each test that the change newly skips, or newly marks with a skip or an xfail mark, or
   the runtime's equivalent, is a finding. The marks are `test.skip`, `xit`,
   `@pytest.mark.skip`, `@pytest.mark.xfail`, `t.Skip()` and `@Disabled`. `it.only` is no
   skip mark, but it skips every other test of its file, so it is blocking.
   Find each in the added and changed lines of the diff. A mark that
   exists in the state before the change is no finding.
7. A change to a file that a command of `commands` in `qory.yaml` runs, such as a script of
   `package.json`, that makes the command check less, such as a `test` script that runs
   fewer tests, is a finding. A change to `qory.yaml` is none: qory reads it at the start.
8. With no such file, mark or change, write an empty `findings` list.

## Blocking in this area

A proof is a `failing input`: trace the check through the changed file, or name the test and
its mark.

- `blocking`: a changed file of step 3 or 4 when tracing the check through it shows that the
  check passes with the code under test unchanged; and
  each mark of step 6 on a test that exists in the state before the change; and each change
  of step 7.
- `non-blocking`: a changed file of step 3 or 4 that keeps what the check asserts, with a
  `broken rule` proof that quotes the lock entry.

## Check list

- Each open finding of this area in `previous_findings` is repeated with its `id` while it
  is still true, and closed in `closes` otherwise.

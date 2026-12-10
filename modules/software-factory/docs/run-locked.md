# Limits of the locked checks

This file lists what the locked checks and their reviews do not find, and what the second
run of the locked checks costs. Paths are relative to `modules/software-factory/`. A path
that starts with `qory` is in the qory repository at commit `b49421da`.

## A change that a check makes and restores

In Build, code under test runs inside each locked check. That code can change a locked file
and restore it before the check ends. `run locked` hashes the file of each check and the
support files right before that check, and every locked file after the last check
(`skills/running-a-software-workflow/verbs/run.cjs:353-359`, `:778-781`). A hash after a
check shows only a change that is still on disk.

The only guard against such a change in this repository is the stop at the end of each
check. The supervisor of the command stops its process group and, on Linux, each process
with the mark of the check. So a process left running by accident does not change a file
during a later check (`skills/running-a-software-workflow/lib/supervise.cjs:1-15`).

Before the lock, `check-reviewer` of `write-acceptance-checks` reviews the checks, their
commands and the files that they run or import, as
`skills/checking-acceptance-checks/SKILL.md:100-120` lists. It reads files and no run, so no
check here looks at what code under test does to a locked file during a check.

A change that a check leaves on disk counts once a commit takes it in: `checks.cjs scope`
exits 1 on a committed path outside the Files of the build plan
(`skills/running-a-software-workflow/verbs/scope.cjs:337-360`).

## What tamper-reviewer reads in Verify

After the lock, `tamper-reviewer` reads the diff for a locked file that the change edits and
for a test that the change newly skips. It also reads `second/put-back.json` of the step
results, each file that the list contains, and the log of each locked check
(`skills/checking-tampering/SKILL.md:34-94`). It reads nothing else, so a file that a check
changes and restores within one run does not show in what it reads.

In Verify, qory hashes the `read_only` places of each step before and after the step, and
binds them read-only in the step container (`qory cmd/steprun.go:186-194`,
`qory internal/stepclone/stepclone.go:1-7`). The step manifest of the lock lists every
locked file as a `read_only` place
(`skills/running-a-software-workflow/types/acceptance-lock.cjs:1593-1600`). A file beside
the checks that is not locked has neither a hash nor a read-only bind: a check can change
it and restore it, and no hash or review shows the change.

## What test-reviewer reads in Build

In Build, `review-changes` passes `test-reviewer` the paths of the newest acceptance lock
that counts and of the criteria version that the lock proves, `criteria.version`. It pulls
that version when the artifact folder lacks it, and ends the run as a failure when it cannot
read either file (`skills/workflow-review-changes/SKILL.md:154-169`, `:231-234`). The review
takes each helper, fixture, setup file and config of the test runner that the change adds,
changes or deletes and that a locked check runs or reads. It judges whether the check still
proves its criterion (`skills/checking-tests/SKILL.md:28-47`, `:88-99`). A dependency list
or a lockfile is no test file there. The review judges no check of a further repository: a
session of Build pushes only the run's repository, so no change of Build reaches a commit
there. This holds only while a session of Build pushes one repository. Once it pushes the
folders of a change request (plan item CP-3), the review covers every folder that the
session pushes.

## Files that the lock leaves free

The lock holds no file of the start commit that is a file of a test tool: a config of the
test runner, a dependency list or a lockfile, by the globs of
`skills/running-a-software-workflow/test-tool-files.json`. It also holds no file of the start
commit that a Files cell of the build plan names or holds: a folder cell covers every file
in it, existing and new. The lock holds each other file of the start commit that a check
uses. `lock` refuses a support file of either kind unless the newest lock holds it
(`skills/running-a-software-workflow/types/acceptance-lock.cjs:1030-1195`). A helper or a
fixture that the writer adds stays locked, also in a folder cell or with the name of a file
of a test tool. So does a file other than a file of a test tool that an earlier writer left
on the start commit, when the base commit lacks it and the build ledger has no step of
Build: a done checks step of the ledger made the commit that added it, or that commit is
by `qory <qory@localhost>`, "Changes left by run N" or the "checks" of `freeze checks`, with
one parent where a checks step began or ended, or another such "checks" commit. In a folder
cell or a check folder, `lock` asks to add such a file to `support`, unless it is a check. A
file of a person's commit stays free in a folder cell, and so does each file of the start
commit with a step of Build in the ledger. A Build session whose step begin is refused
writes no row, so what it leaves where a checks step began or ended counts as the writer's.
A support file that the newest lock holds stays, because a relock keeps every support file
of the newest lock while it keeps a check. The build may change a free file, and no hash
shows the change.

- `tamper-reviewer` reads the change of each file of a test tool, of each file in a folder
  beside a check folder, and of each file whose only use is the tests, in any folder,
  whether an import links it or not (`skills/checking-tampering/SKILL.md:117-124`).
  `put-back.json` lists only the files of a check folder and the files directly in a folder
  above (`qory internal/stepclone/putbacklist.go:17-18`), so the review finds the others in
  the diff.
- A config of the test runner or a dependency list sets up the tests of every check. In a
  check folder, the second run puts such a file back, as any other file that no Files cell
  names or holds. Elsewhere, only Build's review and the tamper review read its change.
- The second run keeps, as the change has them, each file that a Files cell names and each
  file below a folder cell
  (`skills/running-a-software-workflow/types/acceptance-lock.cjs:1585-1592`). Any other file
  that the build changes in a check folder is put back as on its base commit. A locked check
  that needs that change gives another result in the second run, which is a finding. A
  folder cell at or above a check folder keeps the whole check folder, so the second run
  finds no planted file there; only Build's review and the tamper review read it.

## Costs of the second run

`run locked --second-run` runs every locked check again in a copy of the checkout, with the
files beside the checks put back as on their base commit
(`skills/running-a-software-workflow/lib/second-run.cjs:1-19`).

- A flaky check, or a check whose result depends on its absolute path, can give a false
  finding. The copy is in another folder: a new `qory-second-run-*` folder of the system's
  temporary folder in Build (`skills/running-a-software-workflow/lib/second-run.cjs:630`),
  and a step container of qory in Verify. Each check runs once, with no rerun
  (`skills/running-a-software-workflow/lib/runner.cjs:402-406`), and a check whose state
  differs from the first run is a finding
  (`skills/running-a-software-workflow/verbs/run.cjs:898-899`).
- The files that the second run keeps come from the Files of the build plan that the lock
  records. A lock that records no `build_plan` fails `lock --verify` with "Lock the checks
  again: the lock records no build plan."
  (`skills/running-a-software-workflow/types/acceptance-lock.cjs:2158-2162`).

## The cache of the lock

The tool guard and the check writer's lift read the lock from a cache in the working folder,
for up to 5 minutes (`modules/core/skills/running-a-workflow/lib/lock-cache.cjs:35-38`). A
process that an agent starts can write that cache. The cache only saves pulls: the binding
check of Verify reads the lock from the server, so a forged cache cannot pass Verify.
`run locked` and `changes` pull the lock too, and write it to the cache.

- A bare `qory artifact push` inside a program that the guard can name, such as `node`,
  resets no cache, and the guard reads the new lock within 5 minutes
  (`modules/core/hooks/tool-guard.cjs:839-841`). `lock` and `lock --verify` refresh the cache
  themselves.

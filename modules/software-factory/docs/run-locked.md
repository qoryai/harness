# Limits of the locked checks

This file lists what the locked checks and their reviews do not find, and what the second
run of the locked checks costs. Paths are relative to `modules/software-factory/`. A path
that starts with `qory` is in the qory repository at commit `b49421da`.

## A change that a check makes and restores

In Build, code under test runs inside each locked check. That code can change a locked file
and restore it before the check ends. `run locked` hashes the file of each check right
before that check, and every locked file after the last check
(`skills/running-a-software-workflow/verbs/run.cjs:1708`, `:1729-1732`). A hash after a
check shows only a change that is still on disk.

The only guard against such a change in this repository is the stop at the end of each
check. The supervisor of the command stops its process group and, on Linux, each process
with the mark of the check. So a process left running by accident does not change a file
during a later check (`skills/running-a-software-workflow/lib/supervise.cjs:1-19`). A check
during which a process of the container ran out of memory is red, as
[the environment of a check](check-runners.md#the-environment-of-a-check) describes.

Before the lock, `check-reviewer` of `write-acceptance-checks` reviews the checks and
their commands, as `skills/checking-acceptance-checks/SKILL.md:31-121` lists. It reads
files and no run, so no check here looks at what code under test does to a locked file
during a check.

After the last check, `run locked` puts back each tracked file that changed during the
checks, except one that was changed before or is in the Files of the running step
(`skills/running-a-software-workflow/lib/put-back.cjs`). Each `run` removes the untracked
Result files of the build plan that it made, and keeps their content beside its log. A
changed locked file still makes the run red. A change that stays on disk counts once a commit
takes it in: `checks.cjs scope` finds a committed path outside the Files of the build plan
(`skills/running-a-software-workflow/verbs/scope.cjs:618-646`).

## What tamper-reviewer reads in Verify

After the lock, `tamper-reviewer` reads the diff of each folder of the run for a locked file
that the change edits and for a test that the change newly skips, and the copy of each
folder for what a locked check runs or imports. It also reads `second/put-back.json` of the
step results, each file that the list contains, and the log of each locked check
(`skills/checking-tampering/SKILL.md:12-43`). A file of another folder of the run is in the
`commit_folder` of that folder: its entry in the list has the folder's name as `repository`
and no `review_copy` (`skills/checking-tampering/SKILL.md:37-39`). It reads no file as it
was during a check, so a file that a check changes and restores within one run does not show
in what it reads.

In Verify, qory hashes the `read_only` places of each step before and after the step, and
binds them read-only in the step container (`qory cmd/steprun.go:186-194`,
`qory internal/stepclone/stepclone.go:1-7`). The step of each check in the step manifest
of the lock lists every locked file as a `read_only` place
(`skills/running-a-software-workflow/types/acceptance-lock.cjs:1527-1536`). The step `film`
lists none: it reads no locked file. A file beside the checks that is not locked has
neither a hash nor a read-only bind: a check can change it and restore it, and no hash or
review shows the change.

## What test-reviewer reads in Build

In Build, `review-implementation` passes `test-reviewer` the paths of the newest acceptance
lock that counts and of the criteria version that the lock proves, `criteria.version`. It
pulls that version when the artifact folder lacks it, and ends the run as a failure when it
cannot read either file (`skills/workflow-review-implementation/SKILL.md:99-111`,
`:169-179`). The review takes each helper, fixture, setup file and config of the test runner
that the change adds, changes or deletes and that a locked check runs or reads. It judges
whether the check still proves its criterion (`skills/checking-tests/SKILL.md:15-31`,
`:58-64`). A dependency list or a lockfile is no test file there. The review covers every
folder that a session of Build pushes: the first one, and that of each other change request
of the run. It reads a check whose `repository` is the name of another folder in the
`commit_folder` of that folder (`skills/checking-tests/SKILL.md:21-25`). It judges no check
of a further repository: no review copy holds its folder, which is under
`.qory/repositories`.

## Files that the lock leaves free

The lock holds only the file of each check
(`skills/running-a-software-workflow/types/acceptance-lock.cjs:1380-1381`). It holds no
helper, fixture, setup file, config of the test runner, dependency list or lockfile, whether
the start commit has the file or the check writer adds it. The build may change such a
file, and no hash shows the change. In the second run, a further repository that has helpers
and no check is no part of the put-back.

- `test-reviewer` of Build judges each changed helper, fixture, setup file and config of
  the test runner that a locked check runs or reads, as "What test-reviewer reads in Build"
  lists.
- `tamper-reviewer` reads the change of each file of a test tool, of each file in a folder
  beside a check folder, and of each file whose only use is the tests, in any folder,
  whether an import links it or not (`skills/checking-tampering/SKILL.md:83-86`).
  `put-back.json` lists only the files of a check folder and the files directly in a folder
  above (`qory internal/stepclone/putbacklist.go:17-18`), so the review finds the others in
  the diff.
- A config of the test runner or a dependency list sets up the tests of every check. In a
  check folder, the second run puts such a file back, as any other file that no Files cell
  names or holds. Elsewhere, only Build's review and the tamper review read its change.
- The second run keeps, as the change has them, each file that a Files cell names and each
  file below a folder cell
  (`skills/running-a-software-workflow/types/acceptance-lock.cjs:1557-1563`). Any other file
  that the build changes in a check folder is put back as on its base commit. A locked check
  that needs that change gives another result in the second run, which is a finding. A
  folder cell at or above a check folder keeps the whole check folder, so the second run
  finds no planted file there; only Build's review and the tamper review read it.

## The app of the locked checks in Verify

When the build plan has a `serve` row and an http or https App address, the step manifest has
`start`. qory runs `start.command` in a fresh copy of the commit, where no install ran. So with
`commands.install` in `qory.yaml`, the command runs the install first, without the commands
of `qory.fetch`:

```sh
(
cd app && npm ci
) && {
npm start
}
```

The install runs in the app's container, so the install scripts of the packages can read the
run's variables, as the app can. `start.minutes` is then the full-suite limit, as for each
install. With no install, the command is the serve command and `start.minutes` the
targeted-check limit. A command of more than 1000 characters stops the lock. On the fast
track, the lock reads no App address, so it has no `start`.

A lock from before the install was in `start` still passes `lock --verify`. In the next round
of Build, `changes` prints "Commands to lock again: app start.", and
`write-acceptance-checks` locks the same checks again with the new `start`, with no agent. When
Verify left a finding on each criterion, the check writer judges those checks first, and the
lock that follows has the new `start` too.

## Costs of the second run

`run locked --second-run` runs every locked check again in a copy of the checkout, with the
files beside the checks put back as on their base commit
(`skills/running-a-software-workflow/lib/second-run.cjs:1-21`). The base of a check in
another folder of the run is the head of that folder when the checks were locked (`:12-14`).

- A flaky check, or a check whose result depends on its absolute path, can give a false
  finding. The copy is in another folder: a new `qory-second-run-*` folder of the system's
  temporary folder in Build (`skills/running-a-software-workflow/lib/second-run.cjs:618`),
  and a step container of qory in Verify. In Build, each check runs once, with no rerun
  (`skills/running-a-software-workflow/lib/runner.cjs:718-724`). In Verify, when the app
  started, a check that exits with a status other than 0 runs once more in the same pass, and
  that result counts (`qory docs/run.md`, "A second run of a locked check", at `e9f6c5a9`).
  A check whose state differs between `run locked` and `run locked --second-run` is a finding
  (`skills/running-a-software-workflow/verbs/run.cjs:1841-1852`).
- The files that the second run keeps come from the Files of the build plan that the lock
  records. On the fast track the lock records none: its step manifest follows the commands
  of the approved proposal, which has no Files, so the second run keeps no file
  (`skills/running-a-software-workflow/types/acceptance-lock.cjs:2068-2076`). Any other lock
  that records no `build_plan` fails `lock --verify` with "Lock the checks again: the lock
  records no build plan."
  (`skills/running-a-software-workflow/types/acceptance-lock.cjs:2330-2338`).

## The cache of the lock

The tool guard and the check writer's lift read the lock from a cache in the working folder,
for up to 5 minutes (`modules/core/skills/running-a-workflow/lib/lock-cache.cjs:37-40`). A
process that an agent starts can write that cache. The cache only saves pulls: the binding
check of Verify reads the lock from the server, so a forged cache cannot pass Verify.
`run locked` and `changes` pull the lock too, and write it to the cache. In a checkout that
is mounted read-only, the guard reads no lock: no call can change a file there.

- A bare `qory artifact push` inside a program that the guard can name, such as `node`,
  resets no cache, and the guard reads the new lock within 5 minutes
  (`modules/core/hooks/tool-guard.cjs:995-997`). `lock` and `lock --verify` refresh the
  cache themselves.

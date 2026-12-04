# Limits of the locked checks

This file lists what the locked checks and their reviews do not find, and what the second
run of the locked checks costs. Paths are relative to `modules/software-factory/`. A path
that starts with `qory` is in the qory repository at commit `b49421da`.

## A change that a check makes and restores

In Build, code under test runs inside each locked check. That code can change a locked file
and restore it before the check ends. `run locked` hashes the file of each check and the
support files right before that check, and every locked file after the last check
(`skills/running-a-software-workflow/verbs/run.cjs:288-294`, `:701-704`). A hash after a
check shows only a change that is still on disk.

The only guard against such a change in this repository is the stop at the end of each
check. The supervisor of the command stops its process group and, on Linux, each process
with the mark of the check. So a process left running by accident does not change a file
during a later check (`skills/running-a-software-workflow/lib/supervise.cjs:1-15`).

Before the lock, `check-reviewer` of `write-acceptance-checks` reviews the checks, their
commands and the files that they run or import, as
`skills/checking-acceptance-checks/SKILL.md:69-80` lists. It reads files and no run, so no
check here looks at what code under test does to a locked file during a check.

A change that a check leaves on disk counts once a commit takes it in: `checks.cjs scope`
exits 1 on a committed path outside the Files of the build plan
(`skills/running-a-software-workflow/verbs/scope.cjs:333-356`).

## What tamper-reviewer reads in Verify

After the lock, `tamper-reviewer` reads the diff for a locked file that the change edits and
for a test that the change newly skips. It also reads `second/put-back.json` of the step
results, each file that the list contains, and the log of each locked check
(`skills/checking-tampering/SKILL.md:30-90`). It reads nothing else, so a file that a check
changes and restores within one run does not show in what it reads.

In Verify, qory hashes the `read_only` places of each step before and after the step, and
binds them read-only in the step container (`qory cmd/steprun.go:186-194`,
`qory internal/stepclone/stepclone.go:1-7`). The step manifest of the lock lists every
locked file as a `read_only` place
(`skills/running-a-software-workflow/types/acceptance-lock.cjs:1176-1183`). A file beside
the checks that is not locked has neither a hash nor a read-only bind: a check can change
it and restore it, and no hash or review shows the change.

## Costs of the second run

`run locked --second-run` runs every locked check again in a copy of the checkout, with the
files beside the checks put back as on their base commit
(`skills/running-a-software-workflow/lib/second-run.cjs:1-18`).

- A flaky check, or a check whose result depends on its absolute path, can give a false
  finding. The copy is in another folder: a new `qory-second-run-*` folder of the system's
  temporary folder in Build (`skills/running-a-software-workflow/lib/second-run.cjs:614`),
  and a step container of qory in Verify. Each check runs once, with no rerun
  (`skills/running-a-software-workflow/lib/runner.cjs:402-406`), and a check whose state
  differs from the first run is a finding
  (`skills/running-a-software-workflow/verbs/run.cjs:809-810`).
- The files that the second run keeps come from the Files of the build plan that the lock
  records. A lock that records no `build_plan` fails `lock --verify` with "Lock the checks
  again: the lock records no build plan."
  (`skills/running-a-software-workflow/types/acceptance-lock.cjs:1729-1733`).

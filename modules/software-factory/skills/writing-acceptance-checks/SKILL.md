---
name: writing-acceptance-checks
description: Load before you write the acceptance checks of a build. Contains where a check goes, what it tests, its command and time, the run on the start commit, and the draft of the acceptance lock.
---

# Writing acceptance checks

Load ${qory:skills/checking-acceptance-checks} before you report.

An acceptance check is a test file that shows criteria planned as `Tests`. It
fails on the start commit and passes once the code meets its criteria.

## Where each check goes

Read the newest build plan, `build-plan/main/v<N>/build-plan.md` with the largest `<N>`, and
the newest approved acceptance criteria. A check path is a relative path with no space and
no `.` or `..` part, whose file name has an extension, such as `tests/export.test.ts`;
`n/a`, `none`, `-`, `TBD` and a scenario id are none. Each row of `## Deliverables` whose
Check is a check path has one check there, for the criteria of its Criteria cell; a
`Person` criterion there gets none, and neither does a row with `none` in Criteria. With
"Fast track: the plan is the approved proposal.", read the `## Commands` of the approved
`proposal.md` as the build plan's: each Tests check is at the path of its locked check or,
with none, at a new path that one targeted row matches. In that proposal, a row that lists a
file, such as `tests/export.test.ts`, also matches a new path in the same folder whose name is
the same from its first dot, such as `tests/export-header.test.ts`. Where the spec and a newer
criterion differ, the criterion applies.

The check scope of a row is as step 2 of `checking-acceptance-checks` lists.

- Write the check at its Check path only, in place when it exists.
- Write a new helper or fixture only below a folder of the check scope of the same row.
- Change no other file: not code under test, a file of another row, or a test setup file.
- Write checks only in the working folder, never under `.qory/repositories`.
- A check keeps its build copies and temporary files in the system's temporary folder: with a
  hard link under `.qory`, qory commits and pushes nothing.
- Test files run at the same time. A check makes its temporary folder with a new name in each
  run, and shares no folder or file that it writes, and no port that it listens on, with
  another test file.

## What a check tests

- For each criterion of the row, at least one test states the criterion's outcome as an
  assertion. Name the test by the criterion, such as `AC-4: each customer with the old hours
  gets a corrected reply`.
- A target is a value that the work must reach, such as a version, a number or a limit. Take
  each target from the newest approved criterion, or from the build plan where the criterion
  has none. An existing file or an older lock sets no target. Assert no value that only a
  criterion outside the row states.
- Hardcode no other value that has a source in the project, such as a version in a manifest:
  read it from that source. Write a target once, in one constant of the check, or of a
  helper that several checks share, and in no name of a test or helper.
- When the work puts the target in a source, assert that the source has the target, and
  compare what runs with the source. For "The app runs version 4.2.0 or newer", the manifest
  has 4.2.0 or a newer version, and the running app reports the version of the manifest. The
  comparison alone passes before the work too.
- Call the code through its public functions, routes or commands, where the build plan puts
  it, with that area's test framework and helpers.
- A check has no skip, xfail or only mark of any runtime.
- A check runs only the tests its criteria need.
- The result of a check changes only when the code changes. Use a fixed date as the time, and
  stub each outside host that the code calls, such as a package registry, with an answer
  stored in the files of the check. Depend on no random value, order of the tests or sleep.
- A check asserts what the product does, so it also passes after later ordinary changes of
  the project, such as an update of another package. It compares with no copy, hash or count
  of the state before the change, and asserts a version as the lowest one. When only such a
  comparison can show a criterion, report `Blocked: needs a change to criterion <ac-N>: <the
  change>`.
- When a criterion asks for something live, such as "Every package is at its newest
  release", fix a past day in the check, such as the day before you write it, and let a later
  state pass too: each package is at the newest release up to that day, or at a newer one.
  Only such a check may ask the live service, for its state on that day.
- A check that opens the running app takes its address from `QORY_APP_ADDRESS`, such as
  `new URL('/login', process.env.QORY_APP_ADDRESS)`. When that is not set, it takes the
  address of the project's test config, if it has one. It never writes one. It fails on the
  start commit when no app runs there; when it passes, it is `already_met` like any other
  check. Verify runs it in both cases.

## The result of a check

The member reads what the check measured in Verify. There, `QORY_STEP_OUTPUT` is a folder
for the files of this check. With no `QORY_STEP_OUTPUT`, as in Build, write none of them.

- For each criterion of the check, write its result to `<criterion>.txt`, such as
  `ac-4.txt`: one sentence, how the check tested it and what came out, such as "Sent the form
  twice; one order was stored." Give the limit when the criterion has one, such as "Asked for
  a reply; it took 12 seconds, and the limit is 30 seconds."
- Fix the words in the check. Each result in them is a value that the check measured in that
  run: type none in.
- When the check opens a screen, save a PNG of the result as `<criterion>-<n>.png`,
  `ac-4-1.png` first. One is enough: Verify keeps at most 10 of all checks.
- Write the text and the picture before the check judges the result, so that a failed check
  shows them too. Catch an error in writing these files or in taking the picture, and only
  that: an error in the measurement still fails the check.
- Use the member's words: no test name, path, command, tool or secret. Put only these files
  in the folder, and no link.

## The command

The command of a check is the command of the targeted row that matches the Check path, filled
with the path as `running-checks` lists.
Give each check a path that exactly one targeted row matches, with no `-` first: `run
targeted`, `probe` and `lock` stop on another path. Add no flag, no variable and no other
path. A row with two criteria has two entries under `checks`, each with the same path and
command. Put checks of two criteria that share a folder under a `{folder}` row in one test
file, or in separate folders.

## The time of a check

A check runs within `command_limits_minutes.targeted_checks` of
`qory.harness_extensions.software-factory` in the input file, or 5 minutes when it is not
set. Give each step that a check starts a time limit, and
keep the sum of these time limits below the limit of the check.

When the steps of a criterion need more time and the plan has more than one check path for
it, the paths of the rows whose Criteria cell lists it, split the steps over checks at these
paths. Each of these checks has its entry under `checks`, with the criterion. One check may
cover a criterion that has several check paths.

## The run on the start commit

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill: put `running-a-workflow` in place of the last name of the folder that your runtime
states for this skill.

```
<skill folder>/checks.cjs run targeted '<path>' --inputs <input file>
```

Give each such Bash call the longest timeout that the tool takes, and run no other command in
it. When a call returns while its command still runs, wait for the end of that command, and
do not start it again meanwhile.

- A check fails right when the last line of the run ends with "The check failed a test, as a
  new check must before the build.", and the log or the test results show that an assertion
  failed because the outcome of the criterion is missing. The line before it, "The output and
  the record are in .reports/runs/, as <id>.", names the record, `.reports/runs/<id>.json` of
  the artifact folder, with the output in the file of its `logs`: its `exit` is the value of
  `failed_with`.
- Every other result is wrong, but for a green run of the next item: fix the check, and run
  it again. After a timeout, or a failure on a step's time limit, run and change that check
  no more: report it as over the limit.
- One green run is right when the code of the start commit already does what the criterion
  asks: keep the check with `"already_met": true` in place of `failed_with`, and list the
  claim. A kept locked check stays as it is, unless your input has the line "Write the check
  of <ac-N> again: its locked check passed with the build plan's new command.": then it
  takes `"already_met": true` too.

`.reports/runs/` has only the records of the runs in this session. A run of an earlier
session has no record there, and its report, such as one in the build ledger, is no evidence
of how a check ran: state no result of it.

## When the checkout can have Build's commits

When the first line of `run targeted` is "Write each check with "not_run": "branch-commits",
and run none: Verify runs each check first.", no check ran: run no check again. When your
start has the line "Run no check: the checkout can have Build's commits.", run none. In both
cases, write each check as above, and draft its entry with `"not_run": "branch-commits"` in
place of `failed_with`.

## The helpers

The lock holds only the files of the checks, so list no helper in the
draft.

## The draft of the lock

Write `acceptance-lock.json` at the top of the artifact folder:

```json
{
  "criteria": {"version": 2},
  "start_commit": "<the start commit>",
  "commit": "<the start commit>",
  "checks": [
    {
      "criterion": "ac-4",
      "path": "tests/corrected-reply.test.ts",
      "command": "npm test -- tests/corrected-reply.test.ts",
      "failed_with": 1,
      "observed": "Sent the old hours to a customer and read the next reply."
    }
  ]
}
```

- `criteria.version`: the number of the approved version of the acceptance criteria.
- `start_commit` and `commit`: the commit of `qory.start_commits` in the input file whose
  `path` is the working folder.
- `checks`: one entry for each check of each criterion planned as `Tests`, in the order of
  the criteria. `failed_with` is the `exit` of the record of the last run of that check, or
  the entry has `"not_run": "branch-commits"` or `"already_met": true` in its place. Where a
  check has `not_run`, no check gets `already_met`.
- `observed`: one sentence of how the check tests the criterion, which the member reads when
  the check wrote no result, such as "Exported 3 orders and counted the rows." It states no
  result: the check writes that. Use the member's words: no test name, path, command or tool.
- Write no `sha256`, `criterion_sha256`, `/criteria/sha256`, `build_plan` or
  `step_manifest`: `lock` fills them.
- For a check whose Check cell is `<name>: <path>`, a check of another folder of the run,
  write `"repository": "<name>"` and `"path": "<path>"`, the path relative to that folder.
  Write no `repository` for any other check.

## The draft in change mode

With the lines "Changed:", "Added:", "Removed:", "Causes of the run:" or "Checks to drop:",
start the draft from the newest lock in
`<folder>/acceptance-lock/main/v<N>/acceptance-lock.json`:

- Set `criteria.version`, `start_commit` and `commit` as above.
- Copy the `checks` entry of each other criterion as it is, and add `observed` to an entry
  that has none. Run none of these checks again.
- Leave out the `checks` entry of each criterion on "Checks to drop:"; with no entry left,
  `checks` is `[]`. When the file of a removed one also has a test of a criterion that
  stays, take only the test of the removed one out of it. Else leave the file.
- For each other criterion of "Checks to write:", write the check and add its entry. A
  helper that another check imports keeps its path, and its content except a changed target.
- A criterion of "Changed:" keeps its locked check only when the check asserts each value of
  the new words; otherwise write the check again.
- A line "Write the check of <ac-N> again: <cause>" can name the check of a criterion that
  did not change. Write that check again to fail on the start commit. When the
  line says that the check did not fail on the start commit, and the code of the start
  commit already does what the criterion asks, keep the check and list the claim.
- A "Fix first:" line under "Causes of the run:" names the check of a criterion that did not
  change. When the line is about the code, or weakens what the criterion asks, and the check
  tests what its criterion asks, keep it, with why it is right. Otherwise write it again.
  A line on a check that a later ordinary change makes fail weakens nothing: write that
  check again.
  Either way the blocking finding or the point stays open: Build's developer fixes the code
  for it, and a kept check closes none.
- Change no other check, unless a blocking finding of the review is about it.

List under "Checks:" each entry you wrote and each check you kept, in one of these forms:

- for a changed criterion: `- <id>: <path>; kept from acceptance-lock version <N>`;
- for a cause of the run: `- <id>: kept: <why the check is right>`;
- for a check that did not fail on the start commit, a locked one or a new one with
  `"already_met": true`: `- <id>: kept: the start commit already meets <id>: <what you
  checked in its code>`.

For a line of `scope` or `lock`, change only the file or field it is about. A line that sets
`/criteria/version` contains the version to write.

## Notes and review comments

Apply each note and each "Fix first:" line that concerns the checks, except a kept check of
a cause.

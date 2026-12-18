---
name: planning-builds
description: Load before you write a build plan. Contains its form, check files and commands.
---

# Planning builds

Load ${qory:skills/artifact-text} and ${qory:skills/checking-build-plans} before you write.

## Where the draft starts

Write `build-plan.md` at the top of the artifact folder, or edit the copy that the run made.
Plan from the `acceptance-criteria.json` whose path the run gives you, else the newest
approved `acceptance-criteria`, with the `spec`, the newest `demo-scenarios` and the code
explorer's report. Plan only files and commands that the report, a file or a module line
shows, and no code. Where the spec and a newer criterion differ, the criterion applies.
With a `change-description` and every criterion met already, leave the table of
`## Deliverables` with its header row.

A deliverable that you change in its Change, Criteria, Files or Check gets the next unused
id above the highest in the newest `build-plan`, and keeps its place. Other ids stay.

## The sections

`## Summary`, `## Deliverables`, `## Commands`, then one `## Commands in <name>` for each
other folder of the run that a deliverable has, and no other section.

## The deliverables

The columns are `Id`, `Change`, `Criteria`, `Files` and `Check`, at most 7 deliverables.

- **Id:** `d-<N>`, from 1, each once, in build order: a deliverable needs nothing from a
  later one.
- **Change:** in plain words, with no id and no path, on one change that one agent makes and
  one reviewer reads. Never join unrelated changes to stay within 7.
- **Criteria:** `AC-<N>, "<the criterion's first sentence>"` without its full stop,
  with `; ` between two criteria, and never write an id alone, such as `AC-1` or `ac-1`.
  Each criterion that is not removed is in a row.
- **Files:** the paths that the change may write, joined by commas, in one folder of the
  run; a folder ends in `/`.
- **Check:** one value, so a row has criteria of one check: for `Tests` criteria, their test
  file; for `Demo: <title>` criteria, the id of the scenario with that title in the newest
  `demo-scenarios`; else `n/a`.

## Other folders of the run

The line "Folders:" lists other folders as `<name> at <folder>`. Write their paths as
`<name>: <path>`. A change in two folders is two deliverables. Use only the names of that
line. Add `## Commands in <name>`, with no backticks, from the lines after "Module lines of
<name>:". Keep each row that the build ledger lists as built.

## No acceptance criteria

With "No acceptance criteria.", plan from the change description and the points; a point
wins, a later one over an earlier. Of the change request's code, change only what they ask.
Keep each deliverable of the newest plan; add one only for what neither it nor the code
does. A point needs a deliverable only for a path outside the change request's files and
the Files cells: its own step, `fix:p<N>`, makes the rest. With nothing left, leave
`## Deliverables` with its header row.

- **Criteria:** `none`.
- **Check:** the test file that the row adds or changes, else `n/a`.
- **Commands:** no `serve` row.

## The check files

The Files rule: each Check path of a test file is also in the Files of the same row. When
tests of that area use a helper or a fixture, the Files also list a folder for the new
helpers and fixtures of the check: the narrowest folder, at or below the first folder of the
Check path, that holds no file of the start commit that a check uses; a new folder fits,
such as `tests/support/` when it is new, never `tests/`. No other file cell lies below that
folder. A folder cell covers every file in it, existing and new. List the narrowest folder
that a step changes, such as `tests/support/`, not `tests/`.

## A change to the build plan

When `implement-plan` starts you with `Blocked: needs a change to the build plan: <the
change>`, read the files that the report of the developer or the debugger lists, then only
add a path to the Files of a row that the build ledger does not list as built, or add a row
at the end. When the step needs more, change nothing, and write in your report what it
needs.

## More than 7 deliverables

A plan with more than 7 deliverables fails the check, unless a member answered "Which
changes do you want to build in this work item?" with "Build all <n> changes in this work
item." with `<n>` of 8 or more: then the newest such answer sets the limit to `<n>`. Still
write each change in the draft, and list each one under "Over the limit:" in your report,
with its Criteria cell.

## The commands

One `targeted` row per test tool, and a `serve` row when a criterion is planned as `Demo` or
its check opens the running app, in the columns of the example. Lint, types, build and the
full suite run the commands of the repository's `qory.yaml`. Outside "No full test suite",
write no deliverable, Change, row or Summary line on them, no Change that runs a whole test
suite or changes the script that runs it, and no change to a command of `qory.yaml`, also
when the ticket, the spec or an answer asks for it.

- **targeted:** one row per test tool. Write `{path}` where the paths of the test files go,
  or `{folder}` where their folder goes. Test files are globs in backticks; no file matches
  the globs of two targeted rows. Result format is the format of the Result file, such as
  `junit` for JUnit XML, as the line of the module in `checks.cjs commands` has it. No `#`,
  `;` or `&&`. Rerun is the command that runs one failed test alone, with `{file}`,
  `{classname}` or `{name}` where the test's file, class or name goes, such as
  `go test -json -run '^{name}
- **Source:** in one of four forms: `repository: <file>`, `module: <name>`,
  `found: <file>:<line>`, or `plan: d-<N>` when `d-<N>` creates the command.

## Module commands

When no command of the repository meets "The commands" for a kind, copy the module line of
that kind that the session gives you,
`<kind> | <command> | <test files> | <result file> | <format> | <rerun> | module: <name>`, with
`module: <name>` as Source. Copy each `targeted`
line into a separate row, with its `{path}` or `{folder}` unchanged, and narrow its Test
files to the files that the tool's config runs, such as its include list or test folder. A
line `App address: <url>` after the `serve` line gives the address.

## No full test suite

When the repository has no full test suite, make the first deliverable, `d-1`, create it and
set `commands.test` in the repository's `qory.yaml` to the command that runs every test, and
`commands.install` when the tests need an install, so that later runs run it. Write the
`targeted` rows with its commands, and `plan: d-1` as their Source. The plan sets the
command, so never ask a person for it.

## The app address

With a `serve` command, the Summary has the line `App address: <url>`, outside a code block,
with an `http` or `https` address in backticks. The Commands table keeps its six columns.

## An example

```markdown
## Summary

The saved reply lists the new support hours, and a job sends a corrected reply.

App address: `http://localhost:3000/`

## Deliverables

| Id | Change | Criteria | Files | Check |
|---|---|---|---|---|
| d-1 | Change the hours in the saved reply. | AC-1, "The saved reply for delayed orders lists the support hours as 8:00 to 20:00"; AC-2, "The reply states that the hours apply every day, on weekends and public holidays too" | `replies/delayed-order.md` | scenario-1 |
| d-2 | State the closed day in the saved reply. | AC-3, "The reply states that support is closed on 25 December" | `replies/delayed-order.md` | scenario-2 |
| d-3 | Send a corrected reply from a job in a new file. | AC-4, "Each customer who got the reply with the old hours receives a corrected reply that lists the new hours" | `jobs/corrected-reply.ts`, `tests/` | `tests/corrected-reply.test.ts` |

## Commands

| Kind | Command | Test files | Result file | Result format | Rerun | Source |
|---|---|---|---|---|---|---|
| targeted | `npm test --` | `tests/**` | `reports/junit.xml` | `junit` | none | found: `package.json:7` |
| serve | `npm run dev` | none | none | none | none | found: `package.json:6` |
```

## Notes and review comments

Apply each note and each line that starts with "Fix first:" that concerns the plan.
 {classname} > out/go.json`, or `none`: a failed test then runs
  again by its file.
- **serve:** `none` in Test files, Result file, Result format and Rerun.
- **none:** For a kind with no such command, write `none` in Command and in the four cells
  after it, and the reason in Source.
- **Source:** in one of four forms: `repository: <file>`, `module: <name>`,
  `found: <file>:<line>`, or `plan: d-<N>` when `d-<N>` creates the command.

## Module commands

When no command of the repository meets "The commands" for a kind, copy the module line of
that kind that the session gives you,
`<kind> | <command> | <test files> | <result file> | <format> | module: <name>`, with
`module: <name>` as Source. Copy each `targeted`
line into a separate row, with its `{path}` or `{folder}` unchanged, and narrow its Test
files to the files that the tool's config runs, such as its include list or test folder. A
line `App address: <url>` after the `serve` line gives the address.

## No full test suite

When the repository has no full test suite, make the first deliverable, `d-1`, create it and
set `commands.test` in the repository's `qory.yaml` to the command that runs every test, and
`commands.install` when the tests need an install, so that later runs run it. Write the
`targeted` rows with its commands, and `plan: d-1` as their Source. The plan sets the
command, so never ask a person for it.

## The app address

With a `serve` command, the Summary has the line `App address: <url>`, outside a code block,
with an `http` or `https` address in backticks. The Commands table keeps its six columns.

## An example

```markdown
## Summary

The saved reply lists the new support hours, and a job sends a corrected reply.

App address: `http://localhost:3000/`

## Deliverables

| Id | Change | Criteria | Files | Check |
|---|---|---|---|---|
| d-1 | Change the hours in the saved reply. | AC-1, "The saved reply for delayed orders lists the support hours as 8:00 to 20:00"; AC-2, "The reply states that the hours apply every day, on weekends and public holidays too" | `replies/delayed-order.md` | scenario-1 |
| d-2 | State the closed day in the saved reply. | AC-3, "The reply states that support is closed on 25 December" | `replies/delayed-order.md` | scenario-2 |
| d-3 | Send a corrected reply from a job in a new file. | AC-4, "Each customer who got the reply with the old hours receives a corrected reply that lists the new hours" | `jobs/corrected-reply.ts`, `tests/` | `tests/corrected-reply.test.ts` |

## Commands

| Kind | Command | Test files | Result file | Result format | Source |
|---|---|---|---|---|---|
| targeted | `npm test --` | `tests/**` | `reports/junit.xml` | `junit` | found: `package.json:7` |
| serve | `npm run dev` | none | none | none | found: `package.json:6` |
```

## Notes and review comments

Apply each note and each line that starts with "Fix first:" that concerns the plan.

---
name: planning-builds
description: Load before you write a build plan. Contains the sections of the plan, the deliverables table and its Criteria cell, the limit of 7 deliverables, the Files of a deliverable and the check files, a deliverable in another folder of the run, the commands table and the commands that modules offer, the App address line, a change to the build plan in `implement-plan`, and what to do with a plan of more than 7 deliverables.
---

# Planning builds

Load ${qory:skills/artifact-text} and ${qory:skills/checking-build-plans} before you write.
The check list of `checking-build-plans` lists the form of the plan, and this skill adds
the rest.

A build plan lists the separate changes that Build makes for the approved acceptance
criteria, the files that each change may write, and the commands that check the work. It
contains no code, and it does not repeat the spec.

## Where the draft starts

Write `build-plan.md` at the top of the artifact folder. Plan from the
`acceptance-criteria.json` whose path the run gives you, the `spec`, the newest
`demo-scenarios` and the code explorer's report. That file is the target version of the
acceptance criteria, `acceptance-criteria/main/v<T>/acceptance-criteria.json`: the version
that the checks script reads your plan against. With no such path, plan from the newest
approved `acceptance-criteria`. The report shows which files exist and which commands the
repository has. A file or a command that neither the report, a file you read nor a module
line shows does not go into the plan. Where the spec and a newer criterion differ, the
criterion applies: a change from a person's feedback changes the criteria and leaves the
spec as it was.

Edit in place the copy of the newest `build-plan` that the run made, as `reading-the-work`
lists. A deliverable whose criteria did not change keeps its id. A deliverable that you
change in its Change, Criteria, Files or Check gets a new id, the next unused number above
the highest id in the newest `build-plan`, so that two changed deliverables get two ids,
and keeps its place in the table. Build builds each id once, so
a changed deliverable that keeps its id is not built again. In a change by
`implement-plan`, a path added to the Files of a row that is not built keeps the id, as
"A change to the build plan" lists.

## The sections

`build-plan.md` has these three sections, in this order:

1. `## Summary`: one to three sentences on what the build changes. When the Commands table
   has a `serve` row with a command, the Summary also has the line `App address: <url>`,
   as "The app address" lists.
2. `## Deliverables`: one table.
3. `## Commands`: one table.

After them, it has one section `## Commands in <name>` for each other folder of the run that
a deliverable has, as "Other folders of the run" lists, and no other section.

## The deliverables

The table has the columns `Id`, `Change`, `Criteria`, `Files` and `Check`, with one row per
deliverable.

- **Id:** `d-<N>`, counted from 1, each once. A changed deliverable has a new id, as "Where
  the draft starts" lists, so the numbers may have gaps. Build makes the deliverables in
  this order, so a deliverable needs nothing from a later one.
- **Change:** one sentence on what the change does, in words that a member reads. A
  deliverable is one change that one agent makes and one reviewer reads at once. Put the
  files and criteria of one behaviour in one deliverable. Never join unrelated changes to
  stay within 7.
- **Criteria:** each criterion that the change meets, as its id and its first sentence in
  quotes, `AC-<N>, "<the criterion's first sentence>"`, with `; ` between two criteria.
  Copy the sentence from the acceptance criteria without its full stop, and never write an
  id alone, such as `AC-1` or `ac-1`. Each criterion that is not removed is in at least one
  row.
- **Files:** every path that the change may write, below the top of the checkout, separated
  by commas, in one folder, as "Other folders of the run" lists. End a folder with `/`. The
  scope check before the push refuses a commit with a path that no Files cell lists. A path
  that does not exist yet is a file that the change creates, unless an earlier row lists it.
  The Change contains the words "new file" for it, or "new files" for several, with no path.
- **Check:** one value, so a deliverable lists criteria of one check only:
  - for criteria planned as `Tests`, the path of their test file, such as
    `tests/corrected-reply.test.ts`;
  - for criteria planned as `Demo: <title>`, the id of the scenario in the newest
    `demo-scenarios` that has that title, such as `scenario-1`;
  - for a deliverable with no such criterion, `n/a`.

## Other folders of the run

With the line "Folders:", the run has other folders besides the working folder: each is the
checkout of a change request that every run of the work item has, as `<name> at <folder>`,
such as `example-web-1a2b3c4d at .qory/change-requests/example-web-1a2b3c4d`. Plan a change
there as in the working folder, with these rules:

- **One folder per deliverable.** Write each path of its Files and its Check path as
  `<name>: <path>`, with the path relative to that folder, such as
  `example-web-1a2b3c4d: src/app/page.tsx`. A path with no name is a path of the working
  folder. A change in two folders is two deliverables.
- **No other name.** Use only a name of the line "Folders:". A change request that is in
  this run only has no line there, and no deliverable: a later run lacks its folder.
- **Its commands.** Add `## Commands in <name>`, with the heading as it is and no backticks,
  and the table of "The commands", `full` included, with the commands of that folder. The
  run gives you its module lines after the line "Module lines of <name>:".
- **A built row stays.** Keep a row that the build ledger lists as built as it is, also when
  the run lacks its folder.

Without the line "Folders:", every path is a path of the working folder.

## The check files

The checks of the criteria planned as `Tests` are written and committed before the
deliverables are built, and the scope check before the push refuses every path that no
Files cell lists. So each Check path of a test file is also in the Files of the same row.
When tests of that area use a helper or a fixture, the Files also list a folder for the new
helpers and fixtures of the check: the narrowest folder, at or below the first folder of the
Check path, that holds no file of the start commit that a check uses; a new folder fits, such
as `tests/support/` when it is new, never `tests/`. No file cell of any row lies below that
folder, other than a Check path: the scope check gives the check writer no folder with such
a file below it. The code explorer's report shows where the tests of that area live and
which helpers they use.

A folder cell covers every file in it, existing and new. List the narrowest folder that a
step changes, such as `tests/support/`, not `tests/`: Verify runs each locked check a second
time, and there it keeps each file that a Files cell names or holds as the change has it, and
puts each other file in the folder of a check back as on its base commit. The acceptance
lock holds only the files of the checks. Build's test review and the tamper review of Verify
read each change to a helper, a fixture, a setup file or a config of the test runner.

## A change to the build plan

`implement-plan` starts you when a developer or the debugger reported
`Blocked: needs a change to the build plan: <the change>`: its step cannot be built as the
plan states it, such as a fix that needs a path that no Files cell lists. You get that
"Blocked:" line and the report of the developer or the debugger in place of the code
explorer's report. Read the code of the files that the report lists before you change the
plan, and change only what the step needs:

- add a path to the Files of a deliverable that the build ledger does not list as built;
- add a deliverable after the last row, such as for a fix whose deliverables are all built.

Keep `## Commands`, each `## Commands in <name>`, the line `App address:`, each row that the
ledger lists as built, the Id, Change, Criteria and Check of every row, and each path of
each Files cell and its folder as the version before has them: the check of the push fails
on any other change. A new row in a folder that no row had before adds the section of that
folder. When the step needs another change, leave the plan as it is, and write in your
report what it needs.

## More than 7 deliverables

A build plan has at most 7 deliverables, and the script that checks it fails a plan with
more, unless a member answered "Which changes do you want to build in this work item?" with
"Build all <n> changes in this work item." with `<n>` of 8 or more: then the newest such
answer sets the limit to `<n>`. When the work needs more than 7 separate changes, still
write each of them in the draft, and list each one under "Over the limit:" in your report,
with its Criteria cell. Never drop a criterion, and never merge unrelated changes to reach
7. The session then asks a member which changes to build, and pushes no plan.

## The commands

The table has the columns `Kind`, `Command`, `Test files`, `Result file`, `Result format`
and `Source`, with one row for each of the kinds `lint`, `types`, `build` and `full`, one
`targeted` row per test tool, and a `serve` row when a criterion is planned as `Demo`.

- **targeted:** the command that runs the test files of one deliverable, one row per test
  tool. Write `{path}` where the paths of the test files go, or `{folder}` where their
  folder goes; with neither, the run adds the paths at the end. Test files has the globs of
  the files that the row runs, each relative to the repository; no file matches the globs of
  two targeted rows. Result format is the form of the Result file: `junit` for JUnit XML.
  Write each glob in backticks, and the command with no `#`, `;` or `&&`. Its Result file is
  the file that it writes.
- **full:** the command that runs every test, with its Result file and Result format. Test
  files is optional here, and nothing reads it. Never write `none` in Command: see "No full
  test suite".
- **lint, types, build, serve:** Test files, Result file and Result format are `none`.
- **Command:** a command that the explorer's report, a file or a module line shows. For a
  kind other than `full` with no such command, write `none` in Command and in the three
  cells after it, and in Source the reason, such as "The repository has no linter."
- **Source:** where the command comes from, in one of four forms: `repository: <file>`,
  when a file of the repository declares it; `module: <name>`, when a module line offers it;
  `found: <file>:<line>`, the file and line that state it; or `plan: d-<N>`, when
  deliverable `d-<N>` of this plan creates the command.

## Module commands

The session gives you the module lines: the commands that the modules of the
harness offer for this repository, one line per kind of check, and one per module for
`targeted`: `<kind> | <command> | <test files> | <result file> | <format> | module: <name>`,
or "No module offers check commands.". A command of the repository wins for its kind when it
meets the rules of that kind in "The commands". Else copy the module line into the row: its
command, its test files, its result file, its format, and `module: <name>` as Source. Copy
each `targeted` line into a separate row, with its `{path}` or `{folder}` unchanged. If a
tracked file matches the Test files of two targeted rows, narrow the globs: `check
build-plan` reports such a file. A line
`App address: <url>` after the `serve` line is the address for "The app address". With no
module line for a kind, "The commands" and "No full test suite" apply as they are.
`check build-plan` finds a `module: <name>` Source whose module offers no such command.

## No full test suite

When the repository has no full test suite, make the first deliverable, `d-1`, create it. It
counts in the 7 deliverables. Write the `full` and `targeted` rows with the commands that
`d-1` creates, and `plan: d-1` as their Source. Never write `none` in `full`,
and never ask a person for the command.

## The app address

When the Commands table has a `serve` row with a command, the Summary has one line outside
a code block that starts with `App address: ` and ends with the address of the app
after `serve` runs, as an `http` or `https` address in backticks. Take the
address from the explorer's report or from a file that it lists. The Commands table keeps
its six columns: the address is only in the Summary. With no such row, the Summary has no
such line.

## An example

```markdown
## Summary

The saved reply for delayed orders lists the new support hours, and a job sends a corrected
reply to each customer who got the old hours.

App address: `http://localhost:3000/`

## Deliverables

| Id | Change | Criteria | Files | Check |
|---|---|---|---|---|
| d-1 | Change the hours in the saved reply. | AC-1, "The saved reply for delayed orders lists the support hours as 8:00 to 20:00"; AC-2, "The reply states that the hours apply every day, on weekends and public holidays too" | `replies/delayed-order.md` | scenario-1 |
| d-2 | State the closed day in the saved reply. | AC-3, "The reply states that support is closed on 25 December" | `replies/delayed-order.md` | scenario-2 |
| d-3 | Send a corrected reply to each customer who got the old hours, from a job in a new file. | AC-4, "Each customer who got the reply with the old hours receives a corrected reply that lists the new hours" | `jobs/corrected-reply.ts`, `tests/` | `tests/corrected-reply.test.ts` |

## Commands

| Kind | Command | Test files | Result file | Result format | Source |
|---|---|---|---|---|---|
| targeted | `npm test --` | `tests/**` | `reports/junit.xml` | `junit` | found: `package.json:7` |
| lint | none | none | none | none | The repository has no linter. |
| types | `npx tsc --noEmit` | none | none | none | found: `package.json:12` |
| build | none | none | none | none | `package.json` has no build script. |
| full | `npm test` | none | `reports/junit.xml` | `junit` | found: `package.json:7` |
| serve | `npm run dev` | none | none | none | found: `package.json:6` |
```

## Notes and review comments

Apply each note and each line that starts with "Fix first:" that concerns the plan. A note
that concerns only another output is no word on the plan.

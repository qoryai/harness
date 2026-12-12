---
name: checking-build-plans
description: Load before you write a build plan, and before you review one. Contains what a version contains, the steps of a review, the Files rule for check files, and the check list for writer and reviewer alike.
---

# Checking build plans

A writer works through the check list before it reports. A reviewer does the section
"Review of a build plan", then the check list, and reads the plan against the acceptance
criteria and the code explorer's report.

## What a version contains

A `build-plan` version is one file, `build-plan.md`. Its sections, columns and cells are in
`planning-builds`, and the checks script checks them.

This document is not a Markdown document of `artifact-text`: skip the section "A Markdown
document" of `reviewing-drafts`, with its parts, pictures and word limit. The rest of
`artifact-text` applies.

## Review of a build plan

1. Before you read the plan, list what the person's words ask: the ticket, the notes, a
   person's word that a fact or finding quotes, each member's answer in the newest
   `questions`, and the newest approved acceptance criteria. A quote that differs from its
   source is a finding. Where the spec and a newer criterion differ, the criterion applies,
   and a plan that follows the criterion needs no finding: a change from a person's
   feedback changes the criteria and leaves the spec. A plan that does not follow an answer
   is a finding marked `writer`, `no direction` and `break`: the planner follows the answer,
   or reports that the answer needs a change.
2. Each deliverable is one change that one agent makes and one reviewer reads at once. A
   deliverable that joins unrelated changes, or one that splits one behaviour so that no
   part works alone, is a finding. A deliverable that needs a later one is a finding.
3. Compare the Files with the code explorer's report. A path of another folder of the run
   has the form `<name>: <path>`, and the report shows that folder's files. A change that
   the report shows in a file that no Files cell lists is a finding. So is a path that the
   change does not need. In a change to the build plan by `implement-plan`, you get the
   "Blocked:" line and the report of the developer or the debugger in place of the
   explorer's report: compare the Files with that report and with the code of the files that
   it lists. A path or a row that the blocked step does not need is a finding.
4. The Files rule: each Check path of a test file is also in the Files of the same row,
   and so is a folder for the new helpers and fixtures of the check, when the report shows
   that tests there use some: the narrowest folder, at or below the first folder of the Check
   path, that holds no file of the start commit that a check uses; a new folder fits, such as
   `tests/support/` when it is new, never `tests/`. A folder cell covers every file in it,
   existing and new, and Verify's second run of the locked checks keeps each such file as
   the change has it. A missing path is a finding marked `writer`, `no direction` and
   `no break`.
   So is a folder cell wider than the Change of its step needs, other than that helper
   folder, such as `tests/` when the step changes only files in `tests/support/`. So is
   a folder cell with a file cell of any row below it, other than a Check path, when the
   check writer may need to add files there, such as `tests/` with `tests/mocks/orders.ts`:
   the scope check gives the check writer no such folder, and `tests/support/` fits. The
   scope check before the push refuses a check, a helper or a fixture that no Files cell
   lists.
5. Each command is one that the explorer's report or a file shows. Read the file and line of
   each `found:` Source: a command that the line does not state, or one that no source
   shows, is a finding. A `targeted` row has Test files that match the test files of its
   tool, and a Result file in the form of its Result format. A row with the Source
   `plan: d-<N>` is a finding unless deliverable `d-<N>` creates that command, as the
   section "No full test suite" of `planning-builds` lists.
6. The address of the line `App address:` agrees with what the report shows.
7. A note or a line that starts with "Fix first:" that concerns the plan is applied. A
   change that nobody asked for is a finding.

## Check list

The run gives the writer each line of its checks script, so a break of a rule that the
script checks is no finding of a review, as `reviewing-drafts` lists. In `build-plan.md`,
the script checks the three sections in order, then one `## Commands in <name>` for each
other folder that a row has, and no other; 1 to 3 sentences in the Summary besides the line
`App address:`; at most 7 deliverables, each with an id `d-<N>` once and a Files cell of
paths; the Files and Check of a row in one folder, with the name of another folder of the
run that every run of the work item has, unless the ledger lists the row as built; each
Change with no id and no path (not its sentences); each Criteria cell as `AC-<N>, "<the first
sentence>"` with `; ` between criteria and the text of the criterion; each criterion in a
row, and the criteria of a row of one kind, `Tests` or `Demo`; a `Tests` criterion with a
test file path in Check and a `Demo` criterion with a scenario id, in the session the
scenario that shows each of them; a new id for a row that differs from the row of its id in
the newest version in its Change, Criteria, Files or Check, except a path that
`implement-plan` adds to a row that is not built; in the session, the words "new file" in
the Change once for each file of its Files that does not exist and that no earlier row
lists, or "new files"; the kinds and sources of each table of commands, with the reason in
Source for a kind with `none`, a command for `full`, and no `#`, `;` or `&&` in a `targeted`
command; the line `App address:` with a `serve` command, and only with one; and the
characters of the text. Judge the rest of the check list.

- The Summary says what changes and agrees with the deliverables.
- Each Change is in plain words. It may say "new file" for a file that the change creates.
- Each Check path of a test file is in the Files of its row, and so is a folder for the new
  helpers of its check, with no file cell below it other than a Check path, as the Files
  rule lists.
- Each command and each Source comes from the explorer's report or from a file that you
  read.
- The plan has no code and no secret. Each change and each file is one that a criterion or
  the explorer's report calls for.
- Each finding has its three marks, and is plain text with no backticks and no asterisks.

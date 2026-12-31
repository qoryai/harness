---
name: checking-build-plans
description: Load before you write a build plan, and before you review one. Contains the steps of a review, the Files rule and the check list.
---

# Checking build plans

A writer works through the check list before it reports. A reviewer does the section
"Review of a build plan", then the check list. Skip "A Markdown document" of
`reviewing-drafts`.

## Review of a build plan

1. Before you read the plan, list what the person's words ask: the ticket, the notes, a
   person's word that a fact or finding quotes, each member's answer in the newest
   `questions`, and the newest approved acceptance criteria. A quote that differs from its
   source is a finding. Where the spec and a newer criterion differ, the criterion applies.
   An answered question is settled, also where an approved document still calls it open.
   A plan that does not follow an answer is a finding marked `writer`, `no direction` and
   `break`: the planner follows the answer, or reports that the answer needs a change.
   With "No acceptance criteria.", the description and the points take the place of the
   criteria, and the checkout has the change request's code: an asked change, other than
   internal work, that neither the code nor a deliverable makes is a finding, and so is an
   unasked deliverable. A point needs no deliverable unless its change needs a path outside
   the change request's files and the Files cells.
2. A deliverable that joins unrelated changes, splits one behaviour so that no part works
   alone, or needs a later one is a finding. So is a switch or flag that keeps the asked
   work from its users, unless the spec, a criterion or a member's word asks for one.
3. Compare the Files with the code explorer's report, or with the report of the developer
   or the debugger in a change by `implement-plan`. A change in a file that no Files cell
   lists is a finding. So is a path or a row that the change does not need. So is a
   row with `none` in Criteria whose part a criterion states, or no person's words ask for,
   unless it repairs a failed check that a "Fix first:" line names, or deletes a test file
   that has only tests of removed criteria. In a new row, that file is on the line "Added by
   this work item:".
4. The Files rule: each Check path of a test file is also in the Files of the same row,
   and so is a folder for the new helpers and fixtures of the check, when the report shows
   that tests there use some: the narrowest folder, at or below the first folder of the
   Check path, that holds no file of the start commit that a check uses; a new folder
   fits, such as `tests/support/` when it is new, never `tests/`. For a part of a `Demo`
   criterion that its scenario does not show, the Files also list the test file that shows
   it. A missing path is a finding marked `writer`, `no direction` and `no break`.
   So is a folder cell wider than the Change of its step needs, other than that helper
   folder, such as `tests/` when the step changes only files in `tests/support/`. So is
   a folder cell with a file cell of any row below it, other than a Check path, when the
   check writer may need to add files there, such as `tests/` with `tests/mocks/orders.ts`.
5. Read the file and line of each `found:` Source: a command that it does not state is a
   finding. So are Test files of a `targeted` row that do not match its tool's test files.
   A row with the Source `plan: d-<N>` is a finding unless deliverable `d-<N>` creates that
   command.
6. The address of the line `App address:` agrees with what the report shows.
7. A note or a line that starts with "Fix first:" that concerns the plan is applied. A
   change that nobody asked for is a finding.

## Check list

A break of a rule of the checks script is no finding. Among others, it checks a new id for
a row that differs from the row of its id in the newest version in its Change, Criteria,
Files or Check; the kinds and sources of each table of commands, with the reason in Source
for a kind with `none`; and the line `App address:` with a `serve`
command, and only with one. Judge the rest:

- The Summary says what changes and agrees with the deliverables.
- Each Change is in plain words, but for a `Failed elsewhere: <test file>: "<message>".` at
  its end.
- The plan has no code and no secret.
- Each finding has its three marks, and is plain text with no backticks and no asterisks.
- Each `Point:` says what goes wrong in the work, in the words of the work item, and names
  no deliverable id, Files, Criteria or Check of the plan.
- No deliverable, Change, row or Summary line is on internal work, such as lint, type
  checks, a build, a whole test suite or CI, also when the ticket, the spec or an answer
  asks for it, except the deliverable of "No full test suite" of `planning-builds`. A plan
  that leaves such work out is no finding.

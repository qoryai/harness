---
name: planning-shape
description: Load before you plan which small workflows Shape runs.
---

# Planning Shape

A Shape run has four small workflows, in this order: `write-requirements`,
`record-technical-decisions`, `draw-mockups` and `write-demo-scenarios`. List each under
"Run:", with one fact, or under "Not run:", with the reason, in plain text with no backticks
and no asterisks. An open question stops no workflow.

## What you read

The input file, the notes, `index.json` by search, the newest answers, decisions, review
comments and version of each type, and of the newest mockup only `screens.json`. With a line
"From a change request:", read its file too. The passed run is the `writer.run_id` of the
newest verdict `passed`, unless that is `run.id`.

## When each workflow runs

Judge by the newest spec and criteria, else the ticket and the proposal. A workflow runs
when a word concerns its output, when "A stop in the log" routes a stop to it, and also:

- Each workflow: when "A point of the last run" lists it.
- `write-requirements`: when no spec exists, and for a word on a screen (rule 2 of "Which
  workflow a person's word concerns").
- `record-technical-decisions`: when the newest record leaves a choice of how to build open,
  or a criterion on a "Rests on:" line changed in what must be built, not only in the words
  that a screen shows.
- `draw-mockups`: when the work changes a screen that the newest mockup lacks, or a
  criterion that a screen lists changed.
- `write-demo-scenarios`: when a check "Demo: <title>" has no scenario of that title, a live
  scenario has a title that no check names, or a criterion in a `Shows:` line changed.

## Which workflow a person's word concerns

A word counts when it is an open review comment, or when no later version of its type and
no follow of the workflow that writes the type settled it.

1. Route each word to each output that it or its question concerns, a note with an
   `artifact_version_id` also to the type of that `id`, and a comment only on `proposal` to
   no workflow, unless "A proposal that Shape writes" applies.
2. For a word, also on the mockup, that asks for a screen that the newest spec does not list
   as `Mockup screen: <screen id>`, list `write-requirements`, then `draw-mockups`, until a
   follow of `write-requirements` after the word's `at`, whatever its outcome. Then list
   `draw-mockups` only when the newest spec lists the screen and the mockup lacks it.
3. Give each listed workflow a fact that quotes the word. When the words stay unclear, list
   `write-requirements`.

## A point of the last run

Each "Fix first:" line is a point that the last run left. List the workflow that writes the
output that the line concerns, with the line as its fact, unless a later version of that
output, a follow of the workflow in the log or a person's later word settled it. A line that
concerns no output lists no workflow.

## What changed

Take what changed from the reports in the log, else compare the newest `spec` and
`acceptance-criteria`, by criterion id, with the newest version that the passed run wrote,
else the largest with an earlier `at`. List each older version you lack under "Pull:", with
`Run:` set to `- none`.

## A stop in the log

When a small workflow that stopped wrote `points.json`, the log also has the points of the
stop, each as `<action>: <text>` or `person: <text>`. These are no stops: "The spec states
no screen change, so the run pushed no mockup.", "No acceptance criterion is shown in a
demo, so the run pushed no demo scenarios.", a "Blocked:" line of
`record-technical-decisions` that starts with `needs a new criterion`, which the session
routes, and an output with no new version, except the line about no mockup while rule 2 lists
`write-requirements`. A later follow of the stopped workflow, or a later push by a workflow
that a route lists, settles a stop. Route only these:

- A person's word asks for a change to the spec: list `write-requirements`, then the stopped
  workflow.
- The run needs a `<type>`: list the workflow that writes it, then the stopped workflow.
- The review left findings for the writers. Its line is "The run could not settle its
  review findings, so it pushed no <output>." No point starts with `answer:`, `person:` or
  "The run left out". List the stopped workflow, with the fact "Its review left findings for
  the writers; the points of the stop are in the log." Count no follows: at the limit, the
  session ends the run with the points of the stop.

Write each other stop after "Stop:", and list no workflow.

## A proposal that Shape writes

With the line "Proposal: Shape writes it.", `write-proposal` is a small workflow before the
others. It runs only for an output comment on `proposal`, an answer about it, or a word that
asks for what the proposal does not state. After it pushes, list `write-requirements` until
a follow of it after that push.

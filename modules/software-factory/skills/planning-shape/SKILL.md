---
name: planning-shape
description: Load before you decide which small workflows a Shape run follows. Contains what to read, when each workflow runs, how a person's word maps to a workflow, and where a stop goes.
---

# Planning Shape

A Shape run has four small workflows, in this order: `write-requirements`,
`record-technical-decisions`, `draw-mockups` and `write-demo-scenarios`. List each under
"Run:", with one fact, or under "Not run:", with the reason, in plain text with no backticks
and no asterisks. Plan only from what you read. An open question stops no workflow.

## What you read

Read the input file, the notes, the newest answers, decisions and review comments,
`index.json`, the newest `proposal`, `spec`, `acceptance-criteria`, `decision-record` and
`demo-scenarios`, and from the newest mockup only `screens.json`. The passed run is the
`writer.run_id`, in `index.json`, of the `version` of the newest verdict `passed`.

## When each workflow runs

Judge by the newest spec and acceptance criteria, or before a spec exists by the ticket and
the proposal. A workflow runs when a word concerns its output, when "A stop in the log"
routes a stop to it, and also:

- `write-requirements`: when no spec exists, when a person's word asks for a screen that the
  newest spec does not list as `Mockup screen:`, until a follow of `write-requirements`
  after the word's `at` (rule 4 of "Which workflow a person's word concerns").
- `record-technical-decisions`: when the newest record leaves a choice of how to build open,
  or a criterion on a "Rests on:" line changed.
- `draw-mockups`: when the work changes a screen that the newest mockup lacks, or a
  criterion that a screen lists changed.
- `write-demo-scenarios`: when a criterion's check "Demo: <title>" has no scenario of that
  title, a live scenario has a title that no check names, or a criterion in a `Shows:` line
  or its check changed.

## Which workflow a person's word concerns

A word counts when it is an open review comment, or when no later version of its type, no
later version by the passed run, and no follow of the workflow that writes the type settled
it.

1. Route a review comment by its text to each output that it concerns, and a comment only on
   `proposal` to no workflow. Rule 4 adds `write-requirements` to a comment that
   asks for a screen, also on the mockup only.
2. Map a note and each "Fix first:" line by its words, and a note with an
   `artifact_version_id` also to the type of that `id`.
3. An answer or a changed decision concerns each output that its question is about.
4. A word that asks for a screen that the newest spec does not list as
   `Mockup screen: <screen id>` needs the spec to change. List `write-requirements`, then
   `draw-mockups`, each with a fact that quotes the word. When the newest spec lists the
   screen and the newest mockup lacks it, list `draw-mockups` alone. After a follow of
   `write-requirements` in the log after the word's `at`, the spec needs no further change
   for the word, also when the reply of the spec writer has outcome `declined` or `asked`.
   Then list `draw-mockups` when the newest spec lists the screen and the newest mockup
   lacks it. Otherwise, when the spec does not list the screen and no other word or change
   needs `draw-mockups`, list it under "Not run", with that reason.
5. List each type that a word concerns, with a fact that quotes the word. When the words
   stay unclear, list `write-requirements`.

## What changed

Take what changed in this run from the reports in the log, else compare the newest `spec`
and `acceptance-criteria`, criterion by id, with the newest version of each that the passed
run wrote, else the largest version with an earlier `at`. List each older version that you
lack under "Pull:", all at once, with `Run:` set to `- none`.

## A stop in the log

A small workflow's stop reaches you as its line. When the workflow wrote `points.json`, the
log also has the points of the stop, each as `<action>: <text>` or `person: <text>`. These
are no stops: "The spec states no screen change, so the run pushed no mockup.", "No
acceptance criterion is shown in a demo, so the run pushed no demo scenarios.", and an
output with no new version. A later follow of the stopped workflow, or a later push by a
workflow that a route lists, settles a stop. The line about no mockup is a stop when a
person's word asks for a screen that the newest spec does not list as `Mockup screen:`, and
the log has no follow of `write-requirements` after the word's `at`: the spec needs a
change. Route only these:

- The spec needs a change, and a person's word asks for it: list `write-requirements`, with
  a fact that quotes that word, then the stopped workflow.
- The run needs a `<type>`: list the workflow that writes it, then the stopped workflow.
- The review left findings for the writers. Its line is "The run pushed <output> with
  review findings left." or "The run could not settle its review findings, so it pushed no
  <output>." No point starts with `answer:`, `person:` or "The run left out". List the
  stopped workflow, with the fact "Its review left findings for the writers; the points of
  the stop are in the log." Count no follows: at the limit, the session ends the run with
  the points of the stop.

Write each other stop after "Stop:", and list no workflow. These stops go there too:

- A stop with a point that starts with `answer:` or `person:`: a person must answer it.
- A stop with a point that starts with "The run left out": the writers cannot get the
  points that the run left out.
- A spec change that no person's word asks for and that no finding of a review left.

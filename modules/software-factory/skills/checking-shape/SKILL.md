---
name: checking-shape
description: Load before you read a Shape run's outputs together. Contains the steps of that read and where each finding goes.
---

# Checking Shape

Read the newest `spec`, `acceptance-criteria`, `decision-record`, `mockup` and
`demo-scenarios` together, and check only what a read across them shows. Load
`simple-communication` only before you write the first `Point:` line of a finding.

## Review across the outputs

1. Before you read the outputs, list everything that the ticket, instruction, comments,
   answers, changed decisions, review comments and `notes` ask. List a
   review comment for each output it fits. Flag each item that no output and no open
   question of this run covers, except a comment only on `proposal`. A word on the spec
   whose last reply has outcome `declined`, `answered` or `asked` is covered. A new
   criterion that a decision needs is no finding, also when a person asked to change no
   criterion.
2. A screen that a part of the spec changes and `screens.json` lacks, or a screen there that
   no part changes, is a finding for `draw-mockups`. Read only the lines of a mockup page
   that a search finds.
3. Each choice of how to build that the spec leaves open has a decision.
4. A check "Tests" for a criterion that a person can see, "Demo" for one that no one can
   see, or "Person" for one that a test or a film can decide, is a finding for
   `write-requirements`. A ticket that changes what people
   see on a screen with no check "Demo", or a ticket that changes nothing people see on a
   screen with one, is a finding for `write-requirements`.
5. A page that differs from a criterion its screen lists, with no visible line that the
   criterion applies, is a finding for `draw-mockups`.
6. An output that cites a criterion in older words gets a finding for its workflow.
7. A decision against the spec, a page or a step against a decision, and a step against what
   a page shows are findings. Where a person's word needs the spec or a criterion to
   change, the finding goes to `write-requirements`, unless the word is covered as step 1
   lists.
8. A workflow under "Not run" whose reason does not hold gets a finding.
9. In the newest `questions`, take the recommended option of each open question, unless the
   option has a `proposal`. An output that does not do it in full, and an option that asks
   more of a person or a run, are findings marked `writer` and `break`, also in an older
   version.

## Which workflow a finding goes to

Each finding, in plain text with no backticks and no asterisks, has a "Workflow:" line with
the one small workflow that changes the output. A finding that only a person can settle
goes to the workflow whose output depends on the answer, marked `person`. A finding on an
option of a question goes to the workflow that writes the output of the question's `about`,
else to `write-requirements`. A break that the checks script checks is no finding.

## A proposal that Shape writes

With the line "Proposal: Shape writes it.", read the newest `proposal` too. In step 1, a
comment only on `proposal` counts, and a word on the proposal that it does not cover is a
finding with "Workflow: write-proposal".

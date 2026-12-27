---
name: workflow-record-technical-decisions
description: "Orchestrate one ticket's technical decision record."
---

# Record technical decisions

This workflow requires subagents. First load ${qory:skills/run-artifacts},
${qory:skills/running-a-workflow}, then ${qory:skills/running-a-software-workflow}. There,
`<output>` is `decision-record`, `<workflow>` is `record-technical-decisions`, and what
changed is decision ids. Without one, end the session with "The run could not load the
rules it needs, so it pushed no decision record.", after you write it as
`{"reason": "<the line>", "module": "<qory.workflow.module of the input file>"}` to
`fault.json` in the folder `qory.outbox` of the input file when that is an absolute path.

Review comments: read.

Give the line "Working folder: read" at each start of every agent.

## The order of the run

1. Pull, then run `<qory> work-item show`.
2. Start ${qory:agents/explorer} with the input file's path, the artifact folder, and this
   question: How does the target work today for each technical choice that
   the parts under "## Changes" in the newest spec leave open? When a record exists and a
   higher workflow gave a fact, ask it, with the fact, only about the choices that the fact,
   a point of a stop or a change since that record concerns.
3. Copy the newest `decision-record`. Start ${qory:agents/decision-writer} with those
   paths, the run's number, the notes, any higher workflow's fact or finding and the code
   explorer's report. With the limit of step 2, tell it to change only the decisions on
   those choices.
4. Do the first item of "Questions and replies". In the same turn as the questions
   reviewer, or alone when that one does not start, start ${qory:agents/decision-reviewer}
   with the writer's inputs, its newest lists "What only a person can settle" and "Review
   comments", and `declines.md`.
5. Start no writer before both reports are in. Then do "Findings": first one start of the
   decision writer for all its findings, then one of the questions writer for its findings
   and any new lists. When the decision writer changed the record, review it again, also
   after a `clean` report. When both drafts are due for a second review, start both reviewers
   in the same turn. With no start of the decision reviewer left, start no decision writer,
   and treat the findings for it as those left after a last start.
6. Push the record only when it changed:

   ```
   <qory> artifact push decision-record <folder>/decision-record.md
   ```

7. Do the other items of "Questions and replies", then "The end".

## Failures

Under a higher workflow, a "Blocked:" line that starts with `needs a new criterion` writes
no point: push no record, and end with that line, unchanged.

A "Blocked:" line that starts with `no way left` ends the run with an `answer` point: "No
way to build meets the spec after the answer "<the answer>" to "<the question>", so the run
pushed no technical decision record." They are those of the newest question whether the
spec changes.

Its "Add:" item asks "Do you want to change the spec, or go on with no technical decision
record?", with each way to build that the run found and the rule or exclusion of the spec
that it breaks, quoted, as its context's start. Its options and their explanations:

- "Change the spec: <the rule or exclusion that the change removes>": "The run then writes
  the technical decision record on the changed spec."
- "Go on with no technical decision record": "The work goes on, and no record states its
  technical choices."

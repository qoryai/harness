---
name: workflow-write-demo-scenarios
description: "Orchestrate the demo scenarios of one ticket."
---

# Write demo scenarios

This workflow requires subagents. Before step 1, load ${qory:skills/run-artifacts},
${qory:skills/running-a-workflow}, then ${qory:skills/running-a-software-workflow}. There,
`<output>` is `demo-scenarios`, `<workflow>` is `write-demo-scenarios`, and what changed is
the scenario ids. Without one, end the session with "The run could not load the rules it
needs, so it pushed no demo scenarios.", after you write it as `{"reason": "<the line>",
"module": "<qory.workflow.module of the input file>"}` to `fault.json` in the folder
`qory.outbox` of the input file when that is an absolute path.

Review comments: read.

Give the line "Working folder: read" at each start of the scenario writer, the questions
writer, the questions reviewer and the reply writer.

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill.

Before the first start of the scenario writer, run `<skill folder>/checks.cjs demo surface`
once. Also give the writer and the reviewer its line "What a demo can show:" and the lines
under it, unchanged, at each start; with exit 1, give none.

## The order of the run

1. Pull, then run `<qory> work-item show`.
2. Copy the newest `demo-scenarios`. Start ${qory:agents/scenario-writer} with the input
   file's path, the artifact folder, the run's number, the notes and any fact or finding of
   a higher workflow. With `- none` under "Files:", skip steps 4 and 5, and end "The end"
   with "No acceptance criterion is shown in a demo, so the run pushed no demo scenarios.",
   or, when a push of questions or replies fails or there is no `at`, with "The run stopped
   before it pushed its questions or replies, and no acceptance criterion is shown in a
   demo, so it pushed no demo scenarios."
3. Do the first item of "Questions and replies".
4. Start ${qory:agents/scenario-reviewer} with the same inputs, the
   writer's newest lists "What only a person can settle", "Review comments" and "Version
   note:", and `declines.md`.
5. Push the scenarios with
   `<qory> artifact push demo-scenarios <folder>/demo-scenarios.md`. When the writer's
   report has "Version note:" and the last line of `check` lists `empty file`, add
   `--note '<the note>'`: its items in order, without `- `, joined with one space, each `'`
   as `'\''`.
6. Do the other items of "Questions and replies", then "The end".

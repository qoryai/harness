---
name: workflow-write-requirements
description: "Orchestrate the spec and acceptance criteria of one ticket, in a run of write-requirements or under a higher workflow."
---

# Write requirements

This workflow requires subagents. Before step 1, load ${qory:skills/run-artifacts},
${qory:skills/running-a-workflow}, then ${qory:skills/running-a-software-workflow}. There,
`<output>` is `spec`, `<workflow>` is `write-requirements`, and what changed is the `ac-N`
ids; in "Failures" and "The end", `<output>` is "spec and acceptance criteria". Without one,
end the session with "The run could not load the rules it needs, so it pushed no spec.",
after you write it as `{"reason": "<the line>", "module": "<qory.workflow.module of the
input file>"}` to `fault.json` in the folder `qory.outbox` of the input file when that is an
absolute path.

Review comments: read.

Give the line "Working folder: read" at each start of the spec writer, the questions writer,
the questions reviewer and the reply writer.

## The order of the run

1. Pull, then run `<qory> work-item show`.
2. Copy the newest `spec` and `acceptance-criteria`. Run `notes spec-writer --tree`, then
   start ${qory:agents/spec-writer} with the input file's path, the artifact folder, the
   run's number, the notes, the notes file and any fact or finding of a higher workflow.
3. Do the first item of "Questions and replies".
4. Check both drafts, then start ${qory:agents/spec-review} with the same paths and number,
   the notes, any such fact or finding, the writer's newest lists "What only a person can
   settle" and "Review comments", and `declines.md` when listed.
5. Push each that changed, the spec first, never `declines.md`:

   ```
   <qory> artifact push spec <folder>/spec.md
   <qory> artifact push acceptance-criteria <folder>/acceptance-criteria.json
   ```

6. Do the other items of "Questions and replies", then "The end".

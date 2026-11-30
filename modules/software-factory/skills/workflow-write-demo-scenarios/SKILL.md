---
name: workflow-write-demo-scenarios
description: Orchestrate the demo scenarios of one ticket, the scripts of its demo films and pictures. Start the agents, decide on each finding, and push the results. Use in a headless run of the workflow write-demo-scenarios, or when a higher workflow's skill lists this one.
---

# Write demo scenarios

This workflow requires subagents.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<output>` is
  `demo-scenarios`, `<workflow>` is `write-demo-scenarios`, and what changed is the scenario
  ids that changed.
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`.

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the three cannot be loaded, push nothing and end with "The run could
not load the rules it needs, so it pushed no demo scenarios."

Give the line "Working folder: read" at each start of the scenario writer, the questions
writer, the questions reviewer and the reply writer, whatever its reason: the checkout is
the target also of a run whose input file has no `target`.

## The order of the run

1. Pull, then run `<qory> work-item show`. Then run
   `<skill folder>/checks.cjs demo surface`, and keep its line, the surface line, with the
   notes. Under a higher workflow, this step only pulls, and the surface line is the one
   that workflow gives. When the surface line says the stack has no surface module, start
   no agent, push nothing and skip steps 2 to 6. Then, in "The end", the last line is "The
   stack has no surface module, so the run pushed no demo scenarios." It is no point and
   has no fix.
2. Copy the newest `demo-scenarios`, as "Copy the newest version" lists. Then start
   ${qory:agents/scenario-writer} with the input file's path, the artifact folder, the line
   "Working folder: read", the run's number, the notes and any fact or finding that a higher
   workflow gives. With `- none` under "Files:", skip steps 4 and 5. In step 6, the time is
   then the largest `at` in `index.json`. A failed push of questions or replies, or no `at`,
   ends the run as "Points" lists, with "The run stopped before it pushed its questions or
   replies, and no acceptance criterion is shown in a demo, so it pushed no demo scenarios."
   In "The end", the last line is "No acceptance criterion is shown in a demo, so the run
   pushed no demo scenarios."
3. Do the first item of "Questions and replies", with the line "Working folder: read" at
   each start.
4. Start ${qory:agents/scenario-reviewer} with the same paths, the run's number, the notes,
   any such fact or finding, the writer's newest lists "What only a person can settle",
   "Review comments" and, when the report has it, "Version note:", the lines under "Checks:"
   that "Check before each review" lists and, when the writer's report lists it, the path of
   `declines.md`. Decide on each report as "Findings" lists.
5. Push the demo scenarios only when they changed, as "Push only what changed" lists, and
   never `declines.md`:

   ```
   <qory> artifact push demo-scenarios <folder>/demo-scenarios.md
   ```

   When the writer's newest report has the list "Version note:", and the last line of
   `check` before the push lists `empty file`, push the file with the note, which a member
   reads beside the empty version. When only one of the two holds, start the writer again
   with that fact, as "Check before each push" lists.

   ```
   <qory> artifact push demo-scenarios <folder>/demo-scenarios.md --note '<the note>'
   ```

   `<the note>` is the items of that list, in order, each without its `- `, joined with one
   space into one line. Write each `'` in the note as `'\''`.

6. Do the other items of "Questions and replies", with the line "Working folder:
   read" at each start, then "The end".

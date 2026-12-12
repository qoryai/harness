---
name: workflow-write-requirements
description: "Orchestrate the spec and acceptance criteria of one ticket: start the agents, decide on each finding, and push the results. Use in a headless run of the workflow write-requirements, or when a higher workflow's skill lists this one."
---

# Write requirements

This workflow requires subagents.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<output>` is
  `spec`, `<workflow>` is `write-requirements`, and what changed is the `ac-N` ids that
  changed. In the lines of its sections "Failures" and "The end", `<output>` stands for
  "spec and acceptance criteria".
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`.

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the three cannot be loaded, push nothing and end with "The run could
not load the rules it needs, so it pushed no spec."

Give the line "Working folder: read" at each start of the spec writer, the questions writer,
the questions reviewer and the reply writer, whatever its reason: the checkout is the target
also of a run whose input file has no `target`.

## The order of the run

1. Pull, then run `<qory> work-item show`.
2. Copy the newest `spec` and `acceptance-criteria`, as "Copy the newest version" lists.
   Then start ${qory:agents/spec-writer} with the input file's path, the artifact folder,
   the line "Working folder: read", the run's number, the notes and any fact or finding
   that a higher workflow gives, such as the line "Moved build report:". Before each start
   of the spec writer, run `notes spec-writer --tree`, as "Notes in a start" of
   `running-a-workflow` lists, and pass the notes file. The checkout is the target, also
   with no `target` in the input file, so the call has no `--inputs`.
3. Do the first item of "Questions and replies", with the line "Working folder: read" at
   each start. When a higher workflow gives the points of a stop, quote them to the
   questions writer and the questions reviewer at each start in this step. If
   `questions.json` is at the top of the artifact folder, start the two also when the lists
   did not change, the writer first. Any other fact or finding keeps the rule of that item.
4. Start ${qory:agents/spec-review} with the input file's path, the artifact folder, the
   run's number, the notes, any such fact or finding, the writer's newest lists "What only a
   person can settle" and "Review comments" and, when the writer's report lists it, the path
   of `declines.md`, after the check that "Check before each review" lists for both drafts.
   Decide on each report as "Findings" lists.
5. Push the spec, then the acceptance criteria, and never `declines.md`. Check each of the
   two, one at a time, as "Push only what changed" lists, and push it only when its file
   changed. The two pushes together are the push of `<output>`, and the time is that of the
   last one you made:

   ```
   <qory> artifact push spec <folder>/spec.md
   <qory> artifact push acceptance-criteria <folder>/acceptance-criteria.json
   ```

6. Do the other items of "Questions and replies", with the line "Working folder:
   read" at each start, then "The end".

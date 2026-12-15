---
name: workflow-write-specification
description: "Orchestrate the Shape stage of one ticket."
---

# Write specification

This workflow requires subagents.

Before step 1, and again after a lost session, load ${qory:skills/run-artifacts},
${qory:skills/running-a-workflow}, then ${qory:skills/running-a-software-workflow}. There,
`<workflow>` is `write-specification`, so this run is alone, and each small workflow you
follow is under it; its rules on agents, failures and points also apply to this skill's two
agents. Load ${qory:skills/workflow-write-requirements},
${qory:skills/workflow-record-technical-decisions}, ${qory:skills/workflow-draw-mockups} and
${qory:skills/workflow-write-demo-scenarios} when step 3 first reaches each. When a skill
cannot be loaded, end with "The run could not load the rules it needs."

`<skill folder>` is the folder of `running-a-workflow`. Write each report in the turn of
your next tool call: a turn with text and no tool call ends a headless run.

Give the line "Working folder: read" at each start of the planner and the questions writer.

## The order of the run

1. Pull, then run `<qory> work-item show`, and take `run.id` and `verdict` too. A small
   skill's step 1 then only pulls. After
   "Nothing pulled", follow only `write-requirements`, alone. With an entry of `inputs`
   whose `type` is `build-report` and whose `from` is `move`, run
   `<qory> artifact pull build-report --version <N>` for its largest `version.number`, and
   give the line "Moved build report: <folder>/build-report/main/v<N>/build-report.md" at
   each start of the planner and, with the notes, to `write-requirements` alone.
2. Pull, except right after step 1, and start ${qory:agents/shape-planner} with the input
   file's path, the artifact folder, `run.id`, the newest verdict, the notes, and the log:
   each small workflow you followed, with its report, and each start of `shape-reviewer`.
   A lost log starts again with the entry `lost`; then pass on the points of a `points.json`
   at the top of the artifact folder as on a "Stop:" line, with no `--back`. For each
   version under "Pull:", run `<qory> artifact pull <type> --version <N>`, then start the
   planner again.
3. Follow each workflow under "Run:" or with a pending item, once per pass, in the order
   spec, technical decision, mockups, demo scenarios. Each new list and each return from
   step 4 starts a pass. Give the workflow the planner's fact and its pending items, quoted,
   with the notes. When the fact names the points of a stop, also give it those points from
   the log, quoted: it quotes them to its questions writer and reviewer, and starts both
   even when the lists did not change. Then, by the first case that fits its report:
   - With a path of `points.json`, keep each point in the log with the report, a `run_again`
     point of a finding marked `person` as `person: <text>` and each other as
     `<action>: <text>`. Run `<skill folder>/checks.cjs keep-points <workflow>-<n>`, with
     `<n>` the follow's number that `starts` printed, keep that name with the points, and do
     step 2. With 1, pass the points on as on a "Stop:" line, with no `--back`. On a "Stop:"
     line, run `keep-points` with the name of the newest stop and `--back`, run
     `<qory> run verdict escalate --points <folder>/points.json`, and end with the line that
     ended the small workflow.
   - With any other line that ended it, except that no screen changes or that no criterion
     is shown in a demo, end the run as "Points" lists, with that line.
   - After a push of the spec or the acceptance criteria, or after a follow of
     `write-requirements` that pushed no spec while a later workflow of the same pass is
     still listed or has a pending item, do step 2. Other pending items stay pending.
4. Pull, then run `check` on the newest `<folder>/<type>/main/v<N>/<type>.md` of
   `decision-record` and of `demo-scenarios`, each that has one. When it prints no line,
   start ${qory:agents/shape-reviewer} with the input file's path, the artifact folder, the
   run's number, the notes and the planner's newest "Not run". Each line of `check` is a
   pending item of the workflow that writes its type, and each finding one of the workflow
   it lists. An "Unverified:" claim starts no writer and is kept. With any pending item, do
   step 3 for only those workflows, then this step again.
5. After `clean`, run `<qory> run verdict passed`, and end with the line of "The end" of
   `running-a-workflow`, or, when no file changed, with "No output changed, so the run
   pushed no new version."

## Limits

Follow `write-requirements` at most three times and each other workflow twice, and start
`shape-reviewer` at most three times. Before each, but not before a start that fixes only a
report, run `<skill folder>/checks.cjs starts <run> <name> <limit>`, such as
`starts <run> write-requirements 3`. It prints the `<n>` of that follow. When it exits with
1, a finding that needs that start ends the run as a finding left.
A planner's fact that names the points of a stop ends it as a "Stop:" line does in step 3.
Any other planner's fact, and a line of a `check` of step 4, that needs that start ends it
with a `run_again` point: "This run had no round left for a needed change to the <output>."
There, `<output>` is "spec and acceptance criteria", "technical decision record", "mockups"
or "demo scenarios". For a line of a `check`, start no `shape-reviewer` and push nothing
more first.

## Failures

A failure of either agent, a finding with a missing or unknown "Workflow:" line, and a third
"Pull:" in a row end the run as "Points" lists, with "An agent the run needs did not finish
its work, so the run stopped before its last read."

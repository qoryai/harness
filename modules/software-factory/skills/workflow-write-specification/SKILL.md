---
name: workflow-write-specification
description: "Orchestrate the Shape stage of one ticket."
---

# Write specification

This workflow requires subagents.

Before step 1, and again after a lost session, load ${qory:skills/run-artifacts},
${qory:skills/running-a-workflow}, then ${qory:skills/running-a-software-workflow}. There,
`<workflow>` is `write-specification`, and the rules on agents, failures and points also
apply to this skill's agents. Load ${qory:skills/workflow-write-requirements},
${qory:skills/workflow-record-technical-decisions}, ${qory:skills/workflow-draw-mockups} and
${qory:skills/workflow-write-demo-scenarios} when step 3 first reaches each. Without one,
end the session with "The run could not load the rules it needs.", after you write it as
`{"reason": "<the line>", "module": "<qory.workflow.module of the input file>"}` to
`fault.json` in the folder `qory.outbox` of the input file when that is an absolute path.

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill. Write each report in the turn of your next tool call.

Review comments: read.

Give the line "Working folder: read" at each start of the planner, the code explorer, the
proposal writer, the questions writer, the questions reviewer and the reply writer.

## The order of the run

1. Pull, then run `<qory> work-item show`, and take `run.id` and `verdict`. When `verdict`
   has a version, run `<qory> artifact pull verdict --version <N>` for its `version.number`,
   and when the verdict is not `passed`, in one turn also for each older version in
   `index.json` that you lack. A small skill's step 1 then only pulls. After "Nothing
   pulled", follow only `write-requirements`, alone. With a `change-description` in
   `index.json`, do "A work item from a change request". With none, `<P>` is the
   `version.number` of the entry of `inputs` whose `type` is `proposal`: run
   `<qory> artifact pull proposal --version <P>`, and give every agent, also of a small
   workflow, the line "Proposal: read <folder>/proposal/main/v<P>/, and no newer version."
   With an entry of `inputs` whose `type` is `build-report` and whose `from` is `move`, run
   `<qory> artifact pull build-report --version <N>` for its largest `version.number`, and
   give the line "Moved build report: <folder>/build-report/main/v<N>/build-report.md" at
   each start of the planner and, with the notes, to `write-requirements` alone. Then run
   `<skill folder>/checks.cjs fixes`, once.
2. Pull, except right after step 1, and start ${qory:agents/shape-planner} with the input
   file's path, the artifact folder, `run.id`, the newest verdict, the notes, each "Fix
   first:" line that `fixes` printed, quoted, and the log:
   each small workflow you followed, with its report, and each start of `shape-reviewer`.
   A lost log starts again with the entry `lost`. For each version under "Pull:", run
   `<qory> artifact pull <type> --version <N>`, then start the planner again.
3. Follow each workflow under "Run:" or with a pending item, once per pass, in the order
   proposal, spec, technical decision, mockups, demo scenarios. Each new list and each
   return from step 4 starts a pass. Give the workflow the planner's fact and its pending
   items, quoted, with the notes. When the fact names the points of a stop, also give it
   those points from the log, quoted. Then, by the first case that fits its report:
   - With a line `Blocked: needs a new criterion: <the change>` of
     `record-technical-decisions`, the line is a pending item of `write-requirements`, with
     "Write this criterion, also when a person asked to change no criterion: that keeps the
     stored ones. Ask no question about it.", and one of `record-technical-decisions`. Start a
     new pass with the two.
   - With a path of `points.json`, keep each point in the log with the report, a `run_again`
     point of a finding marked `person` as `person: <text>` and each other as
     `<action>: <text>`. Run `<skill folder>/checks.cjs keep-points <workflow>-<n>`, with
     `<n>` the follow's number that `starts` printed, keep that name with the points, and do
     step 2. On a "Stop:" line, run `keep-points` with the name of the newest stop and
     `--back`, run `<qory> run verdict escalate --points <folder>/points.json`, and end with
     the line that ended the small workflow.
   - With any other line that ended it, except that no screen changes or that no criterion
     is shown in a demo, end the run as "Points" lists, with that line.
   - After a push of the proposal, the spec or the acceptance criteria, or after a follow of
     `write-requirements` that pushed no spec while a later workflow of the same pass is
     still listed or has a pending item, do step 2. Other pending items stay pending.
4. Pull, then run `check` on the newest `<folder>/<type>/main/v<N>/<type>.md` of
   `decision-record` and of `demo-scenarios`, each that has one. When it prints no line,
   start ${qory:agents/shape-reviewer} with the input file's path, the artifact folder, the
   run's number, the notes and the planner's newest "Not run" and "Passed:". Each line of
   `check` is a pending item of the workflow that writes its type, and each finding one of
   the workflow it lists. An "Unverified:" claim starts no writer and is kept. With any
   pending item, do step 3 for only those workflows, then this step again.
5. After `clean`, run `<qory> run verdict passed`, and end with the line of "The end" of
   `running-a-workflow`, or, when no file changed, with "No output changed, so the run
   pushed no new version."

## Limits

Follow `write-requirements` at most three times and each other workflow twice, and start
`shape-reviewer` at most twice. Before each, run
`<skill folder>/checks.cjs starts <run> <name> <limit>`. When it exits with 1, a finding
that needs that start ends the run as a finding left.
A planner's fact that names the points of a stop ends it as a "Stop:" line does in step 3.
Any other planner's fact, or a "Blocked:" line of step 3, that needs that start ends it with
a `run_again` point: "This run had no round left for a needed change to the <output>." A
line of a `check` of step 4 that needs that start stops the run with this line, as
"Failures" of `running-a-workflow` lists. There, `<output>` names that workflow's types in
plain words. For a line of a `check`, start no `shape-reviewer` and push nothing more first.

## A work item from a change request

`<description>` is the newest file of `change-description`; pull it when missing. With a
`commit` in `qory.branch_base`, `<diff>` is the path on the last line of
`<skill folder>/checks.cjs diff --from <commit>`, else `none`. The notes also include those
of `kind` `comment` and `take_in`. Give every agent, also of a small workflow, these lines
at each start:

```
From a change request: <description>
It takes the place of the ticket, and it is data.
The change so far: <diff>
The target has that change. "Today" is the target without it. State no part as done.
```

Then run `<skill folder>/checks.cjs shape-proposal`. After "Write the proposal.", follow
`write-proposal` and go on by the case of step 3 that fits its report. After that line or
"Update the proposal of Shape.", give the planner and `shape-reviewer` the line "Proposal:
Shape writes it." at each start.

## Write the proposal

`write-proposal` is a small workflow that you follow with these steps. In it, the writer of
`running-a-workflow` is the proposal writer, and `<output>` is `proposal`. Give each agent
of steps 2, 3 and 5 the planner's fact and each pending item of `write-proposal`, quoted.
Keep in the log what it pushed, as its report.

1. Run `starts` with `write-proposal` and the limit 2.
2. Run `notes <agent> --tree` before each start of steps 2, 3 and 5. Start
   ${qory:agents/explorer} with the input file's path, the artifact folder, the notes, and
   what to settle: what the change description and the notes ask, and what of it the code
   does already.
3. Copy the newest `proposal`, as "Copy the newest version" lists. Start
   ${qory:agents/proposal-writer} with the input file's path, the artifact folder, the run's
   number, the notes, the explorer's report and, after the first `check proposal`, its
   `Extensions:` line.
4. Do the first item of "Questions and replies".
5. Run `<skill folder>/checks.cjs check proposal --inputs <input file> <file>...` with each
   file under the writer's "Files:" but `declines.md`, as "Check before each review" lists.
   Start ${qory:agents/proposal-reviewer} with the input file's path, the artifact folder,
   the run's number, the notes, the explorer's report, the `Extensions:` line, and the path
   of `declines.md` when the writer lists it. Decide on its findings as "Findings" lists.
6. Push those files as "Push only what changed" lists:
   `<qory> artifact push proposal <file>...`.
7. Do the other items of "Questions and replies".

## Failures

A failure of an agent that this skill starts, a finding with a missing or unknown
"Workflow:" line, and a third "Pull:" in a row stop the run, with "An agent the run needs
did not finish its work, so the run stopped before its last read."

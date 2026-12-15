---
name: workflow-write-specification
description: "Orchestrate the Shape stage of one ticket: start the planner, follow the small workflows it lists, start the read across their outputs, and record the verdict. Use in a headless run of the workflow write-specification."
---

# Write specification

This workflow requires subagents.

- ${qory:skills/run-artifacts}: before step 1, once per run.
- ${qory:skills/running-a-workflow}: before step 1, once per run. There, `<workflow>` is
  `write-specification`, so this run is alone, and a small workflow you follow is under it.
  Its rules on agents, failures and points also apply to this skill's two agents.
- ${qory:skills/running-a-software-workflow}: before step 1, once per run, after
  `running-a-workflow`.
- ${qory:skills/workflow-write-requirements},
  ${qory:skills/workflow-record-technical-decisions}, ${qory:skills/workflow-draw-mockups}
  or ${qory:skills/workflow-write-demo-scenarios}: once each, when step 3 first reaches it.

After a lost session, load the first three again, and each small workflow's skill when step
3 next reaches it. Without a way to load a skill, read each `SKILL.md` where your runtime
lists it. When one cannot be loaded, push nothing more, and end the run with the line "The
run could not load the rules it needs." When `running-a-workflow` is loaded, end as its
section "Points" lists. Otherwise, write this text to `points.json` in `/tmp/qory-artifacts`
in a run where that folder exists, else in `.qory/artifacts`, run
`<qory> run verdict escalate --points <that folder>/points.json`, and end with that line:

```json
[
  {
    "text": "The run could not load the rules it needs.",
    "action": "run_again"
  }
]
```

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill: put `running-a-workflow` in place of the last name of the folder that your runtime
states for this skill.

A turn with text and no tool call ends a headless run, so write each report in the turn of
your next tool call.

This run drafts every output that the work needs, in the recommended direction. By the rule
"Decide or ask", which each writer loads, decide every point that the rule allows, and ask
only what a person must answer by it, such as a change of scope or a split of the work item.

Give the line "Working folder: read" at each start of the planner and the questions writer,
whatever its reason: the checkout is the target also of a run whose input file has no
`target`.

## The order of the run

1. Pull, then run `<qory> work-item show`, and also take `run.id` and `verdict`, the newest
   verdict with its `verdict` and `version`, or none when `verdict` is null. A small skill's
   step 1 then only pulls, and reuses the run's number and the notes, which you keep with
   the log. Run the command again only when you lost them. After "Nothing pulled", follow
   only `write-requirements`, as a session alone, and end as its skill lists.
   Also take each entry of `inputs` whose `type` is `build-report` and whose `from` is
   `move`: the report of a build that a member moved the work item out of, such as a Fast
   track attempt after Switch to Standard. With one, `<N>` is its `version.number`, the
   largest with several: run `<qory> artifact pull build-report --version <N>`, and give
   the line "Moved build report: <folder>/build-report/main/v<N>/build-report.md" at each
   start of the planner and, with the notes, to `write-requirements`, which gives it to the
   spec writer. Give the line to no other small workflow. Give the path, and copy no text of
   the report.
2. Pull, except right after step 1, and start ${qory:agents/shape-planner} with the input
   file's path, the artifact folder, the line "Working folder: read", `run.id`, the newest
   verdict, the notes, and the log: each small workflow you followed, with its report, and
   each start of `shape-reviewer`. When you lose the log, start it again with the entry
   `lost`, and add each later entry after it. Then, when `points.json` is at the top of the
   artifact folder, the log never kept that stop, and its small workflow and line are lost
   with the log: pass its points on as on a "Stop:" line in step 3, with no `--back`, and
   end with the text of its first point. Do this step whenever you lose the list. For
   each version under "Pull:", run
   `<qory> artifact pull <type> --version <N>`, then start the planner again.
3. Follow each workflow under "Run:" or with a pending item, once per pass, in the order
   spec, technical decision, mockups, demo scenarios. Each new list and each return from
   step 4 starts a pass. Give the workflow the planner's fact and all its pending items,
   quoted, with the notes. When the fact names the points of a stop, also give the workflow
   the points of that stop from the log, quoted, as the points of a stop. Then, by the
   first case that fits its report:
   - With a path of `points.json`, keep each of its points in the log with the small
     workflow's report: a `run_again` point of a finding marked `person` as
     `person: <text>`, and each other point as `<action>: <text>`. Then run
     `<skill folder>/checks.cjs keep-points <workflow>-<n>`, where `<n>` is the follow's
     number that `starts` printed, keep that name with the points, and do step 2. With 1,
     `points.json` stays at the top: pass its points on as on a "Stop:" line, with no
     `--back`. On a "Stop:" line, run `keep-points` with the name of the newest stop and
     `--back`, then pass the points on: run
     `<qory> run verdict escalate --points <folder>/points.json`, and end with the line
     that ended the small workflow.
   - With any other line that ended it, except that no screen changes or that no criterion
     is shown in a demo, end the run as "Points" lists, with that line.
   - After a push of the spec or the acceptance criteria, or after a follow of
     `write-requirements` that pushed no spec while a later workflow of the same pass is
     still listed or has a pending item, do step 2. Other pending items stay pending.
4. Pull, then run `check` of `running-a-workflow`'s section "Checks" on the newest version
   of `decision-record` and of `demo-scenarios`, each that has one: the type, then the file
   `<folder>/<type>/main/v<N>/<type>.md` with the largest `<N>`. These checks read the
   newest acceptance criteria and questions, so they find what an older version no longer
   matches. Each line that a `check` printed is a pending item of the workflow that writes
   its type: `record-technical-decisions` for `decision-record`, and `write-demo-scenarios`
   for `demo-scenarios`. With such an item, start no `shape-reviewer`: do step 3 for only
   the workflows with a pending item, then this step again. When no `check` printed a line,
   start ${qory:agents/shape-reviewer} with the input file's path, the artifact folder, the
   run's number, the notes and the planner's newest "Not run". Each finding is a pending
   item of the workflow it lists. An "Unverified:" claim is one too, once per run: a claim
   that a follow of its workflow already got stays open and is no pending item. With any
   pending item, do step 3 for only the workflows with a pending item, then this step again.
5. After `clean`, run `<qory> run verdict passed`, and end with one line that lists the
   newest version this run pushed of each type, in the form of the section "The end" of
   `running-a-workflow`, such as "The run pushed version 2 of the spec and version 1 of the
   mockups." When the run pushed nothing, because no file changed, end with "No output
   changed, so the run pushed no new version."

## Points to fix first

The lines that start with "Fix first:", as "Points to fix first" of `running-a-workflow`
lists, go where the notes go. The planner maps each line by its words, as it maps a note,
each small workflow gives the lines to its writer and reviewer as that section lists, and
`shape-reviewer` checks that each point about the pushed outputs is fixed.

## Limits

Follow `write-requirements` at most three times in a run and each other workflow twice, and
start `shape-reviewer` at most three times. Before each follow and each start, run `starts`
of `running-a-workflow`'s section "Checks" with `<run>`, the workflow's name or
`shape-reviewer`, and the limit, such as
`<skill folder>/checks.cjs starts <run> write-requirements 3`. Run no `starts` before a
start that fixes only a report, as "Check each report" of `running-a-workflow` lists. That
start does not count toward the agent's start limit. `<run>` is `run.id`, or `local` with no
`run.id`, as "Count the starts" of `running-a-workflow` lists. In a run, the script keeps
the counts in the artifact folder, so a lost session loses no start. The number that it
prints is the follow's number `<n>` in the names of that workflow's reviewers, such as
`write-requirements-2-spec-reviewer`. When `starts` exits with 1, each finding that needs
that start ends the run as "Points" lists, as a finding left, with its `Point:` line as the
text. A planner's fact that names the points of a stop ends the run as a "Stop:" line does
in step 3, with the name of that stop and the line that ended the stopped workflow. Any
other planner's fact, and a line of a `check` of step 4, that needs that start ends the run
with a `run_again` point: "This run had no round left for a needed change to the <output>."
There, `<output>` is "spec and acceptance criteria", "technical decision record", "mockups"
or "demo scenarios", by the workflow of the fact or the line. For a line of a `check`, start
no `shape-reviewer` and push nothing more before that end. A claim at a limit stays.

## Failures

A failure of either agent, a finding with a missing or unknown "Workflow:" line, and a third
"Pull:" in a row end the run as "Points" lists, with "An agent the run needs did not finish
its work, so the run stopped before its last read."

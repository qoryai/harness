---
name: workflow-plan-implementation
description: "Orchestrate the build plan of one ticket."
---

# Plan implementation

This workflow requires subagents.

Before step 1, load ${qory:skills/run-artifacts}, ${qory:skills/running-a-workflow}, then
${qory:skills/running-a-software-workflow}. There, `<output>` is `build-plan`, `<workflow>`
is `plan-implementation`, and what changed is the `d-N` ids; in "Failures" and "The end",
`<output>` stands for "build plan". Without one, push nothing and end the session with "The
run could not load the rules it needs, so it pushed no build plan.", after you write it as
`{"reason": "<the line>", "module": "<qory.workflow.module of the input file>"}` to
`fault.json` in the folder `qory.outbox` of the input file when that is an absolute path.

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill.

Give the line "Working folder: read" at each start of the code explorer, the planner, the
plan reviewer, the scenario writer and the questions writer.

## The order of the run

1. Pull, then run `<qory> work-item show` and `<skill folder>/checks.cjs fixes` once. Give
   each "Fix first:" line to the planner and the plan reviewer, as "Points to fix first"
   lists. Run the `find` of "Further repositories" of
   `running-a-software-workflow`, then `<skill folder>/checks.cjs resume` once, as "The
   build ledger" there lists. Do "The revert of a Fast track attempt". Run
   `<skill folder>/checks.cjs changes` once, as "Change mode" lists. In this workflow, a
   last line that ends with ": 0 changed, 0 added, 0 removed." counts as "No criterion changed
   since": a check under "Causes of the run:" is work of `write-acceptance-checks`. With the
   line "No criterion changed since", no line "Feedback changes:" and no line "Went back:" of
   `fixes`, do "No criterion changed" and stop here. With a line "Feedback changes:", also do "A
   person's comment on a criterion" in steps 2 to 4; with "Went back:", "After a go-back". With
   "Full run: the work item has no acceptance criteria", do "No acceptance criteria" too.
2. Run `step begin` for the step `plan` of `plan-implementation`, as "The build ledger"
   lists. Its files are `<folder>/acceptance-criteria/main/v<T>/acceptance-criteria.json`
   and, when the work item has one, the `spec.md` that the pull wrote. `<T>` is the
   `target` of `.qory/build/changes.json` in the working folder, else the largest `number`
   of the versions of `acceptance-criteria` in `<folder>/index.json` with no `cancelled`
   set to `true`. With "Replay plan", start no agent and push nothing: go to "The end".
3. Copy the newest `build-plan`, and copy `acceptance-criteria` with `<T>` as its version.
   Run `<skill folder>/checks.cjs commands --inputs <input file>` once, as "Module commands"
   lists, and do "Folders of the run" and "The files of this work item". When
   `<folder>/.reports/` holds a report of the
   code explorer from an earlier session of this run, start no explorer: use the newest,
   `code-explorer-<n>.md` with the largest `<n>`. Otherwise run `notes` for the explorer
   with `--tree`, and start ${qory:agents/explorer} with the input file's path, the
   artifact folder, the "Further repositories" line, the module lines, the lines of
   "Folders of the run", and what to settle: for each criterion of the
   `acceptance-criteria.json` of step 2, whose path you give it, the files that its change
   touches, the tests of that area, and the commands that run one test file and the app. In
   change mode, give it the lines "Changed:" and "Added:" of `changes`, quoted, for those
   criteria only. With the explorer's report, run `<skill folder>/checks.cjs hooks
   after-code-map`.
4. Run `notes` for the planner with `--files` and the paths under the explorer's "Facts:".
   Start ${qory:agents/planner} with the input file's path, the artifact
   folder, the run's number, the notes, the "Further repositories" line, the lines of
   "Folders of the run", the path of the `acceptance-criteria.json` of step 2, the code
   explorer's report, unchanged, the module lines, and any finding to fix. When the work
   item has `questions`, also give it the path of the newest,
   `<folder>/questions/main/v<N>/questions.json` with the largest `<N>`. In change mode,
   also give it the lines "Changed:", "Added:" and "Removed:" of `changes`, quoted, and tell
   it to change only the deliverables that list those criteria. After each start of the
   planner, do "A criterion that the planner rewords" before step 5. Then, with the line
   "Scenarios to check:" of the last `changes`, do "The demos of a changed criterion".
5. Run `check build-plan --inputs <input file> <folder>/build-plan.md`, as "Check before
   each review" lists. When `check` has no finding, run
   `<skill folder>/checks.cjs screens --inputs <input file> --plan`. When it prints a line
   that starts with `needs a demo criterion for a screen change: `, run
   `step end plan failed`, push nothing, and end as "Stops on the spec" of
   `running-a-software-workflow` lists for each such line. With 2 or 3, end as "Failures"
   lists for the checks script.
6. Run `<skill folder>/checks.cjs step end plan done` with no path and no `--report`: it
   prints the path of the review file. Count each start of the plan reviewer with
   `plan-implementation-<n>-plan-reviewer` as `<name>`, where `<n>` is the pass that
   `step begin` printed in step 2, such as 2 for "Run plan as pass 2".
   Start ${qory:agents/plan-reviewer} with the input file's path, the artifact folder, the
   run's number, the notes, the code explorer's report, unchanged, and the path of the review
   file. After each review, run the same `step end` again, and do no step 7 while it prints a
   line that starts with "Start plan-reviewer" or "Fix the blocking findings". After each start
   of the planner, do steps 5 and 6 again, also when the plan did not change. After the last
   review, start the planner no more.
7. Push the build plan only when it changed:

   ```
   <qory> artifact push build-plan <folder>/build-plan.md
   ```

8. Run `step end plan done` with the planner's last report, the version that the push
   stored, and one `--attempt <agent>,planner,thinking` per start of the planner, the last 3
   when it started more than 3 times. `<agent>` is the planner's name without the
   runtime's prefix. When findings are left that get a point, run `step end plan failed`
   with the same flags instead.
9. Do "The end".

## The revert of a Fast track attempt

Do steps 1 to 3 for the working folder, then for each folder of "Folders of the run", in
order, with `--folder <name>` after `--inputs <input file>` in `revert-attempt` and at the
end of each `step` call; after "Nothing to revert", go on with the next folder.

1. Run `<skill folder>/checks.cjs revert-attempt --inputs <input file> --due`. After
   "Nothing to revert", skip the rest; after "Revert the attempt", go on.
2. Run `step begin revert plan-implementation --inputs <input file>
   <folder>/.reports/build-ledger.json`, with that file as its one file, and no skill or
   agent file.
3. Run `<skill folder>/checks.cjs revert-attempt --inputs <input file>`.
   - With exit 0, run `step end revert done`, then `<qory> artifact pull build-ledger`, so
     that `changes` reads the revert. Run no `git push`.
   - With exit 1, run `step end revert failed`, start no agent, push nothing, and end as
     "Points" lists, with one `run_again` point and no `fix`: "The Fast track change is
     still on the branch: the commit where the branch started was not found."
   - With exit 3, or exit 2 also on the second try that "Failures" of `running-a-workflow`
     lists, run `step end revert failed`, and end as "Failures" lists for the checks script.

## Folders of the run

Each entry of `qory.change_requests` whose `why` is `source` and whose `folder` is not `.`
is a folder of the run. Give the code explorer and the planner, at each
start:

- The line `Folders: <name> at <folder>; <name> at <folder>`, one item per folder, in
  order. Ask the code explorer to settle each folder too.
- For each folder, the line "Module lines of <name>:", then the lines of
  `<skill folder>/checks.cjs commands --inputs <input file> --folder <name>`, which you run
  once per folder in step 3.

## The files of this work item

With a line "Removed:" or "Fix first: p<N>: Remove" of `changes`, and no entry `why: source`,
`folder: .` in `qory.change_requests`, whose branch can have a person's tests, give the
planner and the plan reviewer this line at each start:

```
Added by this work item: each path that git diff --name-only --no-renames --diff-filter=A <base> HEAD prints.
```

`<base>` is the `commit` of `qory.branch_base`.

## Module commands

The lines that `checks.cjs commands` prints, or the one line "No module offers check
commands.", are the module lines: give them unchanged.

When its last line starts with "Checked the module picks", each line after the module lines
that starts with `Set ` or `Remove ` is a finding. Run `step end plan failed`, start no
agent, push nothing, and end the run as "Points" lists, with one `run_again` point per
finding: its text is the indented line after it, without the indent, and its `fix` is the
finding's line. With 2 or 3, end as "Failures" lists for the checks script.

## A person's comment on a criterion

A line "Feedback changes: ac-2." of `changes` lists each criterion whose words a person asks
to change, and each line "Fix first: p<N>: <change>" under it is one such point.

- In step 2, give `step begin` one more file: `<folder>/feedback/main/v<N>/feedback.json`,
  with `<N>` the `newest_version` of `feedback` in `index.json`.
- In step 3, give the code explorer the line too, and ask for its criteria as for those of
  "Changed:", or only for them after "No criterion changed since".
- In step 4, give the planner the line, the "Fix first:" lines under it and the path of that
  `feedback.json`, and tell it to change only the deliverables that list those criteria.
- When the planner changed no criterion and reports no "Blocked:" line, go on to step 5.
- A "Blocked:" line of the planner that starts with `needs a change to criterion` ends the
  run as "Failures" lists.

Under "Feedback changes:", a line "Fix first: p<N>: Add <ac-N>: <change>" adds that
criterion, and "Fix first: p<N>: Remove <ac-N>: <change>" removes it. For a remove, record
the change, then push the criteria, as for a reword. For an add, push the criteria first,
as steps 3 and 4 of "A criterion that the planner rewords" list, also with the same bytes,
and pull; then record the change for the new criterion, push the questions and pull again,
all before `check build-plan`.

## A criterion that the planner rewords

1. Run `<skill folder>/versions.cjs compare acceptance-criteria <T>
   <folder>/acceptance-criteria.json`. After the line "Same as acceptance-criteria version
   <T>.", go on to step 5 of "The order of the run".
2. Do "A change an agent made" of `running-a-software-workflow` for each item under
   "Changed:" of the planner's newest report, but a criterion added for "Add <ac-N>:", and
   push the questions. For a criterion whose `check` starts with `Demo: `, add the record of
   step 1 of "A criterion that a demo checks" to the same push. Then pull.
3. Run `check acceptance-criteria --inputs <input file> <folder>/acceptance-criteria.json`.
   With a finding, start the planner again with each finding quoted, and do this section
   again.
4. Push the criteria, with no `--decision`:

   ```
   <qory> artifact push acceptance-criteria <folder>/acceptance-criteria.json
   ```

   When the push fails with a finding, do the same. Start the planner at most twice for the
   findings of steps 3 and 4. With a finding left, run `step end plan failed`, push nothing
   more, and end as "Failures" lists.
5. Pull, then run `<skill folder>/checks.cjs changes` again. The pushed version is now
   `<T>`: each later start of an agent gets its path and, of this `changes`, the lines that
   steps 3 and 4 of "The order of the run" and "A person's comment on a criterion" list. Run
   no second `step begin`.
   For a criterion whose `check` starts with `Demo: `, do steps 2 to 4 of "A criterion that
   a demo checks". Then go on to step 5 of "The order of the run".

## A criterion that a demo checks

`<scenario-N>` is the id of the scenario in the newest `demo-scenarios` whose title is the
text of the criterion's `check` after `Demo: `. With no such scenario, run `step end plan
failed` and end as "Failures" lists.

Before the first start of the scenario writer, run `<skill folder>/checks.cjs demo surface`
once. Also give the writer and the reviewer its line "What a demo can show:" and the lines
under it, unchanged, at each start; with exit 1, give none.

1. Record the change of the scenario with that of the criterion, as "A change an agent
   made" of `running-a-software-workflow` lists for the kind `demo`.
2. After the criteria are pushed, copy the newest `demo-scenarios`. Start
   ${qory:agents/scenario-writer} with the input file's path, the artifact folder, the run's
   number, the line "A change from a person's feedback:" and one JSON line after it, and no
   other source or note:

   ```
   {"output": "demo-scenarios", "points": [{"id": "<ac-N>", "item": "<scenario-N>",
   "quote": {"before": {"text": "<text>", "check": "<check>"}, "after": {"text": "<text>",
   "check": "<check>"}}}]}
   ```

   One point per such criterion: `before` is its row in version `<T>` of step 2, and `after`
   its row in the version that the run pushed. When `.qory/build/changes.json` in the working
   folder has `scenarios`, take its `points` instead: they have these criteria too.
3. Run `check demo-scenarios --inputs <input file> <folder>/demo-scenarios.md` as "Check
   before each review" lists. Count the start of ${qory:agents/scenario-reviewer}
   with `plan-implementation-<n>-scenario-reviewer` as `<name>`, and start it with the input
   file's path, the artifact folder, the run's number, the same line and JSON line, and the
   writer's list "Already so:". With a finding, start the writer with it quoted, and do this
   step again.
4. Push the scenarios, also when the writer changed nothing, with no `--decision`:

   ```
   <qory> artifact push demo-scenarios <folder>/demo-scenarios.md
   ```

   Then pull.

When a finding stays after the second start of the reviewer, or `starts` exits with 1, run
`step end plan failed` and end as "Failures" lists. When the push fails, run `step end plan
failed` and stop the run as "Failures" of `running-a-workflow` lists, with "The run could
not push its demo scenarios."

When the check at the end of the session prints "Write scenario-N again from its criteria,
and push the demo scenarios.", do steps 2 to 4 for that scenario, also after "No criterion
changed": the JSON line has one point for each criterion of version `<T>` whose `check` is
`Demo: ` and the title of the scenario, with `null` as `before` and its row as `after`, not
the `points` of `changes.json`. In step 3, count the start with
`plan-implementation-<id>-scenario-reviewer` as `<name>`, with the scenario's id, such as
`plan-implementation-scenario-2-scenario-reviewer`. Then end again.

## The demos of a changed criterion

Skip this section when this session pushed the demo scenarios. Otherwise do steps 2 to 4 of
"A criterion that a demo checks" once, with no record and no question. The JSON line is
`scenarios` of `.qory/build/changes.json` in the working folder, on one line, and the push of
step 4 has `--decision <decision>`, with its `decision`.

## After a go-back

Each line "Fix first:" right above a line "Went back: <path>" of `fixes` is a point of the
verdict at `<path>`.

- In step 2, give `step begin` one more file for each such line: `<path>`.
- In step 3, give the code explorer those lines too, and ask for the criteria, the answers
  and the files that they name, or only for those after "No criterion changed since". For
  "This work item no longer fits <base>", also ask for the file and any line of what
  `<base>` does there now.
- In step 4, tell the planner that each of those lines states what the plan must change,
  but "The acceptance checks must be written again.", which needs no change to the plan,
  and after "No criterion changed since", to change only the deliverables that they concern.
  For "This work item no longer fits", also tell it that the branch lost that part of the
  work and its tests. It changes each deliverable of the part, so that Build makes both
  again, but not for a criterion that its "Stop conditions" report as a contradiction, or
  that an answer about this contradiction changed or withdrew. After "Keep <AC-N> and change
  <base> back", Build makes the part again. For "Also change <paths>.", also tell it to
  add the paths to the Files of the deliverable that needs them, or a row for them with `none`
  in Criteria. The Change of that row states the repair, from the cause in the line, as Build
  gets only the row. With "First make this test fail:", it is always a new row.
- When the planner changed no criterion and no plan and reports no "Blocked:" line, go on to
  step 5.

## No acceptance criteria

- Step 1: run `<skill folder>/checks.cjs feedback points` once; keep each `Fix first:` line,
  an open `fix` point, and its `Words of` line.
- Step 2: `step begin` takes `<description>` and `<points>` of "A work item with no
  acceptance criteria" of `running-a-software-workflow`.
- Step 3: copy no criteria; ask the explorer what the description and every `fix` point of
  `<points>` ask, and what the code does already.
- Steps 4 and 6: give the planner and the plan reviewer every `fix` point of `<points>` in
  place of the criteria, and the `Fix first:` lines of step 1 as the open ones; skip "A
  criterion that the planner rewords".
- Step 9: with no deliverable and no `Fix first:` line, end with "The change already does
  what was asked."

## No criterion changed

Run no `step begin`, start no agent, and push nothing. When the run is alone, run
`<qory> run verdict passed`, and end with "No criterion changed since acceptance-lock
version <N>, so the run changed no plan and wrote no checks." Under a higher workflow,
return that line as the report.

## Failures

Before the first push, a planner's "Blocked:" line ends the run as a section of
`running-a-software-workflow` lists: one that starts with `needs a change to criterion` or
`criterion` as "A blocked criterion", `needs a change to the answer of` as "A blocked
answer", and any other `needs` as "Stops on the spec". After `step begin`, run `step end
plan failed` before you end the run on a failure. When the planner's newest report lists a
change under "Changed:" that "A criterion that the planner rewords" did not record, do "A
change an agent made" of `running-a-software-workflow` before `step end plan done`.

The run goes round, as "Points" of `running-a-workflow` lists. While a round is left, the
end of "The build ledger" when no start of the plan reviewer is left is an end where the
starts of an agent ran out, and not a stop. Before such an end, run `step end plan failed`.

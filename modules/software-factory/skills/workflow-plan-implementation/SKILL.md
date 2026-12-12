---
name: workflow-plan-implementation
description: "Orchestrate the build plan of one ticket: start the code explorer, the build planner and the plan reviewer in that order, decide on each finding, and push the plan. A plan of more than 7 deliverables ends with a question to a member. Use in a headless run of the workflow plan-implementation."
---

# Plan implementation

This workflow requires subagents.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<output>` is
  `build-plan`, `<workflow>` is `plan-implementation`, and what changed is the `d-N` ids
  that changed. In the lines of its sections "Failures" and "The end",
  `<output>` stands for "build plan".
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`.

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the three cannot be loaded, push nothing and end with "The run could
not load the rules it needs, so it pushed no build plan."

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill: put `running-a-workflow` in place of the last name of the folder that your runtime
states for this skill.

Give the line "Working folder: read" at each start of the code explorer, the planner, the
plan reviewer, the scenario writer and the questions writer, whatever its reason: the
checkout is the target also of a run whose input file has no `target`.

## The order of the run

1. Pull, then run `<qory> work-item show`. Then run `<skill folder>/checks.cjs fixes` once,
   as "Points to fix first" of `running-a-workflow` lists: give each line that starts with
   "Fix first:", quoted, to the planner and the plan reviewer at each start, ahead of the
   notes. Run the `find` of "Further repositories" of
   `running-a-software-workflow`. Then run `<skill folder>/checks.cjs resume` once, as "The
   build ledger" of that skill lists. Then do "The revert of a Fast track attempt". Then run
   `<skill folder>/checks.cjs changes` once, as "Change mode" of that skill lists. With the
   line "No criterion changed since", no line "Feedback changes:" and no line "Went back:"
   of `fixes`, do "No criterion changed" and go no further in this list. With a line
   "Feedback changes:", also do "A person's comment on a criterion" in steps 2 to 4. With a
   line "Went back:", also do "After a go-back" in steps 2 to 4.
2. Run `step begin` for the step `plan` of the workflow `plan-implementation`, as "The build
   ledger" lists. Its files are the `acceptance-criteria.json` of the target version,
   `<folder>/acceptance-criteria/main/v<T>/acceptance-criteria.json`, and, when the work
   item has one, the `spec.md` that the pull wrote. `<T>` is the `target` of
   `.qory/build/changes.json` in the working folder, which `changes` wrote: the criteria
   version that the checks script reads the build plan against, which can be below the
   newest version. When that file has no `target`, no version of the criteria is approved,
   and `<T>` is the largest `number` of the versions of `acceptance-criteria` in
   `<folder>/index.json` with no `cancelled` set to `true`. A newer target version
   has other bytes, so `step begin` then runs `plan` as a new pass.
   With "Replay plan", start no agent and push nothing: the earlier plan stands, so go to
   "The end".
3. Copy the newest `build-plan`, as "Copy the newest version" lists, when the work item has
   one, and copy `acceptance-criteria` with `<T>` in place of its newest version: the
   planner changes that copy when a criterion blocks the plan. Then run
   `<skill folder>/checks.cjs commands --inputs <input file>` once, as "Module commands"
   lists, and do "Folders of the run". Then start ${qory:agents/explorer} with the input
   file's path, the artifact folder, the "Further repositories" line, the module lines, the
   lines of "Folders of the run", the line "Working folder: read", and what to settle: for
   each criterion of the `acceptance-criteria.json` of step 2, whose path you give it, the
   files that its change touches, the tests of that area, and the commands that run the
   tests, the linter, the type check, the build and the app. In change mode, give it the
   lines "Changed:" and "Added:" of `changes`, quoted, and ask for the criteria on them
   only. Run `notes` for it with `--tree`, as "Notes in a start" of `running-a-workflow`
   lists. A subagent may be unable to start another, so you start this agent first and pass
   its facts on, unchanged.
4. Start ${qory:agents/planner} with the input file's path, the artifact folder, the run's
   number, the notes, the "Further repositories" line, the lines of "Folders of the run",
   the line "Working folder: read", the path of the `acceptance-criteria.json` of step 2,
   the code explorer's report, unchanged, the module lines, and any finding to fix. When the
   work item has `questions`, also give it the path of the newest,
   `<folder>/questions/main/v<N>/questions.json` with the largest `<N>`: the planner follows
   each member's answer in it. In change mode, also give it the lines "Changed:", "Added:"
   and "Removed:" of `changes`, quoted, and tell it to change only the deliverables that
   list those criteria: `check build-plan` finds a changed deliverable that lists none. Run
   `notes` for it with `--files`, as "Notes in a start" of `running-a-workflow` lists, and
   give it the paths that the explorer's report lists under "Facts:". It drafts
   `build-plan.md`. After each start of the planner, do "A criterion that the planner
   rewords" before step 5.
5. Run `check build-plan --inputs <input file> <folder>/build-plan.md`, as "Check before
   each review" lists. When a line starts with "Plan at most", the plan has more
   deliverables than the check allows, which is 7 unless a member's answer allows more: do
   "More than 7 deliverables" of `running-a-software-workflow`, and go no further in this
   list. When `check` exits with 0, run `<skill folder>/checks.cjs screens --inputs
   <input file> --plan`. With 1, a file of the Files of the plan is a screen file that no
   demo criterion covers: run `step end plan failed`, push nothing, and end as "Stops on
   the spec" of `running-a-software-workflow` lists for each line that starts with `needs
   a demo criterion for a screen change: `. With 2 or 3, end as "Failures" lists for the
   checks script.
6. Run `<skill folder>/checks.cjs step end plan done` for the path of the report file, as "The
   build ledger" lists. Before each start of the plan reviewer, run `<skill folder>/checks.cjs
   starts <run> plan-implementation-<n>-plan-reviewer 3`, as "Count the starts" of
   `running-a-workflow` lists. `<n>` is the pass that `step begin` printed in step 2, such as
   2 for "Run plan as pass 2", so each pass of the step has 3 starts: the next round runs a
   step that did not end done as a new pass. Start ${qory:agents/plan-reviewer} with the input
   file's path, the artifact folder, the run's number, the notes, the line "Working folder:
   read", the code explorer's report, unchanged, and the path of the report file, after the
   check that "Check before each review" lists. After each review, run the same call
   again for the report that the reviewer wrote, as "The build ledger" lists, and do no step 7
   while it prints a line that starts with "Start plan-reviewer" or "Fix the blocking
   findings". Decide on each report as "Findings" lists. After each start of the planner,
   whatever its reason, do steps 5 and 6 again, also when the plan did not change: step 8
   needs the review of the plan as you push it. After the last review, start the planner no
   more, not for a sentence either.
7. Push the build plan only when it changed, as "Push only what changed" lists:

   ```
   <qory> artifact push build-plan <folder>/build-plan.md
   ```

8. Run `step end plan done`, as "The build ledger" lists, with the planner's last report,
   the version that the push stored, and one `--attempt <agent>,planner,thinking` per start
   of the planner, the last 3 when it started more than 3 times. `<agent>` is the name of
   ${qory:agents/planner} without the prefix of the runtime, such as `build-planner`. When
   findings are left that get a point, run `step end plan failed` with the same flags
   instead, as "Failures" lists.
9. Do "The end".

## The revert of a Fast track attempt

After a member picks Switch to Standard, the commits of the Fast track attempt can still be
on the branch of the work item. This section takes them back with one commit, before any
agent starts, so that the plan starts from the files as they were when the branch was cut.

Do steps 1 to 3 for the working folder, then for each folder of "Folders of the run", in the
order of the list: the attempt commits in each folder of its change. In a folder, add
`--folder <name>` with its name to each call, in these forms: `<skill folder>/checks.cjs
revert-attempt --inputs <input file> --folder <name> --due`, `step begin revert
plan-implementation --inputs <input file> <folder>/.reports/build-ledger.json --folder
<name>`, `<skill folder>/checks.cjs revert-attempt --inputs <input file> --folder <name>`,
`step end revert done --folder <name>` and `step end revert failed --folder <name>`. The
rest of this section is then the rest of the steps of that folder: after "Nothing to
revert", go on with the next folder. Such a folder goes back to the commit where the attempt
began in it, so the change request's own commits stay; a folder where the attempt made no
commit stays as it is.

1. Run `<skill folder>/checks.cjs revert-attempt --inputs <input file> --due`. It reads the
   build ledger that `resume` pulled, and changes nothing. After a line that starts with
   "Nothing to revert", skip the rest of this section: the ledger has no step
   `small-change`, the step of the Fast track, a step `revert` counts as done after the
   newest one, or the attempt made no commit in the folder. A done `revert` counts unless it
   made a commit and the head is still the `base` of its row, the commit it began on: then
   qory did not push that commit. After a
   line that starts with "Revert the attempt", go on.
2. Run `step begin revert plan-implementation --inputs <input file>
   <folder>/.reports/build-ledger.json`, as "The build ledger" lists. Give it that file,
   the build ledger of the session, as its one file, and no skill or agent file: the ledger
   has other rows each time a revert is due, so the step never replays an earlier revert.
3. Run `<skill folder>/checks.cjs revert-attempt --inputs <input file>`. The script reads
   the commit where the branch was cut, `qory.branch_base`, from the input file, or takes
   the commit where the attempt began, as above.
   - With exit 0, run `step end revert done`. After the line "Reverted to the tree of", the
     branch has one more commit, whose files are those of that commit. Run no `git push`:
     qory pushes the commit after the session, without force. After a line that starts
     with "Nothing to revert", the script made no commit: the branch has no change of the
     attempt.
   - With exit 1, the run does not have the commit where the branch was cut, and the
     script reverted nothing. Run `step end revert failed`, start no agent, push nothing,
     and end as "Points" of `running-a-workflow` lists, with one `run_again` point and no
     `fix`. Its text is "The Fast track change is still on the branch: the commit where the
     branch started was not found."
   - With exit 2 or 3, run `step end revert failed`, and end as "Failures" lists for the
     checks script.

## Folders of the run

Read `qory.change_requests` of the input file. Each entry whose `why` is `source` and whose
`folder` is not `.` is a folder of the run, the checkout of a change request that every run
of the work item has. With no such entry, give no line of this section. Else, for the code
explorer and the planner, at each start:

- The line `Folders: <name> at <folder>; <name> at <folder>`, one item per folder, in the
  order of the list, with its `name` and its `folder`. Ask the code explorer to settle the
  files, the tests and the commands in each folder too.
- For each folder, the line "Module lines of <name>:", then the lines of
  `<skill folder>/checks.cjs commands --inputs <input file> --folder <name>`, which you run
  once per folder in step 3. It reads the picks of that folder's `qory.yaml`. When it exits
  with 1, do as "Module commands" lists.

## Module commands

`checks.cjs commands` prints the commands that the modules of the harness offer
for this repository, one line per kind of check, and one per module for `targeted`:
`<kind> | <command> | <test files> | <result file> | <format> | module: <name>`, and
`App address: <url>` after a `serve` line. These lines, or the one line "No module offers
check commands.", are the module lines: give them unchanged to the code explorer and the
build planner. It reads the checkout in every run, also when the input file has no target,
and it reads the picks of `qory.yaml` from the input file, as `check build-plan --inputs`
does.

When it exits with 1, `qory.yaml` leaves the module of a kind open: two modules offer
commands for it and `qory.yaml` picks neither, it picks a module that offers none, or it
picks one for a kind that no module offers. It prints the module lines of the other kinds
first, then the findings: each finding is a line that starts with `Set ` or `Remove `, and
the indented line after it. Run `step end plan failed`, start no agent, push nothing, and
end the run as "Points" of `running-a-workflow` lists, with one `run_again` point for each
finding: the text of the point is its second line, without the indent, and its `fix` is its
first line. With 2 or 3, end as "Failures" lists for the checks script.

## A person's comment on a criterion

A line "Feedback changes: ac-2." of `changes` lists each criterion whose words a person asks
to change in a comment or a reply. No criteria version can link to such a note, so
`analyze-feedback` sorted it as a fix with that criterion as its `item`: each line "Fix
first: p<N>: <change>" under the line is one such point. No member is asked first: the
planner changes the words, and the run records the change.

- In step 2, give `step begin` one more file: the `feedback.json` of the newest `feedback`,
  `<folder>/feedback/main/v<N>/feedback.json`, with `<N>` its `newest_version` in
  `index.json`. A done `plan` then replays only for the same feedback.
- In step 3, give the code explorer the line too, and ask for its criteria as for those of
  "Changed:". After "No criterion changed since", ask for its criteria only.
- In step 4, give the planner the line, the "Fix first:" lines under it and the path of that
  `feedback.json`, and tell it to change only the deliverables that list those criteria, as
  in change mode. It changes the words of each criterion on the line as the person asks, and
  lists each change under "Changed:". "A criterion that the planner rewords" then records
  the change and pushes the criteria. After the line "Full run:", the planner plans every
  criterion, and changes the words of those on the line.
- When the planner changed no criterion and reports no "Blocked:" line, the criterion
  already says what the person asks: go on to step 5. `changes` prints the line no more once
  the questions have the record of the change, a member changed the criterion after the
  comment, or Build built the point.
- A "Blocked:" line of the planner that starts with `needs a change to criterion` ends the
  run as "Failures" lists: the build cannot meet the words that the person asks for, so a
  member decides.

## A person's comment that adds or removes a criterion

Under "Feedback changes:", a line "Fix first: p<N>: Add <ac-N>: <change>" is a point of a
person's comment that adds that criterion, and "Fix first: p<N>: Remove <ac-N>: <change>"
one that removes it. Do "A person's comment on a criterion" and "A criterion that the
planner rewords" for them, with this order of the pushes:

- **Remove:** as a reword. Record the change first, then push the criteria.
- **Add:** push the criteria first, in steps 3 and 4 of "A criterion that the planner rewords",
  and pull. Push them also when the newest version has the same bytes, which is the one
  exception here to "Push only what changed" of `running-a-workflow`: an earlier run whose push
  of the questions failed stored that version, and Qory Apiary counts the new criteria only in
  a version that the run of the record pushed. Then record the change for the new criterion,
  push the questions and pull again, all before `check build-plan`. Qory Apiary takes a record
  only about a criterion that a stored version has. When the push of the questions fails, push
  again, at most twice, then run `step end plan failed` and end as "Failures" lists. `changes`
  of the next run lists the point again, and that run does both pushes, in this order.

The limit lets the run add only the criterion of such a point, with `Tests` as its check, and
remove only the criterion of such a point, with its record. The record of a removal opens
no other words for that criterion. The check at the end of the session finds a new
criterion with no record: "Record the change for <ac-N>, and push the questions." It reads
the criteria from Qory Apiary when the artifact folder lacks the new criterion, so a
session that did not pull after its push gets the line too. When that read fails, the line
is "Run `qory artifact pull`, then end the session again."

A member can undo the addition or the removal where they approve the stage.
`analyze-feedback` of the next run then pushes the criteria with the added criterion
removed, or with the removed criterion back as it was. `changes` lists the first under
"Removed:" and the second under "Changed:" or "Added:" while the newest lock or the newest
build plan differs, so the run plans again. No record opens that criterion again, and a
removed criterion comes back only by that undo. The undo of the record of a run that pushed
no criteria version changes no criteria: the developer gets it as a fix.

## A criterion that the planner rewords

When a criterion blocks the plan as a member approved it, or a line "Feedback changes:"
lists it, the planner changes its words in the copy of `acceptance-criteria.json`, and the
run stores the change with its record. No member is asked first: the member sees the change
where they approve the stage.

1. Run `<skill folder>/versions.cjs compare acceptance-criteria <T>
   <folder>/acceptance-criteria.json`. After the line "Same as acceptance-criteria version
   <T>.", the planner changed no criterion: go on to step 5.
2. Record the change first. Do "A change an agent made" of `running-a-software-workflow` now,
   for each item under "Changed:" of the planner's newest report, and push the questions.
   Leave out a criterion that the planner added for a line "Add <ac-N>:": its record follows
   step 4, as "A person's comment that adds or removes a criterion" lists, and with no other
   item, skip this step.
   Qory Apiary counts the new criteria only when the questions already have the record that
   this run decided. For a criterion whose `check` starts with `Demo: `, add the record of
   step 1 of "A criterion that a demo checks" to the same push. Then pull.
3. Run `check acceptance-criteria --inputs <input file> <folder>/acceptance-criteria.json`,
   as "Check before each push" of `running-a-workflow` lists. A line that starts with "Leave
   ac-" names a criterion that the planner may not change: one with no record, one that a
   demo checks with no record of its demo or with another check, one whose change a member
   undid, or one that it removed. With a finding, start the planner again with each finding
   quoted, and do this section again.
4. Push the criteria, with no `--decision`: the record links them.

   ```
   <qory> artifact push acceptance-criteria <folder>/acceptance-criteria.json
   ```

   When the push fails with a finding, start the planner again with the finding quoted, and
   do this section again. Start the planner at most twice for the findings of steps 3 and
   4. With a finding left, run `step end plan failed`, push nothing more, and end as
   "Failures" lists.
5. Pull, then run `<skill folder>/checks.cjs changes` again. The pushed version is now
   `<T>`: `check build-plan` reads the plan against it, and each later start of an agent
   gets its path and the lines of this `changes`. Run no second `step begin`: the step goes
   on. For a criterion whose `check` starts with `Demo: `, do steps 2 to 4 of "A criterion
   that a demo checks" now. Then go on to step 5 of "The order of the run".

A criterion that the planner cannot reword stays a "Blocked:" line, as "Failures" lists: one
that no words can keep, and one whose change a member undid. Only a member withdraws a
criterion.

A member can undo the change where they approve the stage. `analyze-feedback` of the next
run then pushes the criteria with the approved words of that criterion. `changes` of step 1
lists it under "Changed:" while the newest lock or the newest build plan has the reworded
words, so the run plans it again. The planner rewords that criterion no more.

## A criterion that a demo checks

When the planner changed the words of a criterion whose `check` starts with `Demo: `, the
run changes the demo scenario that shows it too. `<scenario-N>` is the id of the scenario
in the newest `demo-scenarios` whose title is the text of that `check` after `Demo: `. With
no such scenario, run `step end plan failed` and end as "Failures" lists.

1. Record the change of the scenario with the record of the criterion, as "A change an
   agent made" of `running-a-software-workflow` lists for the kind `demo`. The push check
   of the criteria refuses the new words of such a criterion without this record.
2. After the criteria are pushed, copy the newest `demo-scenarios`, as "Copy the newest
   version" lists. Start ${qory:agents/scenario-writer} with the input file's path, the
   artifact folder, the line "Working folder: read", the run's number, the line "A change
   from a person's feedback:" and one JSON line after it, and no other source or note:

   ```
   {"output": "demo-scenarios", "points": [{"id": "<ac-N>", "item": "<scenario-N>",
   "quote": {"before": {"text": "<text>", "check": "<check>"}, "after": {"text": "<text>",
   "check": "<check>"}}}]}
   ```

   It has one point for each such criterion: `before` is its row in version `<T>` of step 2
   of "The order of the run", and `after` its row in the version that the run pushed.
3. Run `check demo-scenarios <folder>/demo-scenarios.md`, as "Check before each review"
   lists, and start the writer again with each finding quoted, at most twice. Then count
   the start of ${qory:agents/scenario-reviewer} as "Count the starts" lists, with
   `plan-implementation-<n>-scenario-reviewer` as `<name>`, and start it with the input
   file's path, the artifact folder, the run's number, and the same line and JSON line. With
   a finding, start the writer with each finding quoted, and do this step again.
4. Push the scenarios, also when the writer changed nothing, with no `--decision`: the
   record links them, and the check at the end finds a record with no later version.

   ```
   <qory> artifact push demo-scenarios <folder>/demo-scenarios.md
   ```

   Then pull: the check at the end reads the pushed version in the artifact folder.

When a finding stays after the third start of the reviewer, `starts` exits with 1, or the
push fails, run `step end plan failed` and end as "Failures" lists: the criteria then have
the new words and the scenario the earlier ones, and the session's last line says so.

The check at the end of each session of `plan-implementation` prints "Write scenario-N again
from its criteria, and push the demo scenarios." while the questions have the record of a
change of that scenario and no later version of the demo scenarios: an earlier session did
not push them, the session did not pull after its push, or a member picked "Undo this
change" on the record of the demo and `analyze-feedback` wrote no scenario for it. The
criteria keep their words in each case. Do steps 2 to 4 for that scenario, also after "No
criterion changed": the JSON line has one point for each criterion of version `<T>` whose
`check` is `Demo: ` and the title of the scenario, with `null` as `before` and its row as
`after`, so the writer writes the scenario again from the criteria as they are. Then end
again.

## After a go-back

A line "Went back: <path>" of `fixes` in step 1 means that Build started again at this
workflow: a later workflow of the stage ended with a request to go back, because the plan or
a criterion must change, as "Back to the plan" of `running-a-software-workflow` lists.
`<path>` is the file of that verdict, and each line "Fix first:" above the line "Went back:"
is one of its points. `analyze-feedback` ran first and sorted any new feedback; it changes
no point.

- In step 2, give `step begin` one more file: `<path>`. A done `plan` then replays only for
  the same go-back, so a later round of this run, and a later run before the gate of Build,
  plan it once.
- In step 3, give the code explorer those lines "Fix first:" too, and ask for the criteria,
  the answers and the files that they name. After "No criterion changed since", ask for
  those only.
- In step 4, give the planner those lines, as step 1 lists, and tell it that each states
  what the plan must change: a criterion that the build cannot meet as approved blocks the
  plan, an answer that the build cannot follow is one that the plan cannot follow as given,
  a screen file with no demo criterion is a file of a deliverable, and a file that the plan
  does not list is one to add to the Files of the deliverable that needs it. Its stop conditions
  list what it does for each. After "No criterion changed since", tell it to change only
  the deliverables that those points concern.
- When the planner changed no criterion and no plan and reports no "Blocked:" line, go on to
  step 5: the plan stands.

## No criterion changed

When `changes` prints "No criterion changed since acceptance-lock version <N>." and no line
"Feedback changes:", and `fixes` printed no line "Went back:", run no `step begin`, start no agent, and push nothing. The build plan
stays as it is, also when it is newer than the lock. When the run is alone, run `<qory> run
verdict passed`, and end with "No criterion changed since acceptance-lock version <N>, so
the run changed no plan and wrote no checks." Under a higher workflow, return that line as
the report.

## Failures

A failure of an agent, a report that the report check still finds fault with after two fixes, and a
finding with a missing or unknown mark end the run as "Failures" of `running-a-workflow` lists.
Before the first push, a "Blocked:" line of the planner that starts with `needs a change to
criterion` ends the run as "A blocked criterion" of `running-a-software-workflow` lists, one that
starts with `needs a change to the answer of` as "A blocked answer" lists there, another one
that starts with `needs` ends it as "Stops on the spec" lists there, and any other "Blocked:" line
ends it as "Failures" lists. After `step begin` and before you end the run on a failure, run `step
end plan failed`. When the planner's newest report lists a change under "Changed:", do "A change
an agent made" of `running-a-software-workflow` before `step end plan done`, unless "A criterion
that the planner rewords" already recorded it. When `step begin`
prints "Start no new step", end as "The build ledger" lists.

The run goes round, as "Points" of `running-a-workflow` lists. Besides the ends that it names
there, the end of "The build ledger" of `running-a-software-workflow` when no start of the plan
reviewer is left is an end where the starts of an agent ran out. Before an end on a finding left
that fails a push, run `step end plan failed` too, so that the next round runs the step as a new
pass.

The end "The run pushed build plan with review findings left." of "Findings" of
`running-a-workflow` goes round too. Step 8 then records `plan` as failed, with the version that
the push stored, so the next round runs `plan` as a new pass and does not replay it. That round
copies the pushed plan in step 3, and `fixes` prints each point of the findings left as a line
"Fix first:", which the planner fixes and the plan reviewer checks, as "Points to fix first" of
`running-a-workflow` lists.

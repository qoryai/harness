# The build plan

This file covers how the plan follows the members' answers.

Paths are relative to `modules/software-factory/`.

A plan has as many deliverables as its criteria need: no number of them stops a run or asks a
member. An old question on that number is a question as any other.

## The members' answers

Each start of the build planner gets the path of the newest `questions.json`, in
`plan-implementation` and in a change to the build plan by `implement-plan`
(`skills/workflow-plan-implementation/SKILL.md:63-64`,
`skills/workflow-implement-plan/SKILL.md:415-419`). The planner follows each answer
(`agents/build-planner.md:42-43`). The plan reviewer counts the answers among the person's
words, and a plan that does not follow one is a blocking finding
(`skills/checking-build-plans/SKILL.md:14-20`). An answered question is settled, also where
the approved spec still calls it open.

When the planner, the check writer, the developer or the debugger cannot follow an answer as
given, it meets its intent another way and lists the change under "Changed:". The run records
each change as a decided question with its kind in `decision.changed` and a second option,
which the member sees in the work item's decisions, before the step ends
(`skills/running-a-software-workflow/SKILL.md`, "A change an agent made"). The end check stops
a session whose agents list a change in any report that no record has. When no way meets the
answer's intent, the agent reports `Blocked: needs a change to the answer of <question id>:
<what blocks it>`, on the Standard track and on the Fast track. The run never asks the answered
question again: it adds one new question whose `follows` lists it and whose context says what
blocks the answer, and ends with an `answer` point on it and `escalate` ("A blocked answer"
there). The checks script refuses `points.json` without that point while the answered question
has no open question that follows it. It takes a `run_again` point in its place only when the
questions writer's newest report lists such a question under "Added:" and a fresh `qory
artifact pull questions` does not have it: the push of the questions failed. The end check
stops a session that ends with the line and no `points.json`
(`skills/running-a-software-workflow/lib/blocked-criterion.cjs`).

That question is the planner's. When the check writer, a developer or the debugger reports
either line, the run asks no member: Build goes back to `plan-implementation` with a
`go_back` point, and the planner gets the point as a "Fix first:" line (`process.md`, "Going
back to the plan").

When no plan does what the words of an approved criterion ask, the planner changes the words
in a copy of the criteria (`agents/build-planner.md`, "Stop conditions"), and the session
stores the change with no question to a member: the record first, then the criteria, which
Qory Apiary serves as the approved version because the record of the same run links them
(`skills/workflow-plan-implementation/SKILL.md`, "A criterion that the planner rewords").
The push check lets only `plan-implementation` change a criterion on a record, and only its
words: no removal, and no change of its check
(`skills/running-a-software-workflow/lib/criteria-limit.cjs`).

For a criterion that a demo checks, the run changes the demo scenario too. It records that
change with a second record, of the kind `demo` of `change-kinds.json`, about the demo
scenarios, and the limit opens the criterion only with both records: the record of the
demo is about the scenario whose title the check of the criterion has, and the run of the
criterion's record decided it. After the criteria,
the scenario writer changes the scenario, the scenario reviewer reads it, and the run
pushes the demo scenarios, which Qory Apiary serves as approved through that record
(`skills/workflow-plan-implementation/SKILL.md`, "A criterion that a demo checks"). When the
scenarios cannot be pushed, the run ends as a failure with the new words in the criteria
and the earlier ones in the scenario. The check at the end of each session of
`plan-implementation` then finds the scenario, while the questions have the record of its
change and no later version of the demo scenarios
(`skills/running-a-software-workflow/lib/demo-due.cjs`), and the session writes it again
from its criteria. The same holds after a member picked "Undo this change" on the record
of the demo alone: the criterion keeps its words, as its record stands, so the scenario is
written again from the criterion as it is. A record always has its second option
(`change-records.cjs` of core), so the undo cannot be taken away.

A changed criterion can also make the steps of other scenarios wrong. When a criterion that a
demo shows changed since the newest lock, `changes` prints "Scenarios to check: ac-2." The
scenario writer then gets the rows before and after, and changes the scenario of the criterion
and each part of another scenario that no longer agrees with it. The push has the id of the
newest note that a changed version of the criteria is linked to, so Qory Apiary serves the
scenarios as approved, and the run asks nothing. The line ends with a version of the demo
scenarios that `plan-implementation` pushed after the criteria (`scenariosOf` in
`skills/running-a-software-workflow/verbs/changes.cjs`).

A criterion that no words can keep stays a "Blocked:" line and the question with three
options. One that no wording and no other way can meet has `none:` in that line, and the
question is "Withdraw AC-3?" with two options: the withdrawal, then "Make it met another
way" (`skills/running-a-software-workflow/lib/ac-question.cjs`).

After Resolve conflicts sent the work item back, the planner first compares the approved
criteria with what the base does now. A criterion that contradicts a newer change there gets
the question with the three options too, with "Keep AC-2 and change main back" in place of
"Make it met another way":

- **Change**: the criterion gets the new wording, and its part and its check are made again.
- **Keep**: a `fix`. The criterion and its check stay, and Build makes the part again. A
  change of the criterion needs the member's note beside the option.
- **Withdraw**: the criterion is removed. The merge already has the base's side, so the run
  asks no second question about the part that was built.

The points of the return stay until Build's gate passes, so the answer settles the
contradiction for each later start of the planner. If the base then changes the same thing
once more, that is a new question.

When a test file that the work item added has only tests of withdrawn criteria, the planner
adds a row with that file, `none` in Criteria and `n/a` in Check
(`skills/planning-builds/SKILL.md`, "The deliverables"), and the developer deletes the file in
that step. The session gives the planner the files that the branch added since it was cut
(`skills/workflow-plan-implementation/SKILL.md`, "The files of this work item"). A test file
that the project had before stays, and so does each file of a work item taken in from a change
request, where the branch can have a person's tests. When the file also has a test of a
criterion that stays, `write-acceptance-checks` takes only the test of the withdrawn one out
(`skills/writing-acceptance-checks/SKILL.md`, "The draft in change mode").

A person's comment or reply on the change can ask for other words of a criterion. Such a
note has no id that a criteria version can link to, so `analyze-feedback` asks no member and
writes no version: the triager sorts it as a `fix` point with the output
`acceptance-criteria` and the criterion as its `item`
(`skills/sorting-feedback/SKILL.md`, "The sort"), and the session ends `passed` as for any
fix. `checks.cjs changes` in `plan-implementation` then prints "Feedback changes: ac-2."
with the point's line "Fix first: p<N>: <change>" under it, also before "No criterion
changed" (`feedbackAsks` in `skills/running-a-software-workflow/verbs/changes.cjs`). The
session starts the planner, which changes the words in the copy of the criteria, and stores
the change as for a criterion that blocks the plan: the record first, then the criteria
(`skills/workflow-plan-implementation/SKILL.md`, "A person's comment on a criterion"). `step
begin` gets the feedback as one more file, so a done plan does not replay.

- The check of `feedback` takes such a point only from a comment or a reply, and only for a
  live criterion that tests check. On the Fast track, which has no planner,
  `analyze-feedback` changes the criterion with the same record, and adds none
  (`wordsFix` in `skills/running-a-software-workflow/types/feedback.cjs`). A point with
  `criterion: add` adds the criterion of its item, and one with `criterion: remove` removes
  it: the limit (`skills/running-a-software-workflow/lib/criteria-limit.cjs`) opens that one
  addition, with `Tests` as its check, for `plan-implementation` only, and that one removal
  with its record. The record of a new criterion follows the push of the
  criteria, and the end check finds a session that leaves it out
  (`skills/running-a-software-workflow/lib/added-due.cjs`). A comment that changes or
  removes a criterion that a demo checks, or asks for other evidence, still ends in a
  question to a member: this route changes no demo scenario. So does a comment on a criterion
  whose change by a run a member undid. A note with an id keeps `analyze-feedback`'s version
  with `--decision`.
- A comment on the change request that no member clicked has `"acted_by": null` in its
  source, and changes no criterion by itself: the check of `feedback` takes no `fix` and no
  `criterion-change` of the criteria for it, only a `question` to a member (`strangers` in
  `skills/running-a-software-workflow/types/feedback.cjs`). The check reads `acted_by` from
  the note, never from the draft.
- The line comes until Build built the point, or the newest questions have a later word on
  the criterion than the comment: a run's record of a change of its words, also one that a
  member undid, or a member's answer to a question about it. So an applied or undone
  comment starts no planner again.
- When the criterion already says what the person asks, the planner changes nothing and the
  run goes on. When the build cannot meet the words, the planner reports `Blocked: needs a
  change to criterion`, and the run ends with the question of "A blocked criterion".
- With no lock that counts, `changes` prints "Full run" and no such line: the planner plans
  every criterion as approved, and the developer gets the point as a fix.

`plan-implementation` also runs `checks.cjs fixes` before its first agent and gives each
"Fix first:" line to the planner and the plan reviewer
(`skills/workflow-plan-implementation/SKILL.md`, step 1). Those lines are the `run_again`
points of the newest verdict when it is `changes-requested` or `escalate` of Build, such as
the review findings that stopped the push of the plan, without those that wait for a person. `fixes` and `changes` leave out the verdicts of
`analyze-feedback`, `resolve-conflicts` and `fix-failed-checks`, which build none of those
points. The `go_back` points of a `resolve-conflicts` or `fix-failed-checks` run that sent the
work item back to Build come first, as those of a go-back. `analyze-feedback` ends `passed` in
Build, so a point of the feedback reaches the planner through `changes`, not through `fixes`.

A member who picks "Undo this change" on such a record gets the approved words back. In the
next run, `analyze-feedback` sorts the pick as a change of that criterion, when the run of
the record stored a criteria version with other words for it and the newest criteria still
have those words (`restoreOf` in `skills/running-a-software-workflow/lib/amended.cjs`). It
pushes the criteria with that criterion as the version before the reword has it, linked to
the member's answer, and Qory Apiary serves that version as the approved one. The limit
opens only that criterion for the answer (`undoCovers` in
`skills/running-a-software-workflow/lib/build.cjs`). `feedback amended` and the check of
the criteria in the run compare the words with that earlier version. A push check cannot:
its store has only the approved criteria and the newest ones. `plan-implementation` then
finds the criterion under "Changed:" of `changes` and plans it again: when the newest lock
locks the reworded criteria, and also with only an earlier lock, while the newest build plan
quotes the criterion with other words than the criteria have
(`skills/running-a-software-workflow/verbs/changes.cjs`). A record whose run stored no
criteria version keeps its one `fix` point. The same holds on the Fast track, where the
developer then builds the approved words.

After the undo, no record opens that criterion again
(`recordedSince` in `skills/running-a-software-workflow/lib/criteria-limit.cjs`): the
planner reports it as blocked when it still cannot be built, and the run asks. A member's
tick, note or answer still opens it.

The member's new answer reaches `analyze-feedback` as feedback (`docs/process.md`,
"Feedback"). When no criterion changed since the acceptance lock,
`plan-implementation` plans nothing
(`skills/workflow-plan-implementation/SKILL.md:302-307`), so the plan does not change for
the new answer.

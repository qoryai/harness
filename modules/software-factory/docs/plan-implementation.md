# The build plan

This file covers how a build plan follows the members' answers, and a known gap of the
question that `plan-implementation` asks when a build plan has more than 7 deliverables to
build.

Paths are relative to `modules/software-factory/`.

## What counts for the limit of 7

`check build-plan` counts only the deliverables that Build still has to make (`toBuild` of
`skills/running-a-software-workflow/types/build-plan.cjs`). A deliverable does not count when
the newest build ledger has it as built, as the line `Built:` of `resume` lists it, and its
row is the same in the stored build plan before the draft. So a new row, a row that replaces
another one and a built row that changed all count. With no build ledger or no stored build
plan, each row counts. No word in the plan makes a row count as built. The finding lists the
deliverables that count after `To build:`, and the question names only those.

The question recommends the option that moves criteria to a new work item. When a member kept
all criteria in the work item before, it recommends "Build all <n> changes in this work item."
instead: the finding has the day of that answer, "Keep all <n> criteria in this work item"
(`keptCriteria` of `skills/running-a-software-workflow/lib/member-allowance.cjs`). A later
answer that moves changes to a new work item ends this, and a later "Build all" does not.

## The member's answer to the limit of 7

The explanation of option 2 contains "the build report records your answer and its date"
(`skills/running-a-software-workflow/SKILL.md:87`, `:155-156`). No code writes the
answer into the build report: `lib/report-build.cjs` and `verbs/report-build.cjs` of
`skills/running-a-software-workflow/` read no such note.

The answer still sets the limit for the next round: the session passes the notes to the
planner (`skills/workflow-plan-implementation/SKILL.md:58-59`), and the planner and the
check read the newest such answer as the limit (`skills/planning-builds/SKILL.md:92-94`,
`skills/running-a-software-workflow/lib/member-allowance.cjs:1-3`).

The session ends the ledger step `plan` as `failed`
(`skills/running-a-software-workflow/SKILL.md:73`). The ledger schema has the escalation
reason `plan-limit`, but no code writes it
(`skills/running-a-software-workflow/schemas/build-ledger.schema.json:287`).

## The members' answers

Each start of the build planner gets the path of the newest `questions.json`, in
`plan-implementation` and in a change to the build plan by `implement-plan`
(`skills/workflow-plan-implementation/SKILL.md:62-63`,
`skills/workflow-implement-plan/SKILL.md:298-302`). The planner follows each answer
(`agents/build-planner.md:42-43`). The plan reviewer counts the answers among the person's
words, and a plan that does not follow one is a blocking finding
(`skills/checking-build-plans/SKILL.md:14-19`).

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

A criterion that no words can keep stays a "Blocked:" line and the question with three
options. One that no wording and no other way can meet has `none:` in that line, and the
question is "Withdraw AC-3?" with two options: the withdrawal, then "Make it met another
way" (`skills/running-a-software-workflow/lib/ac-question.cjs`).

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

- The check of `feedback` takes such a point only from a comment or a reply, only for a
  live criterion that tests check, and not on the Fast track
  (`wordsFix` in `skills/running-a-software-workflow/types/feedback.cjs`). A point with
  `criterion: add` adds the criterion of its item, and one with `criterion: remove` removes
  it: the limit (`skills/running-a-software-workflow/lib/criteria-limit.cjs`) opens that one
  addition, with `Tests` as its check, and that one removal with its record, for
  `plan-implementation` only. The record of a new criterion follows the push of the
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
points of the newest verdict when it is `changes-requested` of Build, such as the review
findings that stopped the push of the plan. `fixes` and `changes` leave out the verdicts of
`analyze-feedback`, `resolve-conflicts` and `fix-failed-checks`, which build none of those
points. `analyze-feedback` ends `passed` in Build, so a point of the feedback reaches the
planner through `changes`, not through `fixes`.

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
criteria version keeps its one `fix` point. On the Fast track, which changes no criteria,
the pick is a `fix` too, never `outside`.

After the undo, no record opens that criterion again
(`recordedSince` in `skills/running-a-software-workflow/lib/criteria-limit.cjs`): the
planner reports it as blocked when it still cannot be built, and the run asks. A member's
tick or answer still opens it.

The member's new answer reaches `analyze-feedback` as feedback (`docs/process.md`,
"Feedback"). When no criterion changed since the acceptance lock,
`plan-implementation` plans nothing
(`skills/workflow-plan-implementation/SKILL.md:268-272`), so the plan does not change for
the new answer.

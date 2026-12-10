# The build plan

This file covers how a build plan follows the members' answers, and a known gap of the
question that `plan-the-build` asks when a build plan has more than 7 deliverables.

Paths are relative to `modules/software-factory/`.

## The member's answer to the limit of 7

The explanation of option 2 contains "the build report records your answer and its date"
(`skills/running-a-software-workflow/SKILL.md:84-85`, `:151-152`). No code writes the
answer into the build report: `lib/report-build.cjs` and `verbs/report-build.cjs` of
`skills/running-a-software-workflow/` read no such note.

The answer still sets the limit for the next round: the session passes the notes to the
planner (`skills/workflow-plan-the-build/SKILL.md:65-66`), and the planner and the check
read the newest such answer as the limit (`skills/planning-builds/SKILL.md:118-121`,
`skills/running-a-software-workflow/lib/member-allowance.cjs:1-3`).

The session ends the ledger step `plan` as `failed`
(`skills/running-a-software-workflow/SKILL.md:71`). The ledger schema has the escalation
reason `plan-limit`, but no code writes it
(`skills/running-a-software-workflow/schemas/build-ledger.schema.json:253`).

## The members' answers

Each start of the build planner gets the path of the newest `questions.json`, in
`plan-the-build` and in a change to the build plan by `implement-changes`
(`skills/workflow-plan-the-build/SKILL.md:68-70`,
`skills/workflow-implement-changes/SKILL.md:323-325`). The planner follows each answer
(`agents/build-planner.md:65-69`). The plan reviewer counts the answers among the person's
words, and a plan that does not follow one is a blocking finding
(`skills/checking-build-plans/SKILL.md:23-30`).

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

When no plan does what the words of an approved criterion ask, the planner changes the words
in a copy of the criteria (`agents/build-planner.md`, "Stop conditions"), and the session
stores the change with no question to a member: the record first, then the criteria, which
Qory Apiary serves as the approved version because the record of the same run links them
(`skills/workflow-plan-the-build/SKILL.md`, "A criterion that the planner rewords"). The push
check lets only `plan-the-build` change a criterion on a record, and only its words: no
removal, and no criterion that a demo checks
(`skills/running-a-software-workflow/lib/criteria-limit.cjs`). Those stay a "Blocked:" line
and a question.

A member who picks "Undo this change" on such a record gets the approved words back. In the
next run, `triage-review` sorts the pick as a change of that criterion, when the run of the
record stored a criteria version with other words for it and the newest criteria still have
those words (`restoreOf` in `skills/running-a-software-workflow/lib/amended.cjs`). It pushes
the criteria with that criterion as the version before the reword has it, linked to the
member's answer, and Qory Apiary serves that version as the approved one. The limit opens
only that criterion for the answer (`undoCovers` in
`skills/running-a-software-workflow/lib/build.cjs`). `feedback amended` and the check of
the criteria in the run compare the words with that earlier version. A push check cannot:
its store has only the newest criteria. When the newest lock locks the reworded criteria,
`plan-the-build` then finds the criterion under "Changed:" of `changes` and plans it again.
With only an earlier lock, `changes` prints "No criterion changed", and the stored plan
keeps the reworded words. A record whose run stored no criteria version keeps its one `fix`
point.

The member's new answer reaches Build as feedback (`docs/process.md:97`). When no criterion
changed since the acceptance lock, `plan-the-build` plans nothing
(`skills/workflow-plan-the-build/SKILL.md:210-214`), so the plan does not change for the new
answer.

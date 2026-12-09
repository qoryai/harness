# The build plan

This file covers how a build plan follows the members' answers, and a known gap of the
question that `plan-the-build` asks when a build plan has more than 7 deliverables.

Paths are relative to `modules/software-factory/`.

## The member's answer to the limit of 7

The explanation of option 2 contains "the build report records your answer and its date"
(`skills/running-a-software-workflow/SKILL.md:83-84`, `:150-151`). No code writes the
answer into the build report: `lib/report-build.cjs` and `verbs/report-build.cjs` of
`skills/running-a-software-workflow/` read no such note.

The answer still sets the limit for the next round: the session passes the notes to the
planner (`skills/workflow-plan-the-build/SKILL.md:63-64`), and the planner and the check
read the newest such answer as the limit (`skills/planning-builds/SKILL.md:116-119`,
`skills/running-a-software-workflow/lib/member-allowance.cjs:1-3`).

The session ends the ledger step `plan` as `failed`
(`skills/running-a-software-workflow/SKILL.md:70`). The ledger schema has the escalation
reason `plan-limit`, but no code writes it
(`skills/running-a-software-workflow/schemas/build-ledger.schema.json:253`).

## The members' answers

Each start of the build planner gets the path of the newest `questions.json`, in
`plan-the-build` and in a change to the build plan by `implement-changes`
(`skills/workflow-plan-the-build/SKILL.md:66-68`,
`skills/workflow-implement-changes/SKILL.md:317-319`). The planner follows each answer
(`agents/build-planner.md:63-67`). The plan reviewer counts the answers among the person's
words, and a plan that does not follow one is a blocking finding
(`skills/checking-build-plans/SKILL.md:23-30`).

When the planner, the check writer, the developer or the debugger cannot follow an answer,
it reports `Blocked: needs a change to the answer of <question id>: <the change>`, on the
Standard track and on the Fast track. The run reopens that question, adds the reason and
the earlier answer to its context, and ends with an `answer` point on it and `escalate`
(`skills/running-a-software-workflow/SKILL.md:321-363`). The checks script refuses
`points.json` without that point while the question is answered or reopened. It takes a
`run_again` point in its place only when the questions writer's newest report lists the
reopen and a fresh `qory artifact pull questions` shows the question still answered: the
push of the questions failed. The end check stops a session that ends with the line and no
`points.json` (`skills/running-a-software-workflow/lib/blocked-criterion.cjs:98-207`).

The member's new answer reaches Build as feedback (`docs/process.md:50`). When no criterion
changed since the acceptance lock, `plan-the-build` plans nothing
(`skills/workflow-plan-the-build/SKILL.md:161-165`), so the plan does not change for the new
answer.

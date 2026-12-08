# The build plan

This file covers a known gap of the question that `plan-the-build` asks when a build plan
has more than 7 deliverables.

Paths are relative to `modules/software-factory/`.

## The member's answer to the limit of 7

The explanation of option 2 contains "the build report records your answer and its date"
(`skills/running-a-software-workflow/SKILL.md:83-84`, `:150-151`). No code writes the
answer into the build report: `lib/report-build.cjs` and `verbs/report-build.cjs` of
`skills/running-a-software-workflow/` read no such note.

The answer still sets the limit for the next round: the session passes the notes to the
planner (`skills/workflow-plan-the-build/SKILL.md:63-64`), and the planner and the check
read the newest such answer as the limit (`skills/planning-builds/SKILL.md:104-107`,
`skills/running-a-software-workflow/lib/member-allowance.cjs:1-3`).

The session ends the ledger step `plan` as `failed`
(`skills/running-a-software-workflow/SKILL.md:70`). The ledger schema has the escalation
reason `plan-limit`, but no code writes it
(`skills/running-a-software-workflow/schemas/build-ledger.schema.json:249`).

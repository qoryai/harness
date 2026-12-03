# How Qory Apiary runs the process of process.yaml

This file covers what Qory Apiary does with the stages, conditions, gates, machine types and
schemas of `process.yaml`, on the standard track and on the fast track.

Paths are relative to `modules/software-factory/`. `qory <path>` is a file of qory at commit
`b49421da`. `apiary <path>` is a file of Qory Apiary (qoryai/apiary) at commit `954cf892`
of its `main`.

## Conditions

- An item of a process (a stage, an input, an output, a loop or a workflow entry) has at
  most one condition, `when` or `unless`. Qory Apiary fails the save of a process whose
  item has both (`apiary lib/apiary/processes.ex:993-999`, error `condition_both`).
- A condition `{track: <id>}` is valid only when an earlier stage's gate offers that track
  (`apiary lib/apiary/processes.ex:176-177`). Explore's gate offers `standard` and
  `fast-track` (`process.yaml:40`), so every later stage may have a condition on either.
- `when` skips the item while its condition is not met, and `unless` while it is met
  (`apiary lib/apiary/stages/runner.ex:117-129`). A skipped input is not waited for
  (`:132`), and a skipped output is not required (`:142-145`).
- A skipped workflow entry starts no run. A loop that its condition skips, or whose every
  entry is skipped, is passed over once, and no round is counted
  (`apiary lib/apiary/stages/runner.ex:133-145`, `:1234-1254`).

## Build

Build has `shared_run: true` (`process.yaml:77`): its workflows run as sessions of one run,
on one machine, and every entry has the same machine type
(`apiary lib/apiary/processes.ex:102-113`). After each session, qory sends the next-session
request, and the answer starts the next session or ends the run
(`qory docs/run.md:3296-3305`).

Build needs `proposal`, `spec` and `acceptance-criteria`, and reads `demo-scenarios` when
they exist (`process.yaml:78-88`). `demo-scenarios` is an input because `implement-changes`
reads the approved scenarios, and Qory Apiary reads the inputs of a stage from its `inputs`
list (see "Gates and approvals").

The sequence (`process.yaml:89-111`):

1. A loop of 1 round with the one entry `triage-review`, which has
   `when: {feedback: new}`. The loop has `unless: {track: fast-track}`. The entry takes the
   feedback condition and the loop takes the track condition, because an item has one
   condition. The loop has 1 round because the entry runs once.
2. `plan-the-build`, then `write-acceptance-checks`, each with
   `unless: {track: fast-track}` and no `when`. On the standard track, Qory Apiary skips
   neither.
3. A loop of at most 3 rounds of `implement-changes` and `review-changes`.

### The feedback entry

`{feedback: new}` is met while the work item has feedback that no run of the entry handled
(`apiary lib/apiary/stages.ex:6310-6336`). Feedback is any of these
(`apiary lib/apiary/stages.ex:6381-6389`):

- the note of Request changes, and the note of a move;
- an answer, a review comment or a reply, the comment of Run another round included;
- the note of an escalation that a member resolved other than by accepting it;
- a return of the work item to Build by a run of a later stage
  (`apiary lib/apiary/stages.ex:6338-6347`).

A run of the entry that ends `passed` or `changes-requested` handles each such note or
return older than its start. A run that stopped, escalated or gave no verdict handles
nothing. In a stage with `shared_run: true`, each session counts from its start
(`apiary lib/apiary/stages.ex:6391-6399`, `:6475`).

With no such feedback, or on the fast track, Qory Apiary passes over the loop and counts no
round. `triage-review` records `passed` and the sequence goes on
(`skills/workflow-triage-review/SKILL.md:44`, `:93`), or it ends with `escalate` and its
points, as "Failures" of `running-a-workflow` lists
(`skills/workflow-triage-review/SKILL.md:12`).
The session records no `changes-requested`: in a loop of 1 round, that verdict or a run
with no verdict ends the stage at once with `round_limit`, for a member
(`apiary lib/apiary/stages/runner.ex:880-894`).

Open questions keep the stage in the state `waiting_answers`. The answers start the stage
again (`apiary lib/apiary/stages/runner.ex:58-62`, `:102-112`, `:368-374`):

- Answers that resolve an open escalation, or that come with a comment or a reply, start
  the sequence again at its first entry, round 1.
- A plain answer to a run's question starts the same workflow again as the loop's next
  round, also after the loop's 1 round.

### Outputs and the gate

Build's outputs are `pull-request` and `build-report`, both required, and `questions`,
`build-plan`, `acceptance-lock`, `build-ledger`, `demo-script`, `screenshot` and
`feedback`, which are optional (`process.yaml:112-130`).

Build's gate has the kind `none` (`process.yaml:131`). Qory Apiary records the stage's
approval with no member after a clean review, or with the member who accepts an
escalation (`process.yaml:73-74`, `apiary lib/apiary/stages.ex:3897-3904`). A stage with an
open blocking finding stays at its gate, a gate `none` too
(`apiary lib/apiary/stages/runner.ex:73-82`, `:1043-1049`).

The draft pull request opens after that approval: `pull-request` has
`deliver: {send: after_gate}` (`process.yaml:215`), and Qory Apiary sends such a type when
an approval at a gate covers the version (`apiary lib/apiary/artifacts/delivery.ex:30-33`).

## Verify and its returns

Verify has `shared_run: true` (`process.yaml:141`). Its sessions are `capture-demos`, when
the work item has `demo-scenarios`, then `verify-a-ticket`, then `review-verification`
(`process.yaml:161-169`).

`capture-demos` and `review-verification` each have the return key
`{stage: st_6ns22c4pav, limit: 2}`, Build's id (`process.yaml:163`, `:168`). When either
entry ends `changes-requested`, Qory Apiary returns the work item to Build, at its first
entry. `capture-demos` ends so after a setup fault
(`skills/workflow-capture-demos/SKILL.md:197`). Qory Apiary counts the returns of each
entry apart, so each returns the work item at most 2 times. At the third
`changes-requested` of the same entry, the stage escalates with the cause `return_limit`
(`apiary lib/apiary/stages/runner.ex:35-43`, `:151-152`, `:928-946`).

### Request changes at Verify's gate

Request changes needs a note (`apiary lib/apiary/stages.ex:2147-2152`). At Verify's gate it
returns the work item to Build's first entry, on either track, because Verify's entries
have a return key to Build. Qory Apiary reads the first entry with a return key, whatever
the condition of that entry, and counts no return for Request changes
(`apiary lib/apiary/stages/runner.ex:85-88`, `:376-383`, `:971-986`).

The note stays open until Verify's gate has an approval after it
(`apiary lib/apiary/stages.ex:3542-3546`). On the fast track, Build then runs the loop of
the small change from round 1, and `make-a-small-change` reads the member's note in `notes`
of `work-item show` (`skills/workflow-make-a-small-change/SKILL.md:56-58`).

## The fast track

A work item is on the fast track when a member picks that track at Explore's gate. Shape has
`unless: {track: fast-track}` and is passed over (`process.yaml:66`). Each condition below
is `{track: fast-track}`.

- Build's inputs `spec` and `acceptance-criteria` have `unless` (`process.yaml:81-86`).
  Qory Apiary does not wait for a skipped input, so Build starts on a work item with a
  proposal alone.
- Build's loop of `implement-changes` and `review-changes` has `unless`. A second loop has
  `when`: at most 2 rounds of `make-a-small-change` and `review-a-small-change`
  (`process.yaml:100-111`). The condition of a loop is a key of its entry, beside `loop`. A
  clean review leaves the loop. A second review with a blocking finding open ends
  `changes-requested` (`skills/workflow-review-a-small-change/SKILL.md:87-89`), and the
  stage ends with `round_limit`, for a member (`apiary lib/apiary/stages/runner.ex:22-25`).
- `plan-the-build`, `write-acceptance-checks` and the loop of `triage-review` have
  `unless` (`process.yaml:90-99`). A fast-track Build runs none of the three, also when the
  work item has acceptance criteria, and also after Request changes at Verify's gate.
  `make-a-small-change` is then the first session that reads a member's note.
- When no run stored a required output of Build, Qory Apiary runs another round of the last
  loop that no condition passes over: the loop of the track
  (`apiary lib/apiary/stages/runner.ex:63-72`, `:1000-1037`).
- Verify's inputs `spec` and `acceptance-criteria` have `unless`, and so have the entries
  `verify-a-ticket` and `review-verification` and the output `verification`
  (`process.yaml:142-181`). `capture-demos` has no track condition: it runs only with
  `demo-scenarios`, which Shape makes. So on a work item that skipped Shape, Verify runs no
  workflow, fails no check of an output (`apiary lib/apiary/stages/runner.ex:142-145`), and
  stays at its gate. A member approves the change from the draft pull request.
- If a work item on the fast track has demo scenarios, `capture-demos` runs and films each
  approved scenario that has a demo script, as on any track. With no such script, it ends
  `passed` with nothing to film, and the stage stays at its gate
  (`skills/workflow-capture-demos/SKILL.md:48-58`, `:242-243`).

## Gates and approvals

Release runs no workflow. Each stage but Build ends with a gate at which a member approves
the result (`process.yaml:40`, `:65`, `:182`, `:192`).

Each stage has a `description`: one paragraph of plain text, at most 500 characters, on
what the stage does and what exists when it ends (`apiary lib/apiary/processes.ex:2-7`,
`:154-155`).

An approval at a gate covers, for each type in the stage's `outputs`, the newest version
made in that stage, and no other type (`apiary lib/apiary/stages.ex:2066-2068`).

Qory Apiary reads the inputs of a stage from its `inputs` list
(`apiary lib/apiary/stages.ex:6052-6070`). For each, it reads a person's change that no
approval lists yet, else the approved version (`apiary lib/apiary/stages.ex:6072-6106`).
The code that sends these inputs to a run is not checked here.

In this template, Build's approval at its gate `none` covers the newest version of each of
Build's outputs that a workflow of Build wrote. A version with a `decision` is left out
(`apiary lib/apiary/stages.ex:3897-3904`). Verify has five of Build's outputs as inputs:
`pull-request`, `acceptance-lock`, `build-ledger`, `build-plan` and `demo-script`
(`process.yaml:142-160`). So Verify reads the approved version of each.

A member can approve a stage, or request changes, only while the stage is at its gate, not
during a run (`apiary lib/apiary/stages.ex:2090`, `:2169`, `:5227-5231`). So a run does not
read the work item's state again before each push. `qory work-item show` prints
`stage.state`, a string or null (`qory internal/runapi/runapi.go:130-138`), and
`qory docs/run.md` lists no values for it. Qory Apiary's states are `running`,
`waiting_inputs`, `waiting_answers`, `waiting_workflow`, `escalated`, `at_gate` and `done`
(`apiary lib/apiary/stages/runner.ex:162-170`).

## The schemas of custom types

For a custom type, `process.yaml` has the same JSON Schema as
`skills/running-a-software-workflow/schemas/<type>.schema.json` (`process.yaml:216`).

Qory Apiary checks a run's version of a custom structured type against the `json_schema`
of the run's process version: the schema that the harness file had when that version was
saved (`apiary lib/apiary/artifacts.ex:1193-1199`). Work items in progress stay on their
process version, and work items taken in after a save use the new one
(`apiary lib/apiary/processes/harness_update.ex:25-26`). For example, a `build-ledger` with
`reply` on a row fails a schema without `reply`.

After you change a schema, a workspace needs a new process version, and only work items
taken in after it use the new schema. A new version comes from **Update from harness**, or
from the workspace's switch that keeps the process at the latest commit of its harness.
The switch is on by default only for the Qory harness, and only where the harness follows
a branch (`apiary lib/apiary/processes/harness_update.ex:7-45`).

## Machine types

`machine:` sets the machine type that a workflow runs on, by the type's key on the Qory
Apiary instance. `machine:` under `process` sets the type for every workflow of the
process. `machine:` on an entry of a stage's `sequence` sets the type for that entry's
workflow, in place of the process's type (`apiary lib/apiary/machine_types.ex:9-13`).

A machine type sets the size of the machine and no image
(`apiary lib/apiary/machine_types.ex:5-7`). The render of a mockup needs no `machine:`
entry: qory's target step adds Chromium to the image that a run starts from
(`qory docs/run.md:2817-2821`).

This template sets `machine: default` under `process` and on no entry (`process.yaml:12`).
`default` is a reserved word and no key: it means the instance's default machine type, so
it works on every instance (`apiary lib/apiary/machine_types.ex:5-6`, `:59`). `qory config`
does not check `machine:` (`qory contracts/harness/v1/README.md:667`).

### A key that no type has

A run for a key that no machine type has runs on the instance's default type
(`apiary lib/apiary/machine_types.ex:107-118`). The stage form shows a notice next to the
workflow's machine type picker: "Until you pick one, runs of <workflow> start on the
default type, <name>." (`apiary lib/apiary_web/live/stages_live/words.ex:869-898`). The
place of the notice on the form is not checked here.

### A key that an instance admin changes

A key change rewrites, in one transaction (`apiary lib/apiary/machine_types.ex:27-43`):

- each workspace's current and trial process that uses the key, as a new version;
- the newest process of each workspace type that an instance admin saved;
- each run that waits in the queue on the key.

A workspace type whose newest process is a copy of the Qory harness's file keeps the old
key, and its runs start on the default type until the harness changes the key. With the
feature `workflow_model` off, no process gets a new version.

Before the save, the change lists the Qory harness's `process.yaml` files that use the key,
by repository, module and commit. For each organisation, it shows only the number of files
in that organisation's harness repositories (`apiary lib/apiary/machine_types.ex:44-47`,
`:394-411`). The screen of that list is not checked here. A file that stays unfixed makes
each new workspace from it use the default type for that key, with the notice of "A key
that no type has". This last fact is not checked against the code of Qory Apiary.

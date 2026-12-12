# How Qory Apiary runs the processes of process.yaml

This file covers what Qory Apiary does with the processes, stages, conditions, gates,
machine types and schemas of `process.yaml`, on the standard track and on the fast track.

Paths are relative to `modules/software-factory/`. `qory <path>` is a file of qory at commit
`b49421da`. The source of Qory Apiary is not public, so its behaviour has no citation here.

## Processes

`process.yaml` is a `qory.process/v2` document (`process.yaml:11`). Its `processes` list
every process of a workspace made from the template (`process.yaml:27-288`). A process is a
chain of stages. A work item can be in several processes at once, each in its own stage.
`skills/running-a-software-workflow/schemas/process.schema.json` is the schema of the file.

- `id` is `pr_` and 10 characters of `0-9` and `a-z` but `i`, `l`, `o` and `u`, as Qory
  Apiary makes it. A process keeps its id in every version of the file, and `start`,
  `start_stage` and `then` name a process by it. A stage keeps its `st_` id, which no other
  stage of the file has.
- `start` lists what starts the process. Each key is one way, and any one of them starts it:
  `take_in: true` at take in, `event: <kind>` on a work item event of that kind,
  `feedback: new` on new feedback from a person, and `member: true` from the work item's
  menu. A return of a run or a move by `then` is no feedback.
  `when: {stage_reached: {process: <id>, stage: <id>}}` holds back each start until the
  work item has reached that stage of that process. The schema refuses the event kinds
  `change.review_commented` and `change.base_failed`, which start no run. A process with no
  `start` starts only through another process's `then` or `start_stage`.
- The work item is done when the process with `take_in: true` ends.
- `start_stage` is only on that process: the stages that a work item taken in with a draft
  may start at. The run of the process `picked_by` picks one of `from`. With no `picked_by`,
  or when that run picks none, a member picks, and `default` is offered first. At take in
  with a draft, the process `picked_by` names starts before any stage; its `when` does not
  apply.
- `then` acts on the verdict of the process's last run, `passed` or `changes-requested`: it
  moves the named process to the named stage, or starts it there.
- `round_limit`, from 1 to 10 and 2 by default, counts the starts of a process on one work
  item before a member is asked. `chain_limit`, from 1 to 20 and 5 by default, counts the
  starts that one start causes in a chain, through `then`. An answer resets both.
- `access` sets the access level of a run of the process. On a stage with workflows it
  lowers the level that the stack declares. On a stage with no workflow it is the run's
  level, and `write` takes the lock on the place that the run writes.
- The order of `processes` is the rank: when runs of two processes wait to write the same
  place, the earlier process goes first. A file has at most 20 processes. This template
  lists them in the order of their lanes (1240 (a)): Deliver, Resolve conflicts, Analyze
  feedback, Fix failed checks and Update from base. Analyze feedback may come after
  Deliver: a member's note starts Analyze feedback, and only its `changes-requested` moves
  Deliver back to Build, so Build never runs before the note is sorted (1205 (a)).
- A `qory.process/v1` document has `stages` in place of `processes`, and Qory Apiary reads
  it as one process that starts at take in.

This template has five processes:

- **Deliver** (`process.yaml:28-200`): Explore, Shape, Build, Verify and Release. It starts
  at take in. A work item taken in with a draft starts at Shape, Build or Verify, as
  Analyze feedback picks; Verify is offered first.
- **Resolve conflicts** (`process.yaml:201-223`): one stage that runs `resolve-conflicts`.
  It starts on the event `change.conflicted` or from the menu. qory merges the base into the
  work item's branch, the run resolves each conflict, and qory commits and pushes the merge
  after the session.
- **Analyze feedback** (`process.yaml:224-255`): one stage that runs `analyze-feedback`. It
  starts on new feedback or from the menu, once the work item has reached Build. Its verdict
  `changes-requested` moves Deliver back to Build. It reads Build's inputs, none of them
  required: a work item taken in with a draft may have no proposal. It has the outputs
  `feedback` and `questions`, and `build-ledger`, which it never writes:
  `analyze-feedback` reads the open fixes from the newest build ledger
  (`skills/running-a-software-workflow/lib/feedback.cjs:201`), and a pull fetches the newest
  version of an output of the stage. An input would fetch the approved version, which is
  older than the newest after a Build that escalated. The gate shows only the versions that
  the stage made, so the output shows nothing new.
- **Fix failed checks** (`process.yaml:256-278`): one stage that runs `fix-failed-checks`.
  It starts on the event `change.checks_failed` or from the menu. The run fixes the checks
  that failed on the change request, and qory pushes the fix after the session.
- **Update from base** (`process.yaml:279-288`): one stage with no workflow, on the event
  `change.out_of_date`. Its run merges the base into the work item's branch, and
  `access: write` takes the lock on that branch. It starts at most 2 times before a member
  is asked.

Resolve conflicts, Analyze feedback and Fix failed checks have the same shape. Each starts
at most 2 times before a member is asked, and has one stage with one workflow, no loop and
the gate `none`. The stage has `shared_run: true`, as Build has, so its run writes the work
item's branch. Resolve conflicts and Fix failed checks read the approved `proposal`,
`acceptance-criteria`, `build-plan` and `acceptance-lock`, none of them required: the
versions that the change was built against. Their output is `questions`. They have no
`then`, so they move no stage of Deliver and never run Verify again. `fix-failed-checks`
reads the failed checks from the notes of `<qory> work-item show`.
It takes the newest `change.checks_failed` note, and works on it only while its `event.key`
is the head commit of `.` at the start of the session. The key is the version that the event
is about (`integrations contracts/integration/v1/work-item-events.schema.json:12`), which
the run API sends as the note's `event.key` (`apiary
lib/apiary_web/contract/run_api/wire.ex:386`). For `change.checks_failed`, the GitHub
adapter sends the head as the key, and a new head clears the old key (`qory-github
internal/serve/transitions.go:276-277`). Each session starts at the head of the branch at
the forge, and qory pushes its merge of the base before the first session and after each
session that pushes (qory docs/run.md, "Work on a person's change request" and "The merge of
the base"), so `git rev-parse HEAD` is that head. No time decides it: a `passed` marks as
handled only the notes from before the session, so one that arrives during it stays open for
the next session (`apiary lib/apiary/stages.ex:2860-2870`).

What started a session is in `qory` of its `inputs.json`: `process`, the process and the
stage, `trigger`, such as `event`, `feedback` or `member`, and `started_by`, the event or
the run that started the process. Each is absent when the run documents have none. The
verbs that read the start of the run from `--inputs`, such as `run`, `scope`, `prove` and
`probe`, refuse a member whose shape is not that of the run documents
(`skills/running-a-software-workflow/lib/started.cjs`). No workflow needs them yet:
`fix-failed-checks` reads the failed checks from the notes, `resolve-conflicts` reads
`merge_start` and `MERGE_HEAD`, and `analyze-feedback` reads the sources from the notes.
Its starts, on new feedback or by a member, have no `started_by`.

## Conditions

- An item of a process (a stage, an input, an output, a loop or a workflow entry) has at
  most one condition, `when` or `unless`. Qory Apiary fails the save of a process whose
  item has both, with the error `condition_both`.
- A condition `{track: <id>}` is valid only when an earlier stage's gate offers that track.
  Explore's gate offers `standard` and `fast-track` (`process.yaml:52`), so every later
  stage may have a condition on either.
- `when` skips the item while its condition is not met, and `unless` while it is met. A
  skipped input is not waited for, and a skipped output is not required.
- A skipped workflow entry starts no run. A loop that its condition skips, or whose every
  entry is skipped, is passed over once, and no round is counted.

## Explore

Explore's sequence is one loop of 3 rounds with the one entry `analyze-request`
(`process.yaml:45-48`). Qory Apiary leaves the loop when the take in has a proposal, from
this run or an earlier one, or when the run recorded `passed`. A run with neither runs the
entry again, as the next round. A plain answer to questions also starts the next round, so
a run can be in round 4 of 3. At the limit the stage ends with `round_limit`, and the
member sees only how many rounds ran: Qory Apiary shows no point of an Explore run that did
not escalate.

- An end that is work of the agents goes round, with `changes-requested`, only when every
  point is `run_again`, no finding left is marked `person`, the work item had no proposal
  version after the first pull, and `stage.round` of `work-item show` is below
  `stage.rounds`. These ends are a proposal that still fails its checks after the writer's
  second start, questions that still fail their check after the questions writer's second
  start, an agent that returned no report or whose report or finding still breaks its
  rules, and review findings that the run could not settle. In every other case such an
  end records `escalate` with the same points, so the member reads what blocks: with a
  proposal version, in the last round or a later one, and when the round or its limit is
  null (`skills/workflow-analyze-request/SKILL.md`, "Failures").
- Each round runs `checks.cjs fixes` first and passes its "Fix first:" lines to the proposal
  writer and the proposal reviewer. The end on review findings has one `run_again` point
  for each finding left, so the next round reads them.
- At the third failed end check, the session ends with no verdict in a round before the
  last when the work item has no proposal, because the registry lists `analyze-request`
  under `ends_without_verdict` and names `proposal` for it under `loop_ends_with`
  (`skills/running-a-software-workflow/workflow-checks.cjs:265-268`). In the last round, or
  with a proposal, the end check escalates with the points of its findings, or with "The
  proposal could not be written." when no finding has a point.
- Every other end escalates at once: a failure of the setup of the run, such as a pull, a
  copy of a destination or a push that fails, a start that fails, an agent that stopped
  with a "Blocked:" line, and a finding that only a person can settle. Open questions wait
  for answers as before.

## Build

Build has `shared_run: true` (`process.yaml:83`): its workflows run as sessions of one run,
on one machine, and every entry has the same machine type. After each session, qory sends
the next-session request, and the answer starts the next session or ends the run
(`qory docs/run.md:3296-3305`).

Build needs `proposal`, `spec` and `acceptance-criteria`, and reads `demo-scenarios` when
they exist (`process.yaml:84-94`). `demo-scenarios` is an input because `implement-plan`
reads the approved scenarios, and Qory Apiary reads the inputs of a stage from its `inputs`
list (see "Gates and approvals").

The sequence (`process.yaml:95-119`):

1. `plan-implementation`, then `write-acceptance-checks`, each the one entry of a loop of at
   most 3 rounds, with `unless: {track: fast-track}` on the loop and no `when`. On the
   standard track, Qory Apiary skips neither. `passed` leaves the loop. A run whose starts
   of an agent ran out, with only `run_again` points, ends `changes-requested`, which runs
   the entry again as the loop's next round; after the third round the stage ends with
   `round_limit`, for a member. A run with no verdict runs the entry again too.
   `plan-implementation` also goes round after it pushed its plan with review findings left:
   it records the step `plan` as failed, so the next round plans again from the pushed plan,
   with the findings' points as its lines "Fix first:". `write-acceptance-checks` goes round
   the same way after it locked checks with review findings left, or with a locked check
   that still does not fail on the start commit: it records the step `checks` as failed, and
   `changes` of the next round lists each check that the stored lock changed as a cause of
   the run, with the points as its lines "Fix first:"
   (`skills/running-a-software-workflow/lib/rewrites.cjs`, `unfinished`). A member's accept
   of the escalation of that step ends the cause: the run reads it from the work item's
   notes: the first escalation of the stage that a member resolved after the step ended
   must be the accept (`accepted`).
2. A loop of at most 3 rounds of `implement-plan` and `review-implementation`.

Build has no entry of `analyze-feedback`: new feedback starts the process Analyze feedback.

`implement-plan` ends `changes-requested` when a step fails and the session committed
nothing, so the loop's next round builds the step again. Two workflows still escalate when
the starts of an agent run out. `implement-fast-track` makes one attempt, and in its loop a
`changes-requested` would run `review-fast-track` next, not the change again.
`record-demos` escalates when no start of its reviewer is left, because its
`changes-requested` would return the work item to Build.

### Feedback

New feedback starts Analyze feedback once the work item has reached Build. Feedback is a
person's note that no run of Analyze feedback handled, and is any of these:

- the note of Request changes, and the note of a move;
- an answer, a review comment or a reply, the comment of Run another round included;
- the note of an escalation that a member resolved other than by accepting it.

A run's return of the work item and a move by `then` are no feedback. A run of Analyze
feedback that ends `passed` or `changes-requested` handles each such note older than its
start. A run that stopped, escalated or gave no verdict handles nothing. In a stage with
`shared_run: true`, each session counts from its start.

`analyze-feedback` records `changes-requested` when Build has work to do, and `passed`
otherwise (`skills/workflow-analyze-feedback/SKILL.md:67-69`, `:122-123`), or it ends with
`escalate` and its points for a member, as "Failures" of `running-a-workflow` lists
(`skills/workflow-analyze-feedback/SKILL.md:13-14`). Build has work when
`checks.cjs feedback build` prints "Build: needed": a fix has no done row in the build
ledger, a criterion change has no version, or a version that a criterion change made has no
`passed` of `review-implementation` after it
(`skills/running-a-software-workflow/verbs/feedback.cjs`, `build`). Its stage has one entry
and no loop, so either verdict ends the stage, `then` moves Deliver back to Build on
`changes-requested`, and a run with no verdict escalates.
Feedback that only a member can clear up, because it is unclear, contradictory or outside
the work, still ends with `escalate` and its points. When the run's own drafts,
`feedback.json` or `questions.json`, still fail their checks after the starts of their
agents, the session always ends with `escalate` and one point, since the stage has no loop
(`skills/workflow-analyze-feedback/SKILL.md`, "Feedback that cannot be sorted"). The member
sees what still blocks: "The feedback could not be sorted." when `feedback.json` fails, and
"The feedback could not be sorted: <why>." when `questions.json` fails, with what in the
feedback is unclear. The end check escalates there too.

In every workflow, a third failed end check whose findings have no point for a member sends
no verdict, and in a loop the next round runs. The end check escalates there with one point,
the line of the workflow of what it could not finish, such as "The plan could not be
finished." (`skills/running-a-software-workflow/workflow-checks.cjs`, `unfinished`), only
when the session recorded no verdict, the workflow judges and no round follows:

- A verdict that the session recorded stands.
- `implement-plan`, `implement-fast-track` and `verify-implementation` have `judges: false`
  in the stack, so their lines never go out: the review session after them judges.
- No round follows the last round of a loop or a later one, a stage with no loop, where Qory
  Apiary sends round 1 and no limit of rounds, as Shape and Verify, and Explore's loop once
  the work item has a proposal. A stage with no round at all sends no verdict.

Open questions keep the stage in the state `waiting_answers`. The answers start the stage
again:

- Answers that resolve an open escalation, or that come with a comment or a reply, start
  the sequence again at its first entry, round 1.
- A plain answer to a run's question starts the same workflow again as the loop's next
  round, also after the loop's last round.

### Questions on the acceptance criteria

The agents settle the cases in this list, and the run asks no question. When they write a locked
check again, or keep a check of a criterion that is already met, the run records it for the member:

- A locked check that the run must write again is agent work, not a question. A check whose
  build plan's new test command makes it pass or give no result, a check that does not fail
  on the start commit, an open finding and a `run_again` point that name its criterion, and
  a member's pick of "Undo this change" or "It isn't met yet" on the record of a check are
  causes of the run (`skills/running-a-software-workflow/lib/rewrites.cjs`): the check writer
  writes that check again, and the run locks it again by itself. The run records each check
  that it wrote again as a decided question of the kind `check`, which the member reads in
  the work item's decisions; the end check compares the lock of the run with the lock
  that the newest stored verification ran on, and stops a session that has no record of a
  check that changed since. It finds that lock from what Qory Apiary stored: the newest
  lock that a run stored before that verification, for the criteria version that the
  verification judged. With no verification, no record is due: a lock of an earlier round
  of the same Build is the run's own work, so a fix of its check is the run's own redo
  (`skills/running-a-software-workflow/SKILL.md`, "A change an agent made"). Without a cause,
  `lock` refuses a changed check of an unchanged criterion. It refuses a draft that keeps, as it
  is, a change of a locked check that an earlier session made at the start commit, and it
  locks a changed check only after the check review of the draft. Such a lock keeps its
  criteria version and needs no approval: qory runs the newest lock of the approved criteria
  version that a run of write-acceptance-checks pushed before Verify, and `lock --verify`
  takes it in place of the approved lock (`skills/workflow-verify-implementation/SKILL.md`,
  step 4). A lock that a person stores still needs its approval.
- A stored lock that the schema of its type refuses: it counts as no lock. The run writes a
  first lock, with its check review, and that lock needs its approval: it does not count by
  the approval of the refused one. `lock --verify` exits 1 on the refused lock, and the tool
  guard locks no file for it.
- A criterion reworded in a version that counts: its locked check stays when
  `check-reviewer` finds that it still tests the new words, else the writer writes a new
  check.
- A criterion that the start commit already meets: its check passes there, with or without
  an earlier lock. The check writer makes sure that the check tests the criterion and keeps
  it, and `check-reviewer` judges that claim: `step end checks done` needs its clean
  report. The run asks no question. It records the criterion as a decided question of the
  kind `already_met`, so that the member reads each claim. The fact is the result of `run
  locked` on the start commit, not the words of a report: `step end checks done` writes
  each criterion whose locked checks passed there to its row of the build ledger, and the
  end check stops a session whose questions lack the record. The record stays due in the
  next round. A member who answers "It isn't met yet" writes what is missing;
  `analyze-feedback` sorts the answer as a fix, and until Build built it, the criterion is a
  cause of the run
  (`skills/workflow-write-acceptance-checks/SKILL.md`, "A locked check that does not fail").
  A new check of such a criterion has `"already_met": true` in place of `failed_with` in
  its entry of the lock. That member is part of the draft that `check-reviewer` judges, so
  `lock` takes it only with a clean review of that draft. `run locked` on the start commit
  then takes the green run as right, and sends a check that fails there back to its
  writer. No `Blocked:` line and no question reach a member.
- A cause of the run, such as a finding of Verify that names a criterion, makes its locked
  check a candidate: the writer writes it again, or keeps it when it still tests the
  criterion, and `check-reviewer` judges why: `lock` needs its clean report of the session.
  The finding stays open for Build either way
  (`skills/writing-acceptance-checks/SKILL.md`, "The draft in change mode").
- Criteria newer than the version that counts: each check, `lock` and `matrix` of Verify
  read the version that Qory Apiary serves as approved, and the run asks nothing about a
  newer version
  (`skills/running-a-software-workflow/SKILL.md`, "The criteria version that counts"). A
  push check reads the approved version in its store, beside the newest one.
- A lock whose command or format differs from the build plan gets a line for the session, a
  lock whose step manifest is not the one of the build plan a line to lock the draft again,
  and a lock that changes nothing a line to keep the stored lock.

A lock with no build plan, and a run of a kept check that cannot start, end with a
`run_again` point. A push whose store lacks the newest lock fails for the person who runs
Qory.

A linked criteria version counts after a lock only when each criterion that it changes has
an answer after that lock that changes or withdraws it, picks an option with a proposal, or
has the member's own note. "Make it met another way" asks for a fix, so it lets no change of
its criterion count (`skills/running-a-software-workflow/lib/build.cjs`, `answered`). In a
stage whose criteria
are locked, the push check of the criteria reads the same answers
(`skills/running-a-software-workflow/lib/criteria-limit.cjs`).

### Going back to the plan

`write-acceptance-checks` and `review-implementation` each have the return key
`{stage: st_6ns22c4pav, limit: 2}`, Build's own id (`process.yaml:105`, `:112`). Both are
entries of a loop. There, Qory Apiary returns the work item only when the run's verdict
`changes-requested` has a point with the action `go_back`: the run ends, and Build starts
again at its first entry, as a new run with a new checkout and each loop at round 1. Any
other `changes-requested`, and a run with no verdict, goes round the loop as before. Qory
Apiary counts the returns of each entry apart, and at the third the stage escalates with the
cause `return_limit`: the member reads "Went back 2 times, the limit." and the `go_back`
points of the last run. So the text of such a point is written for a person
(`skills/running-a-software-workflow/SKILL.md`, "Back to the plan").

A run goes back only for work that the plan must do again:

- The check writer, a developer or the debugger cannot meet a criterion as approved, nor
  another way, and reports `Blocked: needs a change to criterion <ac-N>`.
- One of them cannot follow a member's answer, nor meet its intent another way, and reports
  `Blocked: needs a change to the answer of <question id>`.
- A step changed a screen file outside the Files of its plan: the row of the step has the
  line `Blocked: needs a file that the plan does not list: <path>`.
- The change has a screen file that no demo criterion covers: `checks.cjs screens` prints it
  for the change in `review-implementation`, or the writer of a fix reports it.
- A step needs a change to the build plan after the run started 3 changes to it: `step end`
  writes the line `Blocked: needs the build plan done again` to the row of the failed step,
  and `step begin plan` starts no row (`skills/running-a-software-workflow/lib/ledger.cjs`,
  `finish` and `start`). The point
  reads "Qory could not change the build plan for <the step>, so it is not built."

A session of `write-acceptance-checks` records the verdict with the points. A session of
`implement-plan` records no verdict, as `judges: false` sets: it ends the step failed with
the report, and the session of `review-implementation` after it runs `checks.cjs go-back`,
which reads the line from the build ledger and records the verdict before a reviewer starts
(`skills/running-a-software-workflow/verbs/built.cjs`). `check points` and the end check ask
for the `go_back` point only in the session that records it, and refuse a `go_back` point
that no such line backs. The end check of a `review-implementation` session asks for
`go-back` when a failed row of the last `implement-plan` session, or the list of screens,
has such a line and the session recorded no go-back
(`skills/running-a-software-workflow/lib/blocked-criterion.cjs`). When qory refuses the
points, `go-back` records `changes-requested` with no point. The same lines of the
planner, and of a developer on the Fast track, still end with a question to a member.

After the return, Build starts again at `plan-implementation`. The return is no feedback, so
it starts no Analyze feedback. The verdict of the return stays in the work item's `inputs`
with `"from": "return"` until Build's gate passes.
`checks.cjs fixes` of `plan-implementation` reads it there, pulls that version of `verdict`,
and prints its points as "Fix first:" lines and the line "Went back: <path>" after them. No
other workflow of Build passes a line above "Went back:" to an agent. `inputs` may list the
return of a later stage, such as Verify, beside it: `fixes` takes the entry of Build, and
`implement-plan` the entries of the later stages. With that line the planner starts also
when no criterion changed since the lock, and `step begin` gets the file of the verdict, so
one go-back is planned once. The planner then rewords the criterion, plans another way, or
reports that it is blocked, which ends with the planner's question. `fixes` exits with 3
when it cannot read that verdict.

A screen file that a step changed outside the Files of its plan is restored and is in no
commit. `checks.cjs screens <id>` writes its path to `.reports/outside-files.md`, the step
ends failed with that file as its report, and the row of the build ledger keeps the line
`Blocked: needs a file that the plan does not list: <path>`. `go-back` reads it there and
writes the point "The change needs a file that the plan does not list: <path>.", so the
plan can list the file: the run asks no member.

### Outputs and the gate

Build's outputs are `pull-request` and `build-report`, both required, and `questions`,
`build-plan`, `acceptance-lock`, `build-ledger`, `demo-script`, `screenshot` and
`feedback`, which are optional (`process.yaml:120-138`).

Build's gate has the kind `none` (`process.yaml:139`). Qory Apiary records the stage's
approval with no member after a clean review, or with the member who accepts an
escalation (`process.yaml:5`). A stage with an open blocking finding stays at its gate,
a gate `none` too.

Qory Apiary sends the pull request to the destination after that approval: `pull-request` has
`deliver: {send: after_gate}` (`process.yaml:311`), and Qory Apiary sends such a type when
an approval at a gate covers the version.

## Verify and its returns

Verify has `shared_run: true` (`process.yaml:150`). Its sessions are `record-demos`, when
the work item has `demo-scenarios`, then `verify-implementation`, then `review-verification`
(`process.yaml:170-178`).

`record-demos` and `review-verification` each have the return key
`{stage: st_6ns22c4pav, limit: 2}`, Build's id (`process.yaml:172`, `:177`). When either
entry ends `changes-requested`, Qory Apiary returns the work item to Build, at its first
entry. `record-demos` ends so after a setup fault
(`skills/workflow-record-demos/SKILL.md:201`). Qory Apiary counts the returns of each
entry apart, so each returns the work item at most 2 times. At the third
`changes-requested` of the same entry, the stage escalates with the cause `return_limit`.

### Request changes at Verify's gate

Request changes needs a note. At Verify's gate it returns the work item to Build's first
entry, on either track, because Verify's entries have a return key to Build. Qory Apiary
reads the first entry with a return key, whatever the condition of that entry, and counts
no return for Request changes.

The note stays open until Verify's gate has an approval after it. On the fast track, Analyze
feedback sorts the note into points of feedback, and Build runs the loop of the small change
from round 1. `implement-fast-track` reads the open points with `feedback points`, and
builds each as a step `fix:p<N>` of the build ledger, which closes the point until a later
revert of a switch to Standard takes the change back
(`skills/workflow-implement-fast-track/SKILL.md:63-77`, `:163-176`). With the change built
and no open point or finding, such as after a note that sorts into no point, the session
starts no agent. It pushes nothing, unless the newest feedback has a request outside the
fast track that the newest build report lacks: then it pushes the build report with that
request under `## Left out` (`:78-91`).

## The fast track

A work item is on the fast track when a member picks that track at Explore's gate. Shape has
`unless: {track: fast-track}` and is passed over (`process.yaml:78`). Each condition below
is `{track: fast-track}`.

- Build's inputs `spec` and `acceptance-criteria` have `unless` (`process.yaml:87-92`).
  Qory Apiary does not wait for a skipped input, so Build starts on a work item with a
  proposal alone.
- Build's loop of `implement-plan` and `review-implementation` has `unless`. A second loop
  has `when`: at most 2 rounds of `implement-fast-track` and `review-fast-track`
  (`process.yaml:107-119`). The condition of a loop is a key of its entry, beside `loop`. A
  clean review leaves the loop. A second review with a blocking finding open ends
  `changes-requested` (`skills/workflow-review-fast-track/SKILL.md:97-99`), and the
  stage ends with `round_limit`, for a member.
- A changed file of `## Track` can be in another folder of the run, as "Folders of a run"
  lists.
- The loops of `plan-implementation` and `write-acceptance-checks` have `unless`
  (`process.yaml:96-106`). A fast-track Build runs neither, also when the work item has
  acceptance criteria, and also after Request changes at Verify's gate. Analyze feedback
  has no track condition: on the fast track, it sorts a member's note into points before
  `implement-fast-track` reads them.
- When no run stored a required output of Build, Qory Apiary runs another round of the last
  loop that no condition passes over: the loop of the track.
- Verify's inputs `spec` and `acceptance-criteria` have `unless`, and so have the entries
  `verify-implementation` and `review-verification` and the output `verification`
  (`process.yaml:151-190`). `record-demos` has no track condition: it runs only with
  `demo-scenarios`, which Shape makes. So on a work item that skipped Shape, Verify runs no
  workflow, fails no check of an output, and stays at its gate. A member checks the change
  and approves it.
- If a work item on the fast track has demo scenarios, `record-demos` runs and films each
  approved scenario that has a demo script, as on any track. With no such script, it ends
  `passed` with nothing to film, and the stage stays at its gate
  (`skills/workflow-record-demos/SKILL.md:51-63`, `:244-245`).

## Folders of a run

A run can write in more than one folder. A folder is the checkout of a change request that
`qory.change_requests` of `inputs.json` lists: the working folder, `.`, or
`.qory/change-requests/<name>`, where `<name>` is the `name` of its entry
(`skills/running-a-software-workflow/lib/start.cjs:57-61`, `:484-503`). A run with one
folder works as if this section did not exist. This section cites qory at commit `a3104571`.

### Lasting and named folders, files and commands

The rules that the main session follows are in "Folders of a run" of
`running-a-software-workflow` (`skills/running-a-software-workflow/SKILL.md:31-52`): a
lasting folder of `why` `source` and a named one of `why` `named`, a file of another folder
as `<name>: <path>`, one folder per deliverable, a section `## Commands in <name>` for each
other folder that a plan changes, and `--folder <name>`. This section lists where the code
holds them.

- A change request with `why` `named` is in this run only
  (`skills/running-a-software-workflow/lib/plan.cjs:90-101`). A finding of `implement-plan`
  in a named folder goes to a member: the step ends failed with "Build can't fix <file>:
  this run can only read its change request.", and the point's fix is "Fix it in that change
  request." (`skills/workflow-implement-plan/SKILL.md:222-239`).
- The form `<name>: <path>` is that of qory's file references
  (`skills/running-a-software-workflow/lib/plan.cjs:32-49`). A deliverable has the files of
  one folder (`skills/running-a-software-workflow/lib/plan.cjs:54-79`). In a run with one
  folder, a name before a path breaks the form of a Files or Check cell.
- `check build-plan` and `check proposal` report a folder with no section of commands and a
  section of no such folder
  (`skills/running-a-software-workflow/types/build-plan.cjs:494-522`,
  `skills/running-a-software-workflow/types/proposal.cjs:121-143`).
- Each of these verbs takes `--folder <name>` and then acts on that folder: `scope`,
  `freeze`, `revert-attempt`, `probe`, `run targeted`, `run lint`, `run types`, `run build`,
  `step begin`, `step end`, `command`, `checks.cjs commands`, `diff --from` and, on the fast
  track only, `film pages`. In a session, the verb runs in the checkout of that
  folder, and exits 3 when that checkout is gone. `run locked` takes no `--folder`: it runs
  each locked check in the folder of its `repository`. [check-runners.md](check-runners.md)
  describes each verb.

### What each workflow does

- `analyze-request` gives the code explorer, the proposal writer and the proposal reviewer
  the line `Folders:` and the module lines of each folder, so that a fast-track proposal can
  change a file there
  (`skills/workflow-analyze-request/SKILL.md:218-230`).
- `plan-implementation` gives the code explorer and the planner the line `Folders:` and the
  module lines of each folder, and plans each deliverable in one folder
  (`skills/workflow-plan-implementation/SKILL.md:167-181`).
- `write-acceptance-checks` writes and commits a check whose Check cell is `<name>: <path>`
  in that folder. `lock` records it with `repository` set to `<name>`, and the head of that
  folder as its base (`skills/workflow-write-acceptance-checks/SKILL.md:229-261`). The
  second run puts that folder back from this base ([run-locked.md](run-locked.md)).
- `implement-plan` builds each step in one folder: a deliverable in the folder of its Files
  cell, a fix in the folder of its finding's file, else in the working folder. Each call of
  the step but `run locked` gets `--folder <name>`, the developer and the debugger get the
  line `Folder:`, and the git commands of the step run in that folder. A fix that needs a
  file of another folder stops on the build plan, and the planner gets the folders of the
  run, so that the plan can get a row there
  (`skills/workflow-implement-plan/SKILL.md:181-220`). The build report lists the commits of
  each folder with a row of the build ledger.
- `review-implementation` has each reviewer read every folder. `screens` keeps the name of a
  file of another folder, and `built` reads the first row of the build ledger of each folder
  against the review commit of that folder ([reviewers.md](reviewers.md), "Several change
  requests").
- `implement-fast-track` makes the change in each folder that `## Track` names, and runs
  `run lint`, `run build` and `freeze` with `--folder <name>` for each such folder. It takes
  the pictures of the first folder with a screen file, with `film pages --folder`. `prove`,
  `report-build --fast` and the check of `pull-request` prove each folder, and a folder with
  no commit passes while another one has a commit
  (`skills/workflow-implement-fast-track/SKILL.md:53-57`, `:134-150`, `:193-197`,
  `skills/running-a-software-workflow/lib/proof.cjs:489-516`). The developer and the
  reviewer of the fast track read such a file in its folder.
- `verify-implementation` lists and diffs the change of every folder, and its walkthrough
  shows a file of another folder as `<name>: <path>` ([check-runners.md](check-runners.md),
  "The changed files of every folder"). `run locked` runs each locked check in its folder.
- `notes` picks the role notes from the files of every folder
  (`modules/core/skills/running-a-workflow/verbs/notes.cjs:128-160`, `:228-230`).

### What qory does in each folder

- qory's scope check of a folder other than `.` gives `scope` `--folder <name>`, with that
  folder's `merge_start`, `unfinished_merge_commits` and `branch_base` as the top-level
  members (qory `docs/run.md:4001-4003`).
- The clone of qory's push check of a lock has the folder of each change request other than
  `.` at its head, under `.qory/change-requests/<name>` (qory `docs/run.md:8926-8933`).
- qory also runs the full suite of each folder whose `## Commands in <name>` the plan has,
  after that of the working folder. The review reads it as that of the working folder, from
  the `suite_result` of the folder's entry in `qory.review_session.repositories` (qory
  `docs/run.md:5872-5883`, `:8213-8219`).

### Limits that stay

- A further repository under `.qory/repositories` stays read-only. A repository with no
  change request in the run has no folder to write.
- Shape gives its agents no line `Folders:`, so its code explorer reads and searches the
  working folder only (`skills/exploring-code/SKILL.md:43-46`). Its proposal takes the
  Standard track.
- `built` counts a commit in a folder where the session has no row of the build ledger for
  nothing, such as a commit that qory makes after the session: the next round reviews it
  ([reviewers.md](reviewers.md)).

## Gates and approvals

Release runs no workflow. Each stage of Deliver but Build ends with a gate at which a member
approves the result (`process.yaml:52`, `:77`, `:191`, `:200`).

Release has `hands_over: true` (`process.yaml:196`), and no earlier stage has the key. The
change is handed over for people to review from the first stage with `true` on, and every
later stage keeps it handed over. A stage without the key has `false` (qory
`contracts/harness/v1/process.schema.json:167`, at commit `dc7435a0`). qory checks that the
value is `true` or `false`, and sends nothing for it.

Each stage has a `description`: one paragraph of plain text, at most 500 characters, on
what the stage does and what exists when it ends.

An approval at a gate covers, for each type in the stage's `outputs`, the newest version
made in that stage, and no other type.

Qory Apiary reads the inputs of a stage from its `inputs` list. For each, it reads a
person's change that no approval lists yet, else the approved version. The code that sends
these inputs to a run is not checked here.

In this template, Build's approval at its gate `none` covers the newest version of each of
Build's outputs that a workflow of Build wrote. A version with a `decision` is left out.
Verify has five of Build's outputs as inputs: `pull-request`, `acceptance-lock`,
`build-ledger`, `build-plan` and `demo-script` (`process.yaml:151-169`). So Verify reads
the approved version of each.

A member can approve a stage, or request changes, only while the stage is at its gate, not
during a run. So a run does not read the work item's state again before each push.
`qory work-item show` prints `stage.state`, a string or null
(`qory internal/runapi/runapi.go:130-138`), and `qory docs/run.md` lists no values for it.
Qory Apiary's states are `running`, `waiting_inputs`, `waiting_answers`,
`waiting_workflow`, `escalated`, `at_gate` and `done`.

## The schemas of custom types

For a custom type, `process.yaml` has the same JSON Schema as
`skills/running-a-software-workflow/schemas/<type>.schema.json` (`process.yaml:312`).

Qory Apiary checks a run's version of a custom structured type against the `json_schema`
of the run's process version: the schema that the harness file had when that version was
saved. Work items in progress stay on their process version, and work items taken in after
a save use the new one. For example, a `build-ledger` with `reply` on a row fails a schema
without `reply`.

After you change a schema, a workspace needs a new process version, and only work items
taken in after it use the new schema. A new version comes from **Update from harness**, or
from the workspace's switch that keeps the process at the latest commit of its harness.
The switch is on by default only for the Qory harness, and only where the harness follows
a branch.

## Machine types

`machine:` sets the machine type that a workflow runs on, by the type's key on the Qory
Apiary instance. `machine:` under `process` sets the type for every workflow of every
process. `machine:` on a process sets the type for that process's workflows, and on an
entry of a stage's `sequence` for that entry's workflow, each in place of the type above it.

A machine type sets the size of the machine and no image. The render of a mockup needs no
`machine:` entry: qory's target step adds Chromium to the image that a run starts from
(`qory docs/run.md:2817-2821`).

This template sets `machine: default` under `process` and on no entry (`process.yaml:12`).
`default` is a reserved word and no key: it means the instance's default machine type, so
it works on every instance. `qory config` does not check `machine:`
(`qory contracts/harness/v1/README.md:670`). A run for a key that no machine type has runs
on the instance's default type.

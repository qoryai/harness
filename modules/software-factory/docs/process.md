# How Qory Apiary runs the processes of process.yaml

This file covers what Qory Apiary does with the processes, stages, conditions, gates,
machine types and schemas of `process.yaml`, on the standard track and on the fast track.

Paths are relative to `modules/software-factory/`. `qory <path>` is a file of qory at commit
`b49421da`. The source of Qory Apiary is not public, so its behaviour has no citation here.

## Processes

`process.yaml` is a `qory.process/v2` document (`process.yaml:21`), whose schema is
`skills/running-a-software-workflow/schemas/process.schema.json`. Its `processes` list every
process of a workspace made from the template (`process.yaml:32-290`). A process is a chain
of stages, and a work item can be in several processes at once.

- `start` lists what starts the process: `take_in: true`, `event: <kind>`, `feedback: new`
  or `member: true`, with an optional `when: {stage_reached: ...}`. A return of a run or a
  move by `then` is no feedback.
- The work item is done when the process with `take_in: true` ends. Only that process has
  `start_stage`: the stages that a work item taken in with a draft may start at.
- `then` acts on the verdict of the process's last run: it moves the named process to the
  named stage, or starts it there.
- `round_limit`, 2 by default, counts the starts of a process on one work item before a
  member is asked. `chain_limit`, 5 by default, counts the starts in a chain of `then`.
- The order of `processes` is the rank when runs of two processes wait to write the same
  place. This template lists them in the order of their lanes (1240 (a)).

This template has four processes:

- **Deliver** (`process.yaml:33-208`): Explore, Shape, Build, Verify and Release. It starts
  at take in.
- **Resolve conflicts** (`process.yaml:209-233`): it runs `resolve-conflicts` on the event
  `change.conflicted` or from the menu. Before qory pushes a merge, the run runs the tests of
  its touched files, the files with a conflict, those that both sides changed and those that
  the developer changed, as the section "The tests of the touched files" of
  `running-a-software-workflow` lists. A test that also fails before the merge, or that
  cannot run, stops the run, and qory pushes nothing. The developer repairs any other red
  test, twice at most. Where the work item no longer fits the base, the run keeps the base's
  side, and its `changes-requested` moves Deliver back to Build ("Going back to the plan"
  below). It has the output `questions`, which it never writes, so that a pull fetches the
  newest answers, which the developer follows.
- **Analyze feedback** (`process.yaml:234-265`): it runs `analyze-feedback` on new feedback
  or from the menu, once the work item has reached Build. Its `changes-requested` moves
  Deliver back to Build. It has the output `build-ledger`, which it never writes, so that a
  pull fetches the newest build ledger, where the open fixes are. It also picks the stage
  where a work item taken in from a change request starts, since `start_stage.picked_by`
  of Deliver is set to its id ("The start of a change request" below).
- **Fix failed checks** (`process.yaml:266-290`): it runs `fix-failed-checks` on the event
  `change.checks_failed` or from the menu. Its `changes-requested` moves Deliver back to Build
  ("Going back to the plan" below).

Resolve conflicts, Analyze feedback and Fix failed checks each have one stage with one
workflow, no loop, the gate `none` and `shared_run: true`. `fix-failed-checks` takes the
newest `change.checks_failed` note of `<qory> work-item show`, and works on it only while
its `event.key` is the head commit of `.` at the start of the session. When that note has
`event.failed_checks`, `checks.cjs logs` writes the end of each failed job's log to
`.reports/failed-checks/<n>.log` of the artifact folder. A test that a log names as failed and
that passes in the run can depend on timing or order: the developer makes it fail on purpose
before the repair. After a repair, the test files of the log must pass ten times. Before the
commit of each fix, the run runs the tests of its touched files, as Resolve conflicts does for
a merge. When the fix breaks a test, the run commits no such fix. A test that also fails without
the fix does not hold it back. When a test cannot run, or none can, the run stops.

### The start of a change request

Deliver's `start_stage` (`process.yaml:36-39`) lets a work item taken in from a change
request start at Shape, Build or Verify. `analyze-feedback` picks the stage ("The start of
the work" in `skills/workflow-analyze-feedback/SKILL.md`):

- The run is that start when `work-item show` has no `stage.id` and `index.json` lists a
  `change-description` whose writer has the kind `apiary`: Qory Apiary writes it from the
  title and the text of the change request (`takenIn` in
  `skills/running-a-software-workflow/lib/build.cjs`). A version of a run counts for
  nothing.
- `checks.cjs stage-ids` then prints the id and name of each stage of `start_stage.from`
  (`startStages` in `skills/running-a-software-workflow/lib/template.cjs`). qory and Qory
  Apiary check the stage and the reason of the verdict.
- The triager reads the change description, the notes and the diff from
  `qory.branch_base.commit`. Its pick and its reason go with the verdict `passed` as
  `--stage` and `--stage-reason`. With no pick, the run ends with `escalate` and one
  `run_again` point.
- A note of a take in has the kind `comment` or `take_in` and no id, so its source has the
  id of a comment (`commentKey` in `modules/core/skills/running-a-workflow/lib/base.cjs`).
  At the stage that makes the change, each change that a note asks for is a fix. Elsewhere
  the note is a source with no point, so no later run sorts it again.
- While the work item has that description and no acceptance criteria, every request is a
  fix or a question, never a change of a criterion (`changeDescription` in
  `skills/running-a-software-workflow/lib/build.cjs`). Criteria of a run that a member
  cancelled count as none, unless a gate approved them. Withdrawn criteria count, since a
  run may withdraw criteria.

## Conditions

- An item of a process (a stage, an input, an output, a loop or a workflow entry) has at
  most one condition, `when` or `unless`. Qory Apiary fails the save of a process whose
  item has both, with the error `condition_both`.
- A condition `{track: <id>}` is valid only when an earlier stage's gate offers that track.
  Explore's gate offers `standard` and `fast-track` (`process.yaml:59`), so every later
  stage may have a condition on either.
- Each track under `tracks` (`process.yaml:24-31`) has an `id`, a `name`, a `description`
  of one line of at most 80 characters, and an optional `hint` of plain text of at most 300
  characters. At the gate, Qory Apiary shows the name with the description, and the hint
  behind an icon.
- `when` skips the item while its condition is not met, and `unless` while it is met. A
  skipped input is not waited for, and a skipped output is not required.
- A skipped workflow entry starts no run. A loop that its condition skips, or whose every
  entry is skipped, is passed over once, and no round is counted.

## Explore

Explore's sequence is one loop of 2 rounds with the one entry `analyze-request`
(`process.yaml:50-53`). Qory Apiary leaves the loop when the take in has a proposal, from
this run or an earlier one, or when the run recorded `passed`. A run with neither runs the
entry again, as the next round. A plain answer to questions also starts the next round, so
a run can be in round 3 of 2. At the limit the stage ends with `round_limit`, and the
member sees only how many rounds ran: Qory Apiary shows no point of an Explore run that did
not escalate.

- An end that is work of the agents goes round, with `changes-requested`, only when the
  work item had no proposal version after the first pull, and `stage.round` of
  `work-item show` is below `stage.rounds`. These ends are a proposal that still fails its
  checks after the writer's second start, questions that still fail their check after the
  questions writer's second start, and an agent that returned no report or whose finding
  still breaks its rules. In every other case, that is with a proposal version, in the last
  round or a later one, and when the round or its limit is null, each of these ends stops
  the run (`skills/workflow-analyze-request/SKILL.md`, "Failures").
- Review findings end no run. After the last review, the writers start once more and fix
  what is left, a finding that only a person can settle becomes an open question, and the
  run pushes the proposal ("Findings" of the same skill).
- Each round runs `checks.cjs fixes` first and passes its "Fix first:" lines to the proposal
  writer and the proposal reviewer. `fixes` leaves out a point that waits for a person: one
  with a `fix` or `variables`, and each point of an escalation that a member accepted. A run
  of Shape gives the lines to its planner, which lists the workflow of each beside the other
  work. The workflows of Verify run no `fixes`: they do all their work again.
- At the third failed end check, the session ends with no verdict in a round before the
  last when the work item has no proposal, because the registry lists `analyze-request`
  under `ends_without_verdict` and names `proposal` for it under `loop_ends_with`
  (`skills/running-a-software-workflow/workflow-checks.cjs:240-247`). In the last round, or
  with a proposal, the end check escalates with the points of its findings, or with "The
  proposal could not be written." when no finding has a point.
- Every other end escalates at once when a member can repair it: a copy of a destination
  that is refused, and a "Blocked:" line with a point. A problem of Qory, such as a pull or a
  push that fails, a start that fails or destination ids that are refused twice, stops the run
  with `fault.json`. Open questions wait for answers as before.

## Shape

Shape has `proposal` as an optional input and an optional output (`process.yaml:66-68`,
`:76-77`). The output is for a work item taken in from a change request that starts at Shape
with no proposal of Explore. Because `proposal` is an output, `qory artifact pull` with no
`--version` fetches its newest version in Shape. On a ticket, the session pulls the version
that the work item's `inputs` list, and its agents read that one.

On a work item from a change request (`skills/workflow-write-specification/SKILL.md`, "A
work item from a change request"):

- Every agent gets the change description, which takes the place of the ticket, and the
  diff since `qory.branch_base`. "Today" is the target without that diff. The notes of the
  take in, of the kinds `comment` and `take_in`, are notes too.
- `checks.cjs shape-proposal` prints what the run does with the proposal (`shapeProposal` in
  `skills/running-a-software-workflow/lib/build.cjs`): it writes one when none counts, else
  it updates it.
- The session writes or updates the proposal as the small workflow `write-proposal`, with
  the code explorer, the proposal writer and the proposal reviewer of Explore. The proposal
  takes the Standard track. The end check compares the track of a proposal with the verdict
  only in `analyze-request`, because Shape's gate offers no track (`verdictTrack` in
  `skills/running-a-software-workflow/types/proposal.cjs`).
- The proposal, the spec and the criteria cover the whole change, also what the code has
  already. Build and Verify then run as for a ticket on the Standard track.

## Build

Build has `shared_run: true` (`process.yaml:91`): its workflows run as sessions of one run,
on one machine, and every entry has the same machine type. After each session, qory sends
the next-session request, and the answer starts the next session or ends the run
(`qory docs/run.md:3296-3305`).

Build needs `proposal`, `spec` and `acceptance-criteria`, and reads `demo-scenarios` when
they exist (`process.yaml:92-102`). `demo-scenarios` is an input because `implement-plan`
reads the approved scenarios, and Qory Apiary reads the inputs of a stage from its `inputs`
list (see "Gates and approvals").

The sequence (`process.yaml:103-131`):

1. `analyze-feedback`, on both tracks and in no loop, only on new feedback
   (`when: {feedback: new}`, "Feedback" below).
2. `plan-implementation`, then `write-acceptance-checks`, each the one entry of a loop of at
   most 2 rounds, with no `when`; the loop of `plan-implementation` has
   `unless: {track: fast-track}`. On the standard track, Qory Apiary skips neither.
   `passed` leaves the loop. A run whose starts of an agent ran out, with only `run_again`
   points, ends `changes-requested`, which runs the entry again as the loop's next round. In
   the last round, it stops through `fault.json`, unless a review finding is left: the stage
   then ends with `round_limit`, for a member. A run with no verdict runs the entry again
   too. A review finding marked `writer` and `no break` that is left after the last review
   gets no point (`running-a-workflow`, "Findings"), so the plan or the checks pass with it.
   `write-acceptance-checks` records the step `checks` as failed after it locked checks with
   a review finding marked `person` left, or with a locked check that still does not fail on
   the start commit: `changes` of the next round lists each check that the stored lock
   changed as a cause of the run, with the points as its lines "Fix first:"
   (`skills/running-a-software-workflow/lib/rewrites.cjs`, `unfinished`). A member's accept
   of the escalation of that step ends the cause: the run reads it from the work item's
   notes: the first escalation of the stage that a member resolved after the step ended must
   be the accept (`accepted`).
3. A loop of at most 2 rounds of `implement-plan` and `review-implementation`.

In each step, `implement-plan` runs the check of the step, then the tests of the files that the
step changed, one test file per call (`skills/workflow-implement-plan/SKILL.md`, "A step"). A
red one makes the attempt red, unless it fails in the same way on the commit before the build. A
locked check is none of these tests: it fails until its deliverable is built.

When a file of the change matches the `paths` of a reviewer of the screens, `implement-plan`
takes pictures of the changed pages after its last step and pushes each page as a `screenshot`
of its own, such as `page-orders` for `/orders`
(`skills/workflow-implement-plan/SKILL.md`, "Pictures"). A picture is current until a later
step makes a commit. `review-implementation` gives the folder of the current pictures to each
reviewer, and ends with a line that starts with "Nobody looked at the layout of" for the
others, each with its reason when a report has one (`checks.cjs pictures`). No failure of the
pictures ends the run: the log has the pages that failed and the cause. The older pictures are
withdrawn only once each push went through. The log also has the changed screen files for
which no report has a page.

`implement-plan` ends `changes-requested` when a step fails and the session committed
nothing, so the loop's next round builds the step again. `implement-fast-track` makes one
attempt, and in its loop a `changes-requested` would run `review-fast-track` next, not the
change again. It escalates when the change fails its acceptance checks or the check of the
Fast track. A red lint or build check, a scan that finds a key, or a change that a check
made after the commit stops the run through `fault.json`, and so does a session that changed
nothing: no person reads a lint or build result. qory pushes the commits of a stopped
session and stores no output. The next run replays each step that ended done with its commit
on the branch, and does the failed step again. When the check of qory's push finds a key,
nothing of the session is on the branch, so each of its steps runs again. `record-demos`
stops the run through `fault.json`, with no verdict, when it cannot withdraw, record or push
evidence, or when a review did not finish and no other found a failed step. A review did not
finish when no start of its reviewer is left, or when it ends `blocked`. A
`changes-requested` would then return the work item to Build, which has nothing to repair.
Evidence that the run pushed stays. When a scenario still needs a film, the next run films and
reviews all of them again, as they share one film.

### A work item with no acceptance criteria

A work item taken in from a change request can start at Build or Verify with a
`change-description`, perhaps a `feedback`, and no proposal, spec or acceptance criteria
(`changeDescription` in `skills/running-a-software-workflow/lib/build.cjs`). Build then
differs so (`skills/running-a-software-workflow/SKILL.md`, "A work item with no acceptance
criteria"):

- `changes` ends with "Full run: the work item has no acceptance criteria"
  (`skills/running-a-software-workflow/verbs/changes.cjs`).
- `plan-implementation` plans from the change description, the `fix` points of the feedback
  and the code of the change request. Each Criteria cell is `none`, and a plan may have no
  deliverable when the code does what was asked
  (`skills/running-a-software-workflow/types/build-plan.cjs`, `noCriteria`).
- `write-acceptance-checks` writes no check and no lock, and ends `passed`.
- No screen change needs a demo criterion
  (`skills/running-a-software-workflow/verbs/screens.cjs`).
- The acceptance reviewer judges the change against the description and the `fix` points,
  and counts the person's earlier commits as part of the change.
- The build report has "No acceptance checks: the work item has no acceptance criteria."

Verify then differs so (`skills/workflow-verify-implementation/SKILL.md`):

- With no lock, qory runs no check before the session, so `verify-implementation` and
  `review-verification` need no step results.
- `matrix --no-criteria` writes the verification, with an empty `matrix` and no
  `criteria_version`
  (`skills/running-a-software-workflow/verbs/matrix.cjs`, `noCriteria`).
- The walkthrough has `## What was asked` in place of `## Criteria`, with the lines that
  show each part of the description and each `fix` point. The member decides at the gate.
- `verification-reviewer` reads no criteria and no lock, and finds nothing;
  `tamper-reviewer` looks only for skip marks.

On any work item taken in from a change request (`takenIn`), criteria or not:

- Build writes no `pull-request`: the change request is the record
  (`skills/running-a-software-workflow/verbs/report-build.cjs`).
- No criterion is recorded as already met: the person's code was there before Build. The end
  check reads the description from a fresh pull, since an agent can write the `index.json`
  of the session (`skills/running-a-software-workflow/lib/blocked-criterion.cjs`,
  `claims`).
- The scope of each step but `checks`, and of `--plan`, also has the files of the change
  request, also with no build plan: those that differ between `qory.branch_base` and the
  commit that Build's first step started on, else the start commit
  (`skills/running-a-software-workflow/verbs/scope.cjs`, `alsoOf` and `builtOn`). A plan
  with no deliverable adds each path that one targeted row matches. The developer and the
  debugger of a fix get those files as "Also in the Files:".
- A skip mark is a finding of `tamper-reviewer` only where a build plan or a build report
  shows that a run added it or changed that test.

With no build plan, `run lint`, `run types` and `run build` run the commands of `qory.yaml`,
and `run targeted` its `test` command, as on the fast track
(`skills/running-a-software-workflow/verbs/run.cjs`). So `fix-failed-checks` and
`resolve-conflicts` can fix a work item that started at Verify. While qory's merge of the
base is in progress, and in `fix-failed-checks`, `run targeted` with no path also runs that
command in a folder with no `targeted` command in the build plan. In `fix-failed-checks`, on both
tracks, `run targeted '<path>'` runs a path that no row of `## Commands` matches with the
`targeted` line of `checks.cjs commands` that matches it. So a failed test of a log runs also
when the proposal of the Fast track has no row for its test tool. On the Fast track, the
developer may then also change the files of that call. A named change request has no
`## Commands in <name>`: in both cases, each kind of `run` reads this as no commands, else it
exits 3.

### Feedback

A member's new feedback starts Analyze feedback once the work item has reached Build. New
feedback that is open when Build starts goes to Build's first entry. Feedback is a person's
note that no session of `analyze-feedback` handled, in either place, and is any of these:

- the note of Request changes, and the note of a move;
- an answer, a review comment or a reply, the comment of Run another round included;
- the note of an escalation that a member resolved other than by accepting it;
- a comment from outside on a change request of the work item. One that no member clicked
  starts no run: the next run that sorts feedback gets it, with `acted_by` null.

A comment that a member sent on an output has `comment`, its id in `review-comments`, and
`on`, with its spot. It gets one reply, from the first session that finds no point of it
left (`feedback replies` in `skills/running-a-software-workflow/verbs/feedback.cjs`):

| The comment became | Reply | Written by |
|---|---|---|
| no point | `answered` or `declined` | `analyze-feedback` |
| a question | `asked` | `analyze-feedback` |
| a change that the outputs have already, and Build built | `answered` | `analyze-feedback` |
| on the fast track, a request that it does not build, such as a new criterion | `declined` | `analyze-feedback` |
| a change of a demo scenario | `changed`, once Build wrote its demo script, or found that the script needs no change | `implement-plan` |
| a removed demo scenario | `changed`, once its version is stored | `analyze-feedback` |
| a criterion change, perhaps with a fix | `changed`, once Build planned it and built each deliverable of the plan | `implement-plan` |
| a fix, or on the fast track a criterion change | `changed`, once it is built | `implement-plan` or `implement-fast-track` |

A comment with a question and a fix gets `asked`, and no second reply. A session that stopped
before its replies leaves the comments open, and the next session of one of these workflows
replies.

A return of the work item to Build, a Move back on an escalation included, is not
feedback on its own, and a move by `then` is no feedback. A session of
`analyze-feedback` that ends `passed` or `changes-requested` handles all such feedback
older than its start. One that stopped, escalated or gave no verdict handles nothing,
but a member's accept of its escalation handles the comments that no member clicked.

In Analyze feedback, `analyze-feedback` records `changes-requested` when `checks.cjs
feedback build` prints "Build: needed", and `passed` otherwise
(`skills/workflow-analyze-feedback/SKILL.md:43-47`, `:88-91`). Build has work when a fix
has no done row in the build ledger, a criterion change has no version, or a version
that a criterion change made has no `passed` of `review-implementation` after it, or on the
fast track no done row
(`skills/running-a-software-workflow/verbs/feedback.cjs`, `build`). `then` moves Deliver
back to Build on `changes-requested`. In Build, the session ends `passed`, and the
workflows after it build that work: `feedback build` prints "Build: not needed" when
`outputs.json` of the run lists `build-report` (`inBuild`). No loop runs
`analyze-feedback`, so a run with no verdict escalates. Feedback that only a member can
clear up ends with `escalate` and points for a member, and a draft of the run that still
fails its check stops the run (`skills/workflow-analyze-feedback/SKILL.md:16-17`, "Feedback
that cannot be sorted").

In every workflow, a third failed end check whose findings have no point for a member sends
no verdict, and in a loop the next round runs. The end check escalates there with one point,
the line of the workflow of what it could not finish, such as "The plan could not be
finished." (`skills/running-a-software-workflow/workflow-checks.cjs`, `unfinished`), only
when the session recorded no verdict, the workflow judges and no round follows:

- A verdict that the session recorded stands.
- A review session never escalates there: the end check removes the reports of the reviewers,
  and qory stops the run (`modules/core/docs/end-check.md`).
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
  on the start commit, an open blocking finding, a `run_again` point and a `fix` point of
  feedback that name its criterion or its file outside double quotes, a blocking finding of
  `check-reviewer` on the check, and a member's pick of "Undo this change" or "It isn't met
  yet" on the record of a check are causes of the run
  (`skills/running-a-software-workflow/lib/rewrites.cjs`): the check writer writes that
  check again, and the run locks it again by itself. The run records each check
  that it wrote again as a decided question of the kind `check`, which the member reads in
  the work item's decisions; the end check compares the lock of the run with the lock
  that the newest stored verification ran on, and stops a session that has no record of a
  check that changed since. A record from before the check's last change does not count, so
  the member reads each change, and a later lock that keeps the check needs no record.
  `check questions` gives the same finding before the review. The
  end check of a review session asks for no record, because that session has no checkout to
  compare the checks in and may not write the questions. When criteria share a check file, a
  criterion whose own tests and shared code did not change needs no record. Its own tests are
  those whose title starts with its id, such as `AC-2: ...`. When the checks cannot tell, such as
  after a change of a helper, or of another check file that the shared file names, they ask for
  the record
  (`skills/running-a-software-workflow/lib/own-tests.cjs`). They find the older lock from what
  Qory Apiary stored: the newest lock that a run stored before that verification, for the
  criteria version that the verification judged. With no verification, no record is due: a lock
  of an earlier round of the same Build is the run's own work, so a fix of its check is the
  run's own redo
  (`skills/running-a-software-workflow/SKILL.md`, "A change an agent made"). Without a cause,
  `lock` refuses a changed check of an unchanged criterion, unless HEAD does not descend from
  the commit of the newest lock: then, as for `changes`, every criterion is new. It refuses
  a draft that keeps, as it is, a change of a locked check that an earlier session made at
  the start commit, and it locks a changed check only after the check review of the draft.
  Such a lock keeps its criteria version and needs no approval: qory runs the newest lock of
  the approved criteria version that a run of write-acceptance-checks pushed before Verify,
  and `lock --verify` takes it in place of the approved lock
  (`skills/workflow-verify-implementation/SKILL.md`, step 4). A lock that a person stores
  still needs its approval.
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
  end check stops a session, other than a review session, whose questions lack the record.
  The record stays due in the next round. A member who answers "It isn't met yet" writes
  what is missing;
  `analyze-feedback` sorts the answer as a fix, and until Build built it, the criterion is a
  cause of the run
  (`skills/workflow-write-acceptance-checks/SKILL.md`, "A locked check that does not fail").
  A new check of such a criterion has `"already_met": true` in place of `failed_with` in
  its entry of the lock. That member is part of the draft that `check-reviewer` judges, so
  `lock` takes it only with a clean review of that draft. `run locked` on the start commit
  then takes the green run as right, and sends a check that fails there back to its
  writer. No `Blocked:` line and no question reach a member.
- A cause of the run, such as a finding of Verify that names a criterion, makes its locked
  check a candidate: the writer writes it again, or keeps it when it tests the criterion and
  the cause is about the code or weakens the criterion, and `check-reviewer` judges why:
  `lock` needs its clean report of the session.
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
its criterion count, and "Keep AC-2 and change main back" lets one count only with a note
(`skills/running-a-software-workflow/lib/build.cjs`, `answered`). In a stage whose criteria
are locked, the push check of the criteria reads the same answers
(`skills/running-a-software-workflow/lib/criteria-limit.cjs`). A tick opens a criterion there
too, and so does a member's note that asks to change it: a request for changes, a move, an
escalation or a comment with a run. `analyze-feedback` sorts such a note as a
`criterion-change` on that criterion and writes the change, with no second question to the
member. The check compares the source of that point with the notes that qory gives, so a
source that no note has opens nothing. The note opens the criterion until a version is linked
to it or a person approves the criteria. A comment on the change request still becomes a
question or a fix.

### Going back to the plan

`write-acceptance-checks`, `implement-plan`, `review-implementation` and `review-fast-track`
each have the return key `{stage: st_6ns22c4pav, limit: 2}`, the id of Build. Each is an entry
of a loop. There, Qory Apiary returns the work item only when the run's verdict
`changes-requested` has a point with the action `go_back`: the run ends, and Build starts again
at its first entry, as a new run with a new checkout and each loop at round 1. Any other
`changes-requested`, and a run with no verdict, goes round the loop as before. Qory Apiary
counts the returns of each
entry apart, and at the third the stage escalates with the cause `return_limit`: the member
reads "Went back 2 times, the limit." and the `go_back` points of the last run. So the text
of such a point is written for a person
(`skills/running-a-software-workflow/SKILL.md`, "Back to the plan").

A run goes back only for work that the plan must do again:

- The check writer, a developer or the debugger cannot meet a criterion as approved, nor
  another way, and reports `Blocked: needs a change to criterion <ac-N>`.
- One of them cannot follow a member's answer, nor meet its intent another way, and reports
  `Blocked: needs a change to the answer of <question id>`.
- A member's note lists a criterion of the step in its `criteria` and asks for other than
  what that criterion states. A developer or the debugger reports `Blocked: needs a change
  to criterion <ac-N>: a member's note asks for <what the note asks>`, and the planner
  changes the criterion to what the note asks.
- A step changed a screen file outside the Files of its plan: the row of the step has the
  line `Blocked: needs a file that the plan does not list: <path>`.
- The change has a screen file that no demo criterion covers: `checks.cjs screens` prints it
  for the change in `review-implementation`, or the writer of a fix reports it.
- A step needs a change to the build plan after the run started 3 changes to it: `step end`
  writes the line `Blocked: needs the build plan done again` to the row of the failed step,
  and `step begin plan` starts no row (`skills/running-a-software-workflow/lib/ledger.cjs`,
  `finish` and `start`). The point
  reads "Qory could not change the build plan for <the step>, so it is not built."
- A step needs a change to the build plan in the last round of the loop, when no round is left
  to build it: `stage.round` of `work-item show` is `stage.rounds`. `step end` and `step begin
  plan` do the same as at the limit of 3 changes. The point names the finding and the change,
  such as ""The file downloads are missing" needs a change to the build plan: the download
  needs src/files.cjs." The planner gets it as a "Fix first:" line, and the finding
  stays open for its step `fix:f<N>`. With a round left, the session changes the plan and the
  next round builds it.
- The checkout lacks the commit of the lock that counts: `run locked` exits with 3 and
  "Write the acceptance checks again", as the writer counts such a lock as none. The row of
  the failed step has that line, or the line `Blocked: needs the acceptance checks written
  again` of a developer or the debugger. The point reads "The acceptance checks must be
  written again."
- A blocking review finding names a criterion or the file of a locked check, and asks to
  write that check again, such as a check that reads the clock. No step of `implement-plan`
  may change a locked file. When the `file` of the finding is that of a locked check, the
  review session runs `checks.cjs go-back` after `findings round` and goes back at once, also
  in the last round. For any other such finding, the developer or the debugger of the next
  round reports the same line. The point is the same. After the return the finding is a cause
  of `write-acceptance-checks`, and the version of each return is in a file of its step, so
  that a second return with the same finding runs the step again. The finding stays open until
  a reviewer closes it: the next `implement-plan` replies that the check was written again. A
  check that still has the problem goes back again, until the return limit. On the Fast track,
  `code-reviewer` writes such a finding, and it goes back as the next item describes.
- On the Fast track, a locked check fails though its criterion is met, such as one that passed
  on the start commit and cannot read what a new version writes. In a kind with tests, the
  developer reports `Blocked: the check of <ac-N> is wrong: <why>`. The session takes the change
  back and records no verdict, and `review-fast-track` runs `checks.cjs go-back`: a `go_back`
  point, "The acceptance checks must be written again.", and a `run_again` point that names the
  criterion, "The check of AC-3, "<first sentence>", is wrong: <why>.", the cause of
  `write-acceptance-checks`. There, `changes` prints the reason whole, in a line "Why:", and the
  file of the locked check. It also writes the developer's report, of the last failed row of
  `implement-fast-track` in the build ledger, to a file for the writer, and prints its path in
  a line "Report:". When the writer writes another file, `scope checks` prints "Undo the
  change", and the session sets every change aside with `git stash` and starts the writer
  again. The next developer makes the change again, with the new check, and gets neither
  point. The developer reports the same line for an open blocking finding that asks to
  change a locked check.
- A person's point of feedback asks to change the file of a locked check, such as
  "`tests/export.spec.ts` contains the version". The point is a cause of
  `write-acceptance-checks` in the round that sorted it, before a developer starts: its
  `change` names the file. The developer then replies that the check was written again, and
  reports the same line as for a finding only when the check still has the problem. On the Fast
  track, `scope checks` takes only new files and the files of the checks in the newest lock,
  which it pulls from the store. qory's check before the push reaches no store: there, a file
  that the work branch added counts as one of the lock.
- No lock counts, and the approved criteria have a live Tests criterion: for example, the
  only lock is of a cancelled run, or no lock was pushed. Verify runs only a lock of the
  approved criteria. `run locked` exits with 3 and "Write the acceptance checks again", and
  `go-back` and the end check of `review-implementation` read the store too, since a step
  with no locked check runs no `run locked`. The point is the one above
  (`skills/running-a-software-workflow/lib/stored-locks.cjs`, `lost`).

A build plan that the checks cannot read is no such cause: a `run` exits with 3 and the
first line "Push a build plan that passes its check.", a developer or the debugger reports
`Blocked: the checks cannot read the build plan`, and the run stops with `fault.json`. Nor
is a build plan that the planner left as it was, or that still fails `check` after the
planner's second start: the run stops with `fault.json` and "The run could not change the
build plan for <the step>, so <the step> is not built."
(`skills/workflow-implement-plan/SKILL.md`, "A change to the build plan"). A finding of the
plan reviewer left after its second start still ends the session with that line as its
point.

A session of `write-acceptance-checks` records the verdict with the points. For the other
causes, a session of `implement-plan` records no verdict, as `judges: false` sets: it ends
the step failed with the report, and the session of `review-implementation` after it runs
`checks.cjs go-back`, which reads the line from the build ledger and records the verdict
before a reviewer starts, or after the round for a finding on a locked check
(`skills/running-a-software-workflow/verbs/built.cjs`).
`check points` and the end check ask for the `go_back` point only in the session that
records it. The end check of a `review-implementation` session asks for `go-back` when a failed row of the last
`implement-plan` session, or the list of screens, has such a line and the session recorded
no go-back (`skills/running-a-software-workflow/lib/blocked-criterion.cjs`), and that of a
`review-fast-track` session for a wrong check of the last `implement-fast-track` session. When qory
refuses the points, `go-back` records `changes-requested` with no point. The same lines of
the planner, and of a developer on the Fast track, still end with a question to a member.

`resolve-conflicts` sends the work item back to Build from another process, by the `then` of
its process, when the work item no longer fits the base, also where the merge needs a file
outside the build plan. The run asks no question. It keeps
the base's side at those places and runs the tests of the touched files again. Only a locked
check, or a test file that the base lacks, also under its old name, may be red then. A call
that runs all tests, as on the Fast track, may be red when its output shows that all tests ran
and that each failed one is in such a file. In any other test file, the developer takes out the
cases that the work item added and that no longer fit, and puts those that it changed back as
the base has them. Build writes them again. With any other red call, the run takes the merge
back and stops. qory pushes the merge, and the verdict has one `go_back` point per place, such
as "This work item no longer fits main: it shows 20 orders on a page, and main now shows 10, so
the check of AC-2 fails." (`skills/workflow-resolve-conflicts/SKILL.md`). No `return` limit
counts these returns: `round_limit`, 2, limits the starts of Resolve conflicts, and
`chain_limit`, 5, the starts through `then`.

`fix-failed-checks` sends the work item back to Build in the same way, when it has a build plan:

- The fix of a check needs a file outside the build plan. The run commits no such fix, and its
  point is "<Check> could not be fixed: <cause>." A fix within the plan stays in the run, and
  qory pushes the fixes of other checks that the run made.
- A test that failed on the forge and passes in the run first runs alone, up to ten times: a
  try that failed with the log's message shows the failure, also when a retry made the test
  green. After ten runs without it, the test is made to fail on purpose, such as with a delay.
  When the test does not fail there either and the cause was only read, the `fix` of the point
  adds "First make this test fail: <test file>, "<message>"." The planner gives it a row of
  its own, and Build repairs the cause also when the test does not fail there. The report then
  says "Not shown here", and the check on the forge decides. When the same test fails again,
  the item goes back only with a cause that a run showed. Else the run stops with the cause.
- A test that was red before the fix fails because of the work item. The developer runs each
  such file once alone, as files that run together can hide the error, and proves it with the
  error and the changed line of the work item's diff: a run on the base can show that the test
  passed there, but not which change broke it. The point is "This work item broke other tests:
  <cause>.", also when the check itself is fixed. A test with no such proof is only in the
  run's log.

The `fix` of each point, "Also change <paths>.", names the files for the planner:
`checks.cjs fixes` prints it at the end of the "Fix first:" line of a `go_back` point. The
planner gives them to the deliverable that needs them, which gets a new id, or to a new row, so
Build does it also when each row was built. On the Fast track, which has no build plan, the run
stops with a `run_again` point.

After the return, Build starts again at its first entry. A return on its own is not new
feedback, so with none open it passes over `analyze-feedback`. The verdict of the return
stays in the work item's `inputs` with `"from": "return"` until Build's gate passes,
also after a later session recorded `passed`, such as `analyze-feedback` for a member's
note. `checks.cjs fixes` of `plan-implementation` reads it there, pulls that version of
`verdict`, and prints its points as "Fix first:" lines and the line "Went back: <path>"
after them. A verdict of another process, such as Resolve conflicts, has a line "Went back:"
too when one of its points is a `go_back` point: `fixes` prints those points alone. On the
Fast track, `implement-fast-track` gives them to the developer, who makes the lost part again,
also one that a point of feedback asked for: that point is closed. The points of a wrong check
it gives to no agent. No other workflow of Build
passes a line above "Went back:" to an agent. `inputs` may list the return of a later stage,
such as Verify, beside it, which has no `go_back` point: `implement-plan` takes these entries,
and `fixes` the others. With that line the planner starts also when no criterion changed since
the lock, and `step begin` gets the file of the verdict, so one go-back is planned once. The
planner then rewords the criterion, plans another way, or reports that it is blocked, which
ends with the planner's question. When a newer change on the base branch contradicts an
approved criterion, such as main now showing 10 orders on a page where the criterion asks for
20, the planner rewords nothing and reports `Blocked: criterion <ac-N> contradicts <base>:
<wording that matches the base>`. The run asks one question per such criterion and builds
nothing before the answers (`plan-implementation.md`, "The members' answers"). `fixes` exits
with 3 when it cannot read that verdict.

A screen file that a step changed outside the Files of its plan is restored and is in no
commit. `checks.cjs screens <id>` writes its path to `.reports/outside-files.md`, the step
ends failed with that file as its report, and the row of the build ledger keeps the line
`Blocked: needs a file that the plan does not list: <path>`. `go-back` reads it there and
writes the point "The change needs a file that the plan does not list: <path>.", so the
plan can list the file: the run asks no member.

### Outputs and the gate

Build's outputs are `pull-request` and `build-report`, both required, and `questions`,
`build-plan`, `acceptance-lock`, `build-ledger`, `demo-script`, `screenshot` and
`feedback`, which are optional (`process.yaml:132-150`).

Build's gate has the kind `none` (`process.yaml:151`). Qory Apiary records the stage's
approval with no member after a clean review, or with the member who accepts an
escalation (`process.yaml:5`). A stage whose sequence ends with an open blocking finding
escalates, a gate `none` too.

Qory Apiary sends the pull request to the destination after that approval: `pull-request` has
`deliver: {send: after_gate}` (`process.yaml:313`), and Qory Apiary sends such a type when
an approval at a gate covers the version.

## Verify and its returns

Verify has `shared_run: true` (`process.yaml:160`). Its sessions are `record-demos`, when
the work item has `demo-scenarios`, then `verify-implementation`, then `review-verification`
(`process.yaml:180-187`).

Each of the three has the return key `{stage: st_6ns22c4pav, limit: 2}`, Build's id
(`process.yaml:182`, `:185`, `:187`). When an entry ends `changes-requested`, Qory Apiary
returns the work item to Build, at its first entry. `verify-implementation` records no verdict:
its key is for qory, which sends `changes-requested` for the first entry when a check or a demo
scenario failed before the first session, and starts no session. With no `demo-scenarios`, that
entry is `verify-implementation`. An older qory starts the sessions instead.
`record-demos` ends so when a scenario failed (`skills/workflow-record-demos/SKILL.md:126`): in
its run, before any review, with one point for each scenario that failed in a step and one
point for a setup fault, or once all reviews ended, with one point for each scenario with a
failed step. No film is pushed, and no later session of Verify runs. Qory Apiary counts the
returns of each entry apart, so each returns the work item at most 2 times. At the third
`changes-requested` of the same entry, the stage escalates with the cause `return_limit`.

`review-verification` also returns a part that a person asked for and that the change does not
do, when no criterion states it: `verification-reviewer` compares the change with the points,
the answers, the decisions and the spec (`skills/judging-criteria/SKILL.md`, "The parts that a
person asked for"). Build's `acceptance-reviewer` does the same check before it. Such a part
may have a row with `none` in Criteria in a build plan that follows a stored one
(`skills/running-a-software-workflow/types/build-plan.cjs`, `asked`).

When no way can build such a part, Build stops for a person, on both tracks:

1. The session that builds ends the step failed, with the line `Blocked: cannot be built:` in
   the row of the build ledger, does the other steps, and records no verdict
   (`skills/running-a-software-workflow/SKILL.md`, "A part that cannot be built").
2. The review of the loop runs. `resume` prints the part as "Cannot be built: <step>", and the
   reviewer raises, repeats and closes no finding on it (`skills/judging-findings/SKILL.md`, "A
   part that is asked for"). An open finding of the part stays open.
3. While another blocking finding is open and a round is left, the next round fixes it first,
   and does no step of the part again. Otherwise `checks.cjs cannot-build` records `escalate`
   with one `run_again` point per part, `"<their words>" can't be built: <why>.`
   (`skills/running-a-software-workflow/verbs/built.cjs`). In the last round, one point for each
   other blocking finding follows, with the finding's own text. The end check asks a review that
   forgot it.
4. After a person accepts the stop, no later run of Build does the step, and Verify's reviewer
   gets the part as in step 2. After Run another round, the step runs again
   (`skills/running-a-software-workflow/lib/cannot-build.cjs`, `left`).

A run knows only the step, the action and the reason of its failure. The script passed in
Build, so the evidence has the class `product`; a script that no film can take has the class
`script`. The demo reviewer picks `product` before `script` when a failure fits both
(`skills/checking-demos/SKILL.md`): a defect of the product with the class `script` would get
its script changed until the film passes, which hides the defect. A developer who finds the app
right disputes the finding, and the script is corrected then.

After such a return, `implement-plan` runs `demo check`, which reads the newest demo evidence,
the points of the verdict and the open findings
(`skills/running-a-software-workflow/verbs/demo.cjs`, `answers`). With the class `script`, the
demo author gets the finding, the cause and the path of the evidence, and corrects the script.
The points and findings that only this demo caused then get no developer, no step and no reply:
the next verification closes the findings. These are the finding of the scenario, and a point
or the finding of a criterion with the sentence of this demo. A finding with another cause gets
a developer. So do the findings of a script that is no newer than the one of the failed demo,
or that still has a fault. With the class `product`, the developer gets the point or finding,
with the cause and the path of the evidence. When the app does what the step expects, the
developer changes nothing and disputes it. `demo check` then reads the reply in the build
ledger and faults the script, also in a later run of Build, until the demo author corrects it.

At its end, Build plays each demo script that ran before the last change of the code, and
`demo-reviewer` checks the frames (`skills/workflow-implement-plan/SKILL.md`, "The demos of the
final code"). A demo that fails is repaired once: the demo author corrects the script, or, with
the class `product`, the developer repairs the code. After a change of the code, Build plays and
checks once more. A demo that still fails, a script with no correction left, a demo that did not
run and a review that does not finish each give a line in the output, and Build goes on: Verify
films the script that was pushed. A repair of the code whose only red check is the demo, also
after a report `blocked`, leaves the deliverable built. Any other red check stops
Build as in every step. The review leaves out a failed step `script:<scenario>#<k>` of this
replay, which has the line `Replay: the pushed script stays.` in its report, and no other.

When corrected scripts answer each point of the return and each open blocking finding, `demo
check` tells the session to fix no finding left unfixed. A fix would make a new commit, which
voids the demo evidence of every scenario and needs a new review.

The review of a session that only did steps `script:` starts no reviewer: `built` records
`passed` (`skills/running-a-software-workflow/verbs/built.cjs`). A step `fix:` with no new
commit counts as such a step when its developer disputed the failed demo and the session then
corrected the script. A dispute of any other finding starts the reviewers. The acceptance
criteria, the lock, the build plan, the feedback, the mockup and the spec must have no version
newer than the last review, and no other folder of the run may have a commit. qory takes
`passed` from a review session only when the review of the same commit passed. When it refuses,
the reviewers start.
Such a session writes no new pull request and no build report, when the newest pull request has
the commit of the checkout as its `head`: Qory Apiary counts the earlier versions of the stage.

A return before the first session has a verdict with no points and writes no demo evidence. The
failures are open findings, and that of a scenario has the step and the reason
(`docs/check-runners.md`, "The step film"). Evidence of an earlier run of Verify says nothing
of such a finding, so `demo check` treats it as the class `product`, with the text of the
finding as the cause and the path of the script. A finding in `open-findings.json` has no
commit. `demo check` therefore compares the run that wrote the evidence with the run that wrote
the returning verdict, and the time of the script with that of the verdict.

A point of the verdict has the id `f<N>`, with `<N>` 1000 times the number of the verdict plus
its place, such as `f12003`. So a second return has other steps in the build ledger, and a later
round of Build after the same return replays the steps that are done.

qory gives each finding `answered`: true when Build replied to it after qory last raised,
repeated or reopened it. Build repairs only the findings where it is false; an answered one
waits for the next Verify, but a disputed demo still gets its script corrected. The step
`small-change` of the fast track posts no reply, so it runs again after a newer return with no
points, and so does each fix of a finding with a qory that does not write `answered`.

When a criterion has the check `Person`, `verify-implementation` starts `criteria-checker`
before `matrix`. The agent finds the proof itself, and `matrix` takes its state: `met`,
`not_met`, or `person` for taste or a business choice. A criterion that it cannot check is a
fault of the run (`docs/check-runners.md`).

`verify-implementation` stores the verification, then makes the walkthrough. When the
walkthrough fails, the stage goes on, and the last message of the run adds "The walkthrough
was not stored: <reason>." The type marks its two agents as `optional`
(`skills/running-a-software-workflow/types/walkthrough.cjs`), so the end check finds nothing
on them or on its draft.

The same two agents write and review `look-at.json`: at most 5 sentences, each a choice that the
person who accepts the work may want otherwise, or a risk, and never a task. When something
that the work asked for stays off or hidden after the merge, the first sentence says so and
what turns it on, also when a member agreed. `checks.cjs look-at` checks them and puts them
into `verification.json` as `look_at` (`skills/running-a-software-workflow/verbs/look-at.cjs`):
the first sentence, then the lines on stand-ins that `matrix` wrote, such as "Not tested with
the real payment service.", then the other sentences. All together are at most 5: with 5 lines
of `matrix`, the last one gives way to the first sentence. The lines of `matrix` stand without
any review.

The second review of the two files checks only the findings of the first review and the lines
that changed since. The session writes these lines with `diff` to `.notes/r2.diff` of the
artifact folder, because the tool guard denies a shell write into `.reports/`. At the last
write, a sentence whose findings are all on its words becomes the reviewer's new sentence,
word for word. When only such findings are left, the session puts the new sentences in place
and starts no writer.

After the review, the run stores the verification a second time, also when the walkthrough
was not stored. With no sentence or no finished review, the first version stands. When the
list still breaks a rule or lacks a new sentence, the check of the verification fails or the
second push is refused, it stands too, and the last message of the run adds "What to look at
was not stored: <reason>."

`review-verification` gives `verification-reviewer` the lines of `checks.cjs evidence`: for
each scenario the path of its newest demo evidence that counts, by Record demos and of the
commit of the review (`skills/running-a-software-workflow/verbs/evidence.cjs`). The path is
in the pulled artifact folder, because `qory.start_artifacts` has only versions that a gate
approved, and demo evidence is approved at Verify's own gate. A row whose scenario has no
path stops the review. After the scenarios, the lines have each picture that a locked check
took, with its criterion, from the screenshot `checks` of the run that pushed the reviewed
verification (`skills/running-a-software-workflow/lib/measured.cjs`). Pictures of another run
have the same names and show another commit, so they get no line. The last line has the
folder and the files of the current pictures of the changed pages, or says that there are none.

An agent gets a high picture made smaller, so a page of 11,000 px arrives too narrow to read.
`checks.cjs pictures` puts the current pictures of all changed pages in one folder under
`.notes/` of the artifact folder, and prints that folder. Each picture higher than 2,000 px is
there in parts of its full width, from top to bottom; two parts share 100 px
(`skills/running-a-software-workflow/lib/picture-parts.cjs`). `review-implementation` gives
that folder to its reviewers, and `checks.cjs evidence` does the same with the pictures that
it lists. The stored pictures, which a member sees, stay whole.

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
(`skills/workflow-implement-fast-track/SKILL.md:50-55`, `:180-189`). `film pages --way
start` reads the build ledger, the points, the findings and the pictures, and prints the way
of the session. With the change built and no open point, finding or missing picture, such as
after a note that sorts into no point, the session starts no agent. It pushes nothing,
unless the newest feedback has a request outside the fast track that the newest build report
lacks: then it pushes the build report with that request under `## Left out` (`:56-68`).
When only the picture of a criterion is missing, the session takes it in a new pass of
`small-change`, and starts a developer only to correct the file of a page (`:65-66`,
`:191-200`). When the criterion is an open finding and an earlier run ended its last step on
this commit with no picture, a developer runs first: only a developer can correct the
address of a page. After the steps, `film pages --way end` prints whether a session whose
steps all replayed takes a picture that is due (`:71-74`;
`skills/running-a-software-workflow/verbs/film.cjs:1470-1521`).

## The fast track

A work item is on the fast track when a member picks that track at Explore's gate. Shape has
`unless: {track: fast-track}` and is passed over (`process.yaml:85`). Each condition below
is `{track: fast-track}`.

- A fast-track proposal comes with its acceptance criteria: Explore pushes
  `acceptance-criteria` beside the proposal, an output of Explore with no condition, as
  Qory Apiary takes no condition on the first stage of a process
  (`process.yaml:57-58`, `skills/writing-proposals/SKILL.md`, "The acceptance criteria").
  The member approves both at Explore's gate, and Build and Verify read the approved
  version. Their checks are `Tests`, `Demo: <page>` or `Person`. As the output cannot be
  required there, the end check of `analyze-request` refuses a fast-track proposal with no
  stored version of the criteria, or with a `Tests` criterion and no `targeted` row in
  `## Commands` (`skills/running-a-software-workflow/types/proposal.cjs`, `verdictTrack`).
- A member's note, answer or sent comment can change or withdraw such a criterion inside the
  approved kind of change. `analyze-feedback` stores the new version, and first a record of
  the change, so that the member sees it and can undo it, but none for an option that they
  picked (`skills/workflow-analyze-feedback/SKILL.md`, "Criterion changes"). A new criterion
  or demo scenario is outside the fast track. With the last `Tests` criterion withdrawn,
  `write-acceptance-checks` stores a lock with no checks. The developer deletes the test file
  that the work item added for a withdrawn criterion. On a work item taken in from a change
  request, the file stays, as the branch can have a person's tests
  (`skills/running-a-software-workflow/SKILL.md`, "The files of this work item").

- Build's inputs `spec` and `acceptance-criteria` have `unless` (`process.yaml:95-100`).
  Qory Apiary does not wait for a skipped input, so Build starts on a work item with a
  proposal alone.
- Build's loop of `implement-plan` and `review-implementation` has `unless`. A second loop
  has `when`: at most 2 rounds of `implement-fast-track` and `review-fast-track`
  (`process.yaml:125-131`). The condition of a loop is a key of its entry, beside `loop`. A
  clean review leaves the loop. A second review with a blocking finding open ends
  `changes-requested` (`skills/workflow-review-fast-track/SKILL.md:72-74`), and the
  stage ends with `round_limit`, for a member.
- When `## Track` of the approved proposal has no Fast track change, such as "Standard
  track.", `implement-fast-track` starts no agent and ends with `escalate` and one point,
  which `report-build --fast --escalate` writes: "The approved proposal has no Fast track
  change." (`skills/workflow-implement-fast-track/SKILL.md:42-46`).
- A changed file of `## Track` can be in another folder of the run, as "Folders of a run"
  lists.
- A version update can take the fast track, with the small changes of tests, code and settings
  that the new versions need so that the product still does the same. It may change files that
  `## Track` does not list, also in a sensitive area. `implement-fast-track` runs lint, types,
  build and the `test` command before the commit, and a red one takes the update back, so qory
  pushes nothing of it (`skills/workflow-implement-fast-track/SKILL.md`, "The checks before the
  commit"). An update that cannot be installed, changes what the product does, needs a redesign
  or gets another version than `## Track` states ends the same way, and the member can switch
  to Standard. An update in a subfolder that the `test` command does not reach, or in a project
  that commits its vendored packages, takes Standard from the start
  (`skills/writing-proposals/SKILL.md`, "A move to newer versions").
- A small bug fix, an undo of a merged change, a tests-only change and a removal of unused code
  can take the fast track too, with the same checks before the commit. A run also ends, and the
  member can switch to Standard, when no test shows the bug, the project has no `test` command,
  a file changes that `## Track` does not list, or the change needs more than the proposal
  states. Standard stays for anything new for people, for restructuring, and for the sensitive
  areas, also when the change is small, except in a version update. Only a removal may touch
  `dependencies`, with the same limits on a subfolder and on vendored packages as a version
  update.
- The loop of `plan-implementation` has `unless` (`process.yaml:106-110`): a fast-track Build
  has no build plan, also after Request changes at Verify's gate. `write-acceptance-checks`
  runs on both tracks (`process.yaml:111-116`). On the fast track it locks a check of each
  `Tests` criterion with the `targeted` row of the approved proposal, and Verify runs those
  checks. `implement-fast-track` keeps them: its proof leaves out each locked check that the
  change adds with the bytes of the newest lock, which it pulls from the store
  (`skills/running-a-software-workflow/lib/proof.cjs`, `lockedAdds`), and it runs them with
  `run locked` before `freeze` (`skills/workflow-implement-fast-track/SKILL.md:114-121`).
  `analyze-feedback` has no track condition: on the fast track, it sorts a person's
  feedback into points before `implement-fast-track` reads them.
- When no run stored a required output of Build, Qory Apiary runs another round of the last
  loop that no condition passes over: the loop of the track.
- Verify's inputs `spec` and `acceptance-criteria` have `unless`, so a work item from
  before Explore wrote criteria does not wait for them. `verify-implementation`,
  `review-verification` and the output `verification` have no condition
  (`process.yaml:161-198`): Verify judges the criteria of the proposal, with the pictures of
  the changed pages that Build took as the proof of a Demo criterion
  (`docs/check-runners.md`, `matrix --no-lock`). A criterion that is not met sends the work
  item back to Build, as on the standard track. A work item with no criteria gets the empty
  verification of `matrix --no-criteria`. `record-demos` has no track condition: it runs
  only with `demo-scenarios`, which Shape makes.
- If a work item on the fast track has demo scenarios, `record-demos` runs for each
  approved scenario that has a demo script, as on any track. With no such script, it ends
  `passed` with nothing to film, and the stage stays at its gate
  (`skills/workflow-record-demos/SKILL.md:33-44`, `:154`).

## Folders of a run

A run can write in more than one folder. A folder is the checkout of a change request that
`qory.change_requests` of `inputs.json` lists: the working folder, `.`, or
`.qory/change-requests/<name>`, where `<name>` is the `name` of its entry
(`skills/running-a-software-workflow/lib/start.cjs:54-58`, `:511-539`). A run with one
folder works as if this section did not exist. This section cites qory at commit `a3104571`.

### Lasting and named folders, files and commands

The rules that the main session follows are in "Folders of a run" of
`running-a-software-workflow` (`skills/running-a-software-workflow/SKILL.md:25-39`): a
lasting folder of `why` `source`, a file of another folder as `<name>: <path>`, one folder
per deliverable, a section `## Commands in <name>` for each other folder that a plan
changes, and `--folder <name>`. This section lists where the code
holds them.

- A change request with `why` `named` is in this run only
  (`skills/running-a-software-workflow/lib/plan.cjs:91-102`). A finding of `implement-plan`
  in a named folder goes to a member: the step ends failed with "Build can't fix <file>:
  this run can only read its change request.", and the point's fix is "Fix it in that change
  request." (`skills/workflow-implement-plan/SKILL.md:232-245`). In such a folder, `scope
  --plan --folder <name>`, the check of a fix of `resolve-conflicts` or
  `fix-failed-checks`, allows the files of that change request and the conflicts of the
  merge of its base (`skills/running-a-software-workflow/verbs/scope.cjs`, `alsoOf`;
  `skills/running-a-software-workflow/lib/git.cjs`, `conflicts`).
- The working folder, when it is the folder of the source, goes back at the revert of a
  fast-track attempt to where the attempt began in it, not to `branch_base`, which would
  take back the commits of the change request
  (`skills/running-a-software-workflow/verbs/revert-attempt.cjs`, `ownBase`).
- The form `<name>: <path>` is that of qory's file references
  (`skills/running-a-software-workflow/lib/plan.cjs:33-50`). A deliverable has the files of
  one folder (`skills/running-a-software-workflow/lib/plan.cjs:55-80`). In a run with one
  folder, a name before a path breaks the form of a Files or Check cell.
- `check build-plan` and `check proposal` report a folder with no section of commands and a
  section of no such folder
  (`skills/running-a-software-workflow/types/build-plan.cjs:391-419`,
  `skills/running-a-software-workflow/types/proposal.cjs:109-131`).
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
  (`skills/workflow-analyze-request/SKILL.md:200-211`).
- `plan-implementation` gives the code explorer and the planner the line `Folders:` and the
  module lines of each folder, and plans each deliverable in one folder
  (`skills/workflow-plan-implementation/SKILL.md:121-130`).
- `write-acceptance-checks` writes and commits a check whose Check cell is `<name>: <path>`
  in that folder. `lock` records it with `repository` set to `<name>`, and the head of that
  folder as its base (`skills/workflow-write-acceptance-checks/SKILL.md:180-200`). The
  second run puts that folder back from this base ([run-locked.md](run-locked.md)).
- `implement-plan` builds each step in one folder: a deliverable in the folder of its Files
  cell, a fix in the folder of its finding's file, else in the working folder. Each call of
  the step but `run locked` gets `--folder <name>`, the developer and the debugger get the
  line `Folder:`, and the git commands of the step run in that folder. A fix that needs a
  file of another folder stops on the build plan, and the planner gets the folders of the
  run, so that the plan can get a row there
  (`skills/workflow-implement-plan/SKILL.md:207-230`). The build report lists the commits of
  each folder with a row of the build ledger.
- `review-implementation` has each reviewer read every folder. `screens` keeps the name of a
  file of another folder, and `built` reads the first row of the build ledger of each folder
  against the review commit of that folder ([reviewers.md](reviewers.md), "Several change
  requests").
- `implement-fast-track` makes the change in each folder that `## Track` names, and runs
  `run lint`, `run build` and `freeze` with `--folder <name>` for each such folder. It takes
  the pictures of the folder whose section of the proposal has the `serve` row, with `film
  pages --folder`. `prove`, `report-build --fast` and the check of `pull-request` prove each
  folder, and a folder with no commit passes while another one has a commit
  (`skills/workflow-implement-fast-track/SKILL.md:39-41`, `:111-121`, `:207-219`,
  `skills/running-a-software-workflow/lib/proof.cjs:665-699`). The developer and the
  reviewer of the fast track read such a file in its folder.
- `verify-implementation` lists and diffs the change of every folder, and its walkthrough
  shows a file of another folder as `<name>: <path>` ([check-runners.md](check-runners.md),
  "The changed files of every folder"). `run locked` runs each locked check in its folder.
- `notes` picks the role notes from the files of every folder
  (`modules/core/skills/running-a-workflow/verbs/notes.cjs:128-171`, `:277-280`).

### What qory does in each folder

- qory's scope check of a folder other than `.` gives `scope` `--folder <name>`, with that
  folder's `merge_start`, `unfinished_merge_commits` and `branch_base` as the top-level
  members (qory `docs/run.md:4001-4003`).
- The clone of qory's push check of a lock has the folder of each change request other than
  `.` at its head, under `.qory/change-requests/<name>` (qory `docs/run.md:8926-8933`).
- qory also runs the full suite of each folder of the run that sets `commands.test` in its
  `qory.yaml`, after that of the working folder (qory `docs/run.md:5872-5883`). The review
  reads only `qory.review_session.suite_result`, of the working folder
  (`skills/judging-findings/SKILL.md:66-67`).

### Limits that stay

- A further repository under `.qory/repositories` stays read-only. A repository with no
  change request in the run has no folder to write.
- Shape gives its agents no line `Folders:`, so its code explorer reads and searches the
  working folder only (`skills/exploring-code/SKILL.md:28`). Its proposal takes the
  Standard track.
- `built` counts a commit in a folder where the session has no row of the build ledger for
  nothing, such as a commit that qory makes after the session: the next round reviews it
  ([reviewers.md](reviewers.md)).

## Gates and approvals

Release runs no workflow. Each stage of Deliver but Build ends with a gate at which a member
approves the result (`process.yaml:59`, `:84`, `:199`, `:208`).

Release has `hands_over: true` (`process.yaml:204`), and no earlier stage has the key. The
change is handed over for people to review from the first stage with `true` on, and every
later stage keeps it handed over. A stage without the key has `false` (qory
`contracts/harness/v1/process.schema.json:165`, at commit `f714a91c`). qory checks that the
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
`build-ledger`, `build-plan` and `demo-script` (`process.yaml:161-179`). So Verify reads
the approved version of each.

A member can approve a stage, or request changes, only while the stage is at its gate, not
during a run. So a run does not read the work item's state again before each push.
`qory work-item show` prints `stage.state`, a string or null
(`qory internal/runapi/runapi.go:130-138`), and `qory docs/run.md` lists no values for it.
Qory Apiary's states are `running`, `waiting_inputs`, `waiting_answers`,
`waiting_workflow`, `escalated`, `at_gate` and `done`.

## The schemas of custom types

For a custom type, `process.yaml` has the same JSON Schema as
`skills/running-a-software-workflow/schemas/<type>.schema.json` (`process.yaml:315`).

Qory Apiary checks a run's version of a custom structured type against the `json_schema`
of the run's process version: the schema that the harness file had when that version was
saved. A run starts under the workspace's current process version, or under the trial that its
work item is in, and keeps it to its end. This also holds for a work item in progress. For
example, a `build-ledger` with `reply` on a row fails a schema without `reply`.

After you change a schema, a workspace needs a new process version. When its harness
follows a branch and **Keep the process at the latest** is on, its next run starts under the
new version. Otherwise, choose **Update from harness**.

## Machine types

`machine:` sets the machine type that a workflow runs on, by the type's key on the Qory
Apiary instance. `machine:` under `process` sets the type for every workflow of every
process. `machine:` on a process sets the type for that process's workflows, and on an
entry of a stage's `sequence` for that entry's workflow, each in place of the type above it.

A machine type sets the size of the machine and no image. The render of a mockup needs no
`machine:` entry: qory's target step adds Chromium to the image that a run starts from
(`qory docs/run.md:2817-2821`).

This template sets `machine: default` under `process` and on no entry (`process.yaml:22`).
`default` is a reserved word and no key: it means the instance's default machine type, so
it works on every instance. `qory config` does not check `machine:`
(`qory contracts/harness/v1/README.md:670`). A run for a key that no machine type has runs
on the instance's default type.

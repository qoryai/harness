# The end check on each runtime

This file lists what the end check of `hooks/end-gate*.cjs` does not do, and which
runtimes were checked by hand. Paths are relative to `modules/core/`.

## What the end check does not do

- When `checks.cjs` crashes in the end check, the runner exits 4 and writes no
  `points.json`. When the check crashes or exits with 2 or 3, and `inputs.json` of the
  harness home has `qory.outbox`, the gate writes `fault.json` with `module` `core` to the
  outbox folder, so that qory ends the run as a fault of the harness (`hooks/end-gate.cjs`,
  `writeFault`). It writes none when `.reports/end.json` records a verdict of the session,
  such as the escalate that end stores at its third failed check (`endedOnVerdict`), and
  none when the artifact folder has a `points.json` other than the one that `left` of
  `.reports/end.json` marks as left from an earlier step or session (`endedOnPoints`): the
  session ended through "Points", also when every end call failed, and the run keeps the
  verdict that it recorded. Two cases then end with no verdict and no `fault.json`: the
  session's verdict command failed, or the session ran no end and a `points.json` that an
  earlier step or session left is not marked yet. Without `qory.outbox`, and when the check
  cannot start, runs past 340 s or a signal ends it, the session ends with no verdict and no
  `fault.json` too.
- In a review session, `points.json` lies in `session/` of `qory.review_session.reports`, the
  one folder that its main agent writes (`skills/running-a-workflow/verbs/end.cjs`, `pointsOf`).
  `endedOnPoints` looks only in the artifact folder. A review session has no `qory.outbox`,
  so the gate writes no `fault.json` there in any case.
- A review session that stops on a problem of Qory ends with no `points.json`, no verdict and
  no report. The end check passes it, as it asks a review session for no report
  (`endReports`), and qory stops the run for the missing report. Two cases go on from the
  reports that the reviewers wrote: only `findings round` failed, and the gate, whose check
  crashed.
- At its third failed check in a review session, the end check writes no `points.json` and
  sends no verdict, in place of each escalate that the bullets below list. When it would
  escalate and the session recorded no verdict, it also removes the reports of the reviewers
  (`dropReports`): from clean reports, qory would send `passed` and lose the finding, such
  as "The build needs a change to its plan."
- Only in a session on the computer of a member does it find a reviewer that never started
  (`skills/running-a-workflow/lib/reviews.cjs`, `dueReviews`). A reviewer is due when the
  session stored an output that it reviews and `qory.workflow.reviewers` of `inputs.json`
  has it, and only a report that `checks.cjs report` took in the same session counts. That
  holds after `passed` and after `changes-requested`, with which a workflow sends its work
  item back. An end through `points.json` asks for no review. The check does not see a
  second review after a fix, or a review that was skipped when nothing was stored. A version
  has its workflow and no session. The versions of earlier sessions are in
  `.reports/end.json` under `outputs`, so on a second computer a version of an earlier round
  of the same workflow counts as one of the session. On a machine, a skipped reviewer gives
  no finding.
- It checks no draft of a type that the registry marks as `optional`, and finds no missing
  report of the agents that the mark lists, so an output that a run can end without stops no
  run (`skills/running-a-workflow/lib/registry.cjs`). `check` and `push` still check such an
  output. Only a module in the list of `trusted-checks.json` can set the mark.
- At its third failed check, after the case of `ends_without_verdict` below, and unless the
  session recorded a verdict other than `passed`, when `qory.outbox` gives an outbox folder
  that takes the file, the end check prints its findings and writes `fault.json` there with
  `module` `core`, so the run stops as a harness fault, and writes no `points.json` and
  sends no `escalate` (`skills/running-a-workflow/verbs/end.cjs`, `end`, `stops`). qory
  reads `fault.json` once the session ends, whatever verdict it recorded, so a recorded
  `passed` does not stop it. A failed check is a problem of the factory, not a decision for
  a member, so this holds also when findings have points, when the line below applies, and
  when the session wrote a `points.json`: its points wait until the run is fixed. When no
  finding has a point, such as a change that no question records, it holds only when the
  workflow judges: those findings are work of the session alone, and after a workflow that
  does not judge, a later session of the round does. After a recorded verdict other than
  `passed` the run has ended through "Points", so then, or with no outbox folder, the end
  check escalates with the points, and with no point to write it sends no verdict. `end
  --offline` writes no `points.json` there either, and exits 0
  (`skills/running-a-workflow/lib/offline.cjs`, `offline`).
- With no outbox folder, that end escalates in place of no verdict, with one point, the line
  that the registry has under `unfinished` for the workflow of the session, only when all
  three hold (`lastLine`):
  - The session recorded no verdict. A recorded verdict stands.
  - The workflow judges: `qory.workflow.judges` of `inputs.json` is not `false`
    (`workflowOf`). After a workflow that does not judge, a later session of the round does.
  - No round follows (`noRoundFollows`): `work-item show` gives a round of the stage at or
    above its `rounds`; or `rounds` is null, as for a stage with no loop; or the registry
    has a type for the workflow under `loop_ends_with` and `index.json` of the artifact
    folder lists a version of it (`loopEnded`), since the platform then leaves the loop.

  A module writes one line per workflow, for the member who reads it. With no line for the
  workflow, or a stage with no round, the end check ends as the case above lists.
- A session of a workflow that the registry lists under `ends_without_verdict` ends with no
  verdict at the third failed check, when it recorded no verdict, has no `points.json` of its
  own, `work-item show` gives a round of the stage below its `rounds`, and the loop has not
  ended as `loop_ends_with` lists: the end check writes no `points.json`, no `fault.json`, and
  sends no `escalate` (`skills/running-a-workflow/verbs/end.cjs`,
  `endsWithoutVerdict`, `beforeLastRound`). This case comes before the `fault.json` of the
  third failed check. The loop of the stage then runs the workflow again. A `points.json` of
  the session, the last round, and a round that is null or cannot be read end as the third
  failed check above lists.
- On Codex, the end check keeps no record of the agents that the session started, so an
  agent can still run when the main session ends. Codex 0.167.2 runs no stop hook for a turn
  of an agent that ends in an error or is aborted, so a record of running agents could not
  be kept reliably.

## Runtimes checked by hand

Only Claude Code and Codex were checked in a real session:

- On Claude Code 2.1.319, a `Stop` hook that exits 2 keeps a headless `claude -p` session
  going.
- On Codex 0.167.2, a `Stop` hook in `$CODEX_HOME/config.toml` that exits 2 keeps a
  `codex exec` turn going, and `QORY_HARNESS_HOME` reaches the hook. Such a hook runs only
  when its hash is trusted, as `settings/codex/config.toml:10-16` explains.

The entry files of Gemini CLI, Cursor and Copilot CLI follow the documentation of each
runtime:

- Cursor: the [hooks page](https://cursor.com/docs/hooks) does not say whether these hooks
  run in `cursor-agent`, the Cursor CLI. Its
  [CLI changelog](https://cursor.com/docs/cli/changelog) lists stop hooks from January 2026.
- Copilot CLI reads the hook only from the `hooks` folder of its settings folder at the top
  of the working folder, which a compose with links writes.

OpenCode has no hook that keeps a headless `opencode run` going, and Amp and Goose render no
hooks. These three runtimes end with no check. A stop on a fault reaches the outbox folder
there only when the session's own `checks.cjs end` call runs, as "Failures" of
`skills/running-a-workflow/SKILL.md` lists: when that call is refused or fails,
`fault.json` stays in the artifact folder.

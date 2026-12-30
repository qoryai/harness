---
name: workflow-write-acceptance-checks
description: "Write, review and lock the acceptance checks of one ticket, in a run of the workflow write-acceptance-checks."
---

# Write acceptance checks

This workflow requires subagents.

Before step 1, load ${qory:skills/run-artifacts}, ${qory:skills/running-a-workflow}, then
${qory:skills/running-a-software-workflow}. There, `<output>` is `acceptance-lock`, in plain
words "acceptance lock", `<workflow>` is `write-acceptance-checks`, and what changed is the
checks that changed. Without one, push nothing and end the session with "The run could not
load the rules it needs, so it pushed no acceptance lock.", after you write it as
`{"reason": "<the line>", "module": "<qory.workflow.module of the input file>"}` to
`fault.json` in the folder `qory.outbox` of the input file when that is an absolute path.

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill. `<inputs>` is the input file. Give each Bash call of `run locked` the longest
timeout that the tool takes, and run no other command in the same call.

Give the line "Working folder: read" at each start of the acceptance check writer, the check
reviewer and the questions writer.

qory does not allow `--into` of `versions.cjs` here: take the time without it, then start
the questions writer with the artifact folder and the time.

## The order of the run

1. Pull, then run `<qory> work-item show`. Run the `find` of "Further repositories" of
   `running-a-software-workflow`, then `<skill folder>/checks.cjs resume` once and
   `<skill folder>/checks.cjs changes` once. With the line "No criterion changed since", do
   "No criterion changed", or with a line "Commands to lock again:" too, "Commands to lock
   again", and run no later step. With "Full run: the work item has no acceptance
   criteria", do "No check to write" with "No acceptance checks: the work item has no
   acceptance criteria.", and run no later step.
2. Read `<folder>/build-plan/main/v<N>/build-plan.md` and
   `<folder>/acceptance-criteria/main/v<M>/acceptance-criteria.json`. In `index.json`, `<N>`
   is the `newest_version` of `build-plan`, and `<M>` the `number` of the version that
   `approved_version` of `acceptance-criteria` names.

   A check path is a relative path with no space and no `.` or `..` part, whose file name
   has an extension. Take these facts:
   - the Tests criteria: each entry of `criteria` whose `check` is `Tests` and that has no
     `removed` member;
   - the check paths: each Check cell of `## Deliverables` that is a check path, with the
     criteria of its Criteria cell and the Files of its row.

   In change mode (`changes` printed "Changes since"), the Tests criteria that need a check
   are the ids of its line "Checks to write:", and the stops below apply to those only.

   Then decide, in this order, and go no further when a case ends the run:
   - With no version of `build-plan` and an approved proposal whose `## Track` has a line
     "Fast track: ", the run is on the fast track: read the `## Commands` of that
     `proposal.md` as the plan's, which has no deliverable, and tell the writer and the
     reviewer at each start "Fast track: the plan is the approved proposal."
   - With no version of `build-plan`, `track` of `inputs.json` `fast-track`, and an approved
     proposal with no such line, do "No check to write", and end with "The run wrote no
     acceptance checks." in place of its line.
   - With no version of `build-plan` otherwise, start no agent, push nothing, and end as
     "Points" lists, with one `run_again` point. Its text is "The work item has no build plan, so
     the run wrote no acceptance checks." and its `fix` is "Run Plan implementation, so that
     a run pushes the build plan."
   - With no version of `acceptance-criteria`, end the same way. Its text is "The work item
     has no acceptance criteria, so the run wrote no acceptance checks." and its `fix` is
     "Move the work item back to Shape, so that a run there writes the acceptance criteria."
     On the fast track, which the first case of this list finds, the `fix` is "Move the
     work item back to Explore, so that a run there writes the acceptance criteria."
   - With no live Tests criterion and no line "Checks to drop:", do "No check to write".
   - With no deliverable, skip the next case, and tell the writer and the reviewer at each
     start that each Tests check is at the path of its locked check or, with none, at a new
     path that one targeted row matches.
   - When a live Tests criterion is in the Criteria cell of no row with a check path, start
     no agent, push nothing, and end as "Points" lists, with one `run_again` point for each.
     Its text is "The build plan has no check path for <criterion>, a criterion planned as
     Tests, so the run wrote no acceptance checks." and its `fix` is "Run Plan
     implementation again, with a check path for <criterion>.", where `<criterion>` is the
     id in upper case and the first sentence of the criterion, without its full stop, in
     quotes, such as `AC-4, "Each customer gets a corrected reply"`. While the text or the
     `fix` has more than 500 characters, cut the quote to its first 8 words and "...".
3. Run `step begin checks write-acceptance-checks --inputs <inputs> <file>...`, with the
   `acceptance-criteria.json` and the build plan of step 2, or on the fast track the
   `proposal.md`, as its files. When `changes` printed "Causes of the run:", write that line and
   the "Fix first:" and "Why:" lines under it to `<folder>/.notes/check-causes.txt`. After
   them, for each entry of `inputs` of `work-item show` whose `from` is `return`, in their
   order, write the line `Went back: <id>`, with the `id` of its `version`. Add this file to the
   files, so that a new cause or a new return runs a done step again. With "Replay checks",
   start no agent, push nothing, and go to "The end".
4. Write the check paths of step 2, then its other Files, to
   `<folder>/.notes/acceptance-check-writer-files.txt`, and run `notes` for the writer with
   `--files <that file> --ranked`.
   Start ${qory:agents/check-writer} with the input file's path, the artifact folder, the
   run's number, the notes, the "Further repositories" line, the path of the
   `acceptance-criteria.json` of step 2, the paths of the checks, and any finding or line to
   fix. Once a writer's report has an item "not run: Build's commits possible", give each
   later start of the writer the line "Run no check: the checkout can have Build's commits."
   in place of any line that asks it to run the checks.

   In change mode, give the writer only the criteria of "Checks to write:" and the check
   paths of their rows, and the lines "Changed:", "Added:", "Removed:", "Causes of the run:"
   with the "Fix first:" and "Why:" lines under it, and "Checks to drop:" of `changes`,
   quoted. On the fast track, the check path of a criterion with a line "Locked check of
   <criterion>:" is the file of that line, never the test file of a targeted row. For a
   line "Report:" under "Why:", also give the writer, and never the check reviewer, its path
   and the line "It is the developer's report. It shows the form of the right result; the
   criterion still decides what the check asks."

   With "Causes of the run:", run `<skill folder>/checks.cjs findings open <file>` once, with
   `open-findings.json` in the folder of `<inputs>` as `<file>`, and give below the line of
   each finding its `Problem:` and `Proof:` lines. Write to
   `acceptance-check-writer-files.txt` only the check paths, then the Files, of the rows
   that list a criterion of "Checks to write:". After a blocking finding of the check
   reviewer on a check, each criterion with a check in the same file counts as one of
   "Checks to write:" for the rest of the session, also with no such line.
5. Run `<skill folder>/checks.cjs scope checks --inputs <inputs>`. When its last line
   starts with "Checked", start the writer with every line that it printed, quoted, at most
   twice, and run `scope` again. Before such a start, when a line starts with "Undo the
   change", run `git stash push --include-untracked -- ':/' ':!/[.]qory/*'`, and give the
   writer also the line "The working folder has none of your changes any more: undo nothing, and
   write your checks again." When its last line still starts with "Checked", end as "Failures"
   lists.
6. The review. Before each review, run in the working folder, each in a separate Bash call,
   `git status --porcelain --untracked-files=all`, `git diff --name-only --no-renames <start
   commit>` and `<skill folder>/checks.cjs diff --from <start commit> --uncommitted`.
   `<start commit>` is the `commit` of the entry of `qory.start_commits` whose `path` is the
   working folder. Leave out of both git outputs each path under `.qory/`.
   Then run `<skill folder>/checks.cjs step end checks done` with no path and no `--report`,
   also when no file changed: it prints the path of the review file. When it prints a line on
   the draft or on a listed file, such as "Write acceptance-lock.json as valid JSON.", or the
   line "Undo each change that no report of the writer lists under "Files:", or list it
   there.", do with it as step 8 lists for a line of `lock`.
   Run `notes` for the reviewer as for the writer. Before each start, run
   `<skill folder>/checks.cjs starts <run> write-acceptance-checks-<n>-check-reviewer 2`,
   where `<n>` is the pass that `step begin` printed in step 3, such as
   `write-acceptance-checks-2-check-reviewer` for pass 2.
   Start ${qory:agents/check-reviewer} with the same first four, the path of the review
   file, the writer's newest report, unchanged, the two git outputs under "Changed paths:",
   the path that `diff` printed under "Diff:", in change mode the line "Causes of the run:"
   and the "Fix first:" and "Why:" lines under it, as step 4 gives them to the writer, and the
   lines that step 2 of "The run on the start commit" lists. Run no `check` on the draft.
   After each review, run the same `step end` again, and
   do no step 7 or 8 while it prints a line that starts with "Start check-reviewer" or "Fix
   the blocking findings". Decide on each report as "Findings" lists. After a start of the
   writer for a finding, do step 5 again before the next review.
7. Run `<skill folder>/checks.cjs freeze checks --inputs <inputs>`. Set `commit` in
   `<folder>/acceptance-lock.json` to the `<commit>` of its line "Froze checks as commit
   <commit>:", and change nothing else in the file. After "Froze no new commit for checks",
   keep `commit` as it is. When its last line starts with "Froze nothing", end as
   "Failures" lists.
8. Run `<skill folder>/checks.cjs lock <folder>/acceptance-lock.json --inputs <inputs>` from
   the working folder, as "Locked files" of `running-a-workflow` lists. A line that starts
   with "Start check-reviewer" or "Fix the blocking findings" sends the run to step 6, and
   starts no writer. With exit 1, end as "Failures" lists. When its last line starts with
   "Locked nothing" otherwise, give the writer every line that does not start with "Ask a
   member", "Report to a member", "Push again", "Fix the setup" or "Keep acceptance-lock
   version", at most twice, then do steps 5 to 8 again. With no start of the reviewer left,
   end as "Failures" lists.
   - A line that starts with "Report to a member": start no writer, and end as "The criteria
     version that counts" of `running-a-software-workflow` lists for a line about the
     criteria, else as "Failures" lists.
   - A line that starts with "Fix the setup": start no writer, and end as "Points" lists,
     with the line of "Any other case" of "Failures" of `running-a-workflow`.
   - The line "Stop the run: no test shows the bug.": start no writer, and do "No test shows
     the bug".
   - A line that starts with "Push again": start no writer, and stop the run as "Failures"
     of `running-a-workflow` lists, with "Qory lacks the newest acceptance lock, so the run
     could not lock the checks."
   - A line that starts with "Keep acceptance-lock version <N>": start no writer and push
     nothing more. Copy `<folder>/acceptance-lock/main/v<N>/acceptance-lock.json` to
     `<folder>/acceptance-lock.json` with Read and Write, and do steps 9 and 10 with lock
     version `<N>`.
9. Do "The run on the start commit".
10. Run `step end checks done` with the writer's last report, one `--attempt
   <agent>,check-writer,thinking` for each of the last 3 starts of the writer, where
   `<agent>` is the name of ${qory:agents/check-writer} without the prefix of the runtime,
   and `--pushed acceptance-lock/main/<N>`, with the version `<N>` that the last `lock`
   stored or kept. With a review finding left that gets a point, run `step end checks
   failed` instead, as "Failures" lists. Then do "The end".

## Folders of the run

Each entry of `qory.change_requests` whose `why` is `source` and whose `folder` is not `.`
is a folder of the run. With none, give no line "Folders:" and skip this section.

- A Check cell `<name>: <path>`, with the name of such a folder, is a check path of that
  folder when `<path>` is a check path.
- Give the writer and the check reviewer, at each start, the line `Folders: <name> at
  <folder>; <name> at <folder>`, one item per folder, in the order of the list.
- For each folder that a Check path names, run the calls of steps 5 to 7 of "The order of
  the run" in that folder too: `scope` and `freeze` with `--folder <name>`, after which
  `commit` stays as it is, and `git -C .qory/change-requests/<name> status --porcelain
  --untracked-files=all` and `git -C .qory/change-requests/<name> diff --name-only
  --no-renames <start commit>` with that folder's start commit, and `<name>: ` before each
  path.
- A path `<name>: <path>` in the line "Undo each change that no report of the writer lists
  under "Files:", or list it there." is the file `<folder>/<path>`.
- When each check path is in the same folder, give `step begin` and each `step end checks`
  `--folder <name>`. Where step 5 or "Failures" runs `git stash push`, run `git -C
  .qory/change-requests/<name> stash push --include-untracked -- ':/' ':!/[.]qory/*'`. When
  `step begin` prints "Run the git command below", run the line under it.

## The run on the start commit

Each locked check must fail on the start commit, unless the lock has it with
`"already_met": true`: that check must pass there.

1. Run `<skill folder>/checks.cjs run locked --inputs <inputs>`. In change mode, run
   `<skill folder>/checks.cjs run locked <criterion>... --inputs <inputs>` with the criteria
   of "Checks to write:" instead, and with no such line, go to step 10. When the first line
   of the call is "Run no check on this checkout: Verify runs the locked checks first.", no
   check ran: go to step 10. The findings of the call stand before the line "The output and
   the record are in"; an indented line is part of the finding above it. A check is right
   when no finding names its criterion, or when it is green with the line "Keep the check of
   <criterion>: it passed, and it is locked as already met on the start commit." Every other
   result is wrong. When the call exits with 1 and a finding names no criterion, each check
   of the call is wrong.
   For a check that is right and green, record its criterion before step 10, as "A change an
   agent made" of `running-a-software-workflow` lists for the kind `already_met`, none on a
   change request.
   When `step end checks done` prints "Write the check of <criterion> again, then end the
   step again.", do "A locked check that does not fail" for that check.
   With exit 3, or a last line that starts with "Ran no locked check", end as "Failures"
   lists.
2. With no wrong check, go to step 10. Otherwise run
   `<skill folder>/checks.cjs run locked <criterion>... --inputs <inputs>` once more, with
   the criterion of each wrong check. For each check that is wrong again, do "A locked
   check that does not fail". When each is right in the second run, do step 6 for it, and
   give the reviewer, for each such check, the lines that both runs printed for it, quoted,
   and the line "The check of <id> gave two results on the start commit."

## A locked check that does not fail

1. Start the writer with each such check: its path, the lines that both runs printed for it,
   quoted, and one line. For a check that did not fail, the line is "Write the check of
   <id> again: it did not fail on the start commit.", as `run locked` prints it. For a
   check locked as already met, it is the line that `run locked` printed: "Write the check
   of <id> again: it is locked as already met and did not pass on the start commit." Start
   the writer for a check at most twice in this section.
2. For a check that the writer's report lists as `- <id>: kept: the start commit already
   meets <id>: <what it checked>`, do step 6 of "The order of the run". A finding sends the
   check back to the writer, as step 1 lists; with no start left, end as "Failures" lists.
   Once the review is clean, keep the check, ask no one, and record it as for a green
   check of step 1 of "The run on the start commit". But for the kind `a small bug fix`, when
   no check of the lock failed on the start commit, do "No test shows the bug".
3. When the writer wrote a check again, do steps 5 to 8 of "The order of the run" again,
   then "The run on the start commit" with the criteria of those checks. When such a check
   is still wrong after the second start of the writer, do "No test shows the bug" for the
   kind `a small bug fix` when no check of the lock failed on the start commit, else end as
   "Failures" lists. When each is right, or kept with a clean review, go to step 10 of "The
   order of the run".

## No test shows the bug

On the Fast track, a change of the kind `a small bug fix` needs one check that fails on the
start commit. Start no agent, run `step end checks failed`, and end as "Points" lists, with
one `run_again` point: "The change did not finish: no test shows the bug." Record it with
`<qory> run verdict escalate --points <folder>/points.json`.

## No criterion changed

Read no build plan, run no `step begin`, start no agent, and push nothing. When the run is
alone, run `<qory> run verdict passed`, and end with "No criterion changed since
acceptance-lock version <N>, so the run changed no plan and wrote no checks." Under a
higher workflow, return that line as the report.

## Commands to lock again

Start no agent and run no `step begin`. Copy
`<folder>/acceptance-lock/main/v<N>/acceptance-lock.json` to `<folder>/acceptance-lock.json`
with Read and Write, with `criteria.version` set to `target` of `.qory/build/changes.json`
in the working folder, and nothing else changed. Run `lock` as step 8 lists. When its last
line starts with "Locked nothing", push nothing more. A line that starts with "Write the
check of <criterion> again" sends the run to step 2 of "The order of the run": do steps 2 to
10 in change mode, with those criteria as the criteria of "Checks to write:".
Otherwise start no writer, and end: for "Ask a member", as "Locked files" of
`running-a-workflow` lists; for "Report to a member", "Fix the setup" or "Push again", as
step 8 lists; for "Keep acceptance-lock version", as "No criterion changed" lists; for any
other line, as "Failures" lists. When the run is alone, run `<qory> run verdict passed`, and
end with "No criterion changed. The plan's test command changed, so the run locked the
checks again with it.", or after "Commands to lock again: app start." with "No criterion
changed. The run locked the checks again with the app's new start command." Under a higher
workflow, return that line as the report.

## No check to write

Run no `step begin`, start no agent, and push nothing. When the run is alone, run
`<qory> run verdict passed`, and end with "No criterion is planned as Tests, so the run
wrote no acceptance checks." Under a higher workflow, return that line as the report.

## Failures

A failure of an agent ends the run as
"Failures" of `running-a-workflow` lists. Before the first push, a "Blocked:" line of the
writer that starts with `needs a change to criterion` or with `needs a change to the answer
of` ends the run as "Back to the plan" of `running-a-software-workflow` lists. Another one
that starts with `needs` ends it as "Stops on the spec" lists there, and any other
"Blocked:" line as "Failures" lists. After `step begin` and before `step end checks done`,
run `step end checks failed` before you end the run on a failure or a finding. When a
writer's report lists a change under "Changed:", do "A change an agent made" of
`running-a-software-workflow` before `step end checks done`, and after a stored lock also
before `step end checks failed`.

When the starts of an agent ran out, also at an end of "The build ledger", run `git stash
push --include-untracked -- ':/' ':!/[.]qory/*'` after `step end checks failed`. With a
review finding left, or while a round is left, as "Points" of `running-a-workflow` lists,
record the verdict with `<qory> run verdict changes-requested --points
<folder>/points.json`, as an end as "Back to the plan" does. Otherwise stop the run as
"Failures" there lists. Any other end through "Points" records it with `<qory> run verdict
escalate --points <folder>/points.json`.

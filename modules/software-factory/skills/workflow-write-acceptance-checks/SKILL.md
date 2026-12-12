---
name: workflow-write-acceptance-checks
description: "Orchestrate the acceptance checks of one ticket in a Build run, when a criterion is planned as Tests: start the acceptance check writer and the check reviewer, decide on each finding, commit the checks, lock them with acceptance-lock, and run each locked check on the start commit, where it must fail, unless the checkout can have Build's commits. A locked check that does not fail in two runs goes back to the writer, and the check of a criterion that the start commit already meets stays locked, with no question. Use in a headless run of the workflow write-acceptance-checks."
---

# Write acceptance checks

This workflow requires subagents.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<output>` is
  `acceptance-lock`, `<workflow>` is `write-acceptance-checks`, and what changed is the
  checks that changed. In the lines of its sections "Failures" and "The end", `<output>`
  stands for "acceptance lock".
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`.

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the three cannot be loaded, push nothing and end with "The run could
not load the rules it needs, so it pushed no acceptance lock."

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill: put `running-a-workflow` in place of the last name of the folder that your runtime
states for this skill.

`<inputs>` is the path of the input file from the prompt, which
ends in `/in/inputs.json`. Give each Bash call of `run locked` the timeout 3600000 ms, and
run no other command in the same call.

Give the line "Working folder: read" at each start of the acceptance check writer, the check
reviewer and the questions writer, whatever its reason: the checkout is the target also of a
run whose input file has no `target`.

## The order of the run

1. Pull, then run `<qory> work-item show`. Run the `find` of "Further repositories" of
   `running-a-software-workflow`. Then run `<skill folder>/checks.cjs resume` once, as "The
   build ledger" of that skill lists, and `<skill folder>/checks.cjs changes` once, as
   "Change mode" of that skill lists. With the line "No criterion changed since", do "No
   criterion changed" and go no further in this list: read no build plan and run no later
   step. With a line "Commands to lock again:" too, do "Commands to lock again" in its
   place.
2. Read the newest build plan and the newest acceptance criteria:
   - The plan: take `<N>`, the `newest_version` of `build-plan` in `index.json`, and read
     `<folder>/build-plan/main/v<N>/build-plan.md` with `grep -a -n -- '' <path>`, as
     `run-artifacts` lists.
   - The criteria: take `<M>`, the `newest_version` of `acceptance-criteria` in
     `index.json`, and read
     `<folder>/acceptance-criteria/main/v<M>/acceptance-criteria.json` the same way.

   A check path is a relative path with no space and no `.` or `..` part, whose file name
   has an extension, such as `tests/export.test.ts`; `n/a`, `none`, `-`, `TBD` and a
   scenario id are none. Take these facts:
   - the Tests criteria: each entry of `criteria` in the JSON whose `check` is `Tests` and
     that has no `removed` member (an object `{reason}`);
   - the check paths: each Check cell of `## Deliverables` that is a check path. The
     criteria of that row are the ones of its Criteria cell, and its Files are the Files of
     that row;
   - the check scope of each row with a check path: its Check path, and each folder of its
     Files that is the first folder of the Check path or lies below it (`src/` and
     `src/test/resources/` for `src/test/java/x/FooTest.java`), unless the folder contains a
     Files entry of any row that is a file and no Check path, such as `src/` with
     `src/a.ts`; a Check path with no folder adds none. A code folder that contains its
     check, such as `src/export/` for `src/export/export.test.ts`, is in scope, and
     `check-reviewer` reports a write there to code under test. Its other Files are not in
     it, and `check-reviewer` reports a write to code under test.

   In change mode (`changes` printed "Changes since"), the Tests criteria that need a check
   are the ids of its line "Checks to write:", and the stops below that name a Tests
   criterion apply to those ids only. Each other live Tests criterion keeps the check that
   the newest lock has.

   Then decide, in this order, and go no further in this list when a case ends the run:
   - When `index.json` lists no version of `build-plan`, start no agent, push nothing, and
     end as "Points" lists, with one `run_again` point. Its text is "The work item has no
     build plan, so the run wrote no acceptance checks." and its `fix` is "Run Plan
     implementation, so that a run pushes the build plan."
   - When `index.json` lists no version of `acceptance-criteria`, start no agent, push
     nothing, and end the same way, with one `run_again` point. Its text is "The work item
     has no acceptance criteria, so the run wrote no acceptance checks." and its `fix` is
     "Move the work item back to Shape, so that a run there writes the acceptance criteria."
   - When the JSON has no live Tests criterion, do "No check to write", whatever the build
     plan lists.
   - When a live Tests criterion is in the Criteria cell of no row with a check path, start
     no agent, push nothing, and do not end the run as `passed`. End as "Points" lists, with
     one `run_again` point for each such criterion. Its text is "The build plan has no check
     path for <criterion>, a criterion planned as Tests, so the run wrote no acceptance
     checks." and its `fix` is "Run Plan implementation again, with a check path for
     <criterion>.", where `<criterion>` is the id of the criterion in upper case and the
     first sentence of the criterion, without its full stop, in quotes, such as `AC-4, "Each
     customer gets a corrected reply"`. Read that sentence as "Stops on the spec" of
     `running-a-software-workflow` lists. While the text or the `fix` has more than 500
     characters, cut the quote of the criterion in both to its first 8 words and "...".

3. Run `step begin` for the step `checks` of the workflow `write-acceptance-checks`, as "The
   build ledger" lists. Its files are the `acceptance-criteria.json` of the newest version
   that the pull wrote and the build plan of step 2. With "Replay checks", start no agent and
   push nothing: the checks are locked, so go to "The end".
4. Write the check paths of step 2, then its other Files, to
   `<folder>/.notes/acceptance-check-writer-files.txt`, one path per line, and run `notes`
   for the writer with `--files` and `--ranked`, as "Notes in a start" of
   `running-a-workflow` lists: the role notes of the checks come first.
   Start ${qory:agents/check-writer} with the input file's path, the artifact folder, the
   line "Working folder: read", the run's number, the notes, the "Further repositories" line,
   the paths of the checks, and any finding or line to fix. It writes the checks and their
   helpers in the working folder, runs each check on the start commit, and drafts
   `acceptance-lock.json` at the top of the artifact folder. When `run targeted` stops with
   the line "Write each check with "not_run": "branch-commits", and run none: Verify runs
   each check first.", the writer writes the checks and drafts each new one with `"not_run":
   "branch-commits"`, with no run: the build ledger has a step of Build, or the run cannot
   read the ledger, so the checkout can have Build's commits, and a run there would run code
   of the change before the lock exists. Once a writer's report has an item "not run:
   Build's commits possible", give each later start of the writer in this run the line "Run
   no check: the checkout can have Build's commits." in place of any line that asks it to
   run the checks.

   In change mode, give the writer only the criteria of "Checks to write:" and the check
   paths of their rows, and the lines "Changed:", "Added:", "Removed:", "Causes of the run:"
   with the "Fix first:" lines under it, and "Checks to drop:" of `changes`, quoted. A "Fix
   first:" line is the finding or the point that makes its criterion a cause. The writer
   drafts `acceptance-lock.json` as a copy of the newest lock, with `criteria.version` set to
   the criteria version that `changes` read as the target: each check of an unchanged
   criterion stays whole, with its hashes, the check of each criterion on "Checks to drop:"
   leaves the draft, and each criterion on "Checks to write:" gets a new check at a new path
   or at a path that the tool guard lifts. A check of an unchanged criterion changes only
   when a cause of the run names that criterion: an open finding of the work item, a
   `run_again` point of its newest verdict, or a line of `lock` or `run locked` of this run.
   A cause makes the check a candidate: the writer may keep it, listed as `- <id>: kept:
   <why>`, and the check reviewer judges the why. The finding or the point stays open either
   way: Build's developer gets it as a fix, and a kept check closes none. The tool guard
   lifts its file for the writer alone, and `lock` refuses any other change of a locked
   check. A changed criterion whose locked check still tests its new words keeps that check,
   and the check reviewer judges it against them: when it does not, the writer writes a new
   check. Only new words that no check can test as they stand send the work back to the
   plan, as "Back to the plan" of `running-a-software-workflow` lists. Write to
   `acceptance-check-writer-files.txt` only the check paths, then the Files, of the rows that
   list a criterion of "Checks to write:".
5. Run `<skill folder>/checks.cjs scope checks --inputs <inputs>`. When it exits with 1,
   start the writer with every line that it printed, quoted, at most twice, and run `scope`
   again. When it still exits with 1, end as "Failures" lists.
6. Run these two commands in the working folder, each in a separate Bash call: `git status
   --porcelain --untracked-files=all`, and `git diff --name-only --no-renames <start
   commit>`. `<start commit>` is the `commit` of the entry of `qory.start_commits` in the
   input file whose `path` is the working folder. Leave out of both outputs each line of a
   path under `.qory/`: the harness writes there. Run them again before each later review.
   The reviewer reads files only, so it judges the changes by these lists. The first command
   lists each new file, not only its folder. Also run `<skill folder>/checks.cjs diff --from
   <start commit> --uncommitted` in the working folder before each review. Then run `<skill
   folder>/checks.cjs step end checks done` for the path of the report file, as "The build
   ledger" lists, also when no file changed. The SHA-256 in the path covers the draft, but
   for `commit`, each `sha256`,
   each `command` and each `format`, which `lock` writes, and the files that it lists, so
   any other edit of them needs a new review. It also covers the session, each cause of the
   run that names a criterion of the draft, and each `run locked` in which the check of such
   a criterion did not fail, so a kept check of a cause needs a review of this session, and
   a new one after each such `run locked`. When it prints a line
   on the draft or on a listed file, such as "Write acceptance-lock.json as valid JSON." or
   `Write "tests/orders.check.cjs", then end the step again.`, or the line
   "Undo each change that no report of the writer lists under "Files:", or list it there.",
   do with it as step 8 lists for a line of `lock`.
   Run `notes` for the reviewer with `--files
   <folder>/.notes/acceptance-check-writer-files.txt --ranked`, as "Notes in a start" of
   `running-a-workflow` lists, so that it gets the role notes of the checks first.
   Before each start of the check reviewer, run `<skill folder>/checks.cjs starts <run>
   write-acceptance-checks-<n>-check-reviewer 3`, as "Count the starts" of
   `running-a-workflow` lists. `<n>` is the pass that `step begin` printed in step 3, such as
   2 for "Run checks as pass 2", so each pass of the step has 3 starts: the next round runs a
   step that did not end done as a new pass.
   Start ${qory:agents/check-reviewer} with the input file's path, the artifact folder, the
   line "Working folder: read", the run's number, the notes, the path of the report file, the
   writer's newest report, unchanged, the two outputs under "Changed paths:", the path that
   `diff` printed under "Diff:", in change mode the line "Causes of the run:" and the "Fix
   first:" lines of `changes` under it,
   quoted, and the lines that step 2 of "The run on the start commit" lists for a check with
   two results, with no other change. Run no `check` on the draft: it has no `sha256` until
   `lock` fills it. After each review, run the same call again for the
   report that the reviewer wrote, as "The build ledger" lists, and do no step 7 or 8 while
   it prints a line that starts with "Start check-reviewer" or "Fix the blocking findings".
   Decide on each report as "Findings" lists. After a start of the writer for a finding, do
   step 5 again before the next review. A finding left that fails a push ends the run with no
   lock, as "Findings" lists.
7. Run `<skill folder>/checks.cjs freeze checks --inputs <inputs>`. It commits the checks
   and prints a line that starts with "Froze checks as commit <commit>:". Set `commit` in
   `<folder>/acceptance-lock.json` to that `<commit>`, and change nothing else in the file:
   it is the one draft of an agent that you change. When `freeze` prints a line that starts
   with "Froze no new commit for checks", keep `commit` as it is: no check changed since the
   last `freeze`. When `freeze` exits with 1, end as "Failures" lists.
8. Run `<skill folder>/checks.cjs lock <folder>/acceptance-lock.json --inputs <inputs>` from
   the working folder, as "Locked files" of `running-a-workflow` lists. It writes the
   command and the format of each check from the targeted row of its path. Its last line has
   the number of the version that the push stored. A lock of the criteria version that the
   newest lock locks passes as a new lock of that version: the run locks its checks again by
   itself. A lock that changes a check, or that keeps the check of a cause of the run, needs
   the check review of the draft first: a line that starts with "Start check-reviewer" or
   "Fix the blocking findings" sends the run to step 6, and starts no writer. When it exits
   with 1 otherwise, do as "Locked files" lists:
   give the writer every line that does not start with "Ask a member", "Report to a member",
   "Push again", "Fix the setup" or "Keep acceptance-lock version", at most twice, then do
   steps 5 to 8 again. With no start
   of the reviewer left, start no writer, and end as "Failures" lists. A line that starts
   with "Write the check of <criterion> again" is about a kept check that proves nothing with
   the build plan's new command: the writer writes that check again, and `lock` lets the
   change through, as the line is a cause of the run. A line that starts with "Report to
   a member" is a fault that no writer fixes: start no writer, and end as "Failures" lists.
   A line that starts with "Fix the setup" is a fault of
   the setup that no writer fixes: start no writer, and end as "Failures" lists. A line that
   starts with "Push again" is a fault that no writer fixes: start no
   writer, and end as "Points" lists, with one `run_again` point, "Qory lacks the newest
   acceptance lock, so the run could not lock the checks.", whose `fix` is "Tell the person
   who runs Qory." A line that starts with "Keep acceptance-lock version <N>" means that
   lock version `<N>` already locks the checks: start no writer and push nothing more. Write
   `<folder>/acceptance-lock.json` as a copy of
   `<folder>/acceptance-lock/main/v<N>/acceptance-lock.json`, with Read and Write, so that
   the end check finds the stored lock, and do steps 9 and 10 with lock version `<N>`, with
   no `--pushed` in step 10: the run stored no lock. A line such as "Add a check of ac-3 to
   acceptance-lock.json, then lock again." is about a criterion planned as `Tests` with no
   check in the draft. A line such as "Add a targeted row whose Test files match the check
   of ac-3 to the build plan, then lock again." is about the path of that check: the writer
   moves the check to a path that one targeted row matches.
9. Do "The run on the start commit". It can start the writer again and lock again, within
   the step `checks`.
10. Run `step end checks done`, as "The build ledger" lists, with the writer's last report,
   one `--attempt <agent>,check-writer,thinking` per start of the writer, where `<agent>` is
   the name of ${qory:agents/check-writer} without the prefix of the runtime, such as
   `acceptance-check-writer`, and `--pushed acceptance-lock/main/<N>`, with the version
   `<N>` that the last `lock` stored. Steps 5, 6, 8 and 9 can start the writer more than 3
   times: then give the last 3. A check with `not_run` is locked with no run, and its first
   run is in Verify. With a review finding left that gets a point, as "Findings" of
   `running-a-workflow` lists, run `step end checks failed` with the writer's last report in
   its place, as "Failures" lists. Then do "The end".

## Folders of the run

Read `qory.change_requests` of the input file. Each entry whose `why` is `source` and whose
`folder` is not `.` is a folder of the run, the checkout of a change request that every run
of the work item has. With no such entry, give no line "Folders:" and run no step below.
Else:

- A Check cell `<name>: <path>`, with the name of such a folder, is a check path of that
  folder when `<path>` is a check path, as step 2 of "The order of the run" lists.
- Give the writer and the check reviewer, at each start, the line `Folders: <name> at
  <folder>; <name> at <folder>`, one item per folder, in the order of the list, with its
  `name` and its `folder`.
- For each folder that a Check path names as `<name>: <path>`, run the calls of steps 5 to 7
  of "The order of the run" in that folder too, in these forms. Step 5: `<skill
  folder>/checks.cjs scope checks --inputs <inputs> --folder <name>`. Step 6: `git -C
  .qory/change-requests/<name> status --porcelain --untracked-files=all` and `git -C
  .qory/change-requests/<name> diff --name-only --no-renames <start commit>`, with the
  `commit` of that folder's entry of `qory.start_commits`; put `<name>: ` before each path
  of both outputs. Step 7: `<skill folder>/checks.cjs freeze checks --inputs <inputs>
  --folder <name>`, and leave `commit` as it is after that `freeze`: `lock` records the head
  of that folder.
- A path `<name>: <path>` in the line "Undo each change that no report of the writer lists
  under "Files:", or list it there." is the file `<folder>/<path>`: the writer lists it
  under "Files:" by that path, and you undo it in that folder.
- When each check path of step 2 is `<name>: <path>` of the same folder, the step `checks`
  is in that folder. Give `step begin` of step 3 `--folder <name>`, and end the step only
  with `step end checks done --folder <name>` and `step end checks failed --folder <name>`,
  each call as "The order of the run" and "Failures" list it. Where "Failures" runs `git
  stash push`, run `git -C .qory/change-requests/<name> stash push --include-untracked --
  ':/' ':!/.qory'`. When `step begin` prints "Run the git command below", run the line under
  it, `git -C .qory/change-requests/<name> stash push --include-untracked -- ':/'
  ':!/.qory'` or `git -C .qory/change-requests/<name> reset --keep <commit>`, as it prints
  it.

## The run on the start commit

Each locked check must fail on the start commit, the code of the run's start with only the
checks added, unless the lock has it with `"already_met": true`: that check must pass
there. This section runs only after a `lock` of this run stored the lock, or after
"Keep acceptance-lock version <N>" of step 8. "Step 10" below is step 10 of "The order of the
run".

1. Run `<skill folder>/checks.cjs run locked --inputs <inputs>`. In change mode, run
   `<skill folder>/checks.cjs run locked <criterion>... --inputs <inputs>` with the criteria
   of "Checks to write:" instead, and when that line is absent, go to step 10: no new
   check exists, and each check of the other criteria already failed in the run that
   locked it, or has `not_run` and runs first in Verify. The command runs every locked
   check once and prints one finding for each check that is red. Two results are right.
   A check fails right when its finding starts with "Fix the code until the locked check
   of <criterion> passes.": the check ran, and a test of it failed. A green check is
   right only with the line "Keep the check of <criterion>: it passed, and it is locked as
   already met on the start commit." The lock has it with `"already_met": true`, and the
   check reviewer judged its claim before the lock. Every other result is wrong: any
   other green check, and a check with any other finding, such as a missing tool or zero
   tests. For a check that is right and green, record
   its criterion for the member before step 10, as "A change an agent made" of
   `running-a-software-workflow` lists for the kind `already_met`. A check with the line
   "Write the check of <criterion> again: it is locked as already met and did not pass on
   the start commit." is wrong.
   `step end checks done` of step 10 reads the results of this command. It needs a result
   for each check of a cause of the run, and for each other check that the lock keeps
   neither from the lock of the last step `checks` that ended `done` nor from the lock
   that Verify last ran. With one missing it prints "Run the locked checks on the start
   commit, then end the step again." For a check locked as already met whose last result
   is not a pass, it prints "Write the check of <criterion> again, then end the step
   again.": do "A locked check that does not fail" for that check. It writes each
   criterion whose checks all passed to its row of the build ledger as already met.
   When it exits with 3 and its first line is "Run no check on this checkout: Verify runs
   the locked checks first.", go to step 10: the checkout can have Build's commits, so no
   check runs on it. When the last line starts with "Ran no locked check", no check ran,
   such as for a locked file that differs from the lock: end as "Failures" lists, as for
   any other exit with 3. End the same way after a line "Run locked again: <N> checks did
   not run, because a locked file changed during the call."
2. With no wrong check, go to step 10. Otherwise run
   `<skill folder>/checks.cjs run locked <criterion>... --inputs <inputs>` once more, with
   the criterion of each wrong check. A check that is wrong in this second run too was
   judged wrong 2 times: do "A locked check that does not fail" for each such check. When
   each is right in the second run, go to step 10: `run locked` recorded the criterion of
   the first run as a cause, so `step end` there asks for a review of the draft first. Do
   step 6 for it, and give the reviewer also, for each such check, the lines that both runs
   printed for it, quoted, and the line "The check of <id> gave two results on the start
   commit."

## A locked check that does not fail

A locked check that is wrong in two runs on the start commit proves nothing about its
criterion, unless the start commit already meets that criterion. There are two cases: a
check that did not fail, and a check locked as already met that did not pass. `run locked`
records its criterion as a cause of the run, so the writer may write the check again.

1. Start the writer with each such check: its path, the lines that both runs printed for it,
   quoted, and one line. For a check that did not fail, the line is "Write the check of
   <id> again: it did not fail on the start commit." For a check locked as already met,
   it is the line that `run locked` printed: "Write the check of <id> again: it is locked
   as already met and did not pass on the start commit." Start the writer for a check at
   most twice in this section.
2. A check that the writer's report lists as `- <id>: kept: the start commit already meets
   <id>: <what it checked>` is the writer's claim that the check tests its criterion, and
   that the code of the start commit already does what the criterion asks. Before the run
   goes on, do step 6 of "The order of the run" for the writer's report: the check reviewer
   judges each such claim. `step end checks done` prints a new path of the report after
   each `run locked` in which the check did not fail, and does not end the step before that
   review is clean. A finding on a claim sends the check back to the writer, as step 1
   lists, within its two starts; with no start of the writer or the reviewer left, end as
   "Failures" lists. Once the review is clean, the criterion is already met. The fact is the
   result of `run locked`, which `step end checks done` writes to the build ledger,
   whatever words the report has, and the end check asks for the record of each such
   criterion. The check stays locked as
   it is, with its entry unchanged: ask no one about it, and record it for
   the member before step 10, as "A change an agent made" of `running-a-software-workflow`
   lists for the kind `already_met`. A member who reads the record can answer "It isn't met
   yet"; the next round then gets the criterion as a cause of the run.
3. When the writer wrote a check again, do steps 5 to 8 of "The order of the run" again,
   then "The run on the start commit" with the criteria of the checks that it wrote again.
   When such a check is still wrong after the second start of the writer, end as
   "Failures" lists. When every such check is right, or kept with a clean review of its
   claim, go to step 10 of "The order of the run".

## No criterion changed

When `changes` prints "No criterion changed since acceptance-lock version <N>." and no line
"Commands to lock again:", read no build plan, run no `step begin`, start no agent, and
push nothing: the lock stays as it is, also when the build plan is newer than the lock.
When the run is alone, run `<qory> run verdict passed`, and end with "No criterion changed
since acceptance-lock version <N>, so the run changed no plan and wrote no checks." Under a
higher workflow, return that line as the report.

## Commands to lock again

When `changes` prints "No criterion changed since acceptance-lock version <N>." and a line
"Commands to lock again:", the command or the format of the targeted row of a check's path
in the build plan differs from those of the check in lock version `<N>`. Start no agent,
write no check and run no `step begin`. Write `<folder>/acceptance-lock.json` as a copy of
`<folder>/acceptance-lock/main/v<N>/acceptance-lock.json`, with Read and Write, with
`criteria.version` set to `target` of `.qory/build/changes.json` in the working folder,
the criteria version that `changes` read as the target, and nothing else changed. Run
`lock` as step 8 lists. It writes the command of each check from the build plan, and runs
each check whose command changed with that command, as `run targeted` does, and writes the
result of that run, so the new lock differs from version `<N>` only in its commands, those
results and its criteria version. Run no check yourself. When it exits with 1, push nothing
more. A line that starts with "Write the check of <criterion> again" sends the run to step 2
of "The order of the run": do steps 2 to 10 in change mode, with those criteria as the
criteria of "Checks to write:". Otherwise start no writer: a line that starts with "Ask a
member" ends the run as "Locked files" of `running-a-workflow` lists, a line that starts with
"Report to a member", "Fix the setup" or "Push again" as step 8 lists
for it, a line that starts with "Keep acceptance-lock version" as "No criterion changed"
lists, and any other line ends it as "Failures" lists. When the
run is alone, run `<qory> run verdict passed`, and end with "No criterion changed. The plan's
test command changed, so the run locked the checks again with it." Under a higher workflow,
return that line as the report.

## No check to write

When the newest acceptance criteria have no live criterion whose `check` is `Tests`, run no
`step begin`, start no agent, and push nothing. When the run is alone, run
`<qory> run verdict passed`, and end with "No criterion is planned as Tests, so the run
wrote no acceptance checks." Under a higher workflow, return that line as the report.

## Failures

A failure of an agent, a report that the report check still finds fault with after two fixes, and a
finding with a missing or unknown mark end the run as "Failures" of `running-a-workflow` lists.
Before the first push, a "Blocked:" line of the writer that starts with `needs a change to
criterion` or with `needs a change to the answer of` ends the run as "Back to the plan" of
`running-a-software-workflow` lists: the plan must change, so the run asks no member and Build
starts again at its plan. Another one that starts with `needs` ends it as "Stops on the spec"
lists there, and any other "Blocked:" line ends it as "Failures" lists. After `step begin` and before `step end checks done`, run `step end checks
failed` before you end the run on a failure or a finding. When `step begin` prints "Start no new
step", end as "The build ledger" lists. When a writer's report lists a change under
"Changed:", do "A change an agent made" of `running-a-software-workflow` before `step end
checks done`. After a `lock` of this run stored a lock, do it also before an end with `step end
checks failed`: the stored lock has each check that the writer wrote again.

The run goes round, as "Points" of `running-a-workflow` lists. Besides the ends that it names
there, these are ends where the starts of an agent ran out: step 5 when `scope` still exits with 1
after the writer's two starts, step 8 when `lock` exits with 1 and no start of the reviewer is
left, the end of "The build ledger" of `running-a-software-workflow` when no start of the
check reviewer is left, and the ends of "A locked check that does not fail" when a check is
still wrong after the writer's second start, or when no start of the writer or the reviewer
is left. Before such an end, after `step end checks failed`, run `git stash push
--include-untracked -- ':/' ':!/.qory'`, as `step begin` prints it after a failed step, so that
the checkout keeps no file of the failed step: qory would commit such a file after the session.
Such an end records its verdict with `<qory> run verdict changes-requested --points
<folder>/points.json`, as an end as "Back to the plan" does, and any other end through "Points"
with `<qory> run verdict escalate --points <folder>/points.json`.

The end "The run pushed acceptance lock with review findings left." of "Findings" of
`running-a-workflow` goes round too, when no finding left is marked `person`. Step 10 then
records `checks` as failed, so the next round runs it as a new pass. When the step `checks`
failed after the run stored a lock, as that end and the ends of "A locked check that does not
fail" leave it, `changes` of the next round prints no "No criterion changed": it lists each
criterion whose check the stored lock changed under "Causes of the run:", with each point
of the last round as a line "Fix first:". The writer fixes each check that a line is about
and keeps the others, the check reviewer judges both, and the run locks the checks again.
When a member accepted the escalation of that step, `changes` lists none of them: the member
took the checks as they are, and only a step that fails after the accept is a cause again.

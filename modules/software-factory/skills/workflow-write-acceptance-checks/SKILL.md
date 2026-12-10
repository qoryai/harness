---
name: workflow-write-acceptance-checks
description: "Orchestrate the acceptance checks of one ticket in a Build run, when a criterion is planned as Tests: start the acceptance check writer and the check reviewer, decide on each finding, commit the checks, lock them with acceptance-lock, and run each locked check on the start commit, where it must fail, unless the checkout can have Build's commits. A locked check that does not fail in two runs ends with a question to a member. Use in a headless run of the workflow write-acceptance-checks."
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
     build plan, so the run wrote no acceptance checks." and its `fix` is "Plan the build,
     so that a run pushes the build plan."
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
     checks." and its `fix` is "Plan the build again, with a check path for <criterion>.",
     where `<criterion>` is as "A locked check that does not fail" lists it. While the text
     or the `fix` has more than 500 characters, cut the quote of the criterion in both to
     its first 8 words and "...".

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
   support files in the working folder, runs each check on the start commit, and drafts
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
   paths of their rows, and the lines "Changed:", "Added:", "Removed:" and "Checks to drop:"
   of `changes`, quoted. The writer drafts `acceptance-lock.json` as a copy of the newest
   lock, with `criteria.version` set to the criteria version that `changes` read as the
   target: each check of an unchanged criterion stays whole, with its hashes, the check of
   each criterion on "Checks to drop:" leaves the draft, and each criterion on "Checks to
   write:" gets a new check at a new path or at a path that the tool guard lifts. A changed
   criterion whose locked check still tests its new words keeps that check, and the check
   reviewer judges it against them: when it does not, the writer writes a new check. Only
   new words that no check can test as they stand end in a question, as "A blocked
   criterion" of `running-a-software-workflow` lists. Write to
   `acceptance-check-writer-files.txt` only the check paths, then the Files, of the rows
   that list a criterion of "Checks to write:".
5. Run `<skill folder>/checks.cjs scope checks --inputs <inputs>`. When it exits with 1,
   start the writer with every line that it printed, quoted, at most twice, and run `scope`
   again. When it still exits with 1, end as "Failures" lists.
6. Run these two commands in the working folder, each in a separate Bash call: `git status
   --porcelain --untracked-files=all`, and `git diff --name-only --no-renames <start
   commit>`. `<start commit>` is the `commit` of the entry of `qory.start_commits` in the
   input file whose `path` is the working folder. Leave out of both outputs each line of a
   path under `.qory/`: the harness writes there. Run them again before each later review.
   The reviewer reads files only, so it judges the changes by these lists. The first command
   lists each new file, not only its folder. Then run `<skill folder>/checks.cjs step end
   checks done` for the path of the report file, as "The build ledger" lists, also when no
   file changed. The SHA-256 in the path covers the draft, but for `commit`, each `sha256`,
   each `command` and each `format`, which `lock` writes, and the files that it lists, so
   any other edit of them needs a new review. When it prints a line on the draft or on a
   listed file, such as "Write acceptance-lock.json as valid JSON." or `Write
   "tests/orders.check.cjs", then end the step again.`, or the line "Undo each change that no
   report of the writer lists under "Files:", or list it there.", do with it as step 8 lists
   for a line of `lock`.
   Run `notes` for the reviewer with `--files
   <folder>/.notes/acceptance-check-writer-files.txt --ranked`, as "Notes in a start" of
   `running-a-workflow` lists, so that it gets the role notes of the checks first.
   Before each start of the check reviewer, run `<skill folder>/checks.cjs starts <run>
   write-acceptance-checks-<n>-check-reviewer 3`, as "Count the starts" of
   `running-a-workflow` lists. `<n>` is the pass that `step begin` printed in step 3, such as
   2 for "Run checks as pass 2", so each pass of the step has 3 starts: the next round runs a
   step that did not end done as a new pass.
   Start ${qory:agents/check-reviewer} with the input file's path, the artifact folder, the
   line "Working folder: read", the run's number, the notes, the path of the report file,
   the writer's newest report, unchanged, and the two outputs under "Changed paths:", with no
   other change. Give it no "Checks:": the draft has no `sha256` until `lock` fills it, so
   you run no `check` on it. After each review, run the same call again for the report that
   the reviewer wrote, as "The build ledger" lists, and do no step 7 or 8 while it prints a
   line that starts with "Start check-reviewer" or "Fix the blocking findings".
   Decide on each report as "Findings" lists. After a start of the writer for a finding, do
   step 5 again before the next review. A finding left that fails a push ends the run with
   no lock, as "Findings" lists.
7. Run `<skill folder>/checks.cjs freeze checks --inputs <inputs>`. It commits the checks
   and prints a line that starts with "Froze checks as commit <commit>:". Set `commit` in
   `<folder>/acceptance-lock.json` to that `<commit>`, and change nothing else in the file:
   it is the one draft of an agent that you change. When `freeze` prints a line that starts
   with "Froze no new commit for checks", keep `commit` as it is: no check changed since the
   last `freeze`. When `freeze` exits with 1, end as "Failures" lists.
8. Run `<skill folder>/checks.cjs lock <folder>/acceptance-lock.json --inputs <inputs>` from
   the working folder, as "Locked files" of `running-a-workflow` lists. It writes the
   command and the format of each check from the targeted row of its path. Its last line has
   the number of the version that the push stored. When it exits with 1, do as "Locked
   files" lists: give the writer every line that does not start with "Ask a member", "Ask a
   question", "Push again" or "Keep acceptance-lock version", at most twice, then do steps 5
   to 8 again. With no start of the reviewer left, start no writer, and end as "Failures"
   lists. A line that starts with "Ask a question about the newer criteria" ends the run as
   "Criteria newer than the approved ones" of `running-a-software-workflow` lists, one that
   starts with "Ask a question about the lock" as "A change of the lock" lists, and any
   other line that starts with "Ask a question about" as "A locked check that must change"
   lists. A line that starts with "Push again" is a fault that no writer fixes: start no
   writer, and end as "Points" lists, with one `run_again` point, "Qory lacks the newest
   acceptance lock, so the run could not lock the checks.", whose `fix` is "Tell the person
   who runs Qory." A line that starts with "Keep acceptance-lock version <N>" means that
   lock version `<N>` already locks the checks: start no writer and push nothing more. Write
   `<folder>/acceptance-lock.json` as a copy of
   `<folder>/acceptance-lock/main/v<N>/acceptance-lock.json`, with Read and Write, so that
   the end check finds the stored lock, and do steps 9 and 10 with lock version `<N>`, with
   no `--pushed` in step 9: the run stored no lock. A line such as "Add a check of ac-3 to
   acceptance-lock.json, then lock again." is about a criterion planned as `Tests` with no
   check in the draft. A line such as "Add a targeted row whose Test files match the check
   of ac-3 to the build plan, then lock again." is about the path of that check: the writer
   moves the check to a path that one targeted row matches.
9. Run `step end checks done`, as "The build ledger" lists, with the writer's last report,
   one `--attempt <agent>,check-writer,thinking` per start of the writer, where `<agent>` is
   the name of ${qory:agents/check-writer} without the prefix of the runtime, such as
   `acceptance-check-writer`, and `--pushed acceptance-lock/main/<N>`, with the version
   `<N>` that `lock` stored. Steps 5, 6 and 8 can start the writer more than 3 times: then
   give the last 3. The checks are committed and locked, so the step is done before the
   checks run on the start commit. A check with `not_run` is locked with no run, and its
   first run is in Verify.
10. Do "The run on the start commit", then "The end".

## The run on the start commit

Each locked check must fail on the start commit: the code of the run's start, with only the
checks added. This section runs only after a `lock` of this run stored the lock.

1. Run `<skill folder>/checks.cjs run locked --inputs <inputs>`. In change mode, run
   `<skill folder>/checks.cjs run locked <criterion>... --inputs <inputs>` with the criteria
   of "Checks to write:" instead, and when that line is absent, go to "The end": no new
   check exists, and each check of the other criteria already failed in the run that
   locked it, or has `not_run` and runs first in Verify. The command runs every locked
   check once and prints one finding for each check that is red. A check fails right only
   when its finding starts with "Fix the code until the locked check of <criterion>
   passes.": the check ran, and a test of it failed. Every other result is wrong: a check
   that is green, and a check with any other finding, such as a missing tool or zero tests.
   When it exits with 3 and its first line is "Run no check on this checkout: Verify runs
   the locked checks first.", go to "The end": the checkout can have Build's commits, so no
   check runs on it. When the last line starts with "Ran no locked check", no check ran,
   such as for a locked file that differs from the lock: end as "Failures" lists, as for
   any other exit with 3. End the same way after a line "Run locked again: <N> checks did
   not run, because a locked file changed during the call."
2. With no wrong check, go to "The end". Otherwise run
   `<skill folder>/checks.cjs run locked <criterion>... --inputs <inputs>` once more, with
   the criterion of each wrong check. A check that is wrong in this second run too was
   judged wrong 2 times: do "A locked check that does not fail" for each such check. When
   each is right in the second run, go to "The end".

## A locked check that does not fail

The check is locked, so the run cannot change it: only a person's change of the acceptance
criteria, written in a request for changes, opens a new lock.

1. Start ${qory:agents/questions-writer} as "Points" of `running-a-workflow` lists, with the
   line "Working folder: read", for one `answer` point per such check, with `none` as the
   list "Decided", and this item per check under "What only a person can settle":

   ```
   Add: Which step do you want for the locked check of <criterion>?
   About: {"type": "acceptance-criteria", "name": "main", "item": "<id>"}
   Context: The locked check `<path>` of <criterion> must fail before the build changes
   code, and in two runs it did not fail with a failed test. The first run: <run 1>. The
   second run: <run 2>.
   Option 1 (recommended): Write the change of this criterion in a request for changes.
   Explanation: Only your request for changes opens a new lock. A check that does not fail
   before the change cannot show that the change meets the criterion.
   Option 2: Keep the locked check, and let the build go on with it. Explanation: The build
   changes the code with this check as it is, and the check shows nothing about this
   criterion.
   Source: two runs of run locked on the start commit.
   ```

   Use these texts as written.

   - `<id>` is the criterion of the check, such as `ac-4`, and `<criterion>` is that id in
     upper case and the first sentence of the criterion in the newest acceptance criteria,
     without its full stop, in quotes, such as `AC-4, "Each customer gets a corrected
     reply"`. Read that sentence as "Stops on the spec" of `running-a-software-workflow`
     lists.
   - `<path>` is the `path` of the check in the lock.
   - `<run 1>` and `<run 2>` are what the first and the second `run locked` printed for the
     check: "it passed" for a green check, else the lines of its finding, joined by a
     space, in quotes. Write "the locked check" in place of "the locked check of <id>", so
     that no id stands alone in the context.

   While the question has more than 500 characters or the context has more than 120 words,
   cut in this order, and stop when both fit: each run's lines to the first line, then the
   quote of the criterion, in both places, to its first 8 words and "...".

2. Push the questions, and write `points.json` with one point per such check, as "Points"
   lists. The text of each point is "The locked check of <criterion> does not fail before
   the build changes code.", its action is `answer`, and its `question` is the id that the
   questions writer lists under "Added:" for that check. Then end as "Points" lists.

## A locked check that must change

A line of `lock` "Ask a question about <id>: <cause>." is about a criterion whose locked
checks must change: with the build plan's new test command, its locked check passed or gave
no result, or the build plan needs other checks of it. The checks are locked, so only a
member's answer opens a new lock. The three lines after it start with "Path: ", "Command: "
and "Result: ".

1. When the run began the step `checks`, run `step end checks failed`, as "Failures" lists.
2. Start ${qory:agents/questions-writer} as "Points" of `running-a-workflow` lists, with the
   line "Working folder: read", with `none` as the list "Decided", and this item under "What
   only a person can settle" for each such criterion that has no open question with an
   option titled `Make it met another way` and `about.item` set to its id in the newest
   `questions`:

   ```
   Add: What do you want to do with <criterion>?
   About: {"type": "acceptance-criteria", "name": "main", "item": "<id>"}
   Context: **Why:** <why>

   **Checked:** `<path>` with `<command>`: <result>.
   Option 1: Change <criterion>, with proposal: <wording>. Explanation: The criterion reads
   as proposed, with a new check.
   Option 2: Make it met another way. Explanation: Write in the note how.
   Option 3: Withdraw <criterion>. Explanation: The criterion stays in the list, marked
   withdrawn.
   Source: the line of lock.
   ```

   Use these texts as written. The questions writer decides which option is `recommended`.
   - `<id>` and `<criterion>` are as "A locked check that does not fail" lists them.
   - `<why>` follows `<cause>`. For "its locked check passed with the plan's new command":
     "The locked check of <criterion>, passes with the build plan's new test command, so it
     no longer shows whether the change meets the criterion." For "its locked check gave no
     result with the plan's new command": "The locked check of <criterion>, gives no result
     with the build plan's new test command." For "the build plan needs other checks of
     it": "The checks of <criterion>, are locked, and the build plan now needs a different
     check for it."
   - `<path>`, `<command>` and `<result>` are the rest of the lines "Path: ", "Command: "
     and "Result: ", the path without its quotes and the result without its full stop.
   - `<wording>` is a wording of the criterion that the new test command can check, and
     whose text or check differs from the criterion in the newest acceptance criteria: a
     version with the same text and check gets no new check.

   While the question or a point has more than 500 characters, or the context has more than
   120 words, cut in this order, and stop when all fit: `<result>` to its first clause, then
   the quote of the criterion, in each place, to its first 8 words and "...".
3. Push the questions, and write `points.json` with one point per such criterion, as
   "Points" lists. The text of each point is "<criterion>, needs a new check, and its check
   is locked.", its action is `answer`, and its `question` is the id that the questions
   writer lists under "Added:" for that criterion, or the id of its open question. Then end
   as "Points" lists, with `escalate`.

`check points` exits with 1 for such a line with no `answer` point on such a question, and
the end check stops a session that ends with such a line and no `points.json`.

## A change of the lock

A line of `lock` "Ask a question about the lock: the new lock changes <what>." is about a
new lock whose checks are those of the lock, and that changes something else: the commit of
the checks, a file that the checks use, or the setup that the checks run in. The checks are
locked, so only a member's answer opens a new lock. A line "Path: " can come next, and a
line "Result: " comes last.

1. When the run began the step `checks`, run `step end checks failed`, as "Failures" lists.
2. Unless the newest `questions` has an open question with an option titled `Lock again
   with the change`, start ${qory:agents/questions-writer} as "Points" of
   `running-a-workflow` lists, with the line "Working folder: read", with `none` as the list
   "Decided", and this item under "What only a person can settle":

   ```
   Add: Lock the acceptance checks again with this change?
   About: {"type": "acceptance-lock", "name": "main"}
   Context: **Why:** The acceptance checks are locked, and the new lock changes <change>.

   **Checked:** <result>.
   Option 1: Lock again with the change. Explanation: The checks run with the change.
   Option 2: Undo the change. Explanation: Build undoes the change.
   Source: the line of lock.
   ```

   Use these texts as written. The questions writer decides which option is `recommended`.
   `<change>` is `<what>`, and for "a file that the checks use" it is "the file `<path>`
   that the checks use", with the path of the line "Path: ", without its quotes. `<result>`
   is the rest of the line "Result: ", with a capital first letter.
3. Push the questions, and write `points.json` with one point, as "Points" lists. Its text is
   "The new lock changes <change>.", with no backticks around the path, its action is
   `answer`, and its `question` is the id that the questions writer lists under "Added:", or
   the id of the open question. Then end as "Points" lists, with `escalate`.

`check points` exits with 1 for such a line with no `answer` point on such a question, and
the end check stops a session that ends with such a line and no `points.json`. The next run
of triage-review in Build pushes the criteria again, linked to an answer "Lock again with the
change", so a new lock opens. An answer "Undo the change" is a fix: the developer restores
what the new lock changed, so the locked checks hold as they were.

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
results and its criteria version. Run no check yourself. When it exits with 1, start no
writer and push nothing more: a line that starts with "Ask a member" ends the run as
"Locked files" of `running-a-workflow` lists, a line that starts with "Ask a question" or
"Push again" as step 8 lists for it, a line that starts with "Keep acceptance-lock version"
as "No criterion changed" lists, and any other line ends it as "Failures" lists. When the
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
criterion` ends the run as "A blocked criterion" of `running-a-software-workflow` lists, one that
starts with `needs a change to the answer of` as "A blocked answer" lists there, another one
that starts with `needs` ends it as "Stops on the spec" lists there, and any other "Blocked:" line
ends it as "Failures" lists. After `step begin` and before `step end checks done`, run `step end
checks failed` before you end the run on a failure or a finding. When `step begin` prints "Start no
new step", end as "The build ledger" lists.

The run goes round, as "Points" of `running-a-workflow` lists. Besides the ends that it names
there, these are ends where the starts of an agent ran out: step 5 when `scope` still exits with 1
after the writer's two starts, step 8 when `lock` exits with 1 and no start of the reviewer is
left, and the end of "The build ledger" of `running-a-software-workflow` when no start of the
check reviewer is left. Before such an end, after `step end checks failed`, run `git stash push
--include-untracked -- ':/' ':!/.qory'`, as `step begin` prints it after a failed step, so that
the checkout keeps no file of the failed step: qory would commit such a file after the session.
Such an end records its verdict with `<qory> run verdict changes-requested --points
<folder>/points.json`, and any other end through "Points" with `<qory> run verdict escalate
--points <folder>/points.json`. The end "The run pushed acceptance lock with review findings
left." of "Findings" of `running-a-workflow` does not go round: after the lock, only a member
opens a new lock.

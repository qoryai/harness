---
name: workflow-implement-fast-track
description: "Build the change of one ticket on the fast track, in a run of the workflow implement-fast-track."
---

# Implement (fast track)

This workflow requires subagents.

Before step 1, load ${qory:skills/run-artifacts}, ${qory:skills/running-a-workflow}, then
${qory:skills/running-a-software-workflow}. There, `<workflow>` is `implement-fast-track`,
and `<output>` is `build-report`, in plain words "build report". Without one, start nothing
and end the session with "The run could not load the rules it needs, so it changed no
code.", after you write it as `{"reason": "<the line>", "module": "<qory.workflow.module of
the input file>"}` to `fault.json` in the folder `qory.outbox` of the input file when that
is an absolute path.

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill. `<inputs>` is the input file, and `<in>` its folder. `<start>` is the folder in
`qory.start_artifacts`. Give each Bash call of `run` the longest timeout that the tool takes,
and run no other command in the same call.

The developer is ${qory:agents/developer}. In a report path, a `notes` call and `--attempt`,
`<agent>` is the name of the agent that you start, without the prefix of the runtime.

Give the line "Working folder: read" at each start of the developer.

The **kinds with tests** are `a version update`, `a small bug fix`, `an undo of a merged
change`, `a tests-only change` and `a removal of unused code`.

## The order of the run

1. Pull, then run `<qory> work-item show`. Run the `find` of "Further repositories" of
   `running-a-software-workflow`, then `<skill folder>/checks.cjs resume` once.
2. In `<start>/index.json`, take the entry of `artifacts` whose `type` is `proposal`, and
   `<N>`, the `number` of the version whose `id` is its `approved_version`. Read
   `<start>/proposal/main/v<N>/proposal.md`. Take the first line of `## Track`, "Fast track:
   <kind>. <exact change>", the line "Reason:" after it, and each path that the first line
   has in a code span. A path `<name>: <path>` is in the folder
   `.qory/change-requests/<name>`: each `<name>` of an entry of `qory.change_requests` with
   `why` `source` is a folder of the change. Type none of the commands of `## Commands`.
   When `## Track` has no line "Fast track: <kind>. <exact change>", start no agent and
   begin no step. Run `<skill folder>/checks.cjs report-build --fast --escalate --inputs
   <inputs>`, which writes `<folder>/points.json` with one point. With exit 2, 3 or 4, end as
   "Failures" lists for the checks script. Otherwise end as "Points" of `running-a-workflow`
   lists, from its `check points` on, with that `points.json`, and no other point.
3. Run `findings open <in>/open-findings.json`, as "Open findings of a review" of
   `running-a-workflow` lists. Each line `Fix first: <id>` or `Left unfixed: <id>` is one
   finding.
4. Run `<skill folder>/checks.cjs feedback points`. Each line `Fix first: p<N>: <change>` is
   one open point of feedback, and the line after it, `Words of p<N>: <words>`, has the
   words of the person. With 2 or 3, end as "Failures" lists for the checks script. With a
   point, the file of the points is `<folder>/feedback/main/v<F>/feedback.json`, where `<F>`
   is the largest `number` of the versions of `feedback` in `<folder>/index.json` with no
   `cancelled` set to `true`.
5. With a line "Went back: <path>" of `fixes`, go on with step 6, and in "The step", give
   `step begin` one more file, `<path>`, and the developer the "Fix first:" lines above that
   line, then "The branch lost this part, with its tests: make it again, also when a point of
   feedback asked for it." When one of those lines is "Fix first: The acceptance checks must
   be written again.", give the developer none of them, and not "The branch lost this part".
   With no line "Went back:", run
   `<skill folder>/checks.cjs film pages --way start --inputs <inputs>`. With 2 or 3, end
   as "Failures" lists for the checks script. Its one line is the way of this session:
   - "Way: build": go on with step 6.
   - "Way: pictures": do "The pictures alone", then steps 2 to 4 of "The submission", then
     "The end", and none of steps 6 to 8.
   - "Way: report": start no agent and begin no step. Do steps 2 to 4 of "The submission",
     then "The end", and none of steps 6 to 8.
6. Do "The step".
7. Do "A point of feedback" for each open point of step 4, in order.
8. Run `<skill folder>/checks.cjs film pages --way end --inputs <inputs>`. When it prints
   "Way: pictures", do "The pictures alone". After that, and after any other line or exit,
   do "The submission", then "The end". When this session ended or replayed no step as done,
   do only "The end".

`<step>` is `small-change` in "The step", and `fix:p<N>` in "A point of feedback".

## The step

1. Run `step begin small-change implement-fast-track --inputs <inputs> --notes <file>...`,
   with the proposal and `<in>/open-findings.json` when it exists. With "Replay
   small-change", skip the rest of this section. Otherwise, with an open finding, do the
   first case of "Escalation" before step 2.
2. Write each path of the `## Track` line to `<folder>/.notes/<agent>-files.txt`, and run
   `notes <agent> --files <that file>`.
3. Start the developer with the input file's path, the artifact folder, the line "Working
   folder: read", the path of the proposal, the run's number, the notes file, the line
   "Further repositories: yes" or "no", the step's id, and the first line of `## Track` with
   its "Reason:" line, quoted. For each open finding, also pass its `Fix first:` or
   `Left unfixed:` line with its `Problem:` and `Proof:` lines, its `replies` and
   `disputed`, and the path of `open-findings.json`. With locked checks, also pass the line
   `Locked checks: <path>, <path>. Change no locked check.`, with the `path` of each entry of
   `checks` in `<folder>/acceptance-lock/main/v<L>/acceptance-lock.json`, where `<L>` is the
   newest version with no `cancelled` set to `true`. A lock whose `checks` is empty has no
   locked checks.
4. Check its report, `<folder>/.reports/<agent>-<n>.md`, as "Check each report" lists. For
   a `blocked` report in a kind with tests, first do "Take the change back". A `Blocked:`
   line that starts with `Blocked: the note asks for more than the Fast track:` ends the
   step as "A step that fails" lists. One that starts with `Blocked: needs a change to the
   answer of` ends the run as "A blocked answer" of `running-a-software-workflow` lists,
   with `step end <step> failed --report <file>` as its step 1. One that starts with
   `Blocked: cannot be built:` ends the step as "A part that cannot be built" there lists.
   One that starts with `Blocked: the check of` in a kind with tests ends the run as "A
   wrong check" lists. Any other `blocked` report in a kind with tests ends the step as "A
   step that fails" lists, in `a version update` also one that "A failed install" of
   `running-a-software-workflow` lists. Any other `blocked` report: run `step end <step>
   failed --report <file>`, then end as "Failures" lists. When the report lists a change
   under "Changed:", do "A change an agent made" of `running-a-software-workflow` before
   `step end <step> done`.
5. For a kind with tests, do "The checks before the commit". Do "Pictures".
6. Commit the change as "The end" lists, with the exact change as the message, in the
   working folder and in each folder of the change. Make no commit in a checkout with no
   change.
7. Run these calls, each in a separate Bash call, in this order:
   `<skill folder>/checks.cjs prove --inputs <inputs>`, `run lint --inputs <inputs>`,
   `run build --inputs <inputs>`, with locked checks `run locked --inputs <inputs>`, and
   `freeze <step> --inputs <inputs>`, then
   `run lint --inputs <inputs> --folder <name>`, `run build --inputs <inputs> --folder
   <name>` and `freeze <step> --inputs <inputs> --folder <name>` for each folder of the
   change. For a kind with tests, run no lint and no build here: step 5 ran them.
   - When the first line of `prove` starts with "Commit the change of the fast track", do
     "A session with no commit", and run no later call.
   - In a step `fix:p<N>`, or with an open finding, when the first line of `prove` is "The
     branch already has the change.", do "A session with no commit", and run no later call.
   - Any other `prove` that exits with 1: do "Escalation", and run no later call.
   - When a green `prove` prints lines "Compare: undo <commit>... --compare", run the call of
     each line of the checks script next, as it is printed, with the longest tool timeout.
     Do "A step that fails", and run no later call, when one exits with 1 and its first line
     starts with "Not found in", or is "Differs from the reverse:" and a file that it lists is
     no document and no locked check. With 0 or any other 1, go on.
   - A red `run` of lint or build whose output in `.reports/runs/` says that a variable is
     not set, such as `Missing required env var: SITE_URL`: do "A variable that is not set",
     and run no later call. When the report of the developer quotes such lines of lint or
     build, do that section in place of that `run`.
   - Any other call that exits with 1, a `run` whose last line says red, a `run locked`
     whose record has the `state` `red`, or a red `freeze`, whose last line starts with
     "Froze nothing" or "Checked": do "A step that fails", and run no later call. The line
     "The output and the record are in .reports/runs/, as <id>." of `run locked` names its
     record, `<folder>/.reports/runs/<id>.json`.
   - With 2 or 3, end as "Failures" of `running-a-workflow` lists for the checks script.
8. Run `step end <step> done --report <file>`, with the report of the developer,
   `--attempt <agent>,developer,thinking` and, for each push of "Pictures" in this step,
   `--pushed screenshot/<name>/<N>`, with the name and the version that the push printed.
   Verify shows those pictures as the proof of each criterion.

## The checks before the commit

Run `run lint --inputs <inputs>`, `run types --inputs <inputs>`,
`run build --inputs <inputs>` and `run targeted --inputs <inputs>`, with no path, each in a
separate Bash call. Run them for the working folder and, with `--folder <name>`, for each
folder of the change, but only where `## Track` lists a file or the step changed one. When one
exits with 1 or 3, or with 2 also on the second try that "Failures" of `running-a-workflow`
lists, or its last line says red or starts with "Ran no test command", run no later call, and
do "Take the change back". Then:

- With 2, or with 3 and no failed install, end as "Failures" of `running-a-workflow` lists for
  the checks script.
- A red `run` whose output in `.reports/runs/` says that a variable is not set, such as
  `Missing required env var: SITE_URL`: do "A variable that is not set".
- Otherwise, do "A step that fails", in `a version update` for a failed install in place of "A
  failed install" of `running-a-software-workflow`.

## Take the change back

Run these two commands for the working folder and each folder of the change, so that qory
pushes nothing of the change:

```
git -C '<checkout>' reset -q
git -C '<checkout>' stash push --include-untracked -- ':/' ':!/[.]qory' ':!/[.]qory/*'
```

## A wrong check

Run `step end <step> failed --report <file>`, with the report of the developer and
`--attempt <agent>,developer,thinking`. Start no agent again, do no later step, and skip "The
submission". Write no `points.json`, run no verdict command, and end with "The build stopped,
because the acceptance checks must be written again."

## A point of feedback

1. Run `step begin fix:p<N> implement-fast-track --inputs <inputs> <F file>`, where
   `<F file>` is the `feedback.json` of step 4 of "The order of the run". With "Replay
   fix:p<N>", take the next point.
2. Do steps 2 to 8 of "The step", with `fix:p<N>` as `<step>`. In step 3, pass the developer
   the `Fix first:` line of the point and its line `Words of`, unchanged, and the path of
   the `feedback.json`, in place of the open findings. For a point that withdraws a criterion
   or removes its test, also pass the line of "The files of this work item" of
   `running-a-software-workflow`.

## The pictures alone

Start no agent but in step 6 of "Pictures", change no file of a checkout, and do this
section once.

1. Run `step begin small-change implement-fast-track --inputs <inputs> --notes <file>...`,
   with the files of step 1 of "The step" and `<folder>/.reports/ledger.json`, which makes it
   a new pass.
2. Do "Pictures".
3. Run `step end small-change done`, with `--pushed` as step 8 of "The step" lists.

## Pictures

No exit of a call of this section ends the run or fails the step.

1. In the first step of this session, remove `<folder>/.film/pages/`.
2. Run `<skill folder>/checks.cjs film pages --due --inputs <inputs>` and, when a developer
   ran in this step, `--report <file>` for its report. Its last line starts with "Pages:".
   With "Pages: none: <reason>", write "Pictures: <reason>" in your output, and end this
   section. With an exit other than 0, write "The run took no picture of the changed
   pages: " and its first line in your output, and end this section.
3. Run `<skill folder>/checks.cjs film pages <path>... --inputs <inputs>` with each path or
   name of that last line, in its quotes, such as `film pages '/orders' 'The cart with two
   products' --inputs <inputs>`, with `--folder <name>` for a folder of the change whose
   section of the proposal has the `serve` row, and with a tool timeout of at least 600 s.
   With 0, write each line on a page that answered with an error, and each that starts with
   "No picture of", in your output. With another exit, write "The run took no picture of the
   changed pages: " and its first line in your output, and end this section.
4. Run each line `Push: <arguments>` that step 3 printed as `<qory> <arguments>`. With a
   failure other than 4, run it again, at most twice more. With 4, or after a third failure,
   remove the files of that line, and write "The run took pictures of <the path> and could
   not push them: " and the first line of the push in your output.
5. When the last line of step 3 is `Still due: '<path>'...`, do steps 3 to 5 with those paths.
6. When lines "No picture of <name>: <why>" of step 3 have a name, not a path, do this once:
   start the developer with all these lines, for no attempt, and do steps 3 to 5 with their
   names. Its report is never the `--report` of the step. Of the lines "No picture of" for a
   name, write only the last in your output.
7. When each push of step 4 exited with 0, run each line `Withdraw: <arguments>` of the last
   call of step 3 as `<qory> <arguments>`. With a failure other than 4, run it again, at most
   twice more. When no call exits with 0 or 4, write "The run could not withdraw older
   pictures: " and its first line in your output.

## A session with no commit

- In a step `fix:p<N>`, run `step end <step> done --report <file>`, with the report of the
  developer, `--attempt <agent>,developer,thinking`, and `--pushed` as step 8 of "The step"
  lists, and take the next point.
- With an open finding, run the same `step end`, skip "The submission", and do "The end",
  with the line "The build report did not change, so the run pushed no new version."
- With no open finding, do "A step that fails".

## A step that fails

A red `freeze` with none of the two lines that this section lists for `freeze` goes to
"Escalation" instead.

Run `step end <step> failed --report <file>`, with the report of the developer and
`--attempt <agent>,developer,thinking`. Start no agent again, skip "The submission", and run
no call of the step again.

The line that ends the run is the one of "Any other case" of "Failures" of
`running-a-workflow`, where the work is "The change" and the cause is one of these clauses.

Stop the run with the line for:

- a red `run lint`: "its lint check failed";
- a red `run build`: "its build check failed";
- a red `freeze` whose first line is "Commit the change, then freeze again.": "a check
  changed the code after the run committed it";
- a red `freeze` whose line "Scanned ... for keys:" ends with 1 finding or more: "a commit
  of the change did not pass the scan for keys";
- a session with no commit and no open finding: "the run changed nothing".

End as "Points" of `running-a-workflow` lists, with the line, for:

- a red `prove` or `freeze` for which step 2 of "Escalation" prints the first line "No
  case.", and a red `report-build --fast` of "The submission": "the change did not pass the
  check of the Fast track";
- a red call of a "Compare:" line: "the change is more than the undo";
- a red `run locked`: "its acceptance checks failed";
- a last line that starts with "Ran no test command": "the project has no test command";
- any other red check of "The checks before the commit": "the project's checks failed with the
  change", in `a version update` "the project's lint check failed with the new versions", or
  "type check", "build" or "tests" in place of "lint check";
- a report of the developer whose `Blocked:` line starts with `Blocked: the change needs the
  Standard track:`: the words after it, without their full stop, in `a version update` "the
  update changes what the product does, or needs a redesign";
- a report of the developer whose `Blocked:` line starts with `Blocked: the update gets
  another version:`: "the update gets another version than the proposal states";
- a failed install in `a version update`: "the new versions could not be installed";
- any other `blocked` report in `a version update`: "the run could not make the update", and
  in any other kind with tests: "the run could not make the change";
- a report of the developer whose `Blocked:` line starts with `Blocked: the note asks for
  more than the Fast track:`: "your note asks for more than the Fast track allows".

Print the lines of the red call, or the `Blocked:` line, before the last line.

## A variable that is not set

Set no value of the variable: take none from `.env.example`, and guess none.

1. Run `<skill folder>/checks.cjs run <kind> --inputs <inputs> --start` once, with the kind
   and the `--folder <name>` of that `run`. It runs the check on the start commit.
2. When its last line says red and its output says that the same variables are not set:
   1. Run `step end <step> failed --report <file>`, with the report of the developer and
      `--attempt <agent>,developer,thinking`.
   2. In the working folder, run `<skill folder>/checks.cjs revert-attempt --base <base>`,
      with the `base` of the last row of `steps` in `<folder>/.reports/build-ledger.json`.
      In the checkout of each folder of its `folder_bases`, run it with the `base` of that
      folder. qory pushes the commits and their reverts, and the next run does the step
      again as its next pass. With 1, 2 or 3, end as "Failures" lists for the checks script.
   3. Run `<skill folder>/checks.cjs report-build --fast --variables <names> --inputs
      <inputs>`, with the names of those variables split by commas, such as
      `SITE_URL,API_KEY`. With 2, 3 or 4, end as "Failures" lists for the checks script.
   4. End as "Points" of `running-a-workflow` lists, from its `check points` on, with the
      `points.json` of step 2.3, and no other point.
3. Otherwise, do "A step that fails" for that `run`, with its lines or the lines that the
   developer quotes.

## Escalation

Do this section in place of the rest of the run in the first of these cases:

- an open finding: after step 1 of "The step", run step 2 of this section before any agent
  starts, but not after "Replay small-change".
  - With exit 0 and a first line other than "No case.", start no agent and change no file.
    Run `step end small-change failed --escalated finding`, then do steps 2 to 4 of this
    section.
  - With the first line "No case.", go on with step 2 of "The step".
- a red `prove` that step 7 of "The step" sends to "Escalation";
- a red `freeze` with none of the two lines that "A step that fails" lists for it.

1. Run `step end <step> failed --report <file>`, with the report of the developer and
   `--attempt <agent>,developer,thinking`. Start no agent after it.
2. Run `<skill folder>/checks.cjs report-build --fast --escalate --inputs <inputs>`. It
   writes `build-report.md` and `<folder>/points.json` with the one point.
   - With the first line "No case." after a red `prove` or `freeze`, end as "A step that
     fails" lists, without its `step end`, with the cause "the change did not pass the
     check of the Fast track".
   - With exit 2, 3 or 4, end as "Failures" lists for the checks script.
3. Run `<skill folder>/checks.cjs check build-report --inputs <inputs>
   <folder>/build-report.md`. With no finding, push the report as "Push only what changed"
   and "Check before each push" of `running-a-workflow` list, with this call as the
   `check`: `<qory> artifact push build-report <folder>/build-report.md`. When the push
   fails, run steps 2 and 3 again, at most twice more. With findings, any other exit of the
   check, or when the third push fails, push no report and go on.
4. End as "Points" of `running-a-workflow` lists, from its `check points` on, with the
   `points.json` of step 2, and no other point.

## The submission

Do this section after the last step of the session that ended done or replayed.

1. Run `<skill folder>/checks.cjs left-out`. Start ${qory:agents/submission-writer} in the
   foreground, with the input file's path, `<folder>`, the path of the proposal, the lines
   that `left-out` printed, unchanged, or none when it failed, and each point of feedback of
   step 4 of "The order of the run", as its two lines, unchanged. Check its report,
   `<folder>/.reports/submission-writer-1.md`, as "Check each report" lists. A start that
   fails and a report whose last word is `blocked` end the run as "Failures" of
   `running-a-workflow` lists.
2. Run `<skill folder>/checks.cjs report-build --fast --inputs <inputs>`.
   - With exit 1 and a last line that starts with "Wrote no file: the proof", start no
     agent. When the first line starts with "Commit the change of the fast track", write no
     report, and do "The end", with the line "The build report did not change, so the run
     pushed no new version." Otherwise end as "A step that fails" lists, without its `step
     end`, with the cause "the change did not pass the check of the Fast track".
   - With 0 and a last line that starts with "Wrote no file", start
     ${qory:agents/submission-writer} again with each line that `report-build` printed
     quoted, at most twice, check its report, and run `report-build --fast` again after each
     start. When its last line still starts with "Wrote no file", stop the run as "Failures"
     of `running-a-workflow` lists, with "The change is not ready, because the text of the
     change still breaks the rules for it." Print the first line of `report-build` in your
     output.
   - With 0 and any other last line, go on with step 3.
   - With exit 2, 3 or 4, end as "Failures" lists for the checks script.
3. Run `<skill folder>/checks.cjs check build-report --inputs <inputs>
   <folder>/build-report.md`.
   - With findings, start no agent. Run
     `<skill folder>/checks.cjs report-build --drop --inputs <inputs>`, then stop the run as
     "Failures" of `running-a-workflow` lists, with "The change is not ready, because the
     build report differs from the records of the run." Print the first line of the check in
     your output. When `--drop` exits with 3, end as "Failures" lists for the checks script
     instead.
   - With exit 2, 3 or 4, end as "Failures" lists for the checks script.
4. Push `build-report` as "Push only what changed" and "Check before each push" of
   `running-a-workflow` list, with step 3 as the `check`:
   `<qory> artifact push build-report <folder>/build-report.md`. When the push fails, run
   steps 2 and 3 again, then push again, at most twice more. When the third push also
   fails, run `<skill folder>/checks.cjs report-build --drop --inputs <inputs>`, then stop
   the run as "Failures" of `running-a-workflow` lists, with "The run could not push its
   build report." When `--drop` exits with 3, end as "Failures" lists for the checks script
   instead.

## The end

First do "Replies to comments" of `running-a-software-workflow`, with the lines `Reply:` of
the reports of the steps `fix:p<N>` as the reasons. Do "The end" of `running-a-workflow`,
and run no verdict command. Write no `points.json` for an end of this section.

Commit every change before you end, but remove an untracked Result file of a check. In each
checkout with a change, run these two commands, with what changed as the message:

```
git add -A -- ':/' ':!/[.]qory' ':!/[.]qory/*'
git -c user.name=qory -c user.email=qory@localhost -c core.hooksPath=/dev/null \
  -c commit.gpgSign=false commit -m "<what changed>" -- ':/' ':!/[.]qory' ':!/[.]qory/*'
```

## Failures

A failure of an agent and an exit of the checks script with 3 or 4, or with 2 also on the
second try that "Failures" of `running-a-workflow` lists, but in "Pictures" and in step 8 of
"The order of the run", end the run as that section lists, with "The change" as the work, and
"the build report" as the step of `report-build`.
After `step begin` and before `step end`, run `step end <step> failed` first.

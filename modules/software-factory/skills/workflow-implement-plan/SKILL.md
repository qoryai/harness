---
name: workflow-implement-plan
description: "Build the code change of one ticket, step by step, in a run of the workflow implement-plan."
---

# Implement plan

This workflow requires subagents.

Before step 1, load ${qory:skills/run-artifacts}, ${qory:skills/running-a-workflow}, then
${qory:skills/running-a-software-workflow}. There, `<workflow>` is `implement-plan`, and
`<output>` is the code change; in the lines of "Failures", `<output>` stands for "change".
Without one, start nothing and end the session with "The run could not load the rules it
needs, so it changed no code.", after you write it as `{"reason": "<the line>", "module":
"<qory.workflow.module of the input file>"}` to `fault.json` in the folder `qory.outbox` of
the input file when that is an absolute path.

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill. `<inputs>` is the input file, and `<in>` its folder. `<start>` is the folder in
`qory.start_artifacts`, or `<folder>` when that is `""`. Give each Bash call of `run` the
longest timeout that the tool takes, and run no other command in the same call.

The developer is ${qory:agents/developer}, the debugger ${qory:agents/debugger}, and
`<agent>` is the one you start, in `--attempt` and elsewhere without the prefix of the
runtime.

Give the line "Working folder: read" at each start of the developer, the debugger, the
planner, the plan reviewer and the questions writer. For "A work item with no acceptance
criteria" of `running-a-software-workflow`, give its lines to the developer, the debugger,
the planner and the plan reviewer.

## The order of the run

1. Pull, then run `<qory> work-item show`, and take each entry of `inputs` whose `from` is
   `return`. With two of one type whose versions have one `stage_id`, stop the run as
   "Failures" lists, with "The run got two inputs of one type, so it built nothing." Run the
   `find` of "Further repositories", then `<skill folder>/checks.cjs resume` once.
2. Take `<N>`, the `newest_version` of `build-plan` in `<start>/index.json`, and read
   `<start>/build-plan/main/v<N>/build-plan.md`. Take the Id, Change, Criteria, Files and
   Check cells of each row of `## Deliverables`. With no version, start no agent, and end
   as "Points" lists, with one `run_again` point. Its text is "The work item has no build
   plan, so the run changed no code." and its `fix` is "Run Plan implementation, so that a
   run pushes the build plan."
3. Do "The facts of the steps", then "Removed demo scenarios".
4. Do "A step" for each deliverable that is not built, in the order of the plan, as the step
   `deliverable:<id>`, such as `deliverable:d-2`, and after each one that ends done, run
   `<skill folder>/checks.cjs hooks after-deliverable`. For each line "Repair <id>: the demo of
   <scenario> shows a defect." of `resume` about one, do "A defect that a demo shows" instead,
   from step 3 on, with the lines under it as the defect, unless `demo check --inputs <inputs>`
   has a fault line about the scenario: its script comes first. Then do "Demo scripts"; then
   each feedback point, then each `Fix first` finding, the findings of Verify, and each `open`
   `Left unfixed` finding that you choose to fix, in the order printed, as the step
   `fix:<id>`, such as `fix:p2` or `fix:f3`, but no finding that step 4 of "Demo scripts"
   leaves out. A step that ends otherwise than done ends the steps, unless it fixes a
   `non-blocking` finding and needs a change to the build plan, or its part cannot be built.
5. Do "The end".

## The facts of the steps

- **Built:** a deliverable `d-<N>` is built only when the line `Built: <ids>` that `resume`
  printed lists it. With no such line, none is built.
- **Locked checks:** each entry of `checks` in
  `<folder>/acceptance-lock/main/v<L>/acceptance-lock.json`, with its `criterion` and its
  `path`, where `<L>` is the newest version with no `cancelled` set to `true`.
- **Check paths:** a Check cell is a check path when it is a relative path with no space and
  no `.` or `..` part, whose file name has an extension.
- **Open findings:** run `findings open <in>/open-findings.json`. Each line `Fix first:
  <id>` or `Left unfixed: <id>` is one finding, and the indented lines `Problem:` and
  `Proof:` after it are its problem and the proof of it. After a line `<n> more findings in
  <file>`, read the rest from the file.
- **Feedback points:** run `<skill folder>/checks.cjs feedback points`. Each line `Fix
  first: p<N>: <change>` is one feedback point, with the id `p<N>` and the change to make.
  Take no other line. With 2 or 3, end as "Failures" lists for the checks script. The file
  of each point is `<folder>/feedback/main/v<F>/feedback.json`, where `<F>` is the newest
  version with no `cancelled` set to `true`.
- **Findings of Verify:** for each entry of `inputs` that step 1 took whose version does not
  have the `stage_id` of `stage.id`, read `<folder>/<type>/<name>/v<number>/<type>.json`.
  Skip a verdict with a `go_back` point: the planner took it. Each point of `points` in the
  verdict is one finding: its `text`, and its `fix` when it has one. Its id is `f<N>`, with
  `<N>` 1000 times `<number>` plus its place in `points`, such as `f12003` for the third
  point of version 12. Each counts as `blocking`.

## Removed demo scenarios

1. Read `<folder>/demo-scenarios/main/v<S>/demo-scenarios.md`, with `<S>` the `number` of the
   version that `approved_version` of `demo-scenarios` names; with none, skip this section.
   A scenario is removed when its heading `### <id>: <title>` has the line `Removed, because
   <the reason>.` after it, or when the file has no heading with its id.
2. For each `demo-script` named as a removed scenario whose newest version is not withdrawn
   and whose `writer` has not the `kind` `person`, run
   `<qory> artifact push demo-script --name <scenario> --withdraw`. With a failure
   other than 4, stop the run as "Failures" lists, with "The run could not withdraw the demo
   script of a removed demo scenario."
3. For each entry that a member uploaded and each push that exited with 4, write the line
   "<scenario>: removed by Shape, still on the gate", such as "scenario-2: removed by Shape,
   still on the gate", in your output before the last line.

## Demo scripts

1. Run `<skill folder>/checks.cjs demo check --inputs <inputs>`.
   - With 0 and a last line that starts with "No demo script to write", go on with step 4.
   - With 1 and the first line "Add a module that films demos, such as browser-screens, to
     the harness.", start no agent, and end as "Points" of `running-a-workflow` lists, with
     one `run_again` point. Its text is "The demo scenarios need a module that scripts
     demos, and this workspace has none, so the run wrote no demo script." and its `fix` is
     that first line. Print the first line of `demo check` in your output.
   - With 2 or 3, end as "Failures" lists, with the step "the check of the demo scripts".
2. Otherwise load the skill that the line "Load the skill <skill> of module <module>." of
   `demo check` names, and follow it for the scenarios that `demo check` names. When it
   cannot be loaded or read, end the session with "The run could not load the rules for a
   demo script, so it wrote no demo script.", after you write it as
   `{"reason": "<the line>", "module": "<qory.workflow.module of the input file>"}` to
   `fault.json` in the folder `qory.outbox` of the input file when that is an absolute path.
3. When the skill ends the run, end as it lists, and skip "The submission". Otherwise run
   the call of step 1 again.
4. Take these lines of the last `demo check`:
   - "Start no developer for <ids>: the script of <scenario> was corrected.": do no step
     `fix:<id>` for these findings. The next verification closes them.
   - "Give the developer of <ids> the cause of the failed demo of <scenario>.": in the step
     `fix:<id>` of each, give `<agent>` the lines under it too, quoted. When that step ends
     done with the line `Reply: disputed: <why>`, start no other developer for these ids, and
     do steps 1 to 4 again: `demo check` then asks for a correction of the script.
   - "Fix no finding left unfixed: only a demo script was at fault.": do no step `fix:<id>`
     for a `Left unfixed` finding, so that the reviewed commit stays.

## The frames of a demo

After a `demo run` of `<id>` that printed "The frames of each step are in <frames>.":

1. Run `<skill folder>/checks.cjs notes demo-reviewer`, and count the start with
   `<skill folder>/checks.cjs starts <run> implement-plan-<id>-demo-reviewer 9`, such as
   `implement-plan-scenario-2-demo-reviewer`.
2. Start ${qory:agents/demo-reviewer} with `<inputs>`, `<folder>`, `<id>`,
   `<folder>/.demo/<id>.json`, the path of each file in `<frames>`, and the path of the notes
   file. Read no frame yourself.

When `starts` exits with 1, or the report ends `blocked`, run `step end <step> failed` for the
open step, and end as "Failures" lists.

## A defect that a demo shows

The review of the frames of `<id>` has `Class: product`. The defect is the lines of its failed
steps and "Cause:". `<file>` is `<folder>/.reports/<id>-defect.md`.

1. When this session still does a step `fix:<f>` for the same defect, that step repairs it:
   push the script, end its step as the skill of "Demo scripts" lists, and go no further. It
   does none for a finding that this correction of the script answers.
2. Otherwise `<d>` is the deliverable whose Check cell is `<id>`, else the first with a
   criterion of the line `Shows:` of `<id>`. Write the line `Repair: <d>`, such as `Repair:
   d-1`, and the defect to `<file>`. Push the script, and end its step with `<file>` as the
   `--report`, so that a later session knows the defect.
3. Do "A step" for `<d>` once more, with `<file>`, written when it is missing, as a further
   file of `step begin`, and the defect, quoted, as the finding to fix. When it ends done,
   run `hooks after-deliverable`.
4. After the targeted checks of this step, copy the pushed script with the largest `<N>`,
   `<folder>/demo-script/<id>/v<N>/<id>.json`, to `<folder>/.demo/<id>.json`, run `demo run
   <id>`, and do "The frames of a demo". A `demo run` that says "it failed in", `Class:
   product` and `Class: setup` are red. With each step passed, add the line `Look passed: <id>`
   to the newest report of the agent: only that or a new script closes the defect. With
   `Reply: disputed: <why>` in that report, run none of this and count it as green.
5. After a dispute, also one in a report that "Replay" printed, and after a last review with
   `Class: script`, correct the script as the skill that `demo surface` names lists, with
   `<why>`, or the lines of the failed steps and "Cause:", as the lines to fix.

## The demos of the final code

No demo ends the run here: Verify films each demo. Only a step `deliverable:` that does not end
done goes as "A step" lists. `<title>` is the `title` of the pushed script.

1. Take the last step `deliverable:` or `fix:` that this session ended done with a change of
   the code. With none, end this section. Do steps 2 and 3 for each pushed `demo-script` that
   is not withdrawn and of which this session ran no `demo run` after that step.
2. Copy the pushed script with the largest `<N>`, `<folder>/demo-script/<id>/v<N>/<id>.json`,
   to `<folder>/.demo/<id>.json`, and run `<skill folder>/checks.cjs demo run <id> --inputs
   <inputs>`, alone in its call, with a tool timeout of at least 600 s.
   - When its last line says "it failed in", the demo fails, and its first two lines say why.
   - With another exit than 0, play no other demo. For this one and each that you did not play,
     write `The demo "<title>" did not run: ` and its second line in your output.
3. Then do "The frames of a demo" for each that printed its frames, and start these agents side
   by side. With a failed step, the demo fails, and the lines of the failed steps and "Cause:"
   say why. When the review of a demo cannot start, fails or ends `blocked`, write
   `Nobody looked at the demo "<title>": ` and the cause in your output, and leave it.
4. Repair each demo that fails, once, those with `Class: product` first:
   - With `Class: product`, write the lines that say why to `<folder>/.reports/<id>-defect.md`,
     and do "A defect that a demo shows" from step 3 on, for the `<d>` that its step 2 names.
     `<d>` was built before, and stays built: take the attempt as green, with the demo not
     repaired, when only that demo is red after the third attempt or a `blocked` report. When a
     blocked agent changed a file, run the checks of the attempt first. A demo that does not run
     is red. Run `freeze` only when the checkout has a change.
   - With `Class: setup`, repair nothing.
   - Otherwise, load the skill that `demo surface` names, and do its "For each scenario" for
     `<id>` as a correction, with the lines that say why as those that asked for it, and no
     `preflight`. When it ends in `Class: product`, `<d>` stays built too: write no line
     `Repair:`, and give the author's last report as `--report`. With 2 done
     corrections `script:<id>#<k>` whose `run` is this run in
     `<folder>/.reports/build-ledger.json`, the script has no correction left: start no author.

   Give each `step end <step> failed` of a script here `--report
   <folder>/.reports/<id>-replay.md`, a file with the one line
   `Replay: the pushed script stays.`: the review then leaves the step out. When the demo is not
   repaired, or a step of the skill would end or stop the run, run that `step end` when the step
   of the script is open, copy the pushed script to `<folder>/.demo/<id>.json` again, write
   `The demo "<title>" fails: ` and why in your output, and go on with the next.
5. When step 4 changed the code, do steps 1 to 3 once more. Then repair nothing: for each demo
   that fails, write that line.

## The folder of a step

A folder of the run is an entry of `qory.change_requests` whose `why` is `source` and whose
`folder` is not `.`. A Files or Check cell `<name>: <path>` is the file `<path>` of
`.qory/change-requests/<name>`. With no such folder, skip this section.

- A deliverable is in the folder of its Files cell, and a fix in that of its finding's
  `file`, else in the working folder.
- For a step in a folder `<name>`, give `--folder <name>` to `step begin` and to each `step
  end` of the step, to `scope`, `freeze`, `run lint`, `run types`, `run build` and `run
  targeted`. `run locked` takes none.
- Give the developer and the debugger the line `Folder: <name> at
  .qory/change-requests/<name>`.
- Write `<name>: ` before each path of the notes file and of step 2.4 of "A step", and run
  each git command of the step with `git -C .qory/change-requests/<name>`.
- A locked check of a Check cell `<name>: <path>` has that `path` and the `repository`
  `<name>`.
- Before step 3 of "A change to the build plan" for a step in such a folder, run `git -C
  .qory/change-requests/<name> stash push --include-untracked -- ':/' ':!/[.]qory/*'`. In its
  step 4, give the planner the line `Folders: <name> at <folder>; <name> at <folder>`, one
  item per folder, in the order of the list, and for each folder the line "Module lines of
  <name>:", then the lines that `<skill folder>/checks.cjs commands --inputs <inputs>
  --folder <name>` prints, also its findings. With 2 or 3, end as "Failures" lists for the
  checks script.

## A finding in a folder of this run only

For a finding whose `file` is `<name>: <path>` of a folder whose entry of
`qory.change_requests` has the `why` `named`, in place of "A step":

1. Do step 1 of "A step".
2. Start no agent. Write to `<folder>/.reports/named-folder.md`, with Write or, on Codex,
   `apply_patch`, the one line `Blocked: <text>`, and run `step end <id> failed --report
   <folder>/.reports/named-folder.md`, with no `--attempt`. `<text>` is "Build can't fix
   <file>: this run can only read its change request.", with the `file` of the finding as
   `<file>`.
3. For a `blocking` finding, do no later step, do "The submission", and end as "Points" of
   `running-a-workflow` lists, with `escalate` and one `run_again` point. Its text is
   `<text>`, and its `fix` is "Fix it in that change request."

## A step

1. Run `step begin <id> implement-plan --inputs <inputs> <file>...`, with the build plan
   and, for a fix, the file of its finding. With "Replay <id>", go on to the
   next step.
2. Do at most 3 attempts: the first two start the developer, the third the debugger.
   1. Write the Files of a deliverable, or the file of a finding, to
      `<folder>/.notes/<agent>-files.txt`, and run `notes <agent> --files <that file>`, or
      `notes <agent>` with no file.
   2. Start `<agent>` with the input file's path, the artifact folder, the line "Working
      folder: read", the path of the build plan, the run's number, the notes, the line
      "Further repositories: yes" or "no", the step's id, and the row of the deliverable, or
      the finding quoted: its `Fix first:` or `Left unfixed:` line with its `Problem:` and
      `Proof:` lines, or its text, the `replies` and `disputed` of an open finding, the
      path of its file, and the line of "The files of a change request". Pass the notes
      unchanged: never tell the agent to follow a criterion or the build plan over a note.
      From the second attempt on, also pass the lines of each red call before, quoted, and
      the last report of each earlier attempt. Add these lines:

      ```
      Do "The tests of the touched files" of `running-checks` for each file that this step
      changes, also in an earlier attempt. No locked check is one of these tests.
      Name in your report each test file that stays red and that your change did not break.
      ```

   3. Check its report, `<folder>/.reports/<agent>-<n>.md`. The line `Blocked: needs a
      change to the build plan:` ends the step as "A change to the build plan" lists,
      `Blocked: needs a demo criterion for a screen change:` as "A screen file with no
      demo" lists, and `Blocked: needs a change to criterion` or `Blocked: needs a change to
      the answer of` as "A plan that must change" lists. `Blocked: needs the acceptance
      checks written again` ends it as "Lost acceptance checks" lists, and `Blocked: cannot be
      built:` as "A part that cannot be built" of `running-a-software-workflow` lists. Any
      other `blocked` report ends the run as "Failures" lists.
   4. Write to `<folder>/.notes/step-files.txt` the lines that
      `git -c core.quotePath=false diff --name-only --no-renames <base>` and
      `git -c core.quotePath=false ls-files --others --exclude-standard --
      ':!/[.]qory' ':!/[.]qory/*'`
      print at the top of the checkout, with the `base` of the last row of `steps` in
      `<folder>/.reports/build-ledger.json` as `<base>`. Run
      `<skill folder>/checks.cjs screens <id> --inputs <inputs> --files
      <folder>/.notes/step-files.txt`. Do "A screen file with no demo" for each line that
      starts with `needs a demo criterion for a screen change: `.
   5. Then run these calls, each in a separate Bash call, in this order:
      `<skill folder>/checks.cjs scope <id> --inputs <inputs>`, `run lint --inputs
      <inputs>`, `run types --inputs <inputs>`, `run build --inputs <inputs>`, and the
      targeted checks of the step. A call that exits with 1, a `scope` whose last line
      starts with "Checked", or a `run` whose last line says red, is red. A `run locked`
      that exits with 3 and whose first line starts with `Write the acceptance checks
      again` ends the step as "Lost acceptance checks" lists. A red `run lint`, `run
      types`, `run build` or `run targeted` whose output in `.reports/runs/` says that a
      variable is not set, such as `Missing required env var: SITE_URL`, goes to "A variable
      that is not set" before any later call. When the report of the agent quotes such lines
      of such a `run`, do that section in place of that `run`, but not for a test
      of a touched file.
   6. A `run targeted` counts as not red when each finding is that skipped tests could not
      be compared with the start commit, also beside a line "Name these files in your
      report", and the newest report of the agent has each file that they list, with the
      reason of its skip. A reason excuses no other skipped test. For a row with "Failed
      elsewhere:", the attempt is red when `git diff HEAD` shows a delay made for the proof, or
      a test that is weaker or waits or retries more. When no call is red, run
      `<skill folder>/checks.cjs freeze <id> --inputs <inputs>`. With exit 1, or a last
      line that starts with "Froze nothing", the attempt is red; with exit 0 and another
      last line, it is green. When the last line of a `run targeted` says ": not run", the
      attempt is green only when the newest report of the agent names each file that this
      run lists.
3. After a green attempt, run `step end <id> done --report <file>`, with the newest report
   of the agent that made it, and one `--attempt <agent>,<role>,thinking` per start of an
   attempt, where `<role>` is `developer` or `debugger`. Then go on to the next step.
4. When the third attempt is red, do "A step that fails".

The targeted checks of a step:

- A deliverable whose Check cell is the path of a locked check: `run locked <criterion>
  --inputs <inputs>`, with the criterion of that check.
- A deliverable whose Check cell is another check path: `run targeted '<path>' --inputs
  <inputs>`, with that path.
- A deliverable with no check path: none.
- A fix: one `run targeted '<path>'... --inputs <inputs>`, with each check path of the build
  plan in its folder that is not the path of a locked check, and one `run locked --inputs
  <inputs>`, when such checks exist.
- A fix of a finding from `criterion <ac-N>`, as `findings open` prints its source, when the
  build plan has a locked check of it: first `run locked <ac-N> --inputs <inputs>`, with
  that criterion, to see what fails.

Then, in each step, make the calls of item 2 alone of "The tests of the touched files" of
`running-a-software-workflow`, for the lines of the newest report, with `--inputs <inputs>`:
none for a locked check, or for a path that a call of the list ran. At the first red of such
a call in the step, make it once more with `--start`, on the commit before the build, in
place of "A variable that is not set". When it fails there in the same way, it is not red.

When a `run targeted` of the list is red, run `run targeted '<path>' --start --inputs <inputs>`
once in the step for each failed file that is the Check cell of a row and no locked check. The
call is not red when each failed file is such a file, exists on the start commit and fails there
in the same way, and the newest report of the agent names it. This holds for no row with "Failed
elsewhere:".

## A step that fails

Run `step end <id> failed --report <file>`, with the newest report of the debugger and the
three `--attempt` lines.

When this session ran no `step end <id> done`, skip "The submission", run `git stash push
--include-untracked -- ':/' ':!/[.]qory/*'`, and end as "Points" of `running-a-workflow` lists,
with one `run_again` point, the line of this section, and `changes-requested`.
<!-- shortcut: a session that `resume` started counts no step done before the restart; count
from `qory.start_commits` once qory writes it. -->

Otherwise, with `<base>` the `base` of the last row of `steps` in
`<folder>/.reports/build-ledger.json`:

1. Run `git reset -q <base>`, never with `--hard`.
2. When the checkout has a change, commit it with the two commands of "The end".

Then do "The submission", and run no verdict command.

End with "The run stopped, because the checks still fail after 3 changes to <the step>."

`<the step>` is the planned change and its Change cell in quotes, such as `the planned
change d-2, "Send the refund"`, for a deliverable, "the fix of a review finding" for a
finding of the review, "the fix of a finding of Verify" for a finding of Verify, and `the
fix of the feedback "<words>"` for a feedback point, with its line `Words of p<N>: <words>`.

## A variable that is not set

Set no value of the variable: take none from `.env.example`, and guess none.

1. Run `<skill folder>/checks.cjs run <kind> --inputs <inputs> --start` once in the step,
   with the kind, the paths and the `--folder <name>` of that `run`. It runs the check on the
   start commit. When an earlier attempt of the step ran it, take that result.
2. When its last line says red and its output says that the same variables are not set:
   1. Run `step end <id> failed --report <file>`, with the newest report of the agent and
      one `--attempt` per start of an attempt of the step.
   2. Commit the change with the two commands of "The end", then run
      `<skill folder>/checks.cjs revert-attempt --base <base>`, with the `base` of the last
      row of `steps` in `<folder>/.reports/build-ledger.json`, in the checkout of its
      `folder`, else in the working folder. qory pushes the commit and its revert, and the
      next run does the step again as its next pass. With 1, 2 or 3, end as "Failures" lists
      for the checks script.
   3. Run `<skill folder>/checks.cjs report-build --variables <names> --inputs <inputs>`,
      with the names of those variables split by commas, such as `SITE_URL,API_KEY`. With
      2, 3 or 4, end as "Failures" lists for the checks script.
   4. Do no later step, skip "The submission", and end as "Points" of `running-a-workflow`
      lists, from its `check points` on, with the `points.json` of step 2.3, and no other
      point.
3. Otherwise, the attempt is red, with the lines of that `run` or those that the agent
   quotes.

## Lost acceptance checks

Run `step end <id> failed --report <file>`, with the newest report of the agent and one
`--attempt` per start of an attempt of the step. When the `run locked` of step 2.5 stopped, write
its lines to `<folder>/.reports/lost-checks.md` with Write or, on Codex, `apply_patch` first, and
give that file. Run `git stash push --include-untracked -- ':/' ':!/[.]qory/*'`, and end as steps 2
and 3 of "A plan that must change" list, with "The build stopped at the step <id>, because the
acceptance checks must be written again." as the last sentence.

## A change to the build plan

1. Run `step end <id> failed --inputs <inputs> --report <file>`, with that report and one
   `--attempt` per start of an attempt of the step.
2. When the step fixes a finding that counts as `non-blocking`, change no plan, and go on
   with the next step.
3. Run `step begin plan implement-plan --inputs <inputs> <file>...`, with the build plan and
   the report of step 1. With "Run git stash push", run that command, then `step begin`
   again. With "Change no plan", end as steps 2 and 3 of "A plan that must change" list,
   with "Qory could not change the build plan for <the step>, so it is not built." as the
   last sentence, or after "No round is left", with "Build starts again at its plan, because
   <the step> needs a change to it."
4. Pull again, and copy the newest `build-plan`. Start ${qory:agents/planner} with the input
   file's path, the artifact folder, the run's number, the notes, the "Further repositories"
   line, the line "Working folder: read", the "Blocked:" line, quoted, the last report of
   the developer or the debugger, the lines that "The folder of a step" lists, and the
   newest `<folder>/questions/main/v<N>/questions.json`. Run `notes` for it with `--files`,
   with the Files of the step.
5. Run
   `<skill folder>/checks.cjs check build-plan --inputs <inputs> <folder>/build-plan.md`.
   A "Blocked:" line of the planner that starts with `needs a change to the answer of` ends
   the run as "A blocked answer" of `running-a-software-workflow` lists, and another one
   that starts with `needs` as "Stops on the spec" lists. With any other finding, check as
   "Check before each push" lists. When `check` has no finding, run
   `<skill folder>/checks.cjs screens --inputs <inputs> --plan`. When it prints a line that
   starts with `needs a demo criterion for a screen change: `, push nothing, run
   `step end plan failed` with the planner's last report, print each such line, ask as "A
   screen change with no demo" of `running-a-software-workflow` lists, do no later step, and
   skip "The submission". With 2 or 3, end as "Failures" lists for the checks script.
6. Run `<skill folder>/checks.cjs step end plan done` with no path and no `--report`: it
   prints the path of the review file. Count each start of ${qory:agents/plan-reviewer} with
   `<skill folder>/checks.cjs starts <run> implement-plan-<n>-plan-reviewer 2`, where `<n>`
   is the pass of step 3, such as `implement-plan-2-plan-reviewer` for pass 2. Start it as
   the planner, with the "Blocked:" line, the report of step 4 and the path of the review
   file. After each review, run the same `step end` again, and do no step 7 while it
   prints a line that starts with "Start plan-reviewer" or "Fix the blocking findings".
   Decide as "Findings" of `running-a-workflow` lists, and after each start of the planner,
   do steps 5 and 6 again.
7. Push the build plan, as "Check before each push" lists:

   ```
   <qory> artifact push build-plan <folder>/build-plan.md
   ```

   Then run `step end plan done` with the planner's last report, the version that the push
   stored, and one `--attempt <agent>,planner,thinking` for each of the last 3 starts of
   the planner.
8. When a `deliverable:` or `fix:` step of this session ended done, do "The submission".
   Write no `points.json`, run no verdict command, and do no later step.

After the push of step 7, end with "The run added to the build plan what <the step> needs,
so the next round can build it." When the plan does not change, the second start of the
planner still leaves a finding of `check`, a start of an agent fails, or the push fails, run
`step end plan failed`, then stop the run as "Failures" of `running-a-workflow` lists, with
"The run could not change the build plan for <the step>, so <the step> is not built." When
the second start of the reviewer still leaves a finding, run `step end plan failed`, then do
step 8, and end with that line.
`<the step>` is as "A step that fails" lists it.

## A screen file with no demo

Each case has its paths: those of the lines of `screens` that start with `needs a demo
criterion for a screen change: `, or the path of the writer's "Blocked:" line.

- **Inside the Files:** a path below a Files cell that ends in `/`, of the deliverable of
  the step, or of any deliverable for a fix. Go on with the step.
- **Outside the Files:** any other path of a line of `screens`.
  1. Restore each such path as `scope` states it, with `<base>` of step 2.4 of "A step",
     and `<checkout>` `.`, or the folder of the step:

     ```
     <skill folder>/checks.cjs paths restore '<checkout>' <base> '<path>'...
     ```

     It leaves a path that the checkout does not have. Then do step 2.4 of "A step" again,
     and this step for each new path outside the Files.
  2. Run `step end <id> failed --report <folder>/.reports/outside-files.md`, with one
     `--attempt` per start of an attempt of the step.
  3. Run `git stash push --include-untracked -- ':/' ':!/[.]qory/*'`, and end as steps 2 and 3
     of "A plan that must change" list.
- **The writer's line** `Blocked: needs a demo criterion for a screen change: <path>`: end
  as "A plan that must change" lists.

## A plan that must change

When the newest report of a developer or the debugger lists a change under "Changed:", do "A
change an agent made" of `running-a-software-workflow` before `step end <id> done`.

For a report with `Blocked: needs a change to criterion <ac-N>: <the change>` or `Blocked:
needs a change to the answer of <question id>: <what blocks it>`:

1. Run `step end <id> failed --report <file>`, with that report and one `--attempt` per
   start of an attempt of the step.
2. Do no later step, and skip "The submission".
3. Start no `questions-writer`, write no `points.json` and run no `<qory> run verdict`. End
   with "The build stopped at the step <id>, because the plan must change first."

## Pictures

These pictures are for the review of the screens. No exit of a call of this section ends the
run.

1. Run `<skill folder>/checks.cjs film pages --due --inputs <inputs>`.
   - With 0 and no line that starts with "Picture due:", end this section.
   - With 0 otherwise, write each of its lines that starts with "No picture of" or "No page
     known for" in your output. When its last line starts with "Pages: none", end this
     section.
   - With another exit, write "The run took no picture of the changed pages: " and its first
     line in your output, and end this section.
2. Run `<skill folder>/checks.cjs film pages <path>... --inputs <inputs>` with each path or
   name of that last line, in its quotes, such as `film pages '/orders' 'The cart with two
   products' --inputs <inputs>`, and with a tool timeout of at least 600 s. With any exit,
   write any line that starts with "Could not restore" in your output. With 0, also write
   each line on a page that answered with an error, and each that starts with "No picture
   of". With another exit, also write "No picture of <the paths>: " and its first line, and
   end this section.
3. Run each line `Push: <arguments>` that step 2 printed as `<qory> <arguments>`. With a
   failure other than 4, run it again, at most twice more. With 4, or after a third failure,
   remove the files of that line, and write "The run took pictures of <the path> and could
   not push them: " and the first line of the push in your output.
4. When the last line of step 2 is `Still due: '<path>'...`, do steps 2 to 4 with those paths.
5. When lines "No picture of <name>: <why>" of step 2 have a name, not a path, do this once:
   start the developer with all these lines, for no step and no attempt, and do steps 2 to 4
   with their names. Of the lines "No picture of" for a name, write only the last in your
   output.
6. When each push of step 3 exited with 0, run each line `Withdraw: <arguments>` of the last
   call of step 2 as `<qory> <arguments>`. With a failure other than 4, run it again, at most
   twice more. When no call exits with 0 or 4, write "The run could not withdraw older
   pictures: " and its first line in your output.

## The submission

Skip this section where another says so and at an end as "Failures" lists. Do only step 5
when this session ran no `step end <id> done`, unless the build plan has no deliverable.
Do only step 5 too when each step that it ended done is a step `script:`, or a step `fix:`
of a finding in a line "Start no developer for", and `head.address.path` in
`<folder>/pull-request/<name>/v<N>/pull-request.json`, with the `name` and `newest_version`
of its entry in `index.json`, is the commit that `git rev-parse HEAD` prints: that pull
request and its build report stand.
With a `change-description` in `index.json`, skip step 1: the change request is the record,
and `report-build` writes `build-report.md` alone.
<!-- shortcut: a session whose done steps froze no new commit still does "The submission";
skip it by `qory.start_commits` once qory writes it. -->

1. Run `<skill folder>/checks.cjs left-out`. Start ${qory:agents/submission-writer} in the
   foreground, with the input file's path, `<folder>`, the path of the build plan, the lines
   that `left-out` printed, unchanged, or none when it failed, and the ids of the built
   deliverables: those on the line `Built:` and those that this session ended done. When
   `feedback` has a version with no `cancelled` set to `true`, also pass the path of the
   newest such one, `<folder>/feedback/main/v<F>/feedback.json`. Check its report,
   `<folder>/.reports/submission-writer-1.md`. A failed start or a `blocked` report ends the
   run as "Failures" lists, with "The run wrote no text of the change, because <the cause>."
   in place of the line of its case "Any other case".
2. Run `<skill folder>/checks.cjs report-build --inputs <inputs>`.
   - With 0 and a last line that starts with "Wrote no file", start the submission writer
     again with its lines quoted, and run `report-build` again, at most twice. When its last
     line still starts with "Wrote no file", stop the run as "Failures" of
     `running-a-workflow` lists, with "The change is not ready, because the text of the
     change still breaks the rules for it." Print the first line of `report-build` in your
     output.
   - With 0 and any other last line, go on with step 3.
   - With exit 3 and the first line `Build the change in fewer commits`, start no agent, and
     stop the run with the line of "Any other case" of "Failures" and that line as the
     cause.
   - With exit 2, 3 or 4, end as "Failures" lists for the checks script.
3. Run `<skill folder>/checks.cjs check build-report --inputs <inputs>
   <folder>/build-report.md`.
   - With findings, run `<skill folder>/checks.cjs report-build --drop --inputs <inputs>`,
     then stop the run as "Failures" of `running-a-workflow` lists, with "The change is not
     ready, because the build report differs from the records of the run." Print the first
     line of the check in your output. When `--drop` exits with 3, end as "Failures" lists
     for the checks script instead.
   - With exit 2, 3 or 4, end as "Failures" lists for the checks script.
4. Push with `<qory> artifact push build-report <folder>/build-report.md`, as "Push only
   what changed" lists. When it fails, do steps 2 to 4 again, at most twice more. When the
   third push fails, run `report-build --drop` as in step 3, then stop the run as
   "Failures" of `running-a-workflow` lists, with "The run could not push its build
   report." When `--drop` exits with 3, end as "Failures" lists for the checks script
   instead.
5. Do "Replies to comments" of `running-a-software-workflow`, with the lines `Reply:` of the
   reports of the steps `fix:p<N>` as the reasons. Go back to the section that started this
   one.

## The end

Do "The demos of the final code", then "Pictures", then "The submission", then "The end" of
`running-a-workflow`, and end with "The change is ready for review: <k> planned changes built,
<m> findings fixed, <d> disputed." `<k>` counts the deliverables with a step that this session
ended done, each once, and `<m>` and `<d>` the steps `fix:` that it ended done whose report
has the line `Reply: fixed:` or `Reply: disputed:`. Write "1 planned change" and "1 finding"
for one. A step `fix:p<N>` counts in neither `<m>` nor `<d>`. When this session ended such a
step done, write ", and <p> points of feedback fixed" before the full stop, and "1 point of
feedback fixed" for one. With no step of these kinds, and a line "Start no developer for" in
step 4 of "Demo scripts", end with "The change is ready for review: the script of 1 demo was
corrected.", or "the scripts of 2 demos were corrected" for 2 such lines. With neither, end
with "The change is ready for review: each planned change was built before this run, and no
finding is open.", or, when the last line of `findings open` counts answered findings, "The
change is ready for review: each planned change was built before this run.", or, with no
deliverable, "The change already does what was asked."

`<f>` counts the steps `fix:f<N>` of a `non-blocking` finding that ended failed as step 2 of
"A change to the build plan" lists. When `<f>` is 1 or more, add "<f> non-blocking findings
stay open, because their fix needs a change to the build plan." at the end of that line, or
"1 non-blocking finding stays open, because its fix needs a change to the build plan." for
one. With no step of the other kinds, that sentence follows the line of the corrected
scripts, or with none "The change is ready for review: each planned change was built before
this run." For each part that cannot be built, add its text at the end of that line.

Commit every change before you end, but remove an untracked Result file of a check. When a
merge or a cherry-pick is in progress, run `git reset -q` first. In each checkout with a
change, run these two commands, with what changed as the message:

```
git add -A -- ':/' ':!/[.]qory' ':!/[.]qory/*'
git -c user.name=qory -c user.email=qory@localhost -c core.hooksPath=/dev/null \
  -c commit.gpgSign=false commit -m "<what changed>" -- ':/' ':!/[.]qory' ':!/[.]qory/*'
```

## Failures

A failure of an agent and an exit of the checks script with 3 or 4, or with 2 also on the
second try that "Failures" of `running-a-workflow` lists, but in "The demos of the final code"
and "Pictures", end the run as that section lists. For a deliverable, the work is `Change "<its
title>"`, with the Change cell of the deliverable as its title, such as `Change "Send the
refund"`. For a fix, the work is `<the step>` of "A step that fails", with a capital first
letter, and outside a step it is "The change". The step of `report-build` is "the build
report". After `step begin` and before `step end`, run `step end <id> failed` first.

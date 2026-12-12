---
name: workflow-implement-plan
description: "Orchestrate the code change of one ticket in a Build run: build each planned change that is not built, then each fix that a member's feedback asks for, then fix each open finding of the work item, of every stage, and each finding of Verify, each as one step of the build ledger, and reply to each. Each step starts the developer at most twice and the debugger once, runs the scope check and the checks of code after each start, and commits the step when every check is green. After the last deliverable, the skill scripting-demos writes the demo script of each approved demo scenario that has none, when the stack has it. After the steps, the submission writer writes the text of the change, and report-build writes the build report, which the session checks and pushes. A step that needs a change to the build plan starts the build planner and the plan reviewer, and the session pushes the changed plan for the next round. A screen file that no demo criterion covers or that the plan does not list, a criterion that a writer cannot meet and an answer that a writer cannot follow send Build back to its plan. Use in a headless run of the workflow implement-plan."
---

# Implement plan

This workflow requires subagents.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<workflow>` is
  `implement-plan`, and `<output>` is the code change, which the session commits step by
  step and qory pushes after the session. In the lines of its section "Failures",
  `<output>` stands for "change": such a line means that the step it ends committed no
  change. Each step that ended done before keeps its commit, and qory pushes it. The run
  goes round, as "Points" there lists: the end of "A step that fails" with no commit is an
  end where the starts of an agent ran out.
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`.

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the three cannot be loaded, start nothing and end with "The run could
not load the rules it needs, so it changed no code."

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this skill:
put `running-a-workflow` in place of the last name of the folder that your runtime states for this
skill. `<inputs>` is the path of the input file from the prompt, which ends in `/in/inputs.json`,
and `<in>` is the folder of that file. `<folder>` is the artifact folder that the pull prints, and
`<start>` is the folder in `qory.start_artifacts` of the input file. When `qory.start_artifacts`
is `""`, the run pulled no build plans at the start, and `<start>` is `<folder>`. Give each Bash
call of `run` the timeout 3600000 ms, and run no other command in the same call.

The developer is ${qory:agents/developer}, the debugger is ${qory:agents/debugger}, and
`<agent>` is the one of the two that you start; in a report path, a `notes` call and
`--attempt`, `<agent>` stands for its name without the prefix of the runtime. "A change to
the build plan" also starts the planner, ${qory:agents/planner}, and ${qory:agents/plan-reviewer}.

Give the line "Working folder: read" at each start of the developer, the debugger, the
planner, the plan reviewer and the questions writer, whatever its reason: the checkout is
the target also of a run whose input file has no `target`.

## The order of the run

1. Pull, then run `<qory> work-item show`. Besides the members that "What you do" of
   `running-a-workflow` lists, take each entry of `inputs` whose `from` is `return`: the
   newest `verdict` and `verification` of Verify, after Verify returned the work item to
   Build. `inputs` lists one such verdict and verification for each later stage that
   returned the work item, and the verdict of a go-back of Build beside them. With two such
   entries of one type whose versions have one `stage_id` in `<folder>/index.json`, end as
   "Failures" lists: the inputs are broken. Run the `find` of "Further repositories" of
   `running-a-software-workflow`. Then
   run `<skill folder>/checks.cjs resume` once, as "The build ledger" of that skill lists.
2. Read the build plan that the run started with: take `<N>`, the `newest_version` of
   `build-plan` in `<start>/index.json`, and read
   `<start>/build-plan/main/v<N>/build-plan.md` with a read form of `run-artifacts`. Take
   the Id, Change, Criteria, Files and Check cells of each row of `## Deliverables`. When
   `<start>/index.json` lists no version of `build-plan`, start no agent, push nothing, and
   end as "Points" lists, with one `run_again` point. Its text is "The work item has no
   build plan, so the run changed no code." and its `fix` is "Run Plan implementation,
   so that a run pushes the build plan."
3. Do "The facts of the steps", then "Removed demo scenarios".
4. Do "A step" for each step, in this order: each deliverable that is not built, in the
   order of the build plan, as the step `deliverable:<id>`, such as `deliverable:d-2`; then
   do "Demo scripts"; then each feedback point as the step `fix:<id>`, such as `fix:p2`,
   in the order that `feedback points` prints them; then each finding as the step
   `fix:<id>`, such as `fix:f3`: the `blocking` open findings in the order that
   `findings open` prints them, then the findings of Verify, then the `non-blocking` open
   findings. When a step ends as "A step that fails", "A screen file with no demo" or "A
   criterion that a writer cannot meet, or an answer it cannot follow" lists, or as "A
   change to the build plan" lists unless the step fixes a `non-blocking` finding, do no
   later step.
5. Do "The end".

## The facts of the steps

Read each fact with the file tool of your runtime or a read form of `run-artifacts`.

- **Built:** a deliverable `d-<N>` is built when `<folder>/.reports/build-ledger.json`,
  which `resume` writes, has a row in `steps` with the `id` `deliverable:d-<N>`, and the row
  of that id with the highest `pass` has the `state` `done`. With no such file, no
  deliverable is built.
- **Locked checks:** take `<L>`, the largest `number` of the versions of `acceptance-lock`
  in `<folder>/index.json` with no `cancelled` set to `true`: the lock that no cancelled run
  wrote, which `run locked` reads. Read
  `<folder>/acceptance-lock/main/v<L>/acceptance-lock.json`. Each entry of its `checks` is a
  locked check, with its `criterion` and its `path`. With no such version, no check is
  locked.
- **Check paths:** a Check cell is a check path when it is a relative path with no space and
  no `.` or `..` part, whose file name has an extension, such as `tests/export.test.ts`;
  `n/a`, `none`, `-`, `TBD` and a scenario id are none.
- **Open findings:** qory writes `<in>/open-findings.json`, read-only, with each open
  finding of the work item, of every stage, Verify's included, and the replies to each. Run
  `findings open <in>/open-findings.json`, as "Open findings of a review" of
  `running-a-workflow` lists. Each line that starts with `Fix first: <id>` is one open
  finding, with that id. With more than 200, read the rest from the file. When the file
  does not exist, no finding is open.
- **Feedback points:** a feedback point is a fix that a member asked for in feedback on the
  change, which `analyze-feedback` sorted and stored in `feedback.json`. Run
  `<skill folder>/checks.cjs feedback points`. Each line `Fix first: p<N>: <change>` is one
  feedback point that Build has not built, with the id `p<N>` and the change to make. Take
  no other line: a JSON line is a change to the criteria, which `analyze-feedback` writes.
  With 2 or 3, end as "Failures" lists for the checks script. With a feedback point, take
  `<F>`, the largest `number` of the versions of `feedback` in `<folder>/index.json` with no
  `cancelled` set to `true`: the file of each feedback point is
  `<folder>/feedback/main/v<F>/feedback.json`.
- **Findings of Verify:** for each entry of `inputs` that step 1 took, find the entry of
  `artifacts` in `<folder>/index.json` whose `type` is the entry's `type` and whose
  `versions` have the version's `id`. Leave out an entry whose version there has the
  `stage_id` of the current stage, `stage.id` of `work-item show`: that verdict sent Build
  back to its plan, as "Back to the plan" of `running-a-software-workflow` lists, and
  `plan-implementation` of this run read its points, so they are no findings. Read
  `<folder>/<type>/<name>/v<number>/<type>.json`, where `<name>` is the `name` of that entry
  and `<number>` the `number` of the version. Each point of `points` in the verdict is one
  finding: its `text`, and its `fix` when it has one. Each row of `matrix` in the
  verification whose `state` is `not_met` is one finding: "<criterion> is not met:
  <evidence>", with the `criterion` in upper case, such as `AC-3`. Give these findings the
  ids `f<N>`, from one more than the highest number of the ids in `open-findings.json`, or
  from `f1` with none, first the points, then the rows. Each counts as `blocking`.

## Removed demo scenarios

When a rework of Shape removes a demo scenario, its demo script is withdrawn, so that no
gate and no later stage reads it.

1. Take `<S>`, the `newest_version` of `demo-scenarios` in `<folder>/index.json`, and read
   `<folder>/demo-scenarios/main/v<S>/demo-scenarios.md`. With no version, skip this
   section. A scenario is removed when its heading `### <id>: <title>` has the line
   `Removed, because <the reason>.` after it, or when the file has no heading with its id.
2. Take each entry of `artifacts` in `<folder>/index.json` whose `type` is `demo-script` and
   whose `name` is the id of a removed scenario, such as `scenario-2`. Its newest version is
   the one with the largest `number` of those with no `cancelled` set to `true`. Skip the
   entry when it has no such version, when that version has `withdrawn` set to `true`, and
   when the `kind` of its `writer` is `person`: a member uploaded that demo script, and it
   stays. Withdraw an entry whose newest version is approved too.
3. For each other entry, run
   `<qory> artifact push demo-script --name <scenario> --withdraw`. When the push exits
   with 4, qory kept the demo script: go on with the next entry. When it exits with another
   status other than 0, end as "Failures" lists, with "The run could not withdraw the demo
   script of a removed demo scenario."
4. For each entry that a member uploaded and each push that exited with 4, write the line
   "<scenario>: removed by Shape, still on the gate", such as "scenario-2: removed by Shape,
   still on the gate", in your output before the last line, so that a member reads it on
   the Run page.

## Demo scripts

Do this section after the last deliverable step and before the first finding step, so that
the screens of the demo scenarios exist. A demo script contains the browser actions of one
approved demo scenario. The skill `scripting-demos` of the module browser-screens writes it
and has it reviewed, and a stack without that module has no such skill.

1. Run `<skill folder>/checks.cjs demo check --inputs <inputs>`.
   - With 0 and a last line that starts with "No demo script to write", skip the rest of
     this section.
   - With 1 and the first line "Add a module that writes demo scripts, such as
     browser-screens.", the approved demo scenarios have a scenario, and the harness has no
     skill `scripting-demos`. Start no agent, and end as "Points" of `running-a-workflow`
     lists, with one `run_again` point. Its text is "The demo scenarios need a module that
     scripts demos, and this workspace has none, so the run wrote no demo script." and its
     `fix` is "Add a module that writes demo scripts, such as browser-screens." Print the
     first line of `demo check` in your output.
   - With 1 and another first line, a script that exists breaks a rule: the skill
     `scripting-demos` corrects it.
   - With 0 and a last line that starts with "Review the change to the demo script", a
     draft changes a script that passed: the skill `scripting-demos` has the change
     reviewed.
   - With 2 or 3, end as "Failures" lists for the checks script, where the step is "the
     check of the demo scripts".
2. Load the skill `scripting-demos` by its name, and follow it for the scenarios that the
   last line "Write the demo script of" or "Review the change to the demo script of" of
   `demo check` lists, and for each scenario whose script `demo check` refuses. When your
   runtime cannot load it, read its `SKILL.md` where your runtime lists it. When it cannot
   be read, end as "Failures" lists, with "The run could not load the rules for a demo
   script, so it wrote no demo script."
3. When the skill ends the run, end as it lists. Otherwise go on with "The order of the
   run".

A case of this section that ends the run skips "The submission": the commits of the steps
stay, and qory pushes them.

## The folder of a step

A folder of the run is the checkout of a change request that every run of the work item has:
an entry of `qory.change_requests` of the input file whose `why` is `source` and whose
`folder` is not `.`. Its `folder` is `.qory/change-requests/<name>`, with its `name`. With
no such entry, each step is in the working folder, and this section changes nothing. Else:

- A Files or Check cell `<name>: <path>`, with the name of such a folder, is the file
  `<path>` of that folder, and such a Check cell is a check path when `<path>` is one. A
  cell with no name is of the working folder.
- A deliverable is in the folder of its Files cell. A fix of a finding is in the folder of
  the `file` of its finding when that file is `<name>: <path>` of such a folder, else in the
  working folder, as a feedback point and a finding of Verify are. A fix that needs a file
  of another folder ends with the writer's line `Blocked: needs a change to the build
  plan:`, and "A change to the build plan" adds a row there.
- For a step in a folder `<name>`, give `--folder <name>` to `step begin` and to each `step
  end` of the step, to `scope`, `freeze`, `run lint`, `run types`, `run build` and `run
  targeted`. `run locked` takes none: it runs each locked check in its own folder.
- Give the developer and the debugger of such a step the line `Folder: <name> at
  .qory/change-requests/<name>` at each start.
- Write each path of the notes file and of the list of step 2.4 of "A step" with `<name>: `
  before it. The Files cells of the deliverable have it already.
- Run each git command of the step in that folder's checkout, with `git -C
  .qory/change-requests/<name>` in place of `git`: the two of step 2.4 of "A step", those of
  "A screen file with no demo" and of "A step that fails". Their `<base>` is the `base` of
  the step's row, a commit of that folder. Run a command that `step begin` prints under "Run
  the git command below" as it prints it: it names the folder already. A path
  `<name>: <path>` of a line of `screens` or of the writer's "Blocked:" line is the file
  `<path>` of the folder of that name: restore it there, by `<path>`.
- A locked check of a Check cell `<name>: <path>` is an entry of `checks` with that `path`
  and the `repository` `<name>`. The check paths of a fix are those of the rows of its
  folder.
- Before step 3 of "A change to the build plan" for a step in such a folder, run `git -C
  .qory/change-requests/<name> stash push --include-untracked -- ':/' ':!/.qory'`, so that
  the folder keeps no file of the step's red attempts. In its step 4, give the planner the
  line `Folders: <name> at <folder>; <name> at <folder>`, one item per folder, in the order
  of the list, with its `name` and its `folder`, and for each folder the line "Module lines
  of <name>:", then the lines that `<skill folder>/checks.cjs commands --inputs <inputs>
  --folder <name>` prints, also with 1. With 2 or 3, end as "Failures" lists for the checks
  script.

## A finding in a folder of this run only

An entry of `qory.change_requests` whose `why` is `named` is a change request that only this
run has: its folder takes no row of the build plan, so no step can fix a finding whose
`file` is `<name>: <path>` of that folder. A member decides. For such a finding, in place of
"A step":

1. Run `step begin <id> implement-plan --inputs <inputs> <file>...`, as step 1 of "A step"
   lists. With "Replay <id>", go on to the next step.
2. Start no agent. Write `<folder>/.notes/named-folder.md` with the one line `Blocked:
   <text>`, and run `step end <id> failed --report <folder>/.notes/named-folder.md`, with no
   `--attempt`. `<text>` is "Build can't fix <file>: this run can only read its change
   request.", with the `file` of the finding as `<file>`.
3. A finding that counts as `non-blocking` stays open: go on with the next step. For a
   `blocking` one, do no later step, and do "The submission" when this session ran a
   `step end <id> done`. Then end as "Points" of `running-a-workflow` lists, with
   `escalate` and one `run_again` point. Its text is `<text>`, and its `fix` is "Fix it in
   that change request."

## A step

Each step is in one folder, as "The folder of a step" lists. A fix of a finding in a folder
of this run only is done as "A finding in a folder of this run only" lists.

1. Run `step begin <id> implement-plan --inputs <inputs> <file>...`, as "The build
   ledger" lists. Its files are the build plan of step 2 of "The order of the run" and, for
   a fix, the file of its finding: `open-findings.json`, or the file of Verify that step 1
   took, or, for a feedback point, the `feedback.json` of "The facts of the steps". With
   "Replay <id>", go on to the next step.
2. Do the attempts of the step, at most 3. The first and the second start the developer,
   and the third starts the debugger. For each attempt:
   1. For a deliverable, write its Files to `<folder>/.notes/<agent>-files.txt`, one path
      per line, and run `notes <agent> --files <that file>`. For a finding with a file,
      write that file instead. For a finding with none, and for a feedback point, run
      `notes <agent>`.
   2. Start `<agent>` with the input file's path, the artifact folder, the line "Working
      folder: read", the path of the build plan, the run's number, the notes, the line
      "Further repositories: yes" or "no" as "Further repositories" lists it, the step's id,
      and the row of the deliverable or the finding, quoted: for an open finding, its
      `Fix first:` line, its `replies` and `disputed` from the file, and the path of
      `open-findings.json`, for a finding of Verify, its text, and for a feedback point,
      its `Fix first:` line and the path of its `feedback.json`. From the second attempt
      on, also pass every line of each red call of the attempt before, quoted, and the last
      report of each earlier attempt of the step.
   3. Check its report, `<folder>/.reports/<agent>-<n>.md`, written as "Check each
      report" of `running-a-workflow` lists. A report with the line `Blocked: needs a change
      to the build plan:` ends the step as "A change to the build plan" lists, one with the
      line `Blocked: needs a demo criterion for a screen change:` as "A screen file with no
      demo" lists, and one with the line `Blocked: needs a change to criterion` or `Blocked:
      needs a change to the answer of` as "A criterion that a writer cannot meet, or an
      answer it cannot follow" lists. Any other `blocked` report ends the run as "Failures"
      lists.
   4. Otherwise write the paths that the step changed to
      `<folder>/.notes/step-files.txt`, one per line: the lines that
      `git -c core.quotePath=false diff --name-only --no-renames <base>` and
      `git -c core.quotePath=false ls-files --others --exclude-standard --
      ':!/[.]qory' ':!/[.]qory/*'`
      print at the top of the checkout, where `<base>` is the `base` of the last row of
      `steps` in `<folder>/.reports/build-ledger.json`, the commit on which the step
      started. `step begin` passes a file that no commit has only under `.qory`, so the
      list has no file from before the step. Run
      `<skill folder>/checks.cjs screens <id> --inputs <inputs> --files
      <folder>/.notes/step-files.txt`. With 1, each line that starts with `needs a demo
      criterion for a screen change: ` has a screen file that no demo criterion covers: do
      "A screen file with no demo" for it. A line that starts with `Check the review for
      screen changes: ` is for the review: leave it. With 2 or 3, end as "Failures" of
      `running-a-workflow` lists for the checks script.
   5. When that section does not end the step, run these calls, each in a separate Bash
      call, in this order:
      `<skill folder>/checks.cjs scope <id> --inputs <inputs>`, `run lint --inputs
      <inputs>`, `run types --inputs <inputs>`, `run build --inputs <inputs>`, and the
      targeted checks of the step. A call that exits with 1 is red. With 2 or 3, end as
      "Failures" of `running-a-workflow` lists for the checks script.
   6. When no call is red, run `<skill folder>/checks.cjs freeze <id> --inputs <inputs>`. It
      commits the change, or prints that it froze no new commit. With 0, the attempt is
      green, and the step starts no more attempts. With 1, the attempt is red, and the lines
      of `freeze` are its red lines.
3. After a green attempt, run `step end <id> done --report <file>`, as "The build ledger"
   lists, with the newest report of the agent that made it, and one
   `--attempt <agent>,<role>,thinking` per start of an attempt of the step, where
   `<role>` is `developer` or `debugger`. A start that fixes only its report adds no
   `--attempt`. Then go on to the next step.
4. When the third attempt is red, do "A step that fails".

The targeted checks of a step:

- A deliverable whose Check cell is the path of a locked check: `run locked <criterion>
  --inputs <inputs>`, with the criterion of that check.
- A deliverable whose Check cell is another check path: `run targeted <path> --inputs
  <inputs>`, with that path.
- A deliverable with no check path: none.
- A fix, of a finding or of a feedback point: one `run targeted <path>... --inputs
  <inputs>`, with each check path of the build plan in the folder of the fix that is not the
  path of a locked check, when the plan has one; and one `run locked --inputs <inputs>`,
  when the acceptance lock has a check.

## A step that fails

Run `step end <id> failed --report <file>`, with the newest report of the debugger and the
three `--attempt` lines. The row of the step stays `failed`, so its deliverable or finding
stays open in the build ledger and in the build report.

When this session ran no `step end <id> done`, the run has no commit: skip "The
submission", and do no later step. Run `git stash push --include-untracked -- ':/'
':!/.qory'`, as `step begin` prints it after a failed step, so that the checkout keeps no
file of the failed step: qory would commit such a file after the session, and the review of
the next round would not start. Then end as "Points" of `running-a-workflow` lists, with one
`run_again` point whose text is the line after "End with" in this section. Its verdict is
`changes-requested`: the starts of the step ran out, and the next round builds it again.
<!-- shortcut: a session that `resume` started counts no step done before the restart, so
it skips "The submission" although the run has commits; count from `qory.start_commits`
once qory writes it. -->

Otherwise commit the files of the failed step with steps 1 and 2. `<base>` is the `base` of
the last row of `steps` in `<folder>/.reports/build-ledger.json`, the commit on which the
failed step started.

1. Run `git reset -q <base>`, never with `--hard`, so that no file is lost. The commits of
   the done steps stay, and a commit that the failed step made leaves the branch.
2. When the checkout has a change, commit it with the two commands of "The end".

When the commit has a file with a key, a path outside the Files of every deliverable, a new
repository folder or a changed submodule, the scope check of qory's push stops the push, and
qory pushes no commit of the run, those of the done steps included. When `git add -A` exits
with 128, as for a new repository folder with no commit or a file that git cannot read, the
commit has only the changes to files that git tracks, and no new file; when git cannot read
a tracked file, `git commit` exits with 128 too and makes no commit. When a submodule or a
new repository folder has changed files, those files stay out of the commit. In both cases
the end check stops each end, and its third stop ends the run with the end check's point.

Then do "The submission". When a case of "The submission" ends the run, end as that case
lists. Otherwise write no `points.json`, run no verdict command, and do no later step.
`review-implementation` runs next, reads the step at which the build stopped, and ends with
changes requested and the line "The build stopped at the step <id>, which did not finish.",
or, for the step of a planned change, the line of the planned changes that are not built.
It writes no finding on that step, and the limit of 2 rounds of Qory Apiary passes it to a
member.

End with "The run stopped, because the checks still fail after 3 changes to <the step>."

`<the step>` is the planned change and its Change cell in quotes, such as `the planned
change d-2, "Send the refund"`, for a deliverable, "the fix of a review finding" for a
finding of the review, "the fix of a finding of Verify" for a finding of Verify, and `the fix
of the feedback "<words>"` for a feedback point, with its line `Words of p<N>: <words>`.

## A change to the build plan

A developer or the debugger reports `Blocked: needs a change to the build plan: <the
change>` when the step cannot be built as the build plan states it, such as a fix that needs
a path that no Files cell lists. The agent changed no file. The session then changes the
build plan for the next round, for a deliverable, a feedback point and a finding alike:
qory checks the commits of a session against the build plan of its start, so the step is
built in the next round, from the changed plan.

1. Run `step end <id> failed --report <file>`, with that report and one `--attempt` per
   start of an attempt of the step.
2. When the step fixes a finding that counts as `non-blocking`, change no plan, and go on
   with the next step: the finding stays open.
3. Run `step begin plan implement-plan --inputs <inputs> <file>...`, as "The build
   ledger" lists. Its files are the build plan of step 2 of "The order of the run" and the
   report of step 1. With "Run git stash push", a failed attempt of the step left a
   change: run that command, then the same `step begin` again. With "Change no plan", the
   run started 3 changes to the plan, which the script counts in the build ledger, and
   `step end` wrote a line `Blocked: needs the build plan done again` to the row of step 1.
   The plan must be done again, so the work goes back to it, as "Back to the plan" of
   `running-a-software-workflow` lists: change no plan, and end as steps 2 and 3 of "A
   criterion that a writer cannot meet, or an answer it cannot follow" list, with "Qory
   could not change the build plan for <the step>, so it is not built." as the
   last sentence.
4. Pull again, so that the artifact folder has the rows of this session, and copy the
   newest `build-plan`, as "Copy the newest version" of `running-a-workflow` lists. Start
   the planner with the input file's path, the artifact folder, the run's number, the
   notes, the "Further repositories" line, the line "Working folder: read", the "Blocked:"
   line, quoted, and the last report of the developer or the debugger, unchanged, in place
   of the code explorer's report. With folders of the run, also give it the lines that "The
   folder of a step" lists for it. Run `notes` for it with `--files`, with the Files of the
   step, as step 2 of "A step" writes them. When the work item has `questions`, also give
   it the path of the newest, `<folder>/questions/main/v<N>/questions.json` with the
   largest `<N>`: the planner follows each member's answer in it. It drafts
   `build-plan.md`.
5. Run
   `<skill folder>/checks.cjs check build-plan --inputs <inputs> <folder>/build-plan.md`.
   With `--inputs`, the check compares the plan with the version before it. When a line
   starts with "Plan at most", do "More than 7 deliverables" of
   `running-a-software-workflow`, and go no further in this list. A "Blocked:" line of the
   planner that starts with `needs a change to the answer of` ends the run as "A blocked
   answer" of `running-a-software-workflow` lists, and another one that starts with `needs`
   as "Stops on the spec" lists there. With any other finding, start the planner again with
   each line quoted, and check again, as "Check before each push" lists. When `check` exits
   with 0, run `<skill folder>/checks.cjs screens --inputs <inputs> --plan`. With 1, a path
   of the Files of the plan is a screen file that no demo criterion covers: push nothing,
   run `step end plan failed`, as "The build ledger" lists, with the planner's last report,
   and print each line of `screens` that starts with `needs a demo criterion for a screen
   change: ` in your output. Then ask as "A screen change with no demo" of
   `running-a-software-workflow` lists, with the paths of those lines, do no later step, and
   skip "The submission": only a member adds the demo criterion, and a later round would
   try the same change to the plan. With 2 or 3, end as "Failures" lists
   for the checks script.
6. Run `<skill folder>/checks.cjs step end plan done` for the path of the report file, as
   "The build ledger" lists. Before each start of ${qory:agents/plan-reviewer}, run
   `<skill folder>/checks.cjs starts <run> implement-plan-<n>-plan-reviewer 3`, as "Count
   the starts" of `running-a-workflow` lists. `<n>` is the pass that `step begin` printed in
   step 3, such as 2 for "Run plan as pass 2", so each change to the plan has 3 starts.
   Start it with the input file's path, the artifact folder, the run's number, the notes,
   the line "Working folder: read", the "Blocked:" line and the report of step 4, unchanged,
   and the path of the report file, after the check that "Check before each review" lists.
   After each review, run the same call again for the report that the reviewer wrote, as
   "The build ledger" lists, and do no step 7 while it prints a line that starts with "Start
   plan-reviewer" or "Fix the blocking findings". Decide on each report as "Findings" of
   `running-a-workflow` lists. After each start of the planner, do steps 5 and 6 again.
7. Push the build plan, as "Check before each push" lists:

   ```
   <qory> artifact push build-plan <folder>/build-plan.md
   ```

   Then run `step end plan done`, as "The build ledger" lists, with the planner's last
   report, the version that the push stored, and one `--attempt <agent>,planner,thinking`
   per start of the planner in this section, the last 3 when it started more than 3 times,
   where `<agent>` is the name of ${qory:agents/planner} without the prefix of the runtime.
8. When a `deliverable:` or `fix:` step of this session ended done, do "The submission".
   Write no `points.json`, run no verdict command, and do no later step:
   `review-implementation` runs next, and the next round builds the step.

After the push of step 7, end with "The run added to the build plan what <the step> needs,
so the next round can build it." A screen file of step 5 ends the run as step 5 lists. When
the plan does not change, when the third start of the planner or of the reviewer still
leaves a finding, when an agent fails, or when the push fails, run `step end plan failed`, then do step 8, and end with "The run could not change
the build plan for <the step>, so <the step> is not built." `<the step>` is as "A step that
fails" lists it.

The planner and the plan reviewer each start at most 3 times in this section, and the
section adds one `plan` row per session. When the session stops before the push, the next
session starts with the plan as it was and changes it again. After the push, the next
session starts with the changed plan, also after **Run another round**.

## A screen file with no demo

A screen file is a changed file that people see. When no demo criterion covers it, the
acceptance criteria must change before the review can pass. Each case has its paths: those
of the lines of `screens` that start with `needs a demo criterion for a screen change: `, or
the path of the writer's "Blocked:" line.

- **Inside the Files:** a path below a Files cell that ends in `/`, of the deliverable of
  the step, or of any deliverable for a fix: the Files by which `scope <id>` judges the
  step, which `screens <id>` reads too. Go on with the step: it can end done, and the later
  steps run. `review-implementation` runs `screens` on the whole change, and sends the work
  back to the plan for the file, as "Back to the plan" of `running-a-software-workflow`
  lists.
- **Outside the Files:** any other path of a line of `screens` that starts with `needs a
  demo criterion for a screen change: `. The step changed a screen that the build plan does
  not list for it.
  1. Restore each such path as `scope` states it, at the top of the checkout, with
     `<base>` of step 2.4 of "A step":

     ```
     git --literal-pathspecs add -- <path>...
     git --literal-pathspecs restore -s <base> -SW -- <path>...
     ```

     `git add` comes first, so that `git restore` also removes a new file that `<base>`
     does not have. `--literal-pathspecs` reads each path as it is, so that
     `app/[id]/page.tsx` never matches `app/i/page.tsx`. When `git add` exits with 128,
     a path of the line differs from the path of the file, as for a name with a control
     character, and git restored no path: run the two commands for each path alone, and
     leave a path whose `git add` exits with 128 as it is, with the other changes of the
     step. `screens <id>` lists the paths outside the Files first, at most 20: write the
     list of step 2.4 again, and run `screens <id>` again. While it prints a path outside
     the Files that this step 1 has not taken, do this step 1 for those paths.
  2. Run `step end <id> failed --report <folder>/.reports/outside-files.md`, with one
     `--attempt` per start of an attempt of the step. `screens <id>` wrote that file: one
     line `Blocked: needs a file that the plan does not list: <path>` for each such path.
     The restored change is in no commit, so the build ledger keeps the lines for the
     session of `review-implementation`, which sends the work back.
  3. The plan can list the file, so the work goes back to it, as "Back to the plan" of
     `running-a-software-workflow` lists: ask no member, and end as steps 2 and 3 of "A
     criterion that a writer cannot meet, or an answer it cannot follow" list. First run
     `git stash push --include-untracked -- ':/' ':!/.qory'`, as "A step that fails" lists,
     so that the checkout keeps no other change of the step: the end check finds a change
     outside a commit, and qory would commit it after the session.
- **The writer's line** `Blocked: needs a demo criterion for a screen change: <path>`: the
  writer changed no file. End as "A criterion that a writer cannot meet, or an answer it
  cannot follow" lists for its two lines.

## A criterion that a writer cannot meet, or an answer it cannot follow

When the newest report of a developer or the debugger lists a change under "Changed:", do "A
change an agent made" of `running-a-software-workflow` before `step end <id> done`.

A developer or the debugger reports `Blocked: needs a change to criterion <ac-N>: <the change>`
when the step cannot meet that criterion as a member approved it, nor another way, and
`Blocked: needs a change to the answer of <question id>: <what blocks it>` when the step cannot
follow a member's answer to that question, nor meet its intent another way. The writer changed
no file. The plan must change, so the work goes back to it, as "Back to the plan" of
`running-a-software-workflow` lists:

1. Run `step end <id> failed --report <file>`, with that report and one `--attempt` per
   start of an attempt of the step. The build ledger keeps the line of the report for the
   session of `review-implementation`, which records the verdict.
2. Do no later step, and skip "The submission". Each step that ended done has its commit,
   which qory pushes after the session.
3. Start no `questions-writer`, write no `points.json` and run no `<qory> run verdict`: a
   session of this workflow records no request for changes. End with "The build stopped at
   the step <id>, because the plan must change first."

## The submission

Do this section after the last step: at "The end", in "A step that fails", and in "A
change to the build plan". A screen file outside the Files or on a writer's line, a
criterion that a writer cannot meet or an answer it cannot follow, a fourth change to the
build plan in a run, a work item with no
build plan, a withdrawal that fails, a case of "Demo scripts" that ends the run and an end
as "Failures" lists skip it. Skip it also when this session ran no `step end <id> done`,
such as when the first step of the session fails: qory opens a pull request only from the
commits of this run, and a step that an earlier run built, or that this session replayed,
adds none.
<!-- shortcut: a session whose done steps froze no new commit still does "The submission",
and qory's submit step stops on a submission with no commit; skip it by
`qory.start_commits` once qory writes it. -->

1. Start ${qory:agents/submission-writer} in the foreground, as "Starting agents" of
   `running-a-workflow` lists, with the input file's path, `<folder>` and the path of the
   build plan of step 2 of "The order of the run". Check its report,
   `<folder>/.reports/submission-writer-1.md`, as "Check each report" lists.
   A runtime with no tool that starts an agent, a start that fails, a report that still
   fails its check after two fixes and a report whose last word is `blocked` end the run as
   "Failures" of `running-a-workflow` lists. Every step before committed its change, and
   qory pushes those commits, so in place of the line of its case "Any other case", use
   "The run wrote no text of the change, because <the cause>, so qory pushes the commits of
   the steps without it."
2. Run `<skill folder>/checks.cjs report-build --inputs <inputs>`. It writes
   `build-report.md` in `<folder>` and the outbox file
   `<outbox>/pull-request/pull-request.json`, which qory pushes after the session.
   `<outbox>` is the folder in `qory.outbox` of `<inputs>`. On each non-zero exit it
   removes an earlier outbox file.
   - With 0, go on with step 3.
   - With exit 1, a rule of the text broke. Start ${qory:agents/submission-writer} again
     with each line that `report-build` printed quoted, at most twice, check its report as
     step 1 lists, and run `report-build` again after each start. When it still exits with
     1 after the second start, end as "Points" of `running-a-workflow` lists, with one
     `run_again` point: "The change is not ready, because the text of the change still
     breaks the rules for it." Print the first line of `report-build` in your output.
   - With exit 3 and the first line `Build the change in fewer commits`, the list of steps
     is too long for the output. Start no agent: end as "Failures" lists, with that line as
     the cause.
   - With exit 2, 3 or 4, end as "Failures" lists for the checks script, where the step is
     "the build report".
3. Run `<skill folder>/checks.cjs check build-report --inputs <inputs>
   <folder>/build-report.md`. It renders the tables of `build-report.md` again from the
   records and compares each section with the file byte for byte.
   - With exit 1, the tables are the script's, so a difference is a defect: start no agent.
     Run `<skill folder>/checks.cjs report-build --drop --inputs <inputs>`, which
     removes the outbox file of step 2, so that qory's push reads no text of a change that
     is not ready. Then end as "Points" of `running-a-workflow` lists, with one
     `run_again` point: "The change is not ready, because the build report differs from the
     records of the run." Print the first line of the check in your output. When `--drop`
     exits with 3, end as "Failures" lists for the checks script instead.
   - With exit 2, 3 or 4, end as "Failures" lists for the checks script, where the step is
     "the build report".
4. Push `build-report` as "Push only what changed" and "Check before each push" of
   `running-a-workflow` list, with step 3 as the `check`:

   ```
   <qory> artifact push build-report <folder>/build-report.md
   ```

   When the push exits with 4 or fails, run steps 2 and 3 again, then push again, at most
   twice more. When the third push also fails, run
   `<skill folder>/checks.cjs report-build --drop --inputs <inputs>`, so that qory's
   push reads no text of a change whose report was not pushed. Then end with "The run could
   not push its build report." as "Points" of `running-a-workflow` lists. When `--drop`
   exits with 3, end as "Failures" lists for the checks script instead. No agent wrote the
   file, so start no agent to fix it.
5. Go back to "The end", "A step that fails" or "A change to the build plan", whichever
   started this section.

## The end

When every step ended done or replayed, or failed as the fix of a `non-blocking` finding
that step 2 of "A change to the build plan" left, do "The submission", then "The end" of
`running-a-workflow`. In place of its line of the pushed versions, end with "The change is
ready for review: <k> planned changes built, <m> findings fixed, <d> disputed." `<k>` counts
the steps `deliverable:` that this session ended done, and `<m>` and `<d>` the steps `fix:`
that it ended done whose report has the line `Reply: fixed:` or `Reply: disputed:`. Write "1
planned change" and "1 finding" for one. A step `fix:p<N>`, the fix of a feedback point,
counts in neither `<m>` nor `<d>`. When this session ended such a step done, write ", and
<p> points of feedback fixed" before the full stop, with their number as `<p>`, such as "The
change is ready for review: 0 planned changes built, 1 finding fixed, 0 disputed, and 2
points of feedback fixed." Write "1 point of feedback fixed" for one. With no step of these kinds,
end with "The change is ready for review: each planned change was built before this run, and
no finding is open."

`<f>` counts the steps `fix:f<N>` of a `non-blocking` finding that ended failed as step 2 of
"A change to the build plan" lists. When `<f>` is 1 or more, add "<f> non-blocking findings
stay open, because their fix needs a change to the build plan." at the end of that line, or
"1 non-blocking finding stays open, because its fix needs a change to the build plan." for
one. Then a session with no step that `<k>`, `<m>`, `<d>` or `<p>` counts ends with "The
change is ready for review: each planned change was built before this run." and that
sentence.

Commit every change before you end. In each checkout with a change, run these two commands,
with what changed as the message:

```
git add -A -- ':/' ':!/[.]qory' ':!/[.]qory/*'
git -c user.name=qory -c user.email=qory@localhost -c core.hooksPath=/dev/null \
  -c commit.gpgSign=false commit -m "<what changed>" -- ':/' ':!/[.]qory' ':!/[.]qory/*'
```

The commit needs the first two `-c` options where git has no identity. With the other two,
which `freeze` sets too, no hook and no signing key of the checkout stops the commit. Both
commands leave out `.qory` at the top of the checkout, also when it is a link.

When a merge or a cherry-pick is in progress, run `git reset -q` first: a commit of paths
exits with 128 until the merge ends, `git reset -q` ends it and keeps each file, and
`--abort` drops your changes to the merged files.

A commit with a new repository folder, or with a new commit or changed files of a submodule,
fails the scope check of qory's push: the check does not scan the files of a repository
folder or a submodule for keys, so it exits with 1, and qory pushes no commit of the run.

When this session ends without `points.json`, the end check stops the end while a checkout
of `qory.start_commits` has a change that no commit contains, because the full suite and the
review read only committed work. A change is a tracked, staged or untracked file that git
does not ignore, or a submodule whose commit or files changed, outside `.qory/`. The check
prints `Commit these changes, then end the session: the suite and the review read only
committed work.`, then `Not committed:` with at most 20 of the paths and their count. At its
third failed check, the run ends with the point "The Build session ended <n> times with
changes it did not commit, so the suite and the review could not check them."

## Failures

A failure of an agent, a report that the report check still finds fault with after two
fixes, and an exit of the checks script with 2, 3 or 4 end the run as "Failures" of
`running-a-workflow` lists. There, the work is "The change of the step". After
`step begin` and before `step end`, run `step end <id> failed` before you end the run on a
failure. When `step begin` prints "Start no new step", end as "The build ledger" lists.

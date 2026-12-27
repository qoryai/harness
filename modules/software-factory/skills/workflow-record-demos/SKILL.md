---
name: workflow-record-demos
description: Review the film of each approved demo scenario that has no demo evidence for the commit, in a run of the workflow record-demos.
---

# Record demos

This workflow requires subagents. Start no agent but `demo-reviewer`, write nothing in the
checkout, and push and withdraw only `demo-video`, `screenshot` and `demo-evidence`.

Before step 1, load ${qory:skills/run-artifacts}, ${qory:skills/running-a-workflow}, then
${qory:skills/running-a-software-workflow}. There, `<workflow>` is `record-demos`, and in
"Failures", `<output>` stands for "demo evidence". Without one, start nothing and end the
session with "The run could not load the rules it needs, so no demo was filmed.", after you
write it as `{"reason": "<the line>", "module": "<qory.workflow.module of the input file>"}`
to `fault.json` in the folder `qory.outbox` of the input file when that is an absolute path.

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill. `<inputs>` is the input file. `<id>` is a scenario id, such as `scenario-2`. `<V>` is
the newest version of the `demo-script` named `<id>` in `<folder>/index.json` with no
`cancelled` set to `true`.
`<title>` is the `title` in `<folder>/demo-script/<id>/v<V>/<id>.json`. Before the session,
the step `film` filmed each scenario against the app. `<film>` is the folder
`first/film/output/<id>` in the folder that `qory.step_results` of `<inputs>` names: the film
and its frames of `<id>`, and with the evidence `pictures`, its pictures.

## The order of the run

1. Pull, then run `<qory> work-item show`. When it printed no `run.id`, start nothing and
   stop the run as step 3 of "The review" lists, with "No demo was filmed, because the run
   has no id."
2. Run `<skill folder>/checks.cjs film todo`. It prints "To film: <ids>." and "To withdraw:
   <type> <id>, ....", or "none". With 3 and a first line that starts with "End the run,
   and film nothing: ", film nothing, withdraw nothing, and go to "The end". With 1, end the
   session with "The run stopped at the list of demos to film, because its format checks
   could not load.", after you write it as `{"reason": "<the line>", "module":
   "<qory.workflow.module of the input file>"}` to `fault.json` in the folder `qory.outbox`
   of the input file when that is an absolute path.
3. For each `<type> <id>` of "To withdraw", run
   `<qory> artifact push <type> --name <id> --withdraw`. With a failure other than 4, stop
   the run as step 3 of "The review" lists, with "The run could not withdraw the evidence of
   a removed demo scenario."
4. With "To film: none", go to "The end".
5. Do "One scenario" for each `<id>` of "To film", in order, until an end of "A setup
   fault" or "An outside cause", or a stop of "One scenario" or "The review".
6. Do "The end", unless one of these ended the run.

When a call of the checks script exits with 2, is refused, or exits with 3 and no other rule
here, stop the run as step 3 of "The review" lists, with the line of "Failures" for it.

## One scenario

1. Run `<skill folder>/checks.cjs film result <id>`. It prints what the step `film`
   printed for `<id>`, and exits with its status:
   - With 5, the run failed in step `<k>`: go on, with the first line of the output as its
     failure.
   - With 1 or 3 and "Kind: outside" on a line of the output, do "An outside cause".
   - With 1 or 3 and "Kind: setup", do "A setup fault" with the first two lines of the
     output.
   - With any other 1, record the scenario with the class `script`, the first two lines of
     the output as the cause and, after "it failed in step <k>.", `--step <k>`, as step 5
     lists. Push the evidence and go to the next scenario.
2. The frames are `<film>/frames/step-<N>-start.png` and
   `<film>/frames/step-<N>-reached.png`, and each `<film>/frames/step-<N>-before-<A>.jpg`
   that exists, with `<N>` the number of the step, such as `step-3-start.png`. With the
   evidence `pictures`, each picture `<film>/<id>-step-<N>.png` that exists is a frame too.
3. Do "The review".
4. Push the media once, and take the number that the push printed. With `pictures` and no
   "Needs film:" in the report, run `<qory> artifact push screenshot --name <id>
   <film>/<id>-step-*.png`. With `film`, or with `pictures` and "Needs film:" in the report,
   run `<qory> artifact push demo-video --name <id> <film>/<id>.mp4 <film>/<id>.vtt`. Skip
   this step for a run that failed in a step.
5. Run `<skill folder>/checks.cjs film record <id> --review <report> --media <number>`,
   where `<report>` is `<folder>/.reports/demo-reviewer-<n>.md`, with `--film` when step 4
   pushed a film for `pictures`; with no `--media` for a run that failed in a step. For a
   scenario that has no film, run `film record <id> --class <class> --cause "<cause>"`, with
   `--step <k>` for a step. Join the lines of a cause with a space, without the line
   "Kind:". With 1, fix the input that its first line points to and run it again, at most
   twice. When it still exits with 1, stop the run as step 3 of "The review" lists, with
   "The run could not record the demo of "<title>"."
6. Run `<skill folder>/checks.cjs check demo-evidence --inputs <inputs> <folder>/<id>.json`.
   With findings, do the fix in its first line, at most twice. Then push `<qory> artifact
   push demo-evidence --name <id> <folder>/<id>.json`. When a push of steps 4 or 6 is still
   refused after the third attempt, stop the run as "Failures" of `running-a-workflow`
   lists, with "The run could not push its demo evidence."

## The review

1. Run `<skill folder>/checks.cjs notes demo-reviewer`, and count the start with
   `record-demos-<id>-demo-reviewer` as `<name>`, such as
   `record-demos-scenario-2-demo-reviewer`. When `starts` exits with 1, start no reviewer,
   and stop the run as step 3 lists, with "it was tried twice" as the cause.
2. Start ${qory:agents/demo-reviewer} with `<inputs>`, `<folder>`, the scenario id,
   `<folder>/demo-script/<id>/v<V>/<id>.json`, the paths of the frames, the evidence of the
   scenario, and the path of the notes file. For a run that failed in step `<k>`, add the
   line "The run failed in step <k>: <the reason that `film` printed>". Read no
   frame yourself.
3. When its report ends `blocked`, stop the run with "The review of the demo of "<title>"
   did not finish: <the cause>.": write it as the `reason` in `<folder>/fault.json`, and run
   `end`, as "To stop the run with a line" of `running-a-workflow` lists. Write no
   `points.json`, and run no verdict command. Word the cause as "Any other case" there lists.
4. When the report has "Needs film:" and the evidence is `pictures`, start no reviewer
   again: steps 4 and 5 of "One scenario" push the film and record it from this report.
5. When the report has a failed step with the class `setup`, do "A setup fault" with the
   finding of the first failed step, and record the scenario with its step `<k>`.

## A setup fault

1. For each scenario of "To film" with no demo evidence of this run, run
   `film record <id> --class setup --cause "<cause>" --step 1` (the step `<k>` of a review),
   and check and push it as "One scenario" step 6 lists. The cause is the first two lines of
   the output of `film result`. For a review, it is the text of the report's line "Cause:", or
   with none the finding.
2. For `film result`, write the film point. For a review, write `<folder>/points.json` as
   "Points" of `running-a-workflow` lists, with one `run_again` point, whose `text` is "The
   demo of <id>, "<title>", failed in step <k> in the setup: <the finding in plain words>.",
   and its `fix` "Make the app start in the state that the demo scenario starts from."
3. Run `<qory> run verdict changes-requested --points <folder>/points.json`, after
   `check points`.
4. End with one line: "Setup failed, so <k> demo scenarios have no film: <ids>. <First
   line of the cause> Repair: <the fix>." The cause and the fix are those of step 2, or for
   `film result` the first two lines of the output and its first line. Cut it to 500 characters.
   With one scenario, write "1 demo scenario has no film". The `<ids>` are the scenarios of
   "To film" that have no film pushed, joined by ", ".

## The film point

Write `<folder>/points.json` as "Points" of `running-a-workflow` lists, with one
`run_again` point for the scenario `<id>` that failed. Its `text` is "The run could not film
<id>, "<title>", because <the cause in plain words>." Its `fix` is the first line of the
output up to the comma or its final period, with a period, such as "Add ffmpeg to the dev
container." For a fix "Add AGENT_<name> ...", take `<name>` whole from the line "the
variable <name> has no value".

## An outside cause

1. When the first line of the output starts with "Add AGENT_", a workspace variable has no
   value: write the film point.
2. Then run `<qory> run verdict escalate --points <folder>/points.json`, after `check
   points`, and end with the text of the point.
3. With any other first line, such as "Add ffmpeg to the dev container", the fix is in Qory:
   write no point, and stop the run as "Failures" of `running-a-workflow` lists, with the
   text that the film point would have.

## The end

Run `<qory> run verdict passed` as the last command, also when a scenario failed.

End with one line, in this form: "Filmed <k> demo scenarios: <m> passed, <n> failed.
Failed: <ids>." With nothing to film, "No demo scenario needs a film, because each has
evidence for this commit." When `film todo` printed "End the run, and film nothing: ",
"Accept the demo scenarios at their gate, or answer the open question about them. No demo
scenario was filmed, because no version of them is accepted yet."
Leave out "Failed:" when none failed. With one scenario, write "1 demo scenario". When the
run withdrew evidence, add "Withdrew the evidence of <ids>."

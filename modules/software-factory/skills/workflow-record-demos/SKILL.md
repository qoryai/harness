---
name: workflow-record-demos
description: Review the film of each approved demo scenario that has no demo evidence for the commit, in a run of the workflow record-demos.
---

# Record demos

This workflow requires subagents. Start no agent but `demo-reviewer`, write nothing in the
checkout, push only `demo-video` and `demo-evidence`, and withdraw only these and
`screenshot`.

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
the step `film` filmed the scenarios against the app. `<films>` is the folder
`first/film/output` in the folder that `qory.step_results` of `<inputs>` names: `demo.mp4`,
the one film of all scenarios, and the frames of `<id>` in `<id>/frames/`.

## The order of the run

1. Pull, then run `<qory> work-item show`, and no `checks.cjs fixes`. When it printed no
   `run.id`, start nothing and stop the run as step 3 of "The review" lists, with "No
   demo was filmed, because the run has no id."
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
5. Do "The scripted runs".
6. Do "The review" for each `<id>` of "To film", and start these agents side by side. Once
   all their reports are in, do "The demos that failed" for the scenarios with a failed
   step, if any.
7. Run `<qory> artifact push demo-video --name demo <films>/demo.mp4 <films>/demo.vtt` once.
   `<number>` is the version that it prints.
8. For each `<id>`, run `<skill folder>/checks.cjs film record <id> --review <report> --media
   <number>`, then do "The evidence".
9. Do "The end", unless another section ended the run.

When a call of the checks script is refused or exits with 2, and the second try that "Failures"
of `running-a-workflow` lists does too, or when a call exits with 3 and no other rule here,
stop the run as step 3 of "The review" lists, with the line of "Failures" for it. When a push
of the film or of demo evidence is still refused after the third attempt, stop the run as
"Failures" of `running-a-workflow` lists, with "The run could not push its demo evidence."

## The scripted runs

Run `<skill folder>/checks.cjs film result <id>` for each `<id>` of "To film". It prints what
the step `film` printed for `<id>`, and exits with the status of the step. After exit 0 come
the lines "What the scenario shows:". Then take the first of these that is true:

1. An output has "Kind: outside" on a line: do "An outside cause" for the first one.
2. An exit is 1, or an output has "Kind: setup" on a line: start no reviewer, and do "The demos
   that failed" for each scenario with such an exit or output.
3. Go on with the reviews.

## The evidence

1. When `film record` exits with 1, fix the input that its first line points to and run it
   again, at most twice. When it still exits with 1, stop the run as step 3 of "The review"
   lists, with "The run could not record the demo of "<title>"."
2. Run `<skill folder>/checks.cjs check demo-evidence --inputs <inputs> <folder>/<id>.json`.
   With findings, do the fix in its first line, at most twice. Then push `<qory> artifact
   push demo-evidence --name <id> <folder>/<id>.json`.

## The review

1. Do this step for every `<id>`, in the order of "To film", before the first start. Run
   `<skill folder>/checks.cjs notes demo-reviewer`, and count the start with
   `record-demos-<id>-demo-reviewer` as `<name>`, such as
   `record-demos-scenario-2-demo-reviewer`. `<report>` is
   `<folder>/.reports/demo-reviewer-<n>.md`, with another `<n>` for each start: the first
   gets the number after the agent's last report in this run, or 1, and each later start the
   next number. When `starts` exits with 1, start no reviewer for this `<id>`: its review
   did not finish, with "it was tried twice" as the cause.
2. Start ${qory:agents/demo-reviewer} with `<inputs>`, `<folder>`, the scenario id,
   `<folder>/demo-script/<id>/v<V>/<id>.json`, the paths of the frames, the lines "What the
   scenario shows:" unchanged, and the path of the notes file. The frames are
   `step-<N>-start.png`, `step-<N>-reached.png` and each `step-<N>-before-<A>.jpg` that
   exists, in `<films>/<id>/frames/`, with `<N>` the number of the step, such as
   `step-3-start.png`. Read no frame yourself. After each report, run
   `<skill folder>/checks.cjs report demo-reviewer <report>`, as "Check each report" of
   `running-a-workflow` lists. A review whose report ends `blocked` did not finish.
3. When a review did not finish, wait for the other reports. With a failed step in one of
   them, do "The demos that failed". With none, stop the run with "The review of the demo of
   "<title>" did not finish: <the cause>.", for the first such scenario in the order of "To
   film": write it as the `reason` in `<folder>/fault.json`, and run `end`, as "To stop the
   run with a line" of `running-a-workflow` lists. Write no `points.json`, and run no
   verdict command. Word the cause as "Any other case" there lists.

## The demos that failed

Push no film.

1. For each scenario that failed, run one of these with `<skill folder>/checks.cjs`, then do
   "The evidence":
   - After a review: `film record <id> --review <report>`.
   - With "Kind: setup": `film record <id> --class setup --cause "<cause>" --step 1`, with the
     first two lines of the output, joined with a space, as `<cause>`.
   - Else: `film record <id> --class product --cause "<cause>" --step <k>`, with the second
     line of the output as `<cause>`, and `<k>` from "it failed in step <k>.". When the first
     line starts with "Change the Action", the class is `script`.
2. Write `<folder>/points.json` as "Points" of `running-a-workflow` lists, with these
   `run_again` points:
   - One for each scenario for which `film record` printed a line "Point: <text>": its `text`
     is `<text>`, unchanged.
   - With "Kind: setup", the film point, once, for the first scenario with it.
   - For each review with the class `setup`, one with the `text` "The demo of <id>,
     "<title>", failed in step <k> in the setup: <the finding in plain words>.", and the
     `fix` "Make the app start in the state that the demo scenario starts from."
3. Run `<qory> run verdict changes-requested --points <folder>/points.json`, after
   `check points`.
4. End with the line "<k> of <n> demo scenarios failed: <ids>.", with `<n>` the scenarios of
   "To film". For the first setup fault, add "<First line of the cause> Repair: <the fix>.",
   with the `fix` of its point. Cut it to 500 characters.

## The film point

The film point is one `run_again` point in `<folder>/points.json`, as "Points" of
`running-a-workflow` lists, for the scenario `<id>` that failed. Its `text` is "The run could
not film <id>, "<title>", because <the cause in plain words>." Its `fix` is the first line of
the output up to the comma or its final period, with a period, such as "Add ffmpeg to the dev
container." For a fix "Add AGENT_<name> ...", take `<name>` whole from the line "the
variable <name> has no value".

## An outside cause

1. When the first line of the output starts with "Add AGENT_", a workspace variable has no
   value: write the film point. When it starts with "Install", write one `run_again` point
   whose `text` is that line, with no `fix`.
2. Then run `<qory> run verdict escalate --points <folder>/points.json`, after `check
   points`, and end with the text of the point.
3. With any other first line, such as "Add ffmpeg to the dev container", the fix is in Qory:
   write no point, and stop the run as "Failures" of `running-a-workflow` lists, with the
   text that the film point would have.

## The end

Run `<qory> run verdict passed` as the last command.

End with the line "Filmed <k> demo scenarios: all passed." With nothing to film, "No demo
scenario needs a film, because each has evidence for this commit." When `film todo` printed
"End the run, and film nothing: ", "Accept the demo scenarios at their gate, or answer the
open question about them. No demo scenario was filmed, because no version of them is accepted
yet." With one scenario, write "Filmed 1 demo scenario: it passed." When the run withdrew
evidence, add "Withdrew the evidence of <ids>."

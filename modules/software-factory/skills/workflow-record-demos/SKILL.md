---
name: workflow-record-demos
description: Film each approved demo scenario that has no demo evidence for the commit, in a run of the workflow record-demos.
---

# Record demos

This workflow requires subagents. Start no agent but `demo-reviewer`, write nothing in the
checkout, and push and withdraw only `demo-video`, `screenshot` and `demo-evidence`.

Before step 1, load ${qory:skills/run-artifacts}, ${qory:skills/running-a-workflow}, then
${qory:skills/running-a-software-workflow}. There, `<workflow>` is `record-demos`, and in
"Failures", `<output>` stands for "demo evidence". Without one, start nothing and end with
"The run could not load the rules it needs, so no demo was filmed."

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill. `<inputs>` is the input file. `<id>` is a scenario id, such as `scenario-2`, and
`<N>` its number. `<V>` is the newest version of
the `demo-script` named `<id>` in `<folder>/index.json` with no `cancelled` set to `true`.
`<title>` is the `title` in `<folder>/demo-script/<id>/v<V>/<id>.json`. Run each call of
`preflight` and `film` with a tool timeout of at least 600 s.

## The order of the run

1. Pull, then run `<qory> work-item show`. When it printed no `run.id`, start nothing and
   end as "Failures" lists, with "No demo was filmed, because the run has no id."
2. Run `<skill folder>/checks.cjs film todo`. It prints "To film: <ids>." and "To withdraw:
   <type> <id>, ....", or "none". With 3 and a first line that starts with "End the run,
   and film nothing: ", film nothing, withdraw nothing, and go to "The end". With 1, end as
   "Points" lists, with "The run stopped at the list of demos to film, because its format
   checks could not load."
3. For each `<type> <id>` of "To withdraw", run
   `<qory> artifact push <type> --name <id> --withdraw`. With a failure other than 4, end
   as "Failures" lists, with "The run could not withdraw the evidence of a removed demo
   scenario."
4. With "To film: none", go to "The end".
5. Run `<skill folder>/checks.cjs preflight --inputs <inputs>`. With 1, it wrote
   `<folder>/points.json`, and each finding has the line "Kind: outside" or "Kind: setup":
   - When one finding has "Kind: outside", do "An outside cause" with those points.
   - Otherwise do "A setup fault" with the first finding. Its cause and repair are the
     `text` and the `fix` of the point whose `fix` is the text after "The fix of its
     point:" in the finding.
6. Do "One scenario" for each `<id>` of "To film", in order, until an end of "A setup
   fault" or "An outside cause".
7. Do "The end".

## One scenario

1. Run `<skill folder>/checks.cjs film <id> --inputs <inputs>`:
   - With 4, run `<skill folder>/checks.cjs film recode <id>`, and take its status as
     that of `film`.
   - With 5, the run failed in step `<k>`: go on, with the first line of the output as its
     failure.
   - With 1 or 3 and "Kind: outside" on a line of the output, do "An outside cause".
   - With 1 or 3 and "Kind: setup", do "A setup fault" with the first two lines of the
     output.
   - With any other 1, record the scenario with the class `script`, the first two lines of
     the output as the cause and, after "it failed in step <k>.", `--step <k>`, as step 5
     lists. Push the evidence and go to the next scenario.
2. With the evidence `film`, run `<skill folder>/checks.cjs film frames <id>`; with 3 and
   "Kind: outside", do "An outside cause". With the evidence `pictures`, the pictures
   `<folder>/.film/<id>/<id>-step-<N>.png` are the frames.
3. Do "The review".
4. Push the media once, and take the number that the push printed: with `film`, `<qory>
   artifact push demo-video --name <id> <folder>/.film/<id>/<id>.mp4
   <folder>/.film/<id>/<id>.vtt`; with `pictures`, `<qory> artifact push screenshot --name
   <id> <folder>/.film/<id>/<id>-step-*.png`. Skip this step for a run that failed in a
   step.
5. Run `<skill folder>/checks.cjs film record <id> --review <report> --media <number>`,
   where `<report>` is `<folder>/.reports/demo-reviewer-<n>.md`; with no `--media` for a run
   that failed in a step. For a scenario that has no film, run
   `film record <id> --class <class> --cause "<cause>"`, with `--step <k>` for a step. Join
   the lines of a cause with a space, without the line "Kind:". With 1, fix the input
   that its first line points to and run it again, at most twice, then end as "Failures"
   lists.
6. Run `<skill folder>/checks.cjs check demo-evidence --inputs <inputs> <folder>/<id>.json`.
   With findings, do the fix in its first line, at most twice. Then push `<qory> artifact
   push demo-evidence --name <id> <folder>/<id>.json`. When a push of steps 4 or 6 is still
   refused after the third attempt, end with "The run could not push its demo evidence."
   and record no verdict.

## The review

1. Run `<skill folder>/checks.cjs notes demo-reviewer`, and count the start with
   `record-demos-<N>-demo-reviewer` as `<name>`. When `starts` exits with 1, end as for
   `blocked`.
2. Start ${qory:agents/demo-reviewer} with `<inputs>`, `<folder>`, the scenario id,
   `<folder>/demo-script/<id>/v<V>/<id>.json`, the paths of the frames, the evidence of the
   scenario, and the path of the notes file. For a run that failed in step `<k>`, add the
   line "The run failed in step <k>: <the reason that `film` printed>". Read no
   frame yourself.
3. When its report ends `blocked`, end as "Failures" lists, with "The review of the frames
   of <id>, "<title>", did not finish: <the cause>.", with the cause as "Any other case" of
   "Failures" of `running-a-workflow` lists.
4. When the report has "Needs film:" and the evidence is `pictures`, run
   `film <id> --film --inputs <inputs>` as step 1 of "One scenario", then step 2 and this
   section again.
5. When the report has a failed step with the class `setup`, do "A setup fault" with the
   finding of the first failed step, and record the scenario with its step `<k>`.

## A setup fault

1. Run the call that found the first setup fault of the run again, once, with the review
   after `film <id>` for a review. When it passes, go on.
2. For each scenario of "To film" with no demo evidence of this run, run
   `film record <id> --class setup --cause "<cause>" --step 1` (the step `<k>` of a review),
   and check and push it as "One scenario" step 6 lists. The cause is the first two lines of
   the output of `film`, the `text` of the point of `preflight`, or the review's finding.
3. For `preflight`, keep its `<folder>/points.json`. For `film`, write the film point. For
   a review, write `<folder>/points.json` as "Points" of `running-a-workflow` lists, with
   one `run_again` point, whose `text` is "The demo of <id>, "<title>",
   failed in step <k> in the setup: <the finding in plain words>.", and its `fix` "Make the
   app start in the state that the demo scenario starts from."
4. Run `<qory> run verdict changes-requested --points <folder>/points.json`, after
   `check points`.
5. End with one line: "Setup failed, so <k> demo scenarios have no film: <ids>. <First
   line of the cause> Repair: <the fix>." The cause and the fix are those of step 3, or for
   `film` the first two lines of the output and its first line. Cut it to 500 characters.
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

A first line that starts with "Give the dev container more" gets one retry in the run: run
the same call again, once. When it passes, go on. When it fails again, do the steps below.

1. For `film`, write the film point.
2. Run `<qory> run verdict escalate --points <folder>/points.json`, after `check points`,
   and end with the text of the point.

## The end

Run `<qory> run verdict passed` as the last command, also when a scenario failed.

End with one line, in this form: "Filmed <k> demo scenarios: <m> passed, <n> failed.
Failed: <ids>." With nothing to film, "No demo scenario needs a film, because each has
evidence for this commit." When `film todo` printed "End the run, and film nothing: ",
"Accept the demo scenarios at their gate, or answer the open question about them. No demo
scenario was filmed, because no version of them is accepted yet."
Leave out "Failed:" when none failed. With one scenario, write "1 demo scenario". When the
run withdrew evidence, add "Withdrew the evidence of <ids>."

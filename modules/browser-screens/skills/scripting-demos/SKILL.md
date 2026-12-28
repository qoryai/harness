---
name: scripting-demos
description: "Write, run and freeze the demo script of each approved demo scenario, in a Build run of implement-plan."
---

# Scripting demos

The words `<qory>`, `<folder>` and `<inputs>` mean what they mean in
`workflow-implement-plan`. `<skill folder>` is the folder of the skill `running-a-workflow`,
not the folder of this skill. Run each call of `preflight` and `demo run` with a tool
timeout of at least 600 s, alone in its call.

Give the line "Working folder: read" at each start of `check-reviewer`.

The last line of `demo check` that starts with "Write the demo script of" lists the
scenarios with no script, in order, and the version `<S>` of the demo scenarios.
`<scenarios>` is `<folder>/demo-scenarios/main/v<S>/demo-scenarios.md`. Do "For each
scenario" for each scenario of that list, then for each other scenario that a fault line or
a line "Start check-reviewer" is about.
A fault line of `demo check` is a line before its last line that starts at column 0 and
starts with none of "Start check-reviewer", "Start no developer", "Give the developer", "Fix
no finding" and "Load the skill".

## For each scenario

A change of a script after its first pass of `demo run` is a correction, at most 2 per
scenario. Do these steps for one scenario `<id>` before the next. `<step>` is `script:<id>`
for its first script, and `script:<id>#<k+1>` for a correction, where `<k>` is the number of
done steps `script:<id>`, `script:<id>#2` and `script:<id>#3` in
`<folder>/.reports/build-ledger.json`.

With `<k>` 3, the script has no correction left: start no author and go on with the next
scenario, unless a line of `demo check` for `<id>` starts with "Push the frozen script".

When the line of `demo check` for `<id>` starts with "Start check-reviewer", do step 1, then
go on from step 5. When it starts with "Push the frozen script", copy the pushed file
`<folder>/demo-script/<id>/v<N>/<id>.json`, with the largest `<N>`, to
`<folder>/.demo/<id>.json`, do step 1, and go on from step 5 on that copy, as the step that
the line names.

Before the first start of the demo author, run `<skill folder>/checks.cjs demo surface`
once. Give the author its line "What a demo can show:" and the lines under it, unchanged, at
each start; with exit 1, give none.

1. Run `<skill folder>/checks.cjs step begin <step> implement-plan --inputs <inputs>
   <scenarios>` once per `<step>`. With "Replay", go to the next scenario.
2. Run `<skill folder>/checks.cjs notes browser-demo-author`, with no `--files`.
3. Start ${qory:agents/demo-author} with the input file's path, `<folder>`, the path of
   the build plan that the run started with, the run's number, the notes, `<id>`, the path
   of `<scenarios>`, the path `<folder>/.demo/<id>.actions.json`, where it writes its
   file, and the lines "What a demo can show:".
   For a correction, add the path of the script that passed,
   `<folder>/demo-script/<id>/v<N>/<id>.json` with the largest `<N>`, and each line of
   `demo check` or `demo run` that asked for it. A report with `blocked`, and a start that
   fails, end the step with `step end <step> failed`, then end the run as "Failures" of
   `running-a-workflow` lists, with "The demo script of <id>, <the title>" as the work and
   "demo script" as `<output>`.
4. Run `<skill folder>/checks.cjs demo write <id>`. When its last line starts with "Wrote
   .demo", `.demo/<id>.json` is built. With the last line "Wrote no demo script." and a
   first line "Fix the scenario", run `step end <step> failed`, and end as "Failures"
   lists, with that line's cause. With that last line and another first line, do "Start
   the author again". With 1, run `step end <step> failed`, and end as "Failures" lists.
5. Run `<skill folder>/checks.cjs demo check <id> --inputs <inputs>`, and take only the
   lines about `<id>`.
   - With a fault line that starts with "Keep the script of": when a line starts with
     "Push the frozen script", push the file of the frozen script again, then do this step
     again. Otherwise run `step end <step> failed`, and go on with the next scenario.
   - With another fault line, the first line of each fault is the fix: do "Start the author
     again", with those lines.
   - With 1, run `step end <step> failed`, and end as "Failures" lists.
   - With no fault line, run `<skill folder>/checks.cjs step end <step> done` for the path of
     the review file, and count the start: for the first review of `script:<id>`, `starts
     <run> implement-plan-check-reviewer-<id> 1`; with 1, and for any other review,
     `starts <run> implement-plan-<id>-check-reviewer 2`, such as
     `implement-plan-scenario-2-check-reviewer`. For the review of a change after a failed
     `demo run` or review of its frames, it is only `starts <run>
     implement-plan-check-reviewer-<id>-run-<k> 7`. When a `starts` but the first exits with
     1, run `step end <step> failed`, and stop the run with the line of "Any other case" of
     "Failures". Start ${qory:agents/check-reviewer} with the input file's path, `<folder>`,
     the run's number, the notes, the path of `<scenarios>`, `<folder>/.demo/<id>.json`, and
     the path of the review file. For `script:<id>`, add the line "Review the first demo
     script" and `<id>`; for a correction, the line "Review the change to a demo script" and
     the path of the script that passed. With `blocked`, run `step end <step> failed`, and
     end as "Failures" lists. Run the same `step end` again for the review file, and do no
     step 6 to 9 while it prints a line that starts with "Start check-reviewer" or "Fix the
     blocking findings". With `changes-needed` and only non-blocking findings, after a
     `starts` of `implement-plan-<id>-check-reviewer 2` or of
     `implement-plan-check-reviewer-<id>-run-<k> 7` in this follow printed "This is the last
     start.", go on to step 6 with the script as reviewed. With any other `changes-needed`,
     do "Start the author again", with each finding quoted. Review a script that changes
     after its review again.
6. Run `<skill folder>/checks.cjs check demo-script --inputs <inputs>
   <folder>/.demo/<id>.json`. With findings, run `step end <step> failed`, and end as
   "Failures" lists, with the first line that `check` printed as the cause.
7. Before the first run of a script in this session, run
   `<skill folder>/checks.cjs preflight --inputs <inputs>` once, until it exits with 0.
   - With 1 and a last line that starts with "The run stopped at", `preflight` wrote
     `fault.json`: run `step end <step> failed`, and end as `running-checks` lists for it.
   - With any other 1, run `step end <step> failed`, run
     `check points` on the `points.json` that it wrote, and end the run with those points,
     as "Points" of `running-a-workflow` lists.
   - With 3, run `step end <step> failed`, and stop the run as "Failures" of
     `running-a-workflow` lists, with "The run stopped at the app check, because <cause>.",
     with the cause from the line `Cause:`.
8. Run `<skill folder>/checks.cjs demo run <id> --inputs <inputs>`. When its last line
   ends with the sha256 of the script, keep it. When its last line says "it failed in", do
   "Start the author again", with the first line quoted. With 3, run `step end <step>
   failed`, and end as "Failures" lists for the checks script. When it prints "The frames of
   each step are in <frames>.", do "The frames of a demo" of `workflow-implement-plan`:
   - With each step passed, go on with step 9.
   - With `Class: script`, do "Start the author again", with the lines of the failed steps and
     the line "Cause:" quoted.
   - With `Class: product`, do "A defect that a demo shows" of `workflow-implement-plan`,
     which does steps 9 and 10.
   - With `Class: setup`, run `step end <step> failed`, and end as "Points" lists, with the
     line of "Any other case" of "Failures" and the first finding as the cause.
9. Run `<skill folder>/checks.cjs step end <step> done` once more. With a line that starts
   with "Start check-reviewer" or "Fix the blocking findings", go back to step 5.
   Otherwise push the script:

   ```
   <qory> artifact push demo-script --name <id> <folder>/.demo/<id>.json
   ```

   When the push exits with 4 or fails, run step 6 again, then push again, at most twice
   more. When the third push also fails, run `step end <step> failed`, and stop the run as
   "Failures" lists, with "The run could not push the demo script of <id>, <the title>."
10. Run `<skill folder>/checks.cjs step end <step> done --script-sha256 <sha256>` with the
    sha256 of step 8, `--report` with the path of the demo author's last report, or the file
    that "A defect that a demo shows" names, and one
    `--attempt browser-demo-author,demo-author,balanced` per start of the author. With a
    line that starts with "Run demo run", do steps 8 to 10 again, once; with that line
    again, run `step end <step> failed`, and stop the run with the line of "Any other case"
    of "Failures".

## Start the author again

Start the demo author again with each line that the check printed, quoted, the path of its
last report and the path of its file, and tell it to fix only those lines. Then go on from
step 4. For one script before its first push, or for one correction, start it at most:

- twice for the lines of `demo write`, `demo check` and the review. When the script still
  breaks a rule after that, run `step end <step> failed`, and end as "Failures" lists, with
  the cause "its actions still break the rules for a demo script after two fixes".
- five times more for a failed `demo run` or review of its frames. When it still fails after
  that, run `step end <step> failed`, and end as "Points" lists, with the line of "Any other
  case" of "Failures" and the cause "its demo still fails after five fixes".

When every scenario has its script, go back to step 3 of "Demo scripts" of
`workflow-implement-plan`.

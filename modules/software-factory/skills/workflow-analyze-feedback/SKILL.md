---
name: workflow-analyze-feedback
description: "Orchestrate the sort of a person's feedback, and send the work item back to Build when Build has work to do."
---

# Analyze feedback

This workflow requires subagents.

Before step 1, load ${qory:skills/run-artifacts}, ${qory:skills/running-a-workflow}, then
${qory:skills/running-a-software-workflow}. There, `<output>` is `feedback`, `<workflow>` is
`analyze-feedback`, and in "Failures", `<output>` stands for "feedback". Without one, push
nothing and end the session with "The run could not load the rules it needs, so it pushed
no feedback.", after you write it as `{"reason": "<the line>", "module":
"<qory.workflow.module of the input file>"}` to `fault.json` in the folder `qory.outbox` of
the input file when that is an absolute path. No loop runs this workflow, so an end through
"Points" records `escalate`.

`<folder>` is the artifact folder that the pull prints. `<skill folder>` is the folder of
the skill `running-a-workflow`, not the folder of this skill.

Give the line "Working folder: read" at each start of the feedback triager, the spec writer,
the scenario writer, the questions writer and the reply writer.

## The order of the run

Before each command that records a verdict, do "Replies to comments" of
`running-a-software-workflow`, also where a step says to start no agent or push nothing.
The reasons are the triager's list "Left out:" and each list "Already so:". Skip it at "The
start of the work".

1. Pull, then run `<qory> work-item show`, and no `checks.cjs fixes`. When its `stage.id`
   is null and `<skill folder>/checks.cjs stage-ids` prints a line "Stage:", do "The start
   of the work" in place of steps 2 to 10.
2. Run `<skill folder>/checks.cjs feedback open`. It prints one JSON line per source that no
   run sorted, each followed by lines such as "Words of <id>: <words>", and a last line that
   starts with "Open feedback:".
   - With a JSON line or a line "Not asked:", go on.
   - With none of those lines and a line "Waiting for an answer:", start no agent, and do
     "Questions with no answer".
   - With none of those three lines: when the `writer.run_id` of the newest `feedback` in
     `index.json` is the `run.id` of `work-item show`, or `<skill folder>/checks.cjs feedback
     points` prints a JSON line, start no agent, and go to step 9; otherwise start no agent,
     push nothing, and run `feedback build` as step 10 lists: an earlier run may have sorted
     fixes that Build has not built. End with "The run sent the open fixes back to Build."
     for "Build: needed", else with "The run found no new feedback, so it changed
     nothing."
   - With 2 or 3, end as "Failures" lists for the checks script.
3. Start ${qory:agents/feedback-triager} with the input file's path, the artifact folder,
   the run's number, each line that step 2 printed, unchanged, and any finding to fix.
   Before each start, run
   `<skill folder>/checks.cjs starts <run> analyze-feedback-1-feedback-triager 2`. Right
   before the first, copy the newest `feedback`, unless its file is at the top of `<folder>`.
   Also then, for each line "Spot of" with a `file`, run
   `<qory> artifact pull <type> --version <N>` with the type and the version on it.
4. With sources, run `<skill folder>/checks.cjs check feedback --inputs <input file>
   <folder>/feedback.json`. With findings, start the triager again with every line quoted,
   then check again. Before a start for a finding "Add the source <id> to feedback.json.",
   run `<qory> artifact pull questions` and `feedback open`, and give the triager its lines
   too. At the third check with findings, or when `starts` exits with 1, push nothing and do
   "Feedback that cannot be sorted".
5. When the triager's list "What only a person can settle" has an item, start
   ${qory:agents/questions-writer} with the input file's path, the artifact folder, the
   run's number and the triager's two lists. Then run
   `<skill folder>/checks.cjs check questions --inputs <input file>
   <folder>/questions.json`, and fix its findings as "Check before each push" lists. When
   `check` still has findings after the writer's second start, push nothing and do
   "Feedback that cannot be sorted".
6. With sources, start ${qory:agents/reply-writer} with the input file's path, the artifact
   folder, the run's number, the path `<folder>/feedback.json`, the ids of its new points,
   and the ids of the questions. For each new point with the sort `outside`, also give it
   the line "<id>: the Fast track does not build this request." Then run the check of step
   4 again. A finding on a `reply` goes to the reply writer, one on a question to the
   questions writer, and any other to the triager; when the triager adds points then, start
   the reply writer again with their ids.
7. With sources, push the feedback:
   `<qory> artifact push feedback <folder>/feedback.json`.
8. When step 5 wrote questions, take the time with `--into <folder>/questions.json`, and
   with no source, with no type and number. Then run
   `<qory> artifact push questions <folder>/questions.json`.
9. Run `<qory> artifact pull`, then `<skill folder>/checks.cjs feedback points`. Keep `<k>`,
   the number of its lines that start with "Fix first:". With a JSON line, a group of
   criterion changes, do "Criterion changes" before step 10. With 2 or 3, end as "Failures"
   lists for the checks script.
10. Run `<skill folder>/checks.cjs feedback open` again. With a line "Not asked:", end as
    "Failures" lists for a step after the push. With a line "Waiting for an answer:", or an
    `answer` point that "Criterion changes" kept, do "Questions with no answer", with those
    points too. Otherwise run `<skill folder>/checks.cjs feedback build`; with 2 or 3, end
    as "Failures" lists. As the last command, run `<qory> run verdict changes-requested` for
    its line "Build: needed", which sends the work item back to Build, else `<qory> run
    verdict passed`. End with "The run sorted the feedback: <k> to fix in Build."

## The start of the work

1. Run `<skill folder>/checks.cjs feedback open`. With a `commit` in `qory.branch_base`,
   `<diff>` is the path on the last line of
   `<skill folder>/checks.cjs diff --from <commit>`, else `none`.
2. Start the triager as step 3 of "The order of the run" lists, with those lines, "Pick the
   start:", each "Stage:" line and "Diff: <diff>".
3. Check, reply to and push any feedback as steps 4, 6 and 7 there list.
4. With an `<id>` and `<reason>` under the triager's "Start:", run
   `<qory> run verdict passed --stage <id> --stage-reason "<reason>"`; after a failure, fix
   the flags and run it once more. End with "The work starts at <name>. <reason>", with the
   stage's name. With none, stop the run as "Failures" lists, with "The run could not pick
   where the work starts."

## Criterion changes

Each JSON line is a group: the points of one source for one output, with its `decision`
(the source id), its `output`, `acceptance-criteria` or `demo-scenarios`, and, when they
apply, `adds`, the id of a criterion that the answer adds, `record`, the ids of the
criteria whose change the member must see, and `waiting`. Take the groups
one at a time, in the order of the lines. `<writer>` is ${qory:agents/spec-writer} for
`acceptance-criteria` and ${qory:agents/scenario-writer} for `demo-scenarios`. `<reviewer>`
is ${qory:agents/spec-reviewer} or ${qory:agents/scenario-reviewer}. `<file>` is
`acceptance-criteria.json` or `demo-scenarios.md`.

The note is the member's consent to the change that it asks for, also when the criteria are
locked. Write that change, and ask the member only when the words leave a real choice open or
contradict each other.

Before the first start of `<writer>` for a group, run `<qory> artifact pull <output>`, and
copy the newest `<output>`.

Before the first start of the scenario writer, run `<skill folder>/checks.cjs demo surface`
once. Also give the writer and the reviewer its line "What a demo can show:" and the lines
under it, unchanged, at each start; with exit 1, give none.

1. Skip a group with `waiting`.
2. When the group has `adds`, run `<skill folder>/checks.cjs feedback amended <output>
   --decision <decision>` before the writer starts. With a first line that starts with
   `Push version <N> again with --decision <decision>`, start no writer, and run
   `<qory> artifact push acceptance-criteria
   <folder>/acceptance-criteria/main/v<N>/acceptance-criteria.json --decision <decision>`,
   also when nothing changed. Then end as "Points" lists, with each `answer` point of this
   section and one `run_again` point: "The new criterion that the answer adds has an id that
   the acceptance criteria already use, so the run added no criterion."
3. Start `<writer>` with the input file's path, the artifact folder, the run's number, the
   line "A change from a person's feedback:" and the group's JSON line after it, unchanged,
   and no other source or note.
4. Run `<skill folder>/checks.cjs feedback amended <output> --decision <decision>`, with
   `--same <id>` for each point on the writer's list "Already so:". Each line before its
   last line that starts at column 0 is a finding. With a finding, start the writer again
   with each finding quoted, at most twice, then run `feedback amended` again. When it still
   prints a finding, push nothing for the group, and stop the run as "Failures" lists, with
   the line of "A change that the run could not write". With 2 or 3, end as "Failures" lists
   for the checks script.
5. Run `check <output>` as "Check before each review" lists; after each start of the writer
   for it, do step 4 again. Count the start of `<reviewer>` with
   `analyze-feedback-<n>-<reviewer>-<decision>` as `<name>`, and start it with the input
   file's path, the artifact folder, the run's number, the line "A change from a person's
   feedback:" and the group's JSON line after it, and the writer's list "Already so:". With
   a finding, start the writer with each finding quoted, then do step 4 and this step again.
   When `starts` exits with 1, or a finding stays after the second start, do "A change that
   the run could not write".
6. For each id under `record`, but none on the list "Already so:", do "A change an agent
   made" of `running-a-software-workflow` with the kind `criterion`, push the questions, and
   pull. For a removed criterion, "Record:" is "AC-3 is withdrawn.", and "Why:" is "You
   asked to remove its test.", or what else the member asked for. For a reworded one,
   "Record:" is what changed, and "Why:" is what the member asked for.
7. Push once with the link, also when nothing changed:
   `<qory> artifact push <output> <folder>/<file> --decision <decision>`. For a `decision`
   that starts with `cm_`, push only when the file changed, with no `--decision`: the record
   is the link. Then take the next group.

When the writer lists an item under "What only a person can settle", or reports
`Blocked: needs a change to criterion` or `Blocked: needs a new criterion`, push nothing
for the group, keep one `answer` point for it, and take the next group. Start the questions
writer with the writer's report, then check and push the questions as steps 5 and 8 list.
The text of the point is "The feedback "<words>" changes the approved criteria.", or, for
a group of `demo-scenarios`, "The feedback "<words>" changes the approved demo scenarios.",
with `<words>` the text after "Words of <decision>: ", and its `question` is the id of the
question that the questions writer adds.

After the last group, run `<qory> artifact pull` and `feedback points` again, and take each
new JSON line as above.

### A change that the run could not write

Push nothing for the group, and end as "Points" lists, with each `answer` point of this
section and one `run_again` point, with no `fix`: "The run could not write the change to
AC-2, "<first sentence>", that you asked for.", with the id and the first sentence of the
`item` of the group's first point that has one. With no such point, or for the demo
scenarios: "The run could not write the change to the <words> that you asked for.", with
"acceptance criteria" or "demo scenarios" as `<words>`.

## Questions with no answer

Write `points.json` with one `answer` point per line "Waiting for an answer:", whose
`question` is the id on that line, and end as "Points" lists. An `answer` point that
"Criterion changes" kept on the same question is that point. For a line followed by "Words
of <id>: <words>", the text is as "Criterion changes" lists, by the `output` of the group of
`<id>` in the newest `feedback points`. For any other line, read the question in
`<folder>/questions.json`, else in the newest version: `<words>` is what its context has in
its first double quotes, and `<criterion text>` what it has in its second. The text is one
of these, by the words that follow in the context:

- "can mean": "The feedback "<words>" can be read 2 ways, and a user sees a different result
  for each." With 3 or 4 readings, write that number.
- "cannot be built as written": "The feedback "<words>" cannot be built as written: <the
  cause in one clause>."
- "removes", in a question whether to keep the part that is built: "The feedback
  removes "<criterion text>", and the change already has <the built part, in one clause>."
- "adds", "changes" or "removes", in any other question: "The feedback "<words>" changes the
  approved criteria."

## Feedback that cannot be sorted

Push nothing more. From step 4, stop the run as "Failures" lists, with "The feedback could
not be sorted." From step 5, end as "Points" lists, with one `run_again` point: "The
feedback could not be sorted: <why>." `<words>` is the text after "Words of <id>: " of the
first source. `<why>` is what in the feedback is unclear, in one clause, with the words of
the feedback, such as "it does not say which of the two lists "<words>" means".

## A point outside the fast track

When the triager reports a line "Blocked: outside the fast track: "<words>" is not <kind>:
<reason>", do steps 4 to 9, run no step 10, and end as "Points" lists with each `answer`
point of step 9 and one `run_again` point: "The feedback "<words>" is not <kind>: <reason>."

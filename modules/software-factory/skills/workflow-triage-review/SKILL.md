---
name: workflow-triage-review
description: "Orchestrate the first step of a Build run: sort the feedback that a person gave on the change into fixes, criterion changes and questions, start the feedback triager, the questions writer and the reply writer in that order, push the feedback and the questions, write each criterion change as a new version of the criteria or the scenarios linked to its source, and end with a question to a member when a point has one. Use in a headless run of the workflow triage-review."
---

# Triage the review

This workflow requires subagents.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<output>` is
  `feedback`, `<workflow>` is `triage-review`, and in the lines of its section "Failures",
  `<output>` stands for "feedback".
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`.

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the three cannot be loaded, push nothing and end with "The run could
not load the rules it needs, so it pushed no feedback."

`<folder>` is the artifact folder that the pull prints. `<skill folder>` is the folder of
the skill `running-a-workflow`, not the folder of this skill: put `running-a-workflow` in
place of the last name of the folder that your runtime states for this skill. A source is
one note of a person, a comment, a reply or an answer to a question. A point is one thing
that the person asks for in a source.

The work item is on the Fast track when `track` of the input file is `fast-track`. It changes
no acceptance criteria and no demo scenarios. There the
triager sorts each point into a fix of the kind of `## Track` of the proposal, a question, or
a point outside the fast track, which "A point outside the fast track" ends. It writes no
criterion change, so `feedback points` of step 9 prints no JSON line, and the run skips
"Criterion changes". A criterion change that Standard sorted before a switch back, and that
has not ended, counts as outside the fast track too: `feedback points` prints no JSON line
for it, and the build report lists it as not built.

Give the line "Working folder: read" at each start of the feedback triager, the spec writer,
the scenario writer, the questions writer and the reply writer, whatever its reason: the
checkout is the target also of a run whose input file has no `target`.

## The order of the run

1. Pull, then run `<qory> work-item show`. Also take its `stage.round` and `stage.rounds`,
   for "Feedback that cannot be sorted".
2. Run `<skill folder>/checks.cjs feedback open`. It prints one JSON line per source that no
   run sorted, with one line "Words of <id>: <words>" after each. After the words of an
   answer, a line "Question of <id>: <question>" is the question that the answer is to, and a
   line "Note of <id>: <note>" is a note that the member wrote beside the option. A line
   "Restore of <id>: <criterion>" is the criterion whose approved words the answer puts
   back: the member undid a change that a run made to its words. The line also names a
   criterion that a run added or removed for a person's comment, when the member undid
   that: the run removes the added criterion, or brings the removed one back. A
   line "Not asked: <point>, <question>" is a question that an earlier run did not push. A
   line "Waiting for an answer: <point>, <question>" is a question with no answer. Its last
   line starts with "Open feedback:", and it exits with 0 also when it prints a line.
   - With a JSON line or a line "Not asked:", go on. The run has sources when a JSON line
     was printed.
   - With none of those lines and a line "Waiting for an answer:", start no agent, and do
     "Questions with no answer".
   - With no JSON line, no line "Not asked:" and no line "Waiting for an answer:", when the
     `writer.run_id` of the newest `feedback` in `index.json` is the `run.id` of
     `work-item show`, an earlier session of this run pushed it: start no agent, and go to
     step 9.
   - With none of those three lines, in any other case, nothing is open. Start no agent,
     push nothing, run `<qory> run verdict passed`, and end with "The run found no new
     feedback, so it changed nothing." This is also the end after a go-back with no new
     feedback, as "Back to the plan" of `running-a-software-workflow` lists: the points of
     the verdict that sent Build back are no feedback, so this run sorts none of them and
     writes none again. They stay in the `inputs` of the work item, where `plan-the-build`
     of this run reads them with `fixes`.
   - With 2 or 3, end as "Failures" of `running-a-workflow` lists for the checks script.
3. Start ${qory:agents/feedback-triager} with the input file's path, the artifact folder,
   the line "Working folder: read", the run's number, each line that step 2 printed,
   unchanged, and any finding to fix. Before each start, also one that fixes a finding, run
   `<skill folder>/checks.cjs starts <run> triage-review-1-feedback-triager 3`, as "Count
   the starts" of `running-a-workflow` lists. With sources, it drafts `feedback.json`.
4. With sources, run `<skill folder>/checks.cjs check feedback <folder>/feedback.json`. With
   1, start the triager again with every line quoted, then check again. A finding "Add the
   source <id> to feedback.json." is a note that came during the run: before that start, run
   `<qory> artifact pull questions`, then `<skill folder>/checks.cjs feedback open`, and give
   the triager its lines too. At the third check that exits with 1, or when `starts` exits
   with 1, push nothing and do "Feedback that cannot be sorted".
5. When the triager's list "What only a person can settle" has an item, start
   ${qory:agents/questions-writer} with the input file's path, the artifact folder, the line
   "Working folder: read", the run's number and the triager's two lists. Then run
   `<skill folder>/checks.cjs check questions <folder>/questions.json`, and fix its findings
   as "Check before each push" of `running-a-workflow` lists. When `check` still exits with 1
   after the writer's second start, push nothing and do "Feedback that cannot be sorted".
6. With sources, start ${qory:agents/reply-writer} with the input file's path, the artifact
   folder, the line "Working folder: read", the run's number, the path
   `<folder>/feedback.json`, the ids of its new points, and the ids of the questions. For
   each new point with the sort `outside`, also give it the line "<id>: the Fast track does
   not build this request." It adds the `reply` of each new point. Then run the check of
   step 4 again. A finding on a `reply` goes to the reply writer, and a finding on a
   question, such as "Give q5 2 to 4 options.", to the questions writer, as "Check before
   each push" lists. Any other finding goes to the triager, as step 4 lists; when the
   triager adds points then, start the reply writer again with their ids.
7. With sources, push the feedback:
   `<qory> artifact push feedback <folder>/feedback.json`. Then take the time, as "The time
   of a version" of `run-artifacts` lists. With no source, the time is the largest `at` in
   `index.json`.
8. When step 5 wrote questions, start the questions writer with the artifact folder, the
   time and its newest lists, then run
   `<qory> artifact push questions <folder>/questions.json`. The feedback is pushed first,
   because the `about` of a question can be a point of it.
9. Run `<qory> artifact pull`, then `<skill folder>/checks.cjs feedback points`. It prints
   one line "Fix first: <id>: <change>" per fix that Build has not built, each followed by
   the line "Words of <id>: <words>" with the person's words, and one JSON line
   per group of criterion changes that no version has. Keep `<k>`, the number of lines that
   start with "Fix first:". A fix of a comment or a reply that changes the words of a
   criterion, adds a criterion or removes one is one of them: `plan-the-build` of this run
   changes the criteria and records the change, so this run writes no version and asks no
   member for it. With 2 or 3, end as
   "Failures" lists for the checks script.
   With a line "Push version <N> again with --decision <id>", do "A version to push again"
   first. With a JSON line, do "Criterion changes" before step 10.
10. Run `<skill folder>/checks.cjs feedback open` again. With a line "Not asked:", end as
    "Failures" of `running-a-workflow` lists for a step after the push. With a line "Waiting
    for an answer:", or an `answer` point that "Criterion changes" kept, do "Questions with
    no answer", with those points too. A JSON line is a source that came during the run: the
    next run of this workflow sorts it. Otherwise run
    `<qory> run verdict passed` as the last command, and end with "The run sorted the
    feedback: <k> to fix in Build."

"Notes in a start" of `running-a-workflow` applies to each start. The questions writer and
the reply writer get one start each, besides the start with the time, the starts for a
finding of a check, and the start for the points that the triager adds after a finding.

## Criterion changes

Do this section after step 9 when `feedback points` printed a JSON line, and before step 10.
Each JSON line is a group: the points of one source for one output, which one version of
that output makes. A group has these members:

- `decision`: the id of the source, which the version links to;
- `output`: `acceptance-criteria` or `demo-scenarios`;
- `points`: each change, with the person's words in `quote`. A point with an `item` changes
  that criterion or scenario, and a point with no `item` adds one at the end. In a group of
  `demo-scenarios`, a point whose `id` is a criterion id, such as `ac-2`, follows a change of
  that criterion in a newer version of the acceptance criteria: its `quote` has the row
  `before` and `after`, and its `item` is the scenario that shows the criterion, or there is
  none when a new scenario shows it;
- `wording`: only for a group of the acceptance criteria whose source is an answer in which
  the member picked the option to change the criterion of the question: the wording of that
  criterion that the member approved, the member's edit or else the option's `proposal`;
  for an option that adds a criterion, the part of the `proposal` before its first blank
  line. A group whose source is an answer that undoes a run's change of the words of a
  criterion has it too: the words of that criterion in the version before the change, and
  `feedback amended` takes the criterion only as that version has it. So does the group of
  an answer that undoes the removal of a criterion: the writer takes `removed` out of that
  criterion and changes nothing else. The group of an answer that undoes the addition of a
  criterion has no `wording`: the writer adds only `removed` to that criterion, with the
  reason "A member undid the change that added it.";
- `adds`: only for a group whose answer adds a criterion with an option titled
  "Add AC-5: ...": the id of the new criterion, such as `ac-5`, which `feedback amended`
  checks;
- `waiting`: only when a question has no answer that the group depends on: a question of
  the source about the output, a question about a point of the group, such as one that a
  writer of the group raised, or a question about the output with no item, asked at or after
  the time of the source.

Take the groups one at a time, in the order of the lines. `<writer>` is
${qory:agents/spec-writer} for `acceptance-criteria` and ${qory:agents/scenario-writer} for
`demo-scenarios`. `<reviewer>` is ${qory:agents/spec-reviewer} for `acceptance-criteria` and
${qory:agents/scenario-reviewer} for `demo-scenarios`. `<file>` is
`acceptance-criteria.json` or `demo-scenarios.md`.

1. Skip a group with `waiting`: `feedback open` in step 10 prints a line "Waiting for an
   answer:" for each of its questions, so they end the run.
2. When the group has `adds`, run `<skill folder>/checks.cjs feedback amended <output>
   --decision <decision>` before the writer starts: for the id that the answer adds, the
   check reads no draft. With 1 and a first line that starts with `Push version <N> again
   with --decision <decision>`, the newest criteria already have the id of the criterion
   that the answer adds, and no start of the writer can change that. Start no writer, and
   run `<qory> artifact push acceptance-criteria
   <folder>/acceptance-criteria/main/v<N>/acceptance-criteria.json --decision <decision>`,
   with the `<N>` of that line: the version, unchanged, links the answer and ends its group,
   so the next round reads only a newer answer of the member. "Push only what changed" does
   not apply to this push. Then end as "Points" of `running-a-workflow` lists, with each
   `answer` point of this section and one `run_again` point. Its text is "The new criterion
   that the answer adds has an id that the acceptance criteria already use, so the run added
   no criterion." With any other exit or first line, go on: step 4 checks the draft.
3. Start `<writer>` with the input file's path, the artifact folder, the line "Working
   folder: read", the run's number, the line "A change from a person's feedback:" and the
   group's JSON line after it, unchanged, and no other source or note. It changes the copy
   of the newest version, as its skill lists in "A change from a person's feedback", and
   lists under "Already so:" each point that the newest version already meets.
4. Run `<skill folder>/checks.cjs feedback amended <output> --decision <decision>`, with
   `--same <id>` for each point on the writer's list "Already so:". With 1, start the
   writer again with each finding quoted, then run `feedback amended` again. Start the
   writer at most twice for these findings. When it still exits with 1, do "A change that
   the run could not write". With 2 or 3, end as "Failures" lists for the checks script.
5. Run `check <output>` as "Check before each review" lists. After each start of the writer
   for a line of `check`, do step 4 again, then run `check` again. Count the start of
   `<reviewer>` as "Count the starts" lists, with `triage-review-<n>-<reviewer>-<decision>`
   as `<name>`. Start `<reviewer>` with the input file's path, the artifact folder, the
   run's number, the line "A change from a person's feedback:" and the group's JSON line
   after it, and the writer's list "Already so:". With a finding, start the writer with each
   finding quoted, then do step 4 and this step again. When `starts` exits with 1, or a
   finding stays after the third start, do "A change that the run could not write".
6. Push once with the link: `<qory> artifact push <output> <folder>/<file> --decision
   <decision>`, also when the file has the same bytes as the newest version. "Push only
   what changed" does not apply to this push, because the link ends the points. Then take
   the next group.

When the writer lists an item under "What only a person can settle", or reports
`Blocked: needs a change to criterion` or `Blocked: needs a new criterion`, push nothing
for the group, keep one `answer` point for it, and take the next group. Start the questions
writer with the writer's report, then check and push the questions as steps 5 and 8 list.
The text of the point is "The feedback "<words>" changes the approved criteria, so a member
decides it.", or, for a group of `demo-scenarios`, "The feedback "<words>" changes the
approved demo scenarios, so a member decides it.", with `<words>` the text after "Words of
<decision>: ", and its `question` is the id of the question that the questions writer adds
for the item.

After the last group, run `<qory> artifact pull` and `feedback points` again. A new JSON
line is a group that a push of this run started, such as the demo scenarios of a changed
Demo criterion: take it as above. `feedback points` prints the group of the demo scenarios
of a source only after the criteria version of that source, unless the group of the
criteria has `waiting`, so that one group has the source's points on the scenarios and
those of each changed Demo criterion. A pushed group stays pushed when a later group fails.
After a crash, step 9 prints only the groups that no version has.

### A change that the run could not write

Push nothing for the group, and end as "Points" of `running-a-workflow` lists, with each
`answer` point of this section and one `run_again` point. Its text is "The run could not
write the change to AC-2, "<first sentence>", that you asked for.", with the id and the first
sentence of the `item` of the group's first point that has one, as "Stops on the spec" of
`running-a-software-workflow` reads them. With no such point, or for the demo scenarios, its
text is "The run could not write the change to the <words> that you asked for.", with
"acceptance criteria" or "demo scenarios" as `<words>`. The point has no `fix`.

## A version to push again

A line "Push version <N> again with --decision <id>" of `feedback points` is an answer that a
version of the criteria, pushed again and linked to the answer, carries out: to the question
about newer acceptance criteria, as "Criteria newer than the approved ones" of
`running-a-software-workflow` lists, `<N>` is the newest version for "Use the newer criteria",
and the approved version that the question names for "Keep the approved criteria". For each such
line, run `<qory> artifact pull acceptance-criteria --version <N>` when the artifact folder
lacks `<folder>/acceptance-criteria/main/v<N>/acceptance-criteria.json`, then run `<qory>
artifact push acceptance-criteria <folder>/acceptance-criteria/main/v<N>/acceptance-criteria.json
--decision <id>`. The version, unchanged, links the answer, so the version counts as the member
picked. "Push only what changed" does not apply to this push. Then run `<qory> artifact pull`
and `feedback points` again, and take its JSON lines, such as the demo scenarios of a changed
Demo criterion, as "Criterion changes" lists.

## Questions with no answer

Write `points.json` with one `answer` point per question on a line "Waiting for an answer:",
as "Points" of `running-a-workflow` lists, then end as that section lists. The `question` of
the point is the id of the question on that line. An `answer` point that "Criterion changes"
kept on the same question is that point. A line followed by "Words of <id>: <words>" is a
question that a group of criterion changes waits for. `<id>` is the point of the group that
the question is about: a point of the feedback, or, for a ripple point, a criterion id such
as `ac-2`, with the words of the point of the source that changed that criterion, else of
the first criterion change of the source with no item, else the text of the source. The
text of its point is "The feedback "<words>" changes the approved criteria, so a member
decides it.", with `<words>` the text after "Words of <id>: ", or "The feedback "<words>"
changes the approved demo scenarios, so a member decides it." when the group is of
`demo-scenarios`: the `output` of the JSON line, in the newest output of `feedback points`,
that has the point `<id>`. For any other line, read the question in
`<folder>/questions.json`, else in the newest version, with the file tool of your runtime.
`<words>` is what the context has in its first double quotes, unchanged, and `<criterion
text>` what it has in its second double quotes. The text of the point is one of these, by
the words that follow in the context:

- "can mean": "The feedback "<words>" can be read 2 ways, and a user sees a different result
  for each." With 3 or 4 readings, write that number.
- "cannot be built as written": "The feedback "<words>" cannot be built as written: <the
  cause in one clause>."
- "removes", in a question whether to keep the part that is built: "The feedback
  removes "<criterion text>", and the change already has <the built part, in one clause>."
- "adds", "changes" or "removes", in any other question: "The feedback "<words>" changes the
  approved criteria, so a member decides it."

## Feedback that cannot be sorted

Push nothing more. `<words>` is the text after "Words of <id>: " of the first source.

In the last round of the loop, when `stage.round` of step 1 is `stage.rounds` or more, and
also when either is null or step 1 got no work item, end as "Points" of `running-a-workflow`
lists, with one `run_again` point. From step 4, its text is "The feedback could not be
sorted." From step 5, its text is "The feedback could not be sorted: <why>." `<why>` is what
in the feedback is unclear, in one clause, with the words of the feedback, such as "it does
not say which of the two lists "<words>" means". Name no file, check, agent or run. Its
verdict is `escalate`, so the member sees what still blocks.

In an earlier round, write no `points.json`, run no `<qory> run verdict` command, and end
with "The run could not sort the feedback "<words>"." A verdict `changes-requested` would
handle the feedback, so Qory Apiary would pass the loop over with the feedback unsorted.
With no verdict, the loop runs this workflow again, as its next round. When the end check
finds a draft that still fails its check, end again with no fix: at its third failed check,
it ends the run with no verdict, as "The end check" of `running-a-workflow` lists for this
workflow.

## A point outside the fast track

When the triager reports a line "Blocked: outside the fast track: "<words>" is not <kind>:
<reason>", for a change of another kind or of what the product does, do steps 4 to 8 of "The
order of the run": check and push the feedback, and the questions when step 5 wrote them.
The triager drafted `feedback.json` with each source and a point for each fix and question,
and a point with the sort `outside` for the change outside the fast track. No step builds an
`outside` point: the build report of the fast track lists it as not built. Then run no step 9
or 10, and end as "Points" of `running-a-workflow` lists with one `run_again` point. Its text
is "The feedback "<words>" is not <kind>: <reason>."

## Failures

A failure of an agent, a report that the report check still finds fault with after two fixes, and
any other "Blocked:" line end the run as "Failures" of `running-a-workflow` lists. When a push fails
after the feedback is stored, the next run of this workflow finds the question as "Not asked:".

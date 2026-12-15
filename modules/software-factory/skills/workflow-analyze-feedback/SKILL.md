---
name: workflow-analyze-feedback
description: "Orchestrate the first step of a Build run: sort a person's feedback into fixes, criterion changes and questions, push them, and write each criterion change as a linked version. Use in a headless run of the workflow analyze-feedback."
---

# Analyze feedback

This workflow requires subagents.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<output>` is
  `feedback`, `<workflow>` is `analyze-feedback`, and in the lines of its section
  "Failures", `<output>` stands for "feedback".
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`.

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the three cannot be loaded, push nothing and end with "The run could
not load the rules it needs, so it pushed no feedback."

`<folder>` is the artifact folder that the pull prints. `<skill folder>` is the folder of
the skill `running-a-workflow`, not the folder of this skill: put `running-a-workflow` in place of the last name of the
folder that your runtime states for this skill.

The work item is on the Fast track when `track` of the input file is `fast-track`: the run
skips "Criterion changes". A criterion change that Standard sorted before a switch back, and
that has not ended, counts as outside the fast track too: `feedback points` prints no JSON
line for it, and the build report lists it as not built.

Give the line "Working folder: read" at each start of the feedback triager, the spec writer,
the scenario writer, the questions writer and the reply writer, whatever its reason: the
checkout is the target also of a run whose input file has no `target`.

## The order of the run

1. Pull, then run `<qory> work-item show`. Also take its `stage.round` and `stage.rounds`,
   for "Feedback that cannot be sorted".
2. Run `<skill folder>/checks.cjs feedback open`. It prints one JSON line per source that no
   run sorted, with lines such as "Words of <id>: <words>" after each. A line
   "Restore of <id>: <criterion>" is the criterion whose approved words the answer puts
   back. Its last line starts with "Open feedback:", and it exits with 0 also when it prints
   a line.
   - With a JSON line or a line "Not asked:", go on. The run has sources when a JSON line
     was printed.
   - With none of those lines and a line "Waiting for an answer:", start no agent, and do
     "Questions with no answer".
   - With none of those three lines, when the `writer.run_id` of the newest `feedback` in
     `index.json` is the `run.id` of `work-item show`, start no agent, and go to step 9.
   - With none of those three lines, in any other case, start no agent, push nothing, run
     `<qory> run verdict passed`, and end with "The run found no new feedback, so it changed
     nothing."
   - With 2 or 3, end as "Failures" of `running-a-workflow` lists for the checks script.
3. Start ${qory:agents/feedback-triager} with the input file's path, the artifact folder,
   the line "Working folder: read", the run's number, each line that step 2 printed,
   unchanged, and any finding to fix. Before each start, run
   `<skill folder>/checks.cjs starts <run> analyze-feedback-1-feedback-triager 3`, as "Count
   the starts" of `running-a-workflow` lists.
4. With sources, run `<skill folder>/checks.cjs check feedback <folder>/feedback.json`. With
   1, start the triager again with every line quoted, then check again. Before a start for
   a finding "Add the source <id> to feedback.json.", run `<qory> artifact pull questions`,
   then `<skill folder>/checks.cjs feedback open`, and give the triager its lines too. At
   the third check that exits with 1, or when `starts` exits with 1, push nothing and do
   "Feedback that cannot be sorted".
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
   step 4 again. A finding on a `reply` goes to the reply writer, a finding on a question to
   the questions writer, and any other finding to the triager, as step 4 lists; when the
   triager adds points then, start the reply writer again with their ids.
7. With sources, push the feedback:
   `<qory> artifact push feedback <folder>/feedback.json`. Then take the time, as "The time
   of a version" of `run-artifacts` lists. With no source, the time is the largest `at` in
   `index.json`.
8. When step 5 wrote questions, start the questions writer with the artifact folder, the
   time and its newest lists, then run
   `<qory> artifact push questions <folder>/questions.json`.
9. Run `<qory> artifact pull`, then `<skill folder>/checks.cjs feedback points`. It prints
   one line "Fix first: <id>: <change>" per fix that Build has not built, each followed by
   the line "Words of <id>: <words>", and one JSON line per group of criterion changes that
   no version has. Keep `<k>`, the number of lines that start with "Fix first:". With 2 or 3,
   end as "Failures" lists for the checks script. With a JSON line, do "Criterion changes"
   before step 10.
10. Run `<skill folder>/checks.cjs feedback open` again. With a line "Not asked:", end as
    "Failures" of `running-a-workflow` lists for a step after the push. With a line "Waiting
    for an answer:", or an `answer` point that "Criterion changes" kept, do "Questions with
    no answer", with those points too. Otherwise run `<qory> run verdict passed` as the last
    command, and end with "The run sorted the feedback: <k> to fix in Build."

"Notes in a start" of `running-a-workflow` applies to each start. The questions writer and
the reply writer get one start each, besides the start with the time, the starts for a
finding of a check, and the start for the points that the triager adds after a finding.

## Criterion changes

Each JSON line is a group: the points of one source for one output. A group has these
members:

- `decision`: the id of the source, which the version links to;
- `output`: `acceptance-criteria` or `demo-scenarios`;
- `points`: each change, with the person's words in `quote`;
- `wording`: only for a group of the acceptance criteria whose source is an answer that
  picks or restores the words of a criterion. For an answer that undoes the addition of a
  criterion, the writer adds only `removed`, with the reason "A member undid the change that
  added it.";
- `adds`: only for a group whose answer adds a criterion: the id of the new criterion;
- `waiting`: only when a question that the group depends on has no answer.

Take the groups one at a time, in the order of the lines. `<writer>` is
${qory:agents/spec-writer} for `acceptance-criteria` and ${qory:agents/scenario-writer} for
`demo-scenarios`. `<reviewer>` is ${qory:agents/spec-reviewer} for `acceptance-criteria` and
${qory:agents/scenario-reviewer} for `demo-scenarios`. `<file>` is
`acceptance-criteria.json` or `demo-scenarios.md`.

1. Skip a group with `waiting`: `feedback open` in step 10 prints a line "Waiting for an
   answer:" for each of its questions.
2. When the group has `adds`, run `<skill folder>/checks.cjs feedback amended <output>
   --decision <decision>` before the writer starts: for the id that the answer adds, the
   check reads no draft. With 1 and a first line that starts with `Push version <N> again
   with --decision <decision>`, the newest criteria already have the id of the criterion
   that the answer adds, and no start of the writer can change that. Start no writer, and
   run `<qory> artifact push acceptance-criteria
   <folder>/acceptance-criteria/main/v<N>/acceptance-criteria.json --decision <decision>`,
   with the `<N>` of that line. "Push only what changed" does not apply to this push. Then
   end as "Points" of `running-a-workflow` lists, with each `answer` point of this section
   and one `run_again` point. Its text is "The new criterion that the answer adds has an id
   that the acceptance criteria already use, so the run added no criterion." With any other
   exit or first line, go on.
3. Start `<writer>` with the input file's path, the artifact folder, the line "Working
   folder: read", the run's number, the line "A change from a person's feedback:" and the
   group's JSON line after it, unchanged, and no other source or note. It lists under
   "Already so:" each point that the newest version already meets.
4. Run `<skill folder>/checks.cjs feedback amended <output> --decision <decision>`, with
   `--same <id>` for each point on the writer's list "Already so:". With 1, start the
   writer again with each finding quoted, then run `feedback amended` again. Start the
   writer at most twice for these findings. When it still exits with 1, do "A change that
   the run could not write". With 2 or 3, end as "Failures" lists for the checks script.
5. Run `check <output>` as "Check before each review" lists. After each start of the writer
   for a line of `check`, do step 4 again, then run `check` again. Count the start of
   `<reviewer>` as "Count the starts" lists, with
   `analyze-feedback-<n>-<reviewer>-<decision>` as `<name>`. Start `<reviewer>` with the
   input file's path, the artifact folder, the run's number, the line "A change from a
   person's feedback:" and the group's JSON line after it, and the writer's list "Already
   so:". With a finding, start the writer with each finding quoted, then do step 4 and this
   step again. When `starts` exits with 1, or a finding stays after the third start, do "A
   change that the run could not write".
6. Push once with the link: `<qory> artifact push <output> <folder>/<file> --decision
   <decision>`, also when the file has the same bytes as the newest version. "Push only
   what changed" does not apply to this push. Then take the next group.

When the writer lists an item under "What only a person can settle", or reports
`Blocked: needs a change to criterion` or `Blocked: needs a new criterion`, push nothing
for the group, keep one `answer` point for it, and take the next group. Start the questions
writer with the writer's report, then check and push the questions as steps 5 and 8 list.
The text of the point is "The feedback "<words>" changes the approved criteria, so a member
decides it.", or, for a group of `demo-scenarios`, "The feedback "<words>" changes the
approved demo scenarios, so a member decides it.", with `<words>` the text after "Words of
<decision>: ", and its `question` is the id of the question that the questions writer adds
for the item.

After the last group, run `<qory> artifact pull` and `feedback points` again. Take each new
JSON line as above.

### A change that the run could not write

Push nothing for the group, and end as "Points" of `running-a-workflow` lists, with each
`answer` point of this section and one `run_again` point. Its text is "The run could not
write the change to AC-2, "<first sentence>", that you asked for.", with the id and the first
sentence of the `item` of the group's first point that has one, as "Stops on the spec" of
`running-a-software-workflow` reads them. With no such point, or for the demo scenarios, its
text is "The run could not write the change to the <words> that you asked for.", with
"acceptance criteria" or "demo scenarios" as `<words>`. The point has no `fix`.

## Questions with no answer

Write `points.json` with one `answer` point per question on a line "Waiting for an answer:",
as "Points" of `running-a-workflow` lists, then end as that section lists. The `question` of
the point is the id of the question on that line. An `answer` point that "Criterion changes"
kept on the same question is that point. For a line followed by "Words of <id>: <words>",
the text of its point is "The feedback "<words>" changes the approved criteria, so a member
decides it.", or "The feedback "<words>" changes the approved demo scenarios, so a member
decides it." when the `output` of the group in the newest output of `feedback points` that
has the point `<id>` is `demo-scenarios`. For any other line, read the question in
`<folder>/questions.json`, else in the newest version. `<words>` is what the context has in
its first double quotes, and `<criterion text>` what it has in its second. The text of the
point is one of these, by the words that follow in the context:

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
not say which of the two lists "<words>" means". Name no file, check, agent or run.

In an earlier round, write no `points.json`, run no `<qory> run verdict` command, and end
with "The run could not sort the feedback "<words>"." When the end check finds a draft that
still fails its check, end again with no fix.

## A point outside the fast track

When the triager reports a line "Blocked: outside the fast track: "<words>" is not <kind>:
<reason>", for a change of another kind or of what the product does, do steps 4 to 8 of "The
order of the run": check and push the feedback, and the questions when step 5 wrote them.
Then run no step 9 or 10, and end as "Points" of `running-a-workflow` lists with one
`run_again` point. Its text is "The feedback "<words>" is not <kind>: <reason>."

## Failures

A failure of an agent and any other "Blocked:" line end the run as "Failures" of
`running-a-workflow` lists.

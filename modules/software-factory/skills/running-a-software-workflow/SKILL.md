---
name: running-a-software-workflow
description: Load in the main session of a small or high-level workflow of the software factory, after running-a-workflow, and never in an agent. Contains the further repositories, the folders of a run, the stops on the spec, blocked criteria and answers, changes an agent made, a screen change with no demo, Change mode, the checks per type, the plain words of each type, and the build ledger.
---

# Running a software workflow

This skill adds to `running-a-workflow` the parts of a run that use the words of software.

Give the line "Working folder: read" at each start of `questions-writer`,
`questions-reviewer` and `reply-writer`, whatever its reason: the checkout is the target also
of a run whose input file has no `target`.

## Further repositories

Before the first agent starts, run this once per run, and again only when you lost its
output:

```
find . -maxdepth 2 -path ./.qory/repositories -type d
```

Also under a higher workflow, give the code explorer, the spec writer, and the decision
writer and reviewer one line at each start: "Further repositories: yes" when the `find`
printed the folder, else "Further repositories: no". When it printed the folder, also give
the questions writer and reviewer the line "Also search: .qory/repositories".

## Folders of a run

A run can write in each checkout that `qory.change_requests` of the input file lists, in
the folder `.` or `.qory/change-requests/<name>`. When every `folder` is `.`, skip this
section.

- Plan a row of the build plan, a locked check or a change of the Fast track only in the
  folder of an entry with `why` `source`.
- Write a file of a folder other than `.` as `<name>: <path>`, with the path from the top of
  that folder.
- A deliverable has the files of one folder. For each folder other than `.` that its rows
  change, a build plan, or a proposal on the Fast track, has a section
  `## Commands in <name>` after `## Commands`, with the table of `## Commands` for that
  folder.
- Act on a folder other than `.` with `--folder <name>`, and run git there as
  `git -C .qory/change-requests/<name>`. `run locked` takes no `--folder`.

## Stops on the spec

This adds to the lines of "Failures" for a "Blocked:" line before the first push:

- A line that starts with `needs a change to criterion`, `needs a new criterion` or
  `needs a change to the spec`, except one that "A blocked criterion" lists, ends with an
  `answer` point:
  - criterion: "<ID>, "<criterion text>", needs a change before the run can write the
    <output>: <the change>."
  - new criterion: "The acceptance criteria need a new criterion before the run can write
    the <output>: <the change>."
  - spec: "The spec needs a change before the run can write the <output>: <the change>."

  `<ID>` is the id of the line in upper case, and `<criterion text>` is the first sentence of
  that criterion in the newest acceptance criteria, without its full stop: read it with a
  read form of `run-artifacts`. `<the change>` is what the line states after the colon that
  follows its start. When it states none, end the text after `<output>`.
- In Build, one that starts with `needs a demo criterion for a screen change: `, also as a
  line that `checks.cjs screens` prints: end as "A screen change with no demo" lists.

## More than 7 deliverables

A build plan has at most 7 deliverables, and `check build-plan` fails a plan with more,
unless a member answered "Build all <n> changes in this work item." with `<n>` of 8 or
more: then the newest such answer sets the limit. Send that finding to no writer, cut nothing
yourself, start no reviewer, and push no build plan.

1. Take `<n>`, the number of deliverables, and `<m>`, the limit, from the first line of the
   finding, "Plan at most <m> separate changes, ... the plan has <n>". With `<m>` above 7,
   after this step and step 2, do "More than a member allowed" in place of steps 3 and 4.
   Take the changes from the planner's list "Over the limit:". When that list is
   `- none`, start the planner once more with the line "Working folder: read" and the lines
   of the check quoted, and tell it to change nothing but that list.
2. Run `step end plan failed`, as "The build ledger" lists, with the planner's last report.
3. Start `questions-writer` as "Points" of `running-a-workflow` lists, with the
   line "Working folder: read", for one `answer` point, with `none` as the list "Decided",
   and this one item under "What only a person can settle":

   ```
   Add: Which changes do you want to build in this work item?
   Context: The build plan has <n> separate changes, and one build has at most 7. <k>
   changes are for <criteria>, and the other <j> are for <other criteria>. Build waits
   until you pick.
   Option 1 (recommended): Build the changes for <criteria> here; take in <other criteria>
   as a new work item. Explanation: This build stays within the limit of 7 changes. Qory
   Apiary has no action that splits a work item, so you take in the other criteria.
   Option 2: Build all <n> changes in this work item. Explanation: One build makes all <n>
   changes, over the limit of 7, and the build report records your answer and its date.
   Source: the build plan has <n> deliverables, and the check allows 7.
   ```

   Use these texts as written.

   - `<k>` is 7, and `<j>` is `<n>` minus 7. With `<j>` 1, write "the other 1 is for".
   - `<criteria>`: each criterion of the first 7 deliverables, once, as its first sentence
     without the full stop, in quotes, joined by ", ".
   - `<other criteria>`: the same for each criterion that only the later deliverables list.
   - `<short names>`: the Change cell of each later deliverable, in the order of the plan,
     without its full stop, in quotes, joined by ", ".

   When every criterion of the later deliverables is in the first 7 too, `<other criteria>`
   is each criterion of the later deliverables, and option 1 is this text in place of the
   one above:

   ```
   Option 1 (recommended): Build the first 7 changes here; take in the other <j> changes
   (<short names>) as a new work item. Explanation: Both work items check the same
   criteria. The new work item has the changes <short names>.
   ```

   With `<j>` 1, write "the other 1 change (<short name>)" and "The new work item has the
   change <short name>."

   While the title of option 1 has more than 200 characters or the context has more than
   120 words, remove the last item of the list with the most items (the first of them in
   the order above on a tie), and end that list
   with ", and <m> more", where `<m>` counts the items removed from that list. A list is the
   same in each place that it appears. A list keeps at least one item. When each list has
   one item and a limit is still passed, cut each quote to its first 5 words and "...".

4. Push the questions, and write `points.json` with one point, as "Points" lists. The text
   of the point is "The build plan has <n> separate changes, and one build has at most 7.",
   its action is `answer`, and its `question` is the id that the questions writer lists
   under "Added:". Then end as "Points" lists.

## More than a member allowed

When the finding has `<m>` above 7, do these steps after steps 1 and 2 of "More than 7
deliverables", in place of its steps 3 and 4:

1. Take `<date>` from two notes of `<qory> work-item show`: the newest with the `kind`
   `request_changes`, and the newest with the `kind` `answer` whose text is "Build all <m>
   changes in this work item.". `<date>` is the first 10 characters of the `at` of the
   newer of the two, as `2026-11-16`. When neither note has an `at` that starts with
   `YYYY-MM-DD`, push nothing and end the run as "Failures" of `running-a-workflow` lists.
2. Start `questions-writer` as in step 3 of "More than 7 deliverables", with
   the line "Working folder: read" and with this one item under "What only a person can
   settle", and with `<k>` set to `<m>` and `<j>` set to `<n>` minus `<m>` in the rules
   there, where "7" stands for `<m>`:

   ```
   Add: Which changes do you want to build in this work item?
   Context: A member allowed <m> separate changes for this work item, and the plan after
   the feedback of <date> has <n>. <k> changes are for <criteria>, and the other <j> are
   for <other criteria>. Build waits until you pick.
   Option 1 (recommended): Build the changes for <criteria> here; take in <other criteria>
   as a new work item. Explanation: This build stays within the <m> changes that a member
   allowed. Qory Apiary has no action that splits a work item, so you take in the other
   criteria.
   Option 2: Build all <n> changes in this work item. Explanation: One build makes all <n>
   changes, over the <m> that a member allowed, and the build report records your answer
   and its date.
   Source: the build plan has <n> deliverables, and the check allows <m>.
   ```

   When no criterion belongs only to the later changes, option 1 is this text in place of
   the one above, with the same explanation:

   ```
   Option 1 (recommended): Build the first <m> changes here; take in the other <j> changes
   (<short names>) as a new work item.
   ```

   With `<j>` 1, write "the other 1 change (<short name>)".

3. Push the questions, and write `points.json` with one point, as step 4 of "More than 7
   deliverables" lists, with this text: "After the feedback of <date>, the build plan has
   <n> changes; a member allowed <m>." Then end as "Points" lists.

## Checks per type

"Check before each review" runs `check` on these files at the top of the artifact folder:
`spec` on `spec.md`, `acceptance-criteria` on `acceptance-criteria.json`, `decision-record`
on `decision-record.md`, `demo-scenarios` on `demo-scenarios.md`, and `build-plan` on
`build-plan.md`. A mockup has no checks, nor does the draft of an acceptance lock before its
review.

## Types in plain words

In the text of a point and in the last line of "The end", name each type in these words:
"spec" for `spec`, "acceptance criteria" for `acceptance-criteria`, "technical decision
record" for `decision-record`, "mockups" for `mockup`, "demo scenarios" for
`demo-scenarios`, "build plan" for `build-plan`, and "acceptance lock" for
`acceptance-lock`.

## The build ledger

In a Build session, run each command with `<skill folder>/checks.cjs`. `<skill folder>` is
the folder of the skill `running-a-workflow`, not the folder of this skill: put
`running-a-workflow` in place of the last name of the folder that your runtime states for
this skill. When it exits 3 with
a first line "Run <verb> again after the other call finishes", run the same command again,
once, after that call has ended. On any other exit 2, 3 or 4, end as "Failures" lists for
the checks script.

1. After the artifact pull, and before the first step, run `checks.cjs resume` once. A line
   "Run <id> again" names a step that runs again.
2. Before each step, run `checks.cjs step begin <id> <workflow> --inputs <path> <file>...`:
   the step id, such as `deliverable:d-2`, your workflow, the run's inputs file, which ends
   in `/in/inputs.json`, and the data files that your workflow lists for the step, with no
   skill or agent file. For a step in another folder, add `--folder <name>` to it and to its
   `step end`.
   - "Replay <id>": start no agent and push nothing; read the report above that line, and go
     on to the next step.
   - "Run <id> as pass <N>": start the step's agent.
   - "Start no new step": check `points.json` with `check points`, and end with `escalate`,
     as "Points" of `running-a-workflow` lists.
   - Exit 1 with "Run git stash push" or "Run git reset --keep": run that command as the line
     prints it, then the same `step begin` again. With "Run the git command below", run the
     `git -C` line under it, then the same `step begin` again.
   - Any other line with exit 1: start no agent, and end as "Failures" lists.
3. The steps `plan`, `checks` and each demo-script step, such as `script:scenario-1#2`, end
   `done` only with a valid report of their reviewer on the file as it is, with no blocking
   finding. Run `checks.cjs step end <id> done` with no flag before each start of that
   reviewer, also when the file did not change, and after each review, before you push,
   lock or run the file. This call records nothing: it exits 0 with the last line "Recorded
   nothing.", or 1 with a finding, such as an edit that no step committed, except for
   `checks`, which `freeze` commits after their review. Act only on these lines, with either
   exit:
   - Before a start, "The report of this file is <path>.": give the reviewer
     `<folder>/<path>` as the report file. With no such line, end as "Failures" lists, unless
     your workflow lists the line it printed.
   - After a review whose last word is not `blocked`, a line that starts with "Start" and the
     reviewer's name: the report file is missing or breaks its format, as the next line
     states. When the reviewed content did not change, start the same reviewer again with
     its input, the path of its text report and those lines, to write only its report file.
     That start does not count toward its start limit, so run no `starts` before it. Then run
     the call again. The content changed when the path in "The report of this file is
     <path>." differs from the one printed before the start; for `checks`, the content also
     covers the files that the lock lists and the causes of the run that name a criterion of
     the draft. When the line is still there after two such starts, run `step end <id>
     failed`, and end as "Failures" lists.
   - After a review, a line that starts with "Fix the blocking findings": the report file has
     a blocking finding. Push, lock and run nothing; the file needs a fix of its writer and a
     new review, as for a finding marked `break`.
4. After the step, run `checks.cjs step end <id> done`, or `failed` when the step failed,
   with `--report <file>`, the agent's last report under `.reports`; one
   `--attempt <agent>,<role>,<tier>` per start of the step's writer, at most the last 3, with
   `<agent>` without the prefix of the runtime, such as `software-developer`; one
   `--pushed <type>/<name>/<version>` per version the step stored; and, for a `script:` step,
   `--script-sha256 <sha256>`. The writer writes the step's file or change. An explorer, a
   reviewer and a start that only fixes a report add no `--attempt`. When `step end done`
   exits 1:
   - With "Fix the list Left out: of your report.", "Add one line Reply:" or "Write Reply:
     fixed:", fix the report with its writer, then run `step end done` again once. On exit 1
     for the report again, run `step end <id> failed --report <file>` with the cause.
   - With a line that starts with "Start check-reviewer", "Start plan-reviewer" or "Fix the
     blocking findings", redo your workflow from the start of that reviewer, or of the
     writer for a blocking finding, then run `step end done` again once. With no start of
     that reviewer left, or exit 1 again, run `step end <id> failed`, and end as "Failures"
     lists.
   - Else end as "Failures" lists.

   `step end failed` records the row and exits 0: go on to the next step.

   The report of a fix `fix:f<n>` has one line `Reply:`, and of `fix:p<n>` one line `Reply:
   fixed:`. The only list in a step report is a line `Left out:` at the start of a line,
   then one line `- <item>: <risk>` per item, up to the next heading or the end of the
   report. `Left out: none` is the empty list.

## A blocked criterion

In a Build workflow, a "Blocked:" line of the agent of `planner`, `check-writer`,
`developer` or `debugger` that starts with `needs a change to criterion <ac-N>` ends the run
as this section lists, in place of "Stops on the spec". Where "Back to the plan" lists the
line as a cause, do that section instead.

1. Run `step end <id> failed` for the step that ran the agent.
2. Start `questions-writer` as "Points" of `running-a-workflow` lists, with the line
   "Working folder: read" and one "Add:" item for each such criterion that has no open
   question with these answers in the newest `questions`, with `about.item` set to its id.
   The item quotes the "Blocked:" line and what the agent checked: the files, the command
   and its result. It has these members, filled in:
   - `question`: "What do you want to do with AC-3, "<first sentence>"?"
   - `context`: a paragraph that starts with `**Why:**`, the cause, and a paragraph that
     starts with `**Checked:**`, the proof: the files, the command and its result. At most
     120 words, and each criterion quoted as in the question.
   - `about`: `{"type": "acceptance-criteria", "name": "main", "item": "ac-3"}`.
   - `options`, exactly three, each with a `title` and an `explanation`:
     1. `Change AC-3, "<first sentence>"`, with `proposal`, the wording that the build can
        meet, and the explanation "The criterion reads as proposed, with a new check."
     2. `Make it met another way`, with the explanation "Write in the note how."
     3. `Withdraw AC-3, "<first sentence>"`, with the explanation "AC-3, "<first
        sentence>", stays in the criteria, marked withdrawn by you."

   `<first sentence>` is the first sentence of the criterion in the newest acceptance
   criteria, without its full stop. When the line of the planner starts with `needs a
   change to criterion <ac-N>: none:`, use `question`: "Withdraw AC-3, "<first sentence>"?",
   with options 3 and 2 above, in that order, and the same `context` and `about`.
3. Write one `answer` point for each criterion, on its question: "AC-3, "<first
   sentence>", cannot be met as approved: <the cause>." When the push of the questions
   fails, the point is `run_again`, as "Points" lists. Then end as "Points" lists, with
   `escalate`.

## A change an agent made

In a Build workflow, the agent of `planner`, `check-writer`, `developer` or `debugger` lists
each criterion or answer that it met another way under "Changed:", as
`- <id>: <what changed> Why: <why>`, where `<id>` is a criterion id, such as `ac-3`, or a
question id, such as `q4`. The run records each change:

1. Before `step end` of the step that ran the agent, start `questions-writer` as "Questions
   and replies" of `running-a-workflow` lists, with the line "Working folder: read", the
   newest list "Decided" and one more item for each change of the agent's reports in this
   session that the newest questions have no record of, in this form:

   ```text
   Record: <what changed>
   Why: <why>
   Changed: <kind>
   About: <about>
   Question: <question>
   Follows: <question id>
   Second: <title>
   Second why: <explanation>
   ```

   `change-kinds.json` in the folder of this skill has each kind of a criterion, and
   `change-records.json` in the folder of `running-a-workflow` has the kind of an answer and
   the second option of a kind that has none. `<question>` is the `question` of the kind,
   with `<ID>` the criterion id in upper case and `<words>` the first sentence of the
   criterion in the newest acceptance criteria, without its full stop, or, for an answer,
   the answer. `<title>` and `<explanation>` are the `second` of the kind, else the `undo`
   of `change-records.json`.
   - A criterion that the planner, the developer or the debugger met another way, or whose
     words the planner changed in plan-implementation: `<kind>` is `criterion`. Record a
     reword before the criteria are pushed, as "A criterion that the planner rewords" of
     that workflow lists, and a criterion that the planner added after the push, as "A
     person's comment that adds or removes a criterion" lists.
   - The demo scenario of a criterion that a demo checks, whose words the planner changed
     in plan-implementation: one more record, whose `<kind>` is `demo`. `<about>` is
     `{"type": "demo-scenarios", "name": "main", "item": "<scenario-N>"}`, `<words>` is the
     title of that scenario, "Record:" says what the demo shows now, and "Why:" that the
     criterion it shows changed, each in one sentence.
   - A criterion that the check writer lists: `<kind>` is `check`.
   - A criterion whose locked checks passed in `run locked` on the start commit: `<kind>` is
     `already_met`, and "Record:" and "Why:" are the `change` and the `why` of the kind, as
     they are.
   - For each other kind of a criterion: `<about>` is `{"type": "acceptance-criteria", "name":
     "main", "item": "<ac-N>"}`, with no line "Follows:".
   - For an answer: `<kind>` is `answer`, `<about>` is the `about` of the question in the
     newest `questions`, and `<question id>` is its id. `<answer>` is the `option` of the
     answer, else the first sentence of its `note` without its full stop: past 20 words, its
     first 20 words and "...".
2. Take the time and push the questions as "Questions and replies" lists, then run `step
   end`. With a finding of `check questions` on a record, start the agent again with the
   finding quoted, and tell it to change nothing but its list "Changed:".

The end check also finds a changed check and a criterion already met from what the tools
stored. With such a finding, record the change as step 1 lists, then run `end` again. When it
prints a line that starts with "Run `qory artifact pull", run that command, then `end` again.
For a changed check that no report lists, start the check writer again with the finding
quoted, and tell it to change nothing but its list "Changed:".

## A blocked answer

In a Build workflow, a "Blocked:" line of the agent of `planner`, `check-writer`,
`developer` or `debugger` that starts with `needs a change to the answer of <question id>`
ends the run as this section lists, in place of "Stops on the spec". Where "Back to the
plan" lists the line as a cause, do that section instead.

1. Run `step end <id> failed` for the step that ran the agent.
2. Read the question of each such line in the newest `questions`. When it has none with that
   id that is `answered`, or `open` with an entry in `history`, end as "Failures" lists.
3. Start `questions-writer` as "Points" of `running-a-workflow` lists, with the line
   "Working folder: read" and one "Add:" item for each such question that no open question
   in the newest `questions` follows. The item quotes the "Blocked:" line and what the agent
   checked: the files, the command and its result. The writer adds a question whose
   `follows` lists the answered question, and whose `context` has a paragraph that starts
   with `**Why:**`, with what blocks the answer, and one that starts with `**Checked:**`,
   with what the agent checked. The question asks what to do now, never whether the member
   still wants the answer.
4. Write one `answer` point for each such question, on the question that the writer lists
   under "Added:" for it, or on the open question that follows it: "The build cannot follow
   the answer "<answer>": <the cause>." `<answer>` is as step 1 of "A change an agent made"
   lists it, and `<the cause>` is what the "Blocked:" line states after the colon that
   follows the id, without its full stop. When the push of the questions fails, the point
   is `run_again`, as "Points" lists. Then end as "Points" lists, with `escalate`.

## Back to the plan

A workflow of Build after `plan-implementation` cannot change the plan or the acceptance
criteria. When its work needs such a change, it ends with `changes-requested` and one
`go_back` point for each cause. In a workflow other than `plan-implementation`, pass no
"Fix first:" line above "Went back:" to an agent: the plan of this run already read them.
These are the only causes:

- In `write-acceptance-checks`: a "Blocked:" line of the check writer that starts with `needs
  a change to criterion <ac-N>` or with `needs a change to the answer of <question id>`.
- In `implement-plan`: such a line of a developer or the debugger, its line `Blocked:
  needs a demo criterion for a screen change: <path>`, a line `Blocked: needs a file that
  the plan does not list: <path>` that `checks.cjs screens <id>` wrote for a screen file
  that the step changed outside its Files, or a line `Blocked: needs the build plan done
  again` that `step end` wrote to the row of a failed step that needs a change to the build
  plan when the run had started 3 changes to the build plan.
- In `review-implementation`: a line `needs a demo criterion for a screen change: <path>`
  that `checks.cjs screens` prints for the change.

Every other end stays `run_again`, `answer` or a failure, as its workflow lists.

Write one point for each criterion, one for each answer, one for the screen files together,
one for the files that the plan does not list together, and one for each step whose change
the plan did not get:

- A criterion: "AC-3, "<first sentence>", cannot be met as approved: <the cause>."
- An answer: "The build cannot follow the answer "<answer>": <the cause>."
- Screen files: "The change alters a screen that has no demo in the acceptance criteria:
  <paths>."
- Files that the plan does not list: "The change needs a file that the plan does not list:
  <paths>."
- A step whose change the plan did not get: "Qory could not change the build plan for <the
  step>, so it is not built.", with `<the step>` in the words that `checks.cjs go-back`
  writes.

`<first sentence>` is as "A blocked criterion" lists it, `<answer>` and `<the cause>` as "A
blocked answer" lists them, and `<paths>` as "A screen change with no demo" lists them.

Before the verdict, record each change under "Changed:" as "A change an agent made" lists,
and commit each change of a done step. Each workflow ends this way:

- `write-acceptance-checks`: run `step end checks failed`, and the `git stash` of its section
  "Failures". Write the points to `<folder>/points.json`, check them as "Points" of
  `running-a-workflow` lists, and run `<qory> run verdict changes-requested --points
  <folder>/points.json` as the last command. Start no `questions-writer`.
- `implement-plan`: its session records no verdict, as its section "A criterion that a
  writer cannot meet, or an answer it cannot follow" lists.
- `review-implementation`: `checks.cjs go-back` reads those lines from the build ledger, or
  the lines of `screens`, writes the points, and records the verdict, before any reviewer
  starts.

## A screen change with no demo

In a Build workflow, a changed file that people see, and that no demo criterion covers, ends
the run with one question to a member. Such a file is the path of a line "needs a demo
criterion for a screen change: <path>" that `checks.cjs screens` prints, or of an agent's
line `Blocked: needs a demo criterion for a screen change: <path>`. `<paths>` are those
paths, each once, joined by ", ": with more than 3, the first 3 and ", and <m> more", where
`<m>` counts the rest. Where "Back to the plan" lists the line as a cause, do that section
instead. Your workflow lists the step to end first. Then:

1. Unless the newest `questions` has an open question with an option titled `Undo the
   screen change`, start `questions-writer` as "Points" of `running-a-workflow` lists, with
   the line "Working folder: read" and one "Add:" item. The item quotes those lines and
   what the run checked: the deliverable whose Files list the path, or the agent's report.
   The question of the item has these members:
   - `question`: "Add a demo of the changed <screen> to the acceptance criteria?", such as
     "Add a demo of the changed order list to the acceptance criteria?"
   - `context`: a paragraph "**Why:** Build changed <paths>, which members see, and the
     approved acceptance criteria plan no demo for it.", where "it" is "them" for more than
     one path, and in plan-implementation and after a change to the build plan in
     implement-plan "**Why:** The build plan changes <paths>, which members see, and the
     approved acceptance criteria plan no demo for it.", and a paragraph that starts with
     `**Checked:**` and states what the run checked, such as "**Checked:** the build plan
     lists the file for d-2, "Show the status filter"."
   - `about`: `{"type": "acceptance-criteria", "name": "main"}`, with no `item`.
   - `options`, exactly two, each with a `title` and an `explanation`:
     1. `Add AC-<N>: "Demo: <what the demo shows>"`, with `recommended` set to `true`
        and with `proposal`: the text of the new criterion, a blank line, then the step
        table of its demo scenario. Its explanation is "Build plans against the new
        criterion, and Verify records a demo of the <screen>. Recommended, because members
        see this change.". `<N>` is one more than the largest number of an id in the newest
        acceptance criteria, a removed criterion included.
     2. `Undo the screen change`, with no `proposal`, and the explanation "Build undoes
        the change to <paths> in its next round, and adds no demo."
2. Write one `answer` point on that question: "The change alters a screen that the
   acceptance criteria plan no demo for: <paths>." Then end as "Points" lists, with
   `escalate`, and end with "Answer the question on the screen change, so that Build can go
   on: <paths>." in place of the text of the first point.

## The criteria version that counts

Each check reads the approved acceptance criteria version, also when `index.json` lists a
newer one: go on, and ask no question about it. A line of a check that starts with "Report
to a member" and is about the criteria is a fault that no agent fixes: start no agent, and
end as "Failures" lists.

## Change mode

`plan-implementation` and `write-acceptance-checks` redo only what a changed criterion
touches. Right after `checks.cjs resume`, run `checks.cjs changes` once. Its last line is one
of these three:

- "Full run: <reason>." Do the workflow whole.
- "No criterion changed since acceptance-lock version <N>." Run no `step begin`, start no
  agent, push nothing, and read no stop of the build plan: the workflow ends as its section
  "No criterion changed" lists. With a line before it such as "Commands to lock again: ac-1,
  ac-2.", `write-acceptance-checks` locks again as its section "Commands to lock again"
  lists.
- "Changes since acceptance-lock version <N>: <a> changed, <b> added, <c> removed." The
  lines before it list the ids, each only when it has one: "Changed: ac-2, ac-4.", "Added:
  ac-5.", "Removed: ac-3.", "Causes of the run: ac-1.", with a line "Fix first: <finding or
  point>" for each cause, "Checks to write: ac-1, ac-2, ac-5.", "Checks to drop: ac-3." and
  "Commands to lock again: ac-1.". Quote these lines when your workflow lists passing the
  ids to an agent.

With each of the three, a line "Feedback changes: ac-2." before it lists the criteria whose
words a person asks to change in a comment or a reply, with the line "Fix first: p<N>:
<change>" of each such point of the feedback under it: `plan-implementation` then starts its
planner, as its section "A person's comment on a criterion" lists, and
`write-acceptance-checks` does nothing for the line.

When `changes` exits with 2 or 3, end as "Failures" lists for the checks script. With 1,
end as "Points" lists, with "The run stopped at the comparison of the criteria with the
acceptance lock, because its format checks could not load."

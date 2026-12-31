---
name: running-a-software-workflow
description: Load in the main session of a software-factory workflow, after running-a-workflow, never in an agent.
---

# Running a software workflow

Give the line "Working folder: read" at each start of `questions-writer`,
`questions-reviewer` and `reply-writer`, whatever its reason: the checkout is the target
also of a run whose input file has no `target`.

## Further repositories

Before the first agent starts, run:

```
find . -mindepth 3 -maxdepth 3 -path './.qory/repositories/*' -type d
```

Give the code explorer, the spec writer, and the decision writer and reviewer one line at
each start: "Further repositories: yes" when the `find`
printed a folder, else "Further repositories: no". When it printed a folder, also give
the questions writer and reviewer the line "Also search: .qory/repositories".

## Folders of a run

A run can write in each checkout that `qory.change_requests` of the input file lists, in
its `folder`, `.` or `.qory/change-requests/<name>`. When every `folder` is `.`, skip this
section.

- Plan a row of the build plan, a locked check or a change of the Fast track only in the
  folder of an entry with `why` `source`.
- Write a file of a folder other than `.` as `<name>: <path>`. A deliverable has the files
  of one folder.
- A build plan, or a proposal on the Fast track, has a section `## Commands in <name>`
  after `## Commands` for each other folder that it changes, with the table of
  `## Commands` for that folder.
- Act on a folder other than `.` with `--folder <name>`, and run git there as
  `git -C .qory/change-requests/<name>`. `run locked` takes no `--folder`.

## Stops on the spec

Before the first push, a "Blocked:" line that starts with `needs a change to criterion`,
`needs a new criterion` or `needs a change to the spec`, except one that "A blocked
criterion" lists, ends the run with an `answer` point:

- criterion: "<ID>, "<criterion text>", needs a change before the run can write the
  <output>: <the change>."
- new criterion: "The acceptance criteria need a new criterion before the run can write the
  <output>: <the change>."
- spec: "The spec needs a change before the run can write the <output>: <the change>."

`<ID>` is the id in upper case, `<criterion text>` the criterion's first sentence without
its full stop, and `<the change>` the rest of the line; with none, end after `<output>`. In
Build, a line that starts with `needs a demo criterion for a screen change: `, also from
`checks.cjs screens`, ends as "A screen change with no demo" lists.

## Checks per type

"Check before each review" runs `check <type>` on `<type>.md` at the top of the artifact
folder, and `check acceptance-criteria` on `acceptance-criteria.json`. A mockup has no
checks, nor does the draft of an acceptance lock before its review.

## Types in plain words

Name each type in points and the last line of "The end" as:
"spec" for `spec`, "acceptance criteria" for `acceptance-criteria`, "technical decision
record" for `decision-record`, "mockups" for `mockup`, "demo scenarios" for
`demo-scenarios`, "build plan" for `build-plan`, and "acceptance lock" for
`acceptance-lock`. Quote the Change cell of a deliverable without its "Failed elsewhere:" part.

## A failed install

A `run` of the checks script that exits with 3 and whose first line starts with "Report to a
member that the install command", and an agent's line `Blocked: the install command of
qory.yaml failed`, end the run as this section lists. It comes before every line of your
workflow for that call or report that does not name this section, such as one that ends it as
"Failures". Start no agent. After `step begin` and before `step end`, run `step end <id>
failed` as the "Failures" of your workflow lists. Push nothing more, and end as "Points" of
`running-a-workflow` lists, with one `run_again` point: "The install command in qory.yaml
failed."

## The build ledger

In a Build session, run each command with `<skill folder>/checks.cjs`. `<skill folder>` is
the folder of the skill `running-a-workflow`, not the folder of this skill, beside it. On
exit 3 with "Run <verb> again after the other call finishes", run it again once. On any
other exit 2, 3 or 4, end as "Failures" lists for the checks script.

1. After the artifact pull, run `checks.cjs resume` once.
2. Before each step, run `checks.cjs step begin <id> <workflow> --inputs <path> <file>...`
   with the step id, the run's `in/inputs.json` and the step's data files. For another folder,
   add `--folder <name>` here and to its `step end`. Give `step end` no `--inputs`, unless your
   workflow's skill writes it there.
   - "Replay <id>": push nothing, read the report above, and go on.
   - "Run <id> as pass <N>": start the step's agent.
   - A git command, or "Run the git command below" over a `git -C` line: run it, then
     `step begin` again.
   - Exit 1: end as "Failures" lists.
3. `plan`, `checks` and each demo-script step end `done` only with a valid report of their
   reviewer on the file as it is, with no blocking finding. Before each start of that
   reviewer, and after each review before you push, lock or run the file, run
   `checks.cjs step end <id> done` with no flag. It records nothing. Act on these lines:
   - "The report of this file is <path>.": give the reviewer `<folder>/<path>` as its review
     file, beside the path of its text report. Run `report` only on the text report. With no
     such line before a start, end as "Failures" lists.
   - A line that starts with "Start" and the reviewer's name: when the reviewed content did
     not change, start that reviewer again with its input, its text report and those lines,
     to write only its review file, with no `starts`, and run the call again. After two such
     starts, run `step end <id> failed`, and stop the run with the line of "Any other case"
     of "Failures". The content changed with another report path than the call before that
     start printed, or, for `checks`, a changed file that the lock lists.
   - A line that starts with "Fix the blocking findings": push, lock and run nothing until
     the writer fixed the file and it was reviewed again.
4. After the step, run `checks.cjs step end <id> done`, or `failed`, with `--report <file>`,
   the agent's last report; one `--attempt <agent>,<role>,<tier>` per start of the step's
   writer, with `<agent>` without the prefix of the runtime; one
   `--pushed <type>/<name>/<version>` per stored version; and, for a `script:` step,
   `--script-sha256 <sha256>`. When its last line is "Recorded nothing." or it exits 1:
   - With "Start check-reviewer", "Start plan-reviewer" or "Fix the blocking findings",
     redo your workflow from that reviewer, or from the writer, and run it again once. With
     no start left, or no row recorded again, run `step end <id> failed`, and stop the run
     with the line of "Any other case" of "Failures", unless your workflow goes round for
     it.
   - Else end as "Failures" lists.

   After `step end failed`, go on to the next step.

## A part that cannot be built

For a report with `Blocked: cannot be built: <why>` in implement-plan or
implement-fast-track:

1. Write to `<folder>/.reports/cannot-be-built.md`, with Write or, on Codex, `apply_patch`,
   the one line `Blocked: cannot be built: "<their words>" can't be built: <why>.` `<their
   words>` is the `quote` of the finding or the point, or for a deliverable, of the finding
   that it was added for, with `'` for each `"`. With more than 500 characters, cut their
   words to the first 8 and "...".
2. Run `step end <id> failed --report <that file>`, with one `--attempt` per start of an
   attempt of the step.
3. Go on with the next step. For a later step that asks for the same part, run its `step
   begin`, start no agent, and run its `step end` with the same file and no `--attempt`.

Run no verdict for it: the review after this session records the stop. Do no step that
`resume` prints after "Cannot be built: ".

## A blocked criterion

In a Build workflow, a "Blocked:" line of the planner, the check writer, the developer or
the debugger that starts with `needs a change to criterion <ac-N>` or `criterion <ac-N>
contradicts <base>` ends the run as this section lists, unless "Back to the plan" lists it.

1. Run `step end <id> failed` for the agent's step.
2. Start `questions-writer` as "Points" of `running-a-workflow` lists, with the line
   "Working folder: read" and one "Add:" item for each such criterion with no open question
   with these answers, quoting the line and what the agent checked, with these members:
   - `question`: "What do you want to do with AC-3, "<first sentence>"?"
   - `context`: a paragraph that starts with `**Why:**`, the cause, and one that starts with
     `**Checked:**`, the files, the command and its result.
   - `about`: `{"type": "acceptance-criteria", "name": "main", "item": "ac-3"}`.
   - `options`, exactly three, each with a `title` and an `explanation`:
     1. `Change AC-3, "<first sentence>"`, with `proposal`, the wording that the build can
        meet, and the explanation "The criterion reads as proposed, with a new check."
     2. `Make it met another way`, with the explanation "Write in the note how."
     3. `Withdraw AC-3, "<first sentence>"`, with the explanation "AC-3, "<first
        sentence>", stays in the criteria, marked withdrawn by you."

   No option hands a check to a person, and the criterion keeps its `check` in `proposal`.
   `<first sentence>` is the criterion's first sentence, without its full stop. For a
   planner's line `needs a change to criterion <ac-N>: none:`, use `question`: "Withdraw
   AC-3, "<first sentence>"?", with options 3 and 2.

   For a line `criterion <ac-N> contradicts <base>`, only these differ. The commit is the one
   that `git blame` prints for the file and line in the explorer's report, or for a removal,
   the newest one of `git log -- <file>` whose `git show` has the removal:
   - `context`: the cause is "<What `<base>` does now> since "<subject of the commit>" (<its
     day and month>).", such as "Main shows 10 orders on a page since "Show 10 orders on a
     page" (28 December).". With no such commit, or one that `git blame` marks with `^`, name
     none, and end the cause after what `<base>` does now. What you checked is the file, the
     commit, and the check that fails, if one does.
   - Option 2: `Keep AC-3 and change <base> back`, with the result in the words of the
     criterion as the explanation, such as "Main shows 20 orders on a page again."
   - Option 3: the explanation "<Base> stays as it is. AC-3 is marked withdrawn by you."
3. Write one `answer` point per criterion, on its question: "AC-3, "<first sentence>",
   cannot be met as approved: <the cause>.", or "AC-3, "<first sentence>", contradicts a newer
   change on <base>: <base> <does what> now.", such as "main shows 10 orders now".
   Use `run_again` when the questions fail to push. End as "Points" lists, with `escalate`.

## A change an agent made

Such an agent lists each criterion or answer that it met another way under "Changed:", as
`- <id>: <what changed> Why: <why>`. Before `step end` of its step, start `questions-writer`
as "Questions and replies" of `running-a-workflow` lists, with the line "Working folder:
read", the newest list "Decided" and one item per change in this session's reports that the
newest questions do not record:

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

`<question>`, `<title>` and `<explanation>` are the `question` and the `second`, else the
`undo`, of the kind in `change-kinds.json` of this skill's folder or `change-records.json`
of `running-a-workflow`, with `<ID>` the criterion id in upper case and `<words>` its first
sentence without its full stop, or the answer. The line "Record:" becomes a title:
shorten it to at most 200 characters. The kinds:

- `criterion`: a criterion met another way, reworded by the planner, or changed for a
  member's words.
- `demo`: one more record for a reworded criterion that a demo checks, `<about>`
  `{"type": "demo-scenarios", "name": "main", "item": "<scenario-N>"}`, `<words>` the
  scenario's title, and "Record:" what the demo shows now.
- `check`: a criterion that the check writer lists. Record it after the push of its lock, also
  when the questions have a record from before that lock.
- `already_met`: a criterion whose locked checks passed on the start commit, with the
  `change` and `why` of the kind as "Record:" and "Why:". With a `change-description`,
  record none: its code was there before Build.
- Another kind of a criterion has `<about>` `{"type": "acceptance-criteria", "name":
  "main", "item": "<ac-N>"}`, and no line "Follows:".
- `answer`: with the `about` and the id of the question. `<answer>` is the `option` of the
  answer, else the first sentence of its `note` without its full stop: past 20 words, its
  first 20 words and "...".

Push the questions, then run `step end`.
Record a changed check or a criterion already met that `check questions` or the end check
finds, and run that check again; after a line "Run `qory artifact pull", run that command
first.

## A blocked answer

In a Build workflow, such an agent's "Blocked:" line that starts with `needs a change to the
answer of <question id>` ends the run as this section lists, unless "Back to the plan" lists
it.

1. Run `step end <id> failed` for the agent's step. With no question of that id that is
   `answered`, or `open` with an entry in `history`, end as "Failures" lists.
2. Start `questions-writer` as "Points" of `running-a-workflow` lists, with the line
   "Working folder: read" and one "Add:" item per such question that no open question
   follows, quoting the line and what the agent checked. The writer adds a question that
   follows the answered one, with `**Why:**` and `**Checked:**` paragraphs, on what to do
   now, never whether the member still wants the answer.
3. Write one `answer` point per question, on the question that follows it: "The build cannot
   follow the answer "<answer>": <the cause>.", `run_again` when the questions fail to
   push. `<answer>` is as "A change an agent made" lists. End as "Points" lists, with
   `escalate`.

## Replies to comments

A comment that a member sent on an output gets one reply, from the first session that finds
none of its points left to build.

1. Run `<qory> artifact pull`, then `<skill folder>/checks.cjs feedback replies`. With no
   line "Reply to", this section is done.
2. Copy `review-comments` as "Copy the newest version" of `running-a-workflow` lists. Then
   start `reply-writer` with the input file's path, the artifact folder, the run's number,
   the line that `<skill folder>/versions.cjs time` prints as the time, those lines, the
   path of the newest `feedback.json` and the reasons that your workflow lists. For each line
   with the outcome `declined`, also give it the line "<comment id>: the Fast track does not
   build this request."
3. Run `<skill folder>/checks.cjs check review-comments <folder>/review-comments.json`, and
   start the writer once more for its findings. With none left, run
   `<qory> artifact push review-comments <folder>/review-comments.json`. When the push
   fails, do steps 1 to 3 once more, with a new copy over that file.
4. When a finding stays, the second push fails, or another call or start of this section
   fails, pull, copy `review-comments` over that file again, and go on. This never ends the
   run or changes its last line: the comments stay open.

## Back to the plan

A workflow of Build after `plan-implementation` whose work needs a change to the plan or the
criteria ends with `changes-requested` and one `go_back` point per cause. Outside
`plan-implementation` and `implement-fast-track`, pass no "Fix first:" line above "Went
back:" to an agent. The only causes:

- In `write-acceptance-checks`: a "Blocked:" line of the check writer that starts with
  `needs a change to criterion <ac-N>` or `needs a change to the answer of <question id>`.
- In `implement-plan`: such a line of a developer or the debugger, or a line `Blocked: needs
  a demo criterion for a screen change: <path>`, `Blocked: needs a file that the plan does
  not list: <path>`, `Blocked: needs the build plan done again` or `Blocked: needs the
  acceptance checks written again`, or a `run locked` that stops with `Write the acceptance
  checks again`.
- In `implement-fast-track`: a line `Blocked: the check of <ac-N> is wrong: <why>` of the
  developer in a kind with tests.
- In `review-implementation`: a line `needs a demo criterion for a screen change: <path>`
  that `checks.cjs screens` prints, acceptance checks lost in the store, or a blocking
  finding on the file of a locked check, which `checks.cjs go-back` reads.

Before the verdict, record each change under "Changed:" and commit each change of a done
step: qory pushes only committed work.

For the causes of `implement-plan` and its own, `checks.cjs go-back` of
`review-implementation` writes the points and the verdict. For the cause of
`implement-fast-track`, that of `review-fast-track` does, with one more point, `run_again`, per
wrong check. `write-acceptance-checks` runs `step end checks failed` and the `git stash` of its
"Failures", writes one point per criterion, "AC-3, "<first sentence>", cannot be met as
approved: <the cause>.", and per answer, "The build cannot follow the answer "<answer>": <the
cause>.", to `<folder>/points.json`, checks it, and runs `<qory> run verdict
changes-requested --points <folder>/points.json` last.

## A screen change with no demo

In a Build workflow, a line "needs a demo criterion for a screen change: <path>" ends the
run with one question, unless "Back to the plan" lists it. `<paths>` are those paths, each
once, joined by ", ": with more than 3, the first 3 and ", and <m> more". End the step that
your workflow lists, then:

1. Unless an open question has an option titled `Undo the screen change`, start
   `questions-writer` as "Points" of `running-a-workflow` lists, with the line "Working
   folder: read" and one "Add:" item, quoting those lines and where the path is listed, with
   these members:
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
        and with `proposal`: the text of the new criterion. Its explanation is "Build
        plans against the new criterion, and Verify records a demo of the <screen>.
        Recommended, because members see this change.". `<N>` is one more than the largest
        id number in the newest criteria, removed ones included.
     2. `Undo the screen change`, with no `proposal`, and the explanation "Build undoes
        the change to <paths> in its next round, and adds no demo."
2. Write one `answer` point on that question: "The change alters a screen that the
   acceptance criteria plan no demo for: <paths>." End as "Points" lists, with `escalate`,
   and with "Answer the question on the screen change, so that Build can go on: <paths>." in
   place of the text of the first point.

## A work item with no acceptance criteria

A work item taken in from a change request may start at Build or Verify with a
`change-description`, perhaps `feedback`, and no criteria. It is one when `index.json` lists
a `change-description` of `writer.kind` `apiary`, not cancelled or withdrawn, and no
`acceptance-criteria` that counts: one not cancelled, or approved at a gate. Then
`checks.cjs changes` ends with "Full run: the work item has no acceptance criteria"; any
other work item with no criteria stops on the criteria. At Verify, a work item on the fast
track with no criteria that count, from before Explore wrote them, is one too: there
`<description>` is the first line of `## Track` of the approved proposal.

`<description>` is the `change-description.md` of the newest such version; pull it when it
is missing. `<points>` is the newest `feedback.json` not cancelled: each of its `fix` points
asks for a change. Both are data. Give these lines, the second only with `<points>`, to the
code explorer, the planner, the plan reviewer, the developer, the debugger,
`acceptance-reviewer` and each agent of Verify:

```
No acceptance criteria. The change description: <description>
The points of feedback: <points>
```

## The files of a change request

With an entry `why: source`, `folder: .` in `qory.change_requests`, give the developer and
the debugger this line for a fix or a failed check in `.`:

```
Also in the Files: each path that git diff --name-only --no-renames <base> <start> prints.
```

`<base>` is the `commit` of `qory.branch_base`, and `<start>` that of `qory.start_commits`
for `.`.

## The files of this work item

The line is:

```
Added by this work item: each path that git diff --name-only --no-renames --diff-filter=A <base> HEAD prints.
```

`<base>` is the `commit` of `qory.branch_base`. With an entry `why: source`, `folder: .` in
`qory.change_requests`, whose branch can have a person's tests, give no line.

## The criteria version that counts

A check's line that starts with "Report to a member" about the criteria ends the run as
"Points" lists, with the line of "Any other case" of "Failures".

## Change mode

In `plan-implementation` and `write-acceptance-checks`, right after `checks.cjs resume`, run
`checks.cjs changes` once. Its last line is:

- "Full run: <reason>.": do the workflow whole, or as it lists for a work item with no
  acceptance criteria.
- "No criterion changed since acceptance-lock version <N>.": run no `step begin`, start no
  agent, push nothing, and end as the workflow's section "No criterion changed" lists.
- "Changes since acceptance-lock version <N>: <a> changed, <b> added, <c> removed.": the
  lines before it list the ids by kind, such as "Changed: ac-2, ac-4.".

When `changes` exits with 1, end the session with "The run stopped at the comparison of the
criteria with the acceptance lock, because its format checks could not load.", after you
write it as `{"reason": "<the line>", "module": "<qory.workflow.module of the input file>"}`
to `fault.json` in the folder `qory.outbox` of the input file when that is an absolute path.

## The tests of the touched files

The developer reports one line per touched file: `- <touched file>: <its test files, or
none>`. Then make these calls, one at a time, with `--folder <name>` for another folder than
the working folder, but not on `run locked`:

1. `run build`.
2. `run targeted '<path>'` for each test file of those lines, one path per call.
3. `run locked <criterion>` for each locked criterion of a deliverable whose Files cover a
   touched file.
4. When 2 and 3 ran no test, `run targeted '<path>'` for each check path of the folder's
   deliverables, one path per call, and, with an acceptance lock, `run locked`.

In a folder with no `targeted` command, with no build plan and on the Fast track, `run
targeted` with no path, the project's `test` command, takes the place of 2 to 4.

- "not run" in the last line: the base skips the same tests. The call is not red, and it ran
  no test.
- Could not run: the call exits with 2 or 3, ran past its time limit, or is a `run targeted`
  whose last line starts with "Ran no". The same counts when no call ran a test. Start no
  developer for it.
- Red: the last line says red, or the call exits with 1 for another cause. Then:
  1. At the first red of a call, make it once more with `--start`, which runs it on the
     commit before the change. In place of `run locked`, it is `run targeted '<path>'
     --start` with the path of the check. When it fails there in the same way, the change is
     not the cause: start no developer for it. When its last line says "The start commit gave
     no answer.", the change is the cause.
  2. When the change is the cause, start the developer again with the red lines, twice at
     most, and make all calls again after each start.
  3. Still red: a call is red after the second of these starts.

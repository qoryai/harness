---
name: running-a-software-workflow
description: Load in the main session of a small or high-level workflow of the software factory, after running-a-workflow, and never in an agent. Contains the further repositories, the folders of a run, the stops on the spec and its criteria, a criterion that Build cannot meet, a change that an agent of Build made, an answer that Build cannot follow, a screen change with no demo, Change mode, the files that each check takes, the plain words of each type, and the steps of the build ledger.
---

# Running a software workflow

This skill adds to `running-a-workflow` the parts of a run that use the words of software.
Each section names the section of `running-a-workflow` that it adds to.

Give the line "Working folder: read" at each start of `questions-writer`,
`questions-reviewer` and `reply-writer`, whatever its reason: the checkout is the target also
of a run whose input file has no `target`.

## Further repositories

Besides the commands that "What you do" of `running-a-workflow` lists, you run this `find`.
Before the first agent starts, run it once per run, and again only when you lost its
output:

```
find . -maxdepth 2 -path ./.qory/repositories -type d
```

Also under a higher workflow, give the code explorer, the spec writer, and the decision
writer and reviewer one line at each start: "Further repositories: yes" when the `find`
printed the folder, else "Further repositories: no". When it printed the folder, also give
the questions writer and reviewer the line "Also search: .qory/repositories" at each
start.

## Folders of a run

A run can write in more than one folder: the checkout of each change request that
`qory.change_requests` of the input file lists. Its `folder` is `.`, the working folder, or
`.qory/change-requests/<name>`, where `<name>` is the `name` of its entry. With no entry
whose `folder` is not `.`, the run has one folder: skip this section.

- The folder of an entry with `why` `source` is lasting: every run of the work item has it.
  An entry with `why` `named` is in this run only. Plan a row of the build plan, a locked
  check or a change of the Fast track only in a lasting folder, as a later run has no named
  folder.
- Write a file of a folder other than `.` as `<name>: <path>`, with the path from the top of
  that folder. A path with no name is of the working folder. The Files and Check cells of
  the build plan, the changed files of `## Track`, the `file` of a finding, and the lines of
  `screens`, `files` and the build report have this form.
- A deliverable has the files of one folder. For each folder other than `.` that its rows
  change, a build plan, or a proposal on the Fast track, has a section
  `## Commands in <name>` after `## Commands`, with the table of `## Commands` for that
  folder.
- Act on a folder other than `.` with `--folder <name>`, in the form that each workflow
  writes, and run a git command there as `git -C .qory/change-requests/<name>`. `run locked`
  takes no `--folder`: it runs each locked check in the folder of its `repository`.

## Stops on the spec

This line adds to the lines of "Failures" for a "Blocked:" line before the first push:

- One that starts with `needs a change to criterion`, `needs a new criterion` or
  `needs a change to the spec`, with an `answer` point, except a line on a criterion that
  "A blocked criterion" lists:
  - criterion: "<ID>, "<criterion text>", needs a change before the run can write the
    <output>: <the change>." Example: "AC-3, "A member exports up to 50,000 rows to CSV",
    needs a change before the run can write the demo scenarios: the feedback asks for an
    export of the filtered rows only."
  - new criterion: "The acceptance criteria need a new criterion before the run can write
    the <output>: <the change>."
  - spec: "The spec needs a change before the run can write the <output>: <the change>."

  `<ID>` is the id on the "Blocked:" line in upper case, and `<criterion text>` is the first
  sentence of that criterion in the newest acceptance criteria, without its full stop: read
  that line with a read form of `run-artifacts`, besides what "What you do" of
  `running-a-workflow` lets you read. `<the change>` is the change that the "Blocked:"
  line states after the colon that follows its start. When the line states none, end the
  text after `<output>`.
- In Build, one that starts with `needs a demo criterion for a screen change: `, also as a
  line that `checks.cjs screens` prints: end as "A screen change with no demo" lists, in
  place of a point of this list.

## More than 7 deliverables

A build plan has at most 7 deliverables, and `check build-plan` fails a plan with more,
unless a member answered "Build all <n> changes in this work item." with `<n>` of 8 or
more: then the newest such answer sets the limit, and option 1 of a later question keeps
it. Send that finding to no writer, cut nothing
yourself, start no reviewer, and push no build plan.

1. Take `<n>`, the number of deliverables, and `<m>`, the limit, from the first line of the
   finding, "Plan at most <m> separate changes, ... the plan has <n>". With `<m>` above 7,
   a member allowed `<m>`: after this step and step 2, do "More than a member allowed" in
   place of steps 3 and 4.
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

   When every criterion of the later deliverables is in the first 7 too, no criterion
   belongs only to the later changes. Then `<other criteria>` in the context is each
   criterion of the later deliverables, and option 1 is this text in place of the one
   above:

   ```
   Option 1 (recommended): Build the first 7 changes here; take in the other <j> changes
   (<short names>) as a new work item. Explanation: Both work items check the same
   criteria. The new work item has the changes <short names>.
   ```

   With `<j>` 1, write "the other 1 change (<short name>)" and "The new work item has the
   change <short name>."

   Cut the lists to fit. A list is `<criteria>`, `<other criteria>` or `<short names>`, when
   the item that you write has it, and it is the same in each place that it appears. While the title of option 1 has more than
   200 characters or the context has more than 120 words, remove the last item of the list
   with the most items (the first of them in the order above on a tie), and end that list
   with ", and <m> more", where `<m>` counts the items removed from that list. A list keeps
   at least one item. When each list has one item and a limit is still passed, cut each
   quote to its first 5 words and "...".

4. Push the questions, and write `points.json` with one point, as "Points" lists. The text
   of the point is "The build plan has <n> separate changes, and one build has at most 7.",
   its action is `answer`, and its `question` is the id that the questions writer lists
   under "Added:". Then end as "Points" lists.

## More than a member allowed

When the finding has `<m>` above 7, a member allowed `<m>` changes for this work item, and
the plan has `<n>` over it. After steps 1 and 2 of "More than 7 deliverables", do these
steps in place of its steps 3 and 4:

1. Take `<date>` from two notes of `<qory> work-item show`: the newest with the `kind`
   `request_changes`, and the newest with the `kind` `answer` whose text is "Build all <m>
   changes in this work item.". `<date>` is the first 10 characters of the `at` of the
   newer of the two, as `2026-11-16`: the date of the feedback or the answer that led to
   this plan. When neither note has an `at` that starts with `YYYY-MM-DD`, push nothing
   and end the run as "Failures" of `running-a-workflow` lists.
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

"Check before each review" runs `check` with these types and files, each at the top of the
artifact folder: `spec` with `spec.md`, `acceptance-criteria` with
`acceptance-criteria.json`, `decision-record` with `decision-record.md`, `demo-scenarios`
with `demo-scenarios.md`, and `build-plan` with `build-plan.md`. A mockup has no checks.
Nor does the draft of an acceptance lock before its review: it has no SHA-256 until
`checks.cjs lock` fills it and checks it.

## Types in plain words

In the text of a point and in the last line of "The end", name each type in these words:
"spec" for `spec`, "acceptance criteria" for `acceptance-criteria`, "technical decision
record" for `decision-record`, "mockups" for `mockup`, "demo scenarios" for
`demo-scenarios`, "build plan" for `build-plan`, and "acceptance lock" for
`acceptance-lock`.

## The build ledger

In a Build session, these steps add to "What you do" of `running-a-workflow`. Run each
command with `<skill folder>/checks.cjs`. `<skill folder>` is the folder of the skill
`running-a-workflow`, not the folder of this skill: put `running-a-workflow` in place of the
last name of the folder that your runtime states for this skill. When the script exits 3
with a first line "Run <verb> again after the other call finishes", another call held the
ledger: when that call has ended, run the same command again, once. When it exits with 2, 3
or 4 otherwise, end as "Failures" lists for the checks script.

1. After the artifact pull, and before the first step, run `checks.cjs resume` once. A line
   "Run <id> again" names a step whose session stopped while it ran: that step runs again.
2. Before each step, run
   `checks.cjs step begin <id> <workflow> --inputs <path> <file>...`, with the id of the
   step, such as `deliverable:d-2`, the name of your workflow, the path of the run's
   inputs, the file that ends in `/in/inputs.json` in the prompt, and the data files that
   your workflow lists for the step. Name no skill or agent file: `step begin` adds the
   `SKILL.md` of the step's skill and the agent file of each role of the step, so a change
   to either runs the step again. For a step in another folder of the run, add
   `--folder <name>` with the folder's name, and give `step end` of that step the same
   `--folder <name>`.
   - With "Replay <id>", start no agent and push nothing for the step: read the report
     above that line, and go on to the next step.
   - With "Run <id> as pass <N>", start the step's agent.
   - With "Start no new step", check `points.json` with `check points`, and end the run
     with `escalate`, as "Points" of `running-a-workflow` lists. The script wrote the point.
   - With "Run git stash push" or "Run git reset --keep" and exit 1, a failed step left a
     change or a commit: run that command as the line prints it, with the full commit id of
     `git reset --keep`, with which its line ends, then the same `step begin` again. With
     "Run the git command below" and exit 1, a failed step in another folder did so: run the
     line under it, which starts with `git -C`, as it prints it, then the same `step begin`
     again. These commands keep the step's files: in a stash, and in the reflog of git.
   - With any other line and exit 1, start no agent, and end as "Failures" lists.
3. The steps `plan`, `checks` and each step of a demo script, `script:scenario-1` and
   `script:scenario-1#2`, end `done` only with a valid report of their reviewer for the file
   as it is, with no blocking finding. Run `checks.cjs step end <id> done` with no flag
   before each start of that reviewer, also when the file did not change, and after each
   review, before you push, lock or run the file. This call records nothing. When it only
   answers, it exits with 0 and its last line is "Recorded nothing."; with another finding,
   such as an edit that no step committed, it exits with 1. For `checks`, such an edit is no
   finding of this call: `freeze` commits the checks after their review. Read the lines that
   these cases list with either exit, and do nothing on a line that they do not list:
   - Before a start, a line "The report of this file is <path>." has the path: give the
     reviewer `<folder>/<path>` as the report file. With no such line, end as "Failures"
     lists, unless the skill of your workflow lists the line it printed.
   - After a review whose last word is not `blocked`, a line that starts with "Start" and
     the reviewer's name means that the report file is missing or breaks its format, which
     the line after it states. Start the same reviewer again with the input it got, the path
     of its text report and those lines, and tell it to write only its report file, with the
     findings of that text report. That start does not count toward the reviewer's start
     limit, so run no `starts` before it. This applies only when the file did not change
     since that review; a review of a changed file counts as the skill of your workflow
     lists. The reviewed content changed when the path in the line "The report of this file
     is <path>." differs from the path that the call before the start printed. For `checks`,
     the reviewed content also includes the files that the lock lists, and the session and
     the causes of the run that name a criterion of the draft. Then run the call again. When
     the line is still there after two such starts, run `step end <id> failed`, and end as
     "Failures" lists.
   - After a review, a line that starts with "Fix the blocking findings" means that the
     report file has a blocking finding: push, lock and run nothing. The file needs a fix of
     its writer and a new review, as your workflow lists for a finding marked `break`.
4. After the step, run `checks.cjs step end <id> done`, or `failed` when the step failed.
   Add `--report <file>` with the agent's last report under `.reports`, one
   `--attempt <agent>,<role>,<tier>` per start of the step's writer, as your workflow writes
   it out, where `<agent>` is the agent's name without the prefix of the runtime, such as
   `software-developer` for `harness:software-developer`, one
   `--pushed <type>/<name>/<version>` per version the step stored, and, for a step
   `script:`, `--script-sha256 <sha256>`. The writer is the agent that writes the step's
   file or change, such as the planner of `plan`. A start of an explorer or a reviewer adds
   no `--attempt`, and neither does a start that only fixes its report. `step end` takes at
   most 3 `--attempt`: when the writer started more than 3 times, give the last 3.
   `step end` adds the model of each start: the `model:` of the agent file, else the `model`
   of the session's `settings.json`; on Codex, the `model` of `agents/<agent>.toml`, else of
   `config.toml`; else `unknown`. When
   `step end done` exits with 1, the step made an edit that no commit of the step has, the
   step's file has no passing review, the report has a list `Left out:` that `report-build`
   cannot read, or the report of a fix of a finding `fix:f<n>` has no line `Reply:`. The
   report of a step `fix:p<n>`, the fix of a point of a member's feedback, needs one line
   `Reply: fixed:`, and `Reply: disputed:` fails it with "Write Reply: fixed: <reason> in the
   report of fix:p<n>.". With "Fix the list Left out: of your report.", "Add one line
   Reply:" or "Write Reply: fixed:", fix the report with
   its writer, then run `step end done` again once. If it exits 1 on the report again, run
   `step end <id> failed --report <file>` with the cause. With a line that starts with
   "Start check-reviewer", "Start plan-reviewer" or "Fix the blocking findings", do the
   steps of your workflow from the start of that reviewer again, or from the start of the
   writer for a blocking finding, then run `step end done` again once. If no start of that
   reviewer is left, or it exits 1 on the review again, run `step end <id> failed`, and end
   as "Failures" lists. Else end as "Failures" lists. `step end failed`
   records the row and exits 0, also when it prints a line that it left the report out:
   go on to the next step.

   The only valid list in a step report is a line `Left out:` (or `**Left out:**`) at the
   start of a line, then one line `- <item>: <risk>` per item (`*` also works as the
   bullet), each at the start of its line. Blank lines are skipped. The list ends at the
   next heading (a line that starts with `#`) or at the end of the report: write it
   last, or follow it with a heading. Any other line in it, and any other spelling of
   the header, such as `## Left out` or `left out:`, makes the list unreadable.
   `Left out: none` is the empty list.

## A blocked criterion

In a Build workflow, a "Blocked:" line of the agent of `planner`, `check-writer`,
`developer` or `debugger` that starts with `needs a change to criterion <ac-N>` ends the run
as this section lists, in place of "Stops on the spec": the agent cannot meet that criterion
as a member approved it. Where "Back to the plan" lists the line as a cause, do that section in
place of this one.

1. Run `step end <id> failed` for the step that ran the agent, as your workflow lists.
2. Start `questions-writer` as "Points" of `running-a-workflow` lists, with the line
   "Working folder: read" and one "Add:" item for each such criterion that has no open
   question with those answers in the newest `questions`, with `about.item` set to its
   id. The item quotes the "Blocked:" line and what the agent checked: the files, the command
   and its result. Write in the item the members below, filled in, with the two paragraphs of
   `context` and the rule on 120 words: the writer adds a question with these members:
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

   Qory Apiary adds a fourth answer that the person writes, so the question has no option
   for it. `<first sentence>` is the first sentence of the criterion in the newest
   acceptance criteria, without its full stop, as "Stops on the spec" reads it.

   When the line of the planner starts with `needs a change to criterion <ac-N>: none:`,
   no wording and no other way meets the criterion, so there is no change to propose. The
   question then has these members in place of those above, and the same `context` and
   `about`:
   - `question`: "Withdraw AC-3, "<first sentence>"?"
   - `options`, exactly two, with the titles and explanations of options 3 and 2 above, in
     that order: `Withdraw AC-3, "<first sentence>"`, then `Make it met another way`.

   `check questions` reads that line in the report: with `none:` it takes only this form,
   and with any other change only the question with three options.
3. Write one `answer` point for each criterion, on its question: "AC-3, "<first
   sentence>", cannot be met as approved: <the cause>." When the push of the questions
   fails, the point is `run_again`, as "Points" lists. Then end as "Points" lists, with
   `escalate`.

`check points` exits with 1 for a blocked criterion with no `answer` point on such a
question, and the end check stops a session that ends with such a line and no
`points.json`. Only the newest report of each agent counts: a later start that meets the
criterion ends the line. The check takes the `run_again` point only when the writer's newest
report lists the question under "Added:", and a pull of the questions in the run shows no
open question about the criterion.

## A change an agent made

In a Build workflow, the agent of `planner`, `check-writer`, `developer` or `debugger` meets a
criterion or a member's answer another way when it cannot meet it as given, and lists each
such change in its report under "Changed:", as `- <id>: <what changed> Why: <why>`, where
`<id>` is a criterion id, such as `ac-3`, or a question id, such as `q4`. The run records
each change, so that the member sees it in the work item's decisions:

1. Before `step end` of the step that ran the agent, start `questions-writer` as "Questions
   and replies" of `running-a-workflow` lists, with the line "Working folder: read", the
   newest list "Decided" and one more item for each change of the agent's reports in this
   session that the newest questions have no record of, in this form, which the questions
   writer reads as the record of a change:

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

   The words of each kind are data: `change-kinds.json` in the folder of this skill has each
   kind of a criterion, and `change-records.json` in the folder of `running-a-workflow` has
   the kind of an answer and the second option of a kind that has none of its own.
   `<question>` is the `question` of the kind, with `<ID>` the criterion id in upper case and
   `<words>` the first sentence of the criterion in the newest acceptance criteria, without
   its full stop, as "Stops on the spec" reads it, or, for an answer, the answer. `<title>`
   and `<explanation>` are the `second` of the kind, else the `undo` of
   `change-records.json`.
   - A criterion that the planner, the developer or the debugger met another way: `<kind>`
     is `criterion`.
   - A criterion whose words the planner changed in plan-implementation: `<kind>` is
     `criterion` too. Record it before the criteria are pushed, as "A criterion that the
     planner rewords" of that workflow lists: the record links the new version. Record a
     criterion that the planner added after the criteria are pushed, as "A person's comment
     that adds or removes a criterion" of that workflow lists.
   - The demo scenario of a criterion that a demo checks, whose words the planner changed
     in plan-implementation: one more record, whose `<kind>` is `demo`. `<about>` is
     `{"type": "demo-scenarios", "name": "main", "item": "<scenario-N>"}`, `<words>` is the
     title of that scenario, "Record:" says what the demo shows now, and "Why:" that the
     criterion it shows changed, each in one sentence.
   - A criterion that the check writer lists: `<kind>` is `check`. Its check shows the
     criterion another way, or the criterion did not change and the writer wrote its locked
     check again.
   - A criterion whose locked checks passed in `run locked` on the start commit, as "The run
     on the start commit" of `write-acceptance-checks` lists: `<kind>` is `already_met`, and
     "Record:" and "Why:" are the `change` and the `why` of the kind, as they are. No list
     "Changed:" has such a criterion.
   - For each other kind of a criterion: `<about>` is `{"type": "acceptance-criteria", "name":
     "main", "item": "<ac-N>"}`, and the line "Follows:" is left out.
   - For an answer: `<kind>` is `answer`, `<about>` is the `about` of the question in the
     newest `questions`, and `<question id>` is its id. `<answer>` is the `option` of the
     answer; with no `option`, the first sentence of its `note` without its full stop: with
     more than 20 words, its first 20 words and "...".
2. Take the time and push the questions as "Questions and replies" lists, then run `step
   end`. With a finding of `check questions` on a record, start the agent again with the
   finding quoted, and tell it to change nothing but its list "Changed:".

`check questions` refuses a record of a change whose form breaks its kind. The end check
stops a session whose agents list a change in any report that no record in the questions
covers: one whose `follows` lists the question, or whose `about.item` is the criterion and
whose `decision.changed` is the kind of the change. An agent that fills two roles may
have a record of the kind of either role.

The end check finds two changes with no list "Changed:", from what the tools stored:

- A changed check. The lock of the run has other bytes or another result (`failed_with`,
  `already_met`) for the check of a criterion that did not change than the lock that the
  newest stored verification ran on. Verify ran that check, so the change needs a record
  of the kind `check`. With no verification stored, no record is due: a lock of an
  earlier round of the same Build is the run's own work, and a fix of its check needs no
  record. The end check pulls both locks and the verification by itself; when it prints
  a line that starts with "Run `qory artifact pull", run that command, then `end` again.
- A criterion already met. `step end checks done` writes each criterion whose locked checks
  passed in `run locked` on the start commit to its row of the build ledger. Each one needs
  a record of the kind `already_met`, whatever the report of the check writer says. The
  record stays due in a later session and in the next round, until the questions have it.

A check that the run keeps for a cause, and that fails on the start commit as before,
changes nothing that a member has seen and needs no record. A withdrawn record covers
nothing, and one whose second
option a member picked covers only a change made before that answer. With such a finding,
record the change as step 1 lists, then run `end` again: the finding gives no point. For a
changed check that no report lists, start the check writer again with the finding quoted,
and tell it to change nothing but its list "Changed:": the record takes its words from
that item.

## A blocked answer

In a Build workflow, a "Blocked:" line of the agent of `planner`, `check-writer`,
`developer` or `debugger` that starts with `needs a change to the answer of <question id>`
ends the run as this section lists, in place of "Stops on the spec": the agent cannot follow
a member's answer to that question, nor meet its intent another way. The run never asks the
question again: one new question says what blocks the answer. Where "Back to the plan" lists
the line as a cause, do that section in place of this one.

1. Run `step end <id> failed` for the step that ran the agent, as your workflow lists.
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
   follows the id, without its full stop. Then end as "Points" lists, with `escalate`.

`check points` exits with 1 for a blocked answer with no `answer` point on an open question
that follows its question, and the end check stops a session that ends with such a line and
no `points.json`. Only the newest report of each agent counts. When the push of the
questions fails, the point is `run_again`, as "Points" lists, and the check takes it only
when the writer's newest report lists such a question under "Added:", and a pull of the
questions in the run does not have it.

## Back to the plan

A workflow of Build after `plan-implementation` cannot change the plan or the acceptance
criteria. When its work needs such a change, the run asks no member: it ends with
`changes-requested` and one `go_back` point for each cause. Qory Apiary then starts Build
again at its first workflow, in a new run with a new checkout, where the process gives the
workflow a `return`. `analyze-feedback` runs first, and `plan-implementation` reads the
points, as its section "After a go-back" lists. Until Build's gate passes,
`checks.cjs fixes` prints those points in every session of Build, above its line "Went
back:". In a workflow other than `plan-implementation`, pass no "Fix first:" line above
"Went back:" to an agent: the plan of this run already read them. These are the causes, and
nothing else is one:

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

Every other end stays `run_again`, `answer` or a failure, as its workflow lists: a `go_back`
point for work that the next round can fix sends the plan back for nothing. "A blocked
criterion", "A blocked answer" and "A screen change with no demo" list the question for the
same line of the planner, and for a workflow that this section does not list.

A member reads the text of a `go_back` point: when Build went back as often as the process
allows, Qory Apiary shows the points of the last run to a member. So each text says in a few
plain words what the plan must change, by the rules for the `text` of a point in "Points" of
`running-a-workflow`, and uses no word of how the run works. Write one point for each
criterion, one for each answer, one for the screen files together, one for the files
that the plan does not list together, and one for each step whose change the plan did not
get:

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
blocked answer" lists them, and `<paths>` as "A screen change with no demo" lists them. For a
criterion, `<the cause>` is what the "Blocked:" line states after the colon that follows the
id, without its full stop.

A go-back keeps only what the run committed and pushed: the new run has a new checkout. So
before the verdict, record each change under "Changed:" as "A change an agent made" lists, and
leave no change of a done step outside a commit. Each workflow ends this way:

- `write-acceptance-checks`: run `step end checks failed`, and the `git stash` of its section
  "Failures". Write the points to `<folder>/points.json`, check them as "Points" of
  `running-a-workflow` lists, and run `<qory> run verdict changes-requested --points
  <folder>/points.json` as the last command. Start no `questions-writer`. `check points` exits
  with 1 for such a line with no `go_back` point in one of these forms, and the end check stops
  a session that ends with such a line and no `points.json`.
- `implement-plan`: its session records no verdict, as its section "A criterion that a
  writer cannot meet, or an answer it cannot follow" lists. The report of the failed step
  keeps the line in the build ledger.
- `review-implementation`: `checks.cjs go-back` reads those lines from the build ledger, or
  the lines of `screens`, writes the points, and records the verdict, before any reviewer
  starts.

## A screen change with no demo

In a Build workflow, a changed file that people see, and that no demo criterion covers, ends
the run with one question to a member: add a criterion checked by `Demo:`, with its demo
scenario, or undo the change. Such a file is the path of a line "needs a demo criterion for
a screen change: <path>" that `checks.cjs screens` prints, or of an agent's line `Blocked:
needs a demo criterion for a screen change: <path>`. `<paths>` are those paths, each once,
joined by ", ": with more than 3, the first 3 and ", and <m> more", where `<m>` counts the
rest. Where "Back to the plan" lists the line as a cause, do that section in place of this
one. Your workflow lists the step to end first. Then:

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
     approved acceptance criteria plan no demo for it.", and a paragraph that
     starts with `**Checked:**` and states what the run checked, such as "**Checked:** the
     build plan lists the file for d-2, "Show the status filter"."
   - `about`: `{"type": "acceptance-criteria", "name": "main"}`, with no `item`: the
     criterion is new.
   - `options`, exactly two, each with a `title` and an `explanation`:
     1. `Add AC-<N>: "Demo: <what the demo shows>"`, with `recommended` set to `true`
        and with `proposal`: the text of the new criterion, a blank line, then the step
        table of its demo scenario. Its explanation is "Build plans against the new
        criterion, and Verify records a demo of the <screen>. Recommended, because members
        see this change.": an explanation has at most 2 sentences. `<N>` is one more than
        the largest number of an id in the newest acceptance criteria, a removed criterion
        included.
     2. `Undo the screen change`, with no `proposal`, and the explanation "Build undoes
        the change to <paths> in its next round, and adds no demo."
2. Write one `answer` point on that question: "The change alters a screen that the
   acceptance criteria plan no demo for: <paths>." Then end as "Points" lists, with
   `escalate`, and end with "Answer the question on the screen change, so that Build can go
   on: <paths>." in place of the text of the first point.

## The criteria version that counts

Each check reads the acceptance criteria version that Qory Apiary serves as approved. When
`index.json` lists a newer version, the checks still read the approved version: go on, and
ask no question about the newer version. A line of a check that starts with "Report to a member" and is about the
criteria is a fault that no agent fixes: start no agent, and end as "Failures" lists.

## Change mode

`plan-implementation` and `write-acceptance-checks` redo only what a changed criterion
touches. Right after `checks.cjs resume`, run `checks.cjs changes` once. It pulls the
criteria version that the newest acceptance lock locks, compares it with the criteria
version that the run reads, prints the ids, and writes `.qory/build/changes.json` in the
working folder. The tool guard denies an agent's writes below `.qory/build/`. A file written
past it can change what is planned, but not a check's result: `keptFiles` and
`lock --verify` refuse a wrong result. The last line of its output is one of these three. Of
the build plan it reads only that a version exists and the targeted rows of the newest
version (Test files, command and format):

- "Full run: <reason>." There is no lock that counts, no build plan or no approved criteria.
  A stored lock that the schema of its type refuses counts as no lock. Do the workflow
  whole, as you would without this section. A line "Feedback changes:" before it is the
  line of the next case.
- "No criterion changed since acceptance-lock version <N>." Run no `step begin`, start no
  agent, push nothing, and read no stop of the build plan, such as a missing check path:
  the workflow ends as its section "No criterion changed" lists. A build plan that is
  newer than the lock stays as it is. A line before it, such as "Commands to lock again:
  ac-1, ac-2.", lists the criteria whose locked command or format is not that of the
  targeted row of the check's path, filled with the path: `write-acceptance-checks` then
  locks again as its section "Commands to lock again" lists. A line "Feedback changes:
  ac-2." before it lists the criteria whose words a person asks to change in a comment or a
  reply, with the line "Fix first: p<N>: <change>" of each such point of the feedback under
  it: `plan-implementation` then starts its planner, as its section "A person's comment on a
  criterion" lists, and `write-acceptance-checks` does nothing for the line. The line is
  also printed before "Full run:" and after the lines of the next case.
- "Changes since acceptance-lock version <N>: <a> changed, <b> added, <c> removed." The
  lines before it list the ids as "Changed: ac-2, ac-4.", "Added: ac-5.", "Removed: ac-3.",
  "Causes of the run: ac-1.", "Checks to write: ac-1, ac-2, ac-5.", "Checks to drop: ac-3."
  and "Commands to lock again: ac-1.", each only when it has an id. A cause of the run is the
  check of a criterion that did not change and that the run must judge again: an open
  finding or a `run_again` point of a request for changes names it, a member picked "Undo
  this change" or "It isn't met yet" on its record, it did not fail on the start commit,
  or the step `checks` failed after the run stored its lock. The writer writes its check
  again or keeps it, and the check reviewer judges which, also when no criterion changed.
  Under "Causes of the run:",
  each such finding or point has its line, as "Fix first: <finding or point>".
  A check to drop is the check of a criterion that is removed or no longer planned as
  `Tests`. Quote these lines when your workflow lists passing the ids to an agent.

When `changes` exits with 2 or 3, end as "Failures" lists for the checks script. With 1,
end as "Points" lists, with "The run stopped at the comparison of the criteria with the
acceptance lock, because its format checks could not load."

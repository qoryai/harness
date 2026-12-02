---
name: workflow-plan-the-build
description: "Orchestrate the build plan of one ticket: start the code explorer, the build planner and the plan reviewer in that order, decide on each finding, and push the plan. A plan of more than 7 deliverables ends with a question to a member. Use in a headless run of the workflow plan-the-build."
---

# Plan the build

This workflow requires subagents.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<output>` is
  `build-plan`, `<workflow>` is `plan-the-build`, and what changed is the `d-N` ids that
  changed. In the lines of its sections "Failures" and "The end",
  `<output>` stands for "build plan".
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`.

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the three cannot be loaded, push nothing and end with "The run could
not load the rules it needs, so it pushed no build plan."

Give the line "Working folder: read" at each start of the code explorer, the planner, the
plan reviewer and the questions writer, whatever its reason: the checkout is the target also
of a run whose input file has no `target`.

## The order of the run

1. Pull, then run `<qory> work-item show`. Run the `find` of "Further repositories" of
   `running-a-software-workflow`. Then run `<skill folder>/checks.cjs resume` once, as "The
   build ledger" of that skill lists. Then do "The revert of a Fast track attempt". Then run
   `<skill folder>/checks.cjs changes` once, as "Change mode" of that skill lists. With the
   line "No criterion changed since", do "No criterion changed" and go no further in this
   list.
2. Run `step begin` for the step `plan` of the workflow `plan-the-build`, as "The build
   ledger" lists. Its files are the `acceptance-criteria.json` of the target version,
   `<folder>/acceptance-criteria/main/v<T>/acceptance-criteria.json`, and, when the work
   item has one, the `spec.md` that the pull wrote, the `SKILL.md` of this skill and the
   agent file of ${qory:agents/planner}. `<T>` is the `target` of
   `.qory/build/changes.json` in the working folder, which `changes` wrote: the criteria
   version that the checks script reads the build plan against. After the line "Full run:",
   that file has no `target`, and `<T>` is the largest `number` of the versions of
   `acceptance-criteria` in `<folder>/index.json` with no `cancelled` set to `true`. That
   version can be above the one that `check build-plan` reads; the check then prints a
   finding for a member, and the run pushes no plan. A newer target version has other
   bytes, so `step begin` then runs `plan` as a new pass.
   With "Replay plan", start no agent and push nothing: the earlier plan stands, so go to
   "The end".
3. Copy the newest `build-plan`, as "Copy the newest version" lists, when the work item has
   one. Then run `<skill folder>/checks.cjs commands --inputs <input file>` once, as "Module
   commands" lists. Then start ${qory:agents/explorer} with the input file's path, the
   artifact folder, the "Further repositories" line, the module lines, the line "Working
   folder: read", and what to settle: for each criterion of the `acceptance-criteria.json`
   of step 2, whose path you give it, the files that its change touches, the tests of that
   area, and the commands that run the tests, the linter, the type check, the build and the
   app. In change mode, give it the lines "Changed:" and "Added:" of `changes`, quoted, and
   ask for the criteria on them only. Run `notes` for it with `--tree`, as "Notes in a
   start" of `running-a-workflow` lists. A subagent may be unable to start another, so you
   start this agent first and pass its facts on, unchanged.
4. Start ${qory:agents/planner} with the input file's path, the artifact folder, the run's
   number, the notes, the "Further repositories" line, the line "Working folder: read", the
   path of the `acceptance-criteria.json` of step 2, the code explorer's report, unchanged,
   the module lines, and any finding to fix. In change mode, also give it the lines
   "Changed:", "Added:" and "Removed:" of `changes`, quoted, and tell it to change only the
   deliverables that list those criteria: `check build-plan` finds a changed deliverable
   that lists none. Run `notes` for it with `--files`, as "Notes in a start" of
   `running-a-workflow` lists, and give it the paths that the explorer's report lists under
   "Facts:". It drafts `build-plan.md`.
5. Run `check build-plan --inputs <input file> <folder>/build-plan.md`, as "Check before
   each review" lists. When a line starts with "Plan at most", the plan has more
   deliverables than the check allows, which is 7 unless a member's answer allows more: do
   "More than 7 deliverables", and go no further in this list. When `check` exits with 0,
   run `<skill folder>/checks.cjs screens --inputs <input file> --plan`. With 1, a file of
   the Files of the plan is a screen file that no demo criterion covers: run
   `step end plan failed`, push nothing, and end as "Stops on the spec" of
   `running-a-software-workflow` lists for each line that starts with `needs a demo
   criterion for a screen change: `. With 2 or 3, end as "Failures" lists for the checks
   script.
6. Run `<skill folder>/checks.cjs step end plan done` for the path of the report file, as
   "The build ledger" lists. Start ${qory:agents/plan-reviewer} with the input file's path,
   the artifact folder, the run's number, the notes, the line "Working folder: read", the
   code explorer's report, unchanged, the path of the report file, and the lines under
   "Checks:" that "Check before each review" lists. After each review, run the same call
   again for the report that the reviewer wrote, as "The build ledger" lists, and do no
   step 7 while it prints a line that starts with "Start plan-reviewer" or "Fix the
   blocking findings". Decide on each report as "Findings" lists. After each start of the
   planner, whatever its reason, do steps 5 and 6 again, also when the plan did not change:
   step 8 needs the review of the plan as you push it. After the last review, start the
   planner no more, not for a sentence either.
7. Push the build plan only when it changed, as "Push only what changed" lists:

   ```
   <qory> artifact push build-plan <folder>/build-plan.md
   ```

8. Run `step end plan done`, as "The build ledger" lists, with the planner's last report
   and the version that the push stored.
9. Do "The end".

## The revert of a Fast track attempt

After a member picks Switch to Standard, the commits of the Fast track attempt can still be
on the branch of the work item. This section takes them back with one commit, before any
agent starts, so that the plan starts from the files as they were when the branch was cut.

1. Run `<skill folder>/checks.cjs revert-attempt --inputs <input file> --due`. It reads the
   build ledger that `resume` pulled, and changes nothing. After a line that starts with
   "Nothing to revert", skip the rest of this section: the ledger has no step
   `small-change`, the step of the Fast track, or a step `revert` counts as done after the
   newest one. A done `revert` counts unless it made a commit and the head is still the
   `base` of its row, the commit it began on: then qory did not push that commit. After a
   line that starts with "Revert the attempt", go on.
2. Run `step begin revert plan-the-build --inputs <input file>
   <folder>/.reports/build-ledger.json`, as "The build ledger" lists. Give it that file,
   the build ledger of the session, as its one file, and no skill or agent file: the ledger
   has other rows each time a revert is due, so the step never replays an earlier revert.
3. Run `<skill folder>/checks.cjs revert-attempt --inputs <input file>`. The script reads
   the commit where the branch was cut, `qory.branch_base`, from the input file.
   - With exit 0, run `step end revert done`. After the line "Reverted to the tree of", the
     branch has one more commit, whose files are those of that commit. Run no `git push`:
     qory pushes the commit after the session, without force. After a line that starts
     with "Nothing to revert", the script made no commit: the branch has no change of the
     attempt.
   - With exit 1, the run does not have the commit where the branch was cut, and the
     script reverted nothing. Run `step end revert failed`, start no agent, push nothing,
     and end as "Points" of `running-a-workflow` lists, with one `run_again` point. Its
     text is "The run could not take the Fast track change off the work item's branch,
     because it did not find the commit where that branch started." and its `fix` is "Run
     another round, and if this point comes back, pick Close and take the change in again
     as a new work item."
   - With exit 2 or 3, run `step end revert failed`, and end as "Failures" lists for the
     checks script.

## Module commands

`checks.cjs commands` prints the commands that the technology modules of the harness offer
for this repository, one line per kind of check, and one per module for `targeted`:
`<kind> | <command> | <test files> | <result file> | <format> | module: <name>`, and
`App address: <url>` after a `serve` line. These lines, or the one line "No module offers
check commands.", are the module lines: give them unchanged to the code explorer and the
build planner. It reads the checkout in every run, also when the input file has no target,
and it reads the picks of `qory.yaml` from the input file, as `check build-plan --inputs`
does.

When it exits with 1, `qory.yaml` leaves the module of a kind open: two modules offer
commands for it and `qory.yaml` picks neither, it picks a module that offers none, or it
picks one for a kind that no module offers. It prints the module lines of the other kinds
first, then the findings: each finding is a line that starts with `Set ` or `Remove `, and
the indented line after it. Run `step end plan failed`, start no agent, push nothing, and
end the run as "Points" of `running-a-workflow` lists, with one `run_again` point for each
finding: the text of the point is its second line, without the indent, and its `fix` is its
first line. With 2 or 3, end as "Failures" lists for the checks script.

## No criterion changed

When `changes` prints "No criterion changed since acceptance-lock version <N>.", run no
`step begin`, start no agent, and push nothing. The build plan stays as it is, also when it
is newer than the lock. When the run is alone, run `<qory> run verdict passed`, and end with
"No criterion changed since acceptance-lock version <N>, so the run changed no plan and
wrote no checks." Under a higher workflow, return that line as the report.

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
3. Start ${qory:agents/questions-writer} as "Points" of `running-a-workflow` lists, with the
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
2. Start ${qory:agents/questions-writer} as in step 3 of "More than 7 deliverables", with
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

## Failures

A failure of an agent, a missing report, and a finding with a missing or unknown mark end
the run as "Failures" of `running-a-workflow` lists. Before the first push, a "Blocked:" line
of the planner that starts with `needs a change to criterion` ends the run as "A blocked
criterion" of `running-a-software-workflow` lists, another one that starts with `needs` ends
it as "Stops on the spec" lists there, and any other "Blocked:" line ends it as "Failures"
lists. After `step begin` and before you end the run on a failure, run
`step end plan failed`. When `step begin` prints "Start no new step", end as "The build
ledger" lists.

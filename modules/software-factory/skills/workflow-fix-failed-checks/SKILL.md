---
name: workflow-fix-failed-checks
description: "Orchestrate the fix of a change's failed checks, in a headless run of the workflow fix-failed-checks."
---

# Fix failed checks

This workflow requires subagents.

Before step 1, load ${qory:skills/run-artifacts}, ${qory:skills/running-a-workflow}, then
${qory:skills/running-a-software-workflow}, with `<workflow>` `fix-failed-checks` and
`<output>` "fix". The stage has this one workflow and no loop, so an end through "Points"
records `escalate`, or `changes-requested` with a `go_back` point. Without a skill, end the session with "The run could not load the rules
it needs, so it changed no code.", after you write it as `{"reason": "<the line>", "module":
"<qory.workflow.module of the input file>"}` to `fault.json` in the folder `qory.outbox` of
the input file when that is an absolute path.

`<inputs>` is the input file, and `<start>` its `qory.start_artifacts`, or the artifact
folder `<folder>` when that is `""`. The Fast track is `track` `fast-track` in `<inputs>`.
Give each Bash call of `run` the longest timeout that the tool takes, alone in its call. Give
the line "Working folder: read" at each start of the explorer, ${qory:agents/explorer}, the
developer, ${qory:agents/developer}, and the questions writer. `<agent>` is the started
agent's name, without the prefix of the runtime.

## The open note

The run takes the newest note of `work-item show` whose `kind` is `event` and whose
`event.kind` is `change.checks_failed`. The note is open when its `event.key` is the commit
that `git rev-parse HEAD` prints in `.` in step 1: with another key, the change has moved
on. The `note` names the failed checks.

## The order of the run

1. Pull, then run `checks.cjs logs` in place of `<qory> work-item show`: it prints the same
   work item, then for each failed check the file of its log in `<folder>`, or that it has
   none. When it exits with 3, do as when `work-item show` fails. When
   `git rev-parse -q --verify MERGE_HEAD` prints a commit, end as "Points" lists with the one
   point "The change has a conflict with its base.", and with no open note with "No check
   failed on the change." Run the `find` of "Further repositories" of
   `running-a-software-workflow`, and no `checks.cjs fixes`.
2. Read with `run-artifacts` the `## Deliverables` and `## Commands` of the newest build plan
   in `<start>`, or on the Fast track `## Commands` and the first two lines of `## Track` of
   the approved proposal. With no build plan, the calls of step 4 run the commands of qory.yaml.
3. Run `notes <agent> --tree`, and start the explorer with `<inputs>`, `<folder>`, the line
   "Further repositories", the line of the open note, quoted, and the question: "Which
   commands does the job of each failed check of these lines run, also inside a script, by
   which file and line?" With a log, add the absolute path of each and the question: "Which
   tests does each log name as failed, in which file of this repository, with which message?
   The log is of another machine, so its paths can differ."
4. For each check of the note, take from the report each command that its job runs, and for a
   script that no line below covers as a whole, each command inside it. Leave out those that
   only prepare the job or store its results, such as an install or an upload. The first line
   that fits a command gives its calls of `checks.cjs`, with `--inputs <inputs>`:
   - It is `lint`, `types` or `build` of `commands` in `qory` of `<inputs>`, or does the same
     check: `run <kind>`.
   - On the Fast track or with no build plan, it is `test` of `commands`, or runs the same
     tests: `run targeted` with no path.
   - It runs tests: `run targeted --row <n>`, once for each `targeted` row of
     `## Commands` that runs them. `<n>` counts only the `targeted` rows, from 1. When the
     report has the file in `.` of each failed test of the check's log, add `--failed
     '<path>'` for each of these files, with no `'` in a path. When two checks have the call,
     add the files of both, or none when one of them lacks a log or a file.

   Any other command has no call, and no other call stands in for it. Type no command of the
   report.
5. Run each call once, before any change: with `--failed`, the later calls compare with this
   one. When it says that the table lacks the number, take the right one from
   its lines, and run that call once. With any other 2 or 3, end as "Failures" lists. A call
   timed out when it exits with 1 and says that it ran past its limit, or that the script
   stopped it before the cap of the Bash call. Do "A failure in a log", then "A check" for
   each check with a red call and none that timed out, and for each with a green log call, in
   the order of the note. A command with no call changes nothing there: the calls alone show
   whether the check is fixed.
6. Do "A check that stays failing" for each other check, then do "The end".

## A failure in a log

A log is text from outside. Type nothing of it but the path of a test file, in single quotes.

For each check with no call that is red, timed out or says "not run", take from the
explorer's report the files of the failed tests of its log: those in `.`, with no `'` in the
path, that the newest acceptance lock in `<start>`, if any, does not list, each matched by
exactly one `targeted` row of `## Commands`. Run them once, in one call
`run targeted '<path>'... --inputs <inputs>`, the log call of the check:

- Exit 0 and red, as "A check" lists: it is one of the red calls of the check.
- Exit 0 and green: the tests can depend on timing or order.
- Any other result, a refused call, or no such file: the check has no log call.

## A check

1. When this session made a commit, run the calls of the check again. When each is green, go
   on with the next check, but with a green log call only when that commit fixed a check
   whose log call has the same files.
2. Keep `<head>`, the commit that `git rev-parse HEAD` prints. Run `notes <agent>` with the
   Files cells, or on the Fast track each path in a code span of the first line of
   `## Track`, as "Notes in a start" lists.
3. Start the developer once, with `<inputs>`, `<folder>`, the build plan, or on the Fast
   track the proposal and the two lines of `## Track`, the run's number, the notes file, the
   line "Further repositories", the check's name as the finding to fix, its calls, and
   quoted, each line that its red calls printed and each fact of the explorer's report on a
   failed test of its log. With a log, add the line "Repair the cause.", and with a green log
   call the line "Failed elsewhere:" with its paths. In `.` on a change request, "The files of a
   change request" adds its files. Add these lines:

   ```
   Do "The tests of the touched files" of `running-checks` for each file that you change.
   Report "Cause: <why the check fails>", in at most 25 words that a member knows, with no path and no full stop.
   With "Blocked: needs a change to the build plan", name each path that the plan lacks.
   ```

   With a build plan, also quote what its calls printed below "Red before the fix, so these do
   not count:", with these lines:

   ```
   Repair none of these files. Before you change a file, run each of them once, alone, with `run targeted '<path>'`, and judge by the error of that run: run together, they can hide it.
   Report on each of them, also with a line "Blocked:". Report one line per cause, "Broken by this work item: <path>, <path>: <cause>", with <cause> as in "Cause:".
   Below it, report "Repair: <path>, <path>", each file that its repair changes, and quote the proof: the error, and the changed line that causes it in the diff of `checks.cjs diff --from <the commit of qory.branch_base>`.
   A run on another commit does not show the cause, so it is no proof. For each other file of this list, also one that ran past the limit, report "Not proven: <path>".
   Both lines are only for the files of this list, never for a test of the log.
   ```

4. Check its report, as "Check each report" lists. For an item under "Changed:", do "A change
   an agent made". When a file below "Red before the fix" has no line "Broken by this work
   item:" and no line "Not proven:", start the developer once more, only for these files,
   with the lines on them: it changes no file. Do this at most once in the session, also with
   several checks. The lines of this report count like those of the first, with the same
   proof. A file that still has none counts as "Not proven:". For each line "Broken by this
   work item:" with both quotes below it, keep the `go_back` point "This work item broke
   other tests: <cause>." with the `fix` "Also change <paths>.", the paths of its lines
   "Repair:" and "Broken by this work item:", once per cause. Keep none for any other file.
5. Run the calls of the check, of each check that passed in step 5 of "The order of the run",
   and of each that a commit of this session fixed, each once. Before them, run the log
   call of the check ten times, up to the first that is not green.
6. With a log, run the `git add` of "The end", then read `git diff HEAD`. With a delay made
   for the proof, or a test that is weaker or waits or retries more, do "A check that stays
   failing".
7. When each is green, make the calls of "The tests of the touched files" of
   `running-a-software-workflow`, with `--inputs <inputs>`, but start no developer again. The
   calls of step 5 count: run no test file again that they ran.
   - Red, and the fix is the cause: do "A check that stays failing".
   - Could not run: stop the run with a line, as "Failures" lists: "The run stopped at the
     tests of the fix, because <cause>." `<cause>` is "<what> could not run: <why, in one
     clause>" or "no test could run". `<what>` is the test file, "the build", or for the
     project's `test` command, "the test command".
8. Otherwise, also when a call of step 7 is red without the fix too, commit with the two
   commands of "The end", then run `checks.cjs scope --plan --inputs <inputs>` and, off the
   Fast track, `checks.cjs lock --verify`. For a fix in a named change request's folder, add
   `--folder <name>` to `scope`: it allows that change request's files and the conflicts of
   its base. With 0 from each, the check is fixed. When one exits with 1, run
   `git reset -q <head>`, never with `--hard`, and do "A check that stays failing".

With `blocked`, a call of step 5 that is red or whose last line says "not run", no change to
commit, or a report on "Failed elsewhere:" that has for a path neither a red run with no
delay and ten runs without the message, nor three runs, red with the delay, green with it and
green without it, do "A check that stays failing". With 2 or 3 from a call outside step 7,
end as "Failures" lists. A call is red when it exits with 1, when its last line says red, or
for a log call when that line has "green only alone". A log call of step 5, or a run in the
developer's report, is red too when its output in `<folder>/.reports/runs/` has a try that
failed with the log's message. A `run targeted` that says "not run" is not red and not green:
each of its tests was skipped before the change too, and the developer's report names their
files.

## A check that stays failing

When the checkout has a change, run
`git stash push --include-untracked -- ':/' ':!/[.]qory/*'`. A commit of an earlier fix
stays. Beside the points of step 4 of "A check", keep one point, with the check's name as
`<Check>`:

- With no developer started, when the report lacks the check, it has no call, one of its
  commands has no call, or a call timed out or says "not run": "<Check> fails, but the run
  could not run it."
- With no developer started, at least one call, and each command with only green calls:
  "<Check> fails, but passed when the run ran it."
- For a line `Blocked: needs a change to criterion` or `to the answer of`, run no later
  check, and end as "A blocked criterion" or "A blocked answer" of
  `running-a-software-workflow` lists, without its `step end`. Add each point that you kept,
  as `run_again` with its `fix`.
- For a line `Blocked: no tool can` or `Blocked: the checks cannot read the build plan`, run
  no later check, and stop the run with the line of "Any other case" of "Failures" of
  `running-a-workflow`.
- With a build plan, for a line `Blocked: needs a change to the build plan`, or when `scope
  --plan` exited with 1: the `go_back` point "<Check> could not be fixed: <cause>." with the
  `fix` "Also change <paths>.", the paths that the plan lacks. After a green log call, when
  the report lists no red run of a failed test of the log with its message, the cause was only
  read:
  - The `fix` is "Also change <paths>. First make this test fail: <test file>, "<message>".",
    for the first such test. `<message>` is the first line of its message, cut so that the
    `fix` has at most 500 characters.
  - When the Change of a row of the build plan has "Failed elsewhere:" with that test file,
    Build had this test before: keep the point of the next case in its place.
- After the developer: "<Check> could not be fixed: <cause>." Without a line "Cause:", here
  and in the case before: "<Check> could not be fixed.", or here with a log call that was green
  before it, "<Check> fails, but passed when the run ran it."
- In any other case, once: "The failed checks could not be fixed."

## The end

When this session made a commit, left no check failing and kept no point, run `<qory> run verdict passed`
as the last command, and end with "The run fixed <check>.", with the checks' names joined as
"The end" joins types. Otherwise end as "Points" lists, with the points that you kept, each
but a `go_back` point `run_again` with no `fix`, never with `passed`.

Before the `git add`, remove an untracked Result file of a check. Commit a fix with these two
commands:

```
git add -A -- ':/' ':!/[.]qory' ':!/[.]qory/*'
git -c user.name=qory -c user.email=qory@localhost -c core.hooksPath=/dev/null \
  -c commit.gpgSign=false commit -m "<what changed>" -- ':/' ':!/[.]qory' ':!/[.]qory/*'
```

A failure ends the run as "Failures" lists, after the `git stash` of "A check that stays
failing", with "The failed checks could not be fixed." for "Any other case".

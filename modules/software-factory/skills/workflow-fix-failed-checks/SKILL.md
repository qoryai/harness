---
name: workflow-fix-failed-checks
description: "Orchestrate the fix of a change's failed checks, in a headless run of the workflow fix-failed-checks."
---

# Fix failed checks

This workflow requires subagents.

Before step 1, load ${qory:skills/run-artifacts}, ${qory:skills/running-a-workflow}, then
${qory:skills/running-a-software-workflow}, with `<workflow>` `fix-failed-checks` and
`<output>` "fix". The stage has this one workflow and no loop, so an end through "Points"
records `escalate`. Without a skill, end the session with "The run could not load the rules
it needs, so it changed no code.", after you write it as `{"reason": "<the line>", "module":
"<qory.workflow.module of the input file>"}` to `fault.json` in the folder `qory.outbox` of
the input file when that is an absolute path.

`<inputs>` is the input file, and `<start>` its `qory.start_artifacts`, or the artifact
folder `<folder>` when that is `""`. The Fast track is `track` `fast-track` in `<inputs>`.
Give each Bash call of `run` the timeout 3600000 ms, alone in its call. Give the line
"Working folder: read" at each start of the explorer, ${qory:agents/explorer}, the
developer, ${qory:agents/developer}, and the questions writer. `<agent>` is the started
agent's name, without the prefix of the runtime.

## The open note

The run takes the newest note of `work-item show` whose `kind` is `event` and whose
`event.kind` is `change.checks_failed`. The note is open when its `event.key` is the commit
that `git rev-parse HEAD` prints in `.` in step 1: with another key, the change has moved
on. The `note` names the failed checks.

## The order of the run

1. Pull, then run `<qory> work-item show`. When `git rev-parse -q --verify MERGE_HEAD`
   prints a commit, end as "Points" lists with the one point "The change has a conflict with
   its base.", and with no open note with "No check failed on the change." Run the `find`
   of "Further repositories" of `running-a-software-workflow`, and no `checks.cjs fixes`.
2. Read with `run-artifacts` the Files cells and `## Commands` of the newest build plan in
   `<start>`, or on the Fast track `## Commands` and the first two lines of `## Track` of the
   approved proposal. With no build plan, the calls of step 4 run the commands of qory.yaml.
3. Run `notes <agent> --tree`, and start the explorer with `<inputs>`, `<folder>`, the line
   "Further repositories", the line of the open note, quoted, and the question: "Which
   commands does the job of each failed check of these lines run, by which file and line?"
4. For each check of the note, take from the report each command that its job runs, but none
   that only prepares the job, such as an install. Each has one `checks.cjs` call, with
   `--inputs <inputs>`:
   - `run <kind>` for `lint`, `types` or `build` of `commands` in `qory` of `<inputs>`.
   - `run targeted --row <n>` for a test command: the `<n>`-th `targeted` row of
     `## Commands`, from 1, with that command, or else the row that runs the same tests.
   - `run targeted` with no path for `test` of `commands` on the Fast track, with no build
     plan, or when no row fits.

   Run no suite that the job does not run. Type no command of the report.
5. Run each call once. With 2 or 3, end as "Failures" lists. Do "A check" for each check with
   a red call, in the order of the note, but for none with a call that stopped at its time
   limit.
6. Do "A check that stays failing" for each other check, then do "The end".

## A check

1. When this session made a commit, run the calls of the check again. When each is green, go
   on with the next check.
2. Keep `<head>`, the commit that `git rev-parse HEAD` prints. Run `notes <agent>` with the
   Files cells, or on the Fast track each path in a code span of the first line of
   `## Track`, as "Notes in a start" lists.
3. Start the developer once, with `<inputs>`, `<folder>`, the build plan, or on the Fast
   track the proposal and the two lines of `## Track`, the run's number, the notes file, the
   line "Further repositories", the check's name as the finding to fix, its calls, and each
   line that its red calls printed, quoted. In `.` on a change request, "The files of a change
   request" adds its files.
4. Check its report, as "Check each report" lists. For an item under "Changed:", do "A
   change an agent made".
5. Run the calls of the check, of each check that passed in step 5 of "The order of the run",
   and of each that a commit of this session fixed, each once.
6. When each is green, commit with the two commands of "The end", then run `checks.cjs scope
   --plan --inputs <inputs>` and, off the Fast track, `checks.cjs lock --verify`. For a fix
   in a named change request's folder, add `--folder <name>` to `scope`: it allows that
   change request's files and the conflicts of its base. With 0 from each, the check is
   fixed. When one exits with 1, run `git reset -q <head>`, never
   with `--hard`.

With `blocked`, a red call, a call whose last line says "not run", or no change to commit, do
"A check that stays failing". With 2 or 3 from a call, end as "Failures" lists. A call is red
when it exits with 1, or when its last line says red. A `run targeted` that says "not run" is
not red and not green: each of its tests was skipped before the change too, and the
developer's report names their files.

## A check that stays failing

When the checkout has a change, run
`git stash push --include-untracked -- ':/' ':!/[.]qory/*'`. A commit of an earlier fix
stays. Keep one point, with the check's name as `<Check>`:

- With no developer started, when it is not in the report, a command of its job has no call,
  or a call stopped at its time limit or says "not run": "<Check> fails, but the run could
  not run it."
- With no developer started and each call green: "<Check> fails, but passed when the run ran
  it."
- For a line `Blocked: needs a change to criterion` or `to the answer of`, run no later
  check, and end as "A blocked criterion" or "A blocked answer" of
  `running-a-software-workflow` lists, without its `step end`.
- For a line `Blocked: no tool can` or `Blocked: the checks cannot read the build plan`, run
  no later check, and stop the run with the line of "Any other case" of "Failures" of
  `running-a-workflow`.
- After the developer: "<Check> could not be fixed."
- In any other case, once: "The failed checks could not be fixed."

## The end

When this session made a commit and left no check failing, run `<qory> run verdict passed`
as the last command, and end with "The run fixed <check>.", with the checks' names joined as
"The end" joins types. Otherwise end as "Points" lists, with the points that you kept, each
`run_again` with no `fix`, never with `passed`.

Commit a fix with these two commands:

```
git add -A -- ':/' ':!/[.]qory' ':!/[.]qory/*'
git -c user.name=qory -c user.email=qory@localhost -c core.hooksPath=/dev/null \
  -c commit.gpgSign=false commit -m "<what changed>" -- ':/' ':!/[.]qory' ':!/[.]qory/*'
```

A failure ends the run as "Failures" lists, after the `git stash` of "A check that stays
failing", with "The failed checks could not be fixed." for "Any other case".

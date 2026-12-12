---
name: workflow-fix-failed-checks
description: "Orchestrate the fix of the failed checks of one work item's change: take the failed checks from the event notes of the work item, have the code explorer find the command of each in the repository, and run it with the checks script. The developer, then the debugger, fixes each check that fails, inside what the approved plan allows. The session commits a fix when the check passes, and ends with a point for a check that it leaves failing. Use in a headless run of the workflow fix-failed-checks."
---

# Fix failed checks

This workflow requires subagents.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<workflow>` is
  `fix-failed-checks`, and `<output>` stands for "fix": the session commits each fix, and
  qory pushes it after the session. The stage of Fix failed checks has this one workflow and
  no loop, so an end through "Points" records `escalate`.
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`. This workflow runs no step of "The build ledger".

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the three cannot be loaded, start nothing and end with "The run could
not load the rules it needs, so it changed no code."

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill: put `running-a-workflow` in place of the last name of the folder that your runtime
states for this skill. `<inputs>` is the path of the input file from the prompt, which ends
in `/in/inputs.json`. `<folder>` is the artifact folder that the pull prints, and `<start>`
is the folder in `qory.start_artifacts` of the input file, or `<folder>` when that is `""`.
The work item is on the Fast track when `track` of the input file is `fast-track`. Give each
Bash call of `run` the timeout 3600000 ms, and run no other command in the same call.

The explorer is ${qory:agents/explorer}, the developer is ${qory:agents/developer}, and the
debugger is ${qory:agents/debugger}. `<agent>` is the name of the one that you start,
without the prefix of the runtime. Give the line "Working folder: read" at each start of
the explorer, the developer, the debugger and the questions writer, whatever its reason: the
checkout is the target also of a run whose input file has no `target`.

## What stays as it is

- The fix stays inside the approved plan: the Files cells of the build plan, or on the Fast
  track the kind of the proposal. `scope --plan` checks it.
- The acceptance criteria and the locked checks stay as they are. No fix removes, skips or
  weakens a check.
- The run knows a failed check only from its event note and the repository: read it nowhere
  else.

## The folder of the change

No note names its change request yet, so each failed check is of `.`, the working folder:
the check, the fix and the commit are there.

## The open note

The run takes one note of `work-item show`: the newest whose `kind` is `event` and whose
`event.kind` is `change.checks_failed`: an older note is of checks that ran before it.
The note is open when its `at` is later than the `at` of the last `passed` of this workflow.
Find that `passed`: take the versions of `verdict` in `<folder>/index.json` whose
`writer.workflow` is `fix-failed-checks`, newest first. For each, run
`<qory> artifact pull verdict --version <N>`, with `<N>` its `number`, and read
`verdict/main/v<N>/verdict.json` in the folder that the pull prints last, until one has the
`verdict` `passed`. With none, the note is open. The `note` of the open note is a line that
names the failed checks.

## The order of the run

1. Pull, then run `<qory> work-item show`. When `git rev-parse -q --verify MERGE_HEAD`
   prints a commit, a merge of the base is in progress: start no agent, and end as "Points"
   of `running-a-workflow` lists, with the one point "The change has a conflict with its
   base." Take the open note, as "The open note" lists. With none, start no agent, and end
   as "Points" lists, with the one point "No check failed on the change."
   Run the `find` of "Further repositories" of `running-a-software-workflow`, and run no
   `checks.cjs fixes`.
2. Read what the change may touch, with a read form of `run-artifacts`:
   - The build plan, `<start>/build-plan/main/v<N>/build-plan.md`, with `<N>` the
     `newest_version` of `build-plan` in `<start>/index.json`. Take the Files cells and the
     table of `## Commands`.
   - On the Fast track, the approved proposal, `<start>/proposal/main/v<N>/proposal.md`,
     with `<N>` the `number` of the version whose `id` is the `approved_version` of
     `proposal`. Take the first line of `## Track`, the line "Reason:" after it, and the
     table of `## Commands`.
   - When `<start>/index.json` lists no such version, no check can run here: start no agent,
     leave each check failing, and go to step 6.
3. Run `notes <agent> --tree`, and start the explorer with the input file's path,
   `<folder>`, the line "Further repositories", and the line of the open note, quoted,
   with this question: "For each failed check that these lines name, which command of the
   repository runs it? Report one fact for each, with the check's name, the command, and the
   file and line that state it."
4. For each check that the line of the open note names, find the row of `## Commands` that
   runs its command in the explorer's report or the same check, and take its call of
   `<skill folder>/checks.cjs`: `run lint --inputs <inputs>`, `run types --inputs <inputs>`
   or `run build --inputs <inputs>` for the row of that kind, and `run targeted --inputs
   <inputs>`, with no path, for a `targeted` row or the row `full`. A check with no call, or
   that the report does not have, cannot run here: leave it failing. Type no command of the
   report.
5. Run each call once, each in a separate Bash call, before any fix. With 0, the check
   passes here, so nothing here shows its cause: leave it failing. A check whose call
   stopped at its time limit cannot run here: leave it failing too. With 2 or 3, end as
   "Failures" lists for the checks script. Do "A check" for each other check whose call
   exits with 1, in the order of the lines.
6. Do "A check that stays failing" for each check that these steps leave failing, then do
   "The end".

## A check

1. When this session made a commit, run the call of the check again. With 0, that commit
   fixed the check too: go on with the next check.
2. Keep `<head>`, the commit that `git rev-parse HEAD` prints.
3. Do at most 3 attempts. The first and the second start the developer, and the third starts
   the debugger. On the Fast track, do only the first two. For each attempt:
   1. Write the paths of the Files cells, or on the Fast track each path in a code span of
      the first line of `## Track`, to `<folder>/.notes/<agent>-files.txt`, one per line,
      and run `notes <agent> --files <that file>`.
   2. Start the agent with the input file's path, `<folder>`, the path of the build plan,
      the run's number, the notes file, the line "Further repositories", the check's name as
      the finding to fix, its call, and each line that the call printed, quoted. On the Fast
      track, give the path of the proposal and the two lines of `## Track` in place of the
      build plan. From the second attempt on, also pass the last report of each earlier
      attempt. Add these lines:

      ```
      The acceptance criteria and the locked checks stay as they are.
      When only a fix that changes what users see makes the check pass, change no file, and
      report "Blocked: the fix changes what users see: <what>".
      When the cause is outside this change, change no file, and report
      "Blocked: the cause is outside the change: <cause>".
      ```

   3. Check its report, as "Check each report" of `running-a-workflow` lists. With
      `blocked`, do "A check that stays failing". When the report lists a change under
      "Changed:", do "A change an agent made" of `running-a-software-workflow`.
   4. Run the call of the check, of each check that passed in step 5 of "The order of the
      run", and of each check that a commit of this session fixed, each call once. When one
      exits with 1, the attempt is red.
   5. Otherwise commit with the two commands of "The end". With no change to commit, the
      attempt is red. Then run `<skill folder>/checks.cjs scope --plan --inputs <inputs>`
      and, off the Fast track, `<skill folder>/checks.cjs lock --verify`, each in a separate
      Bash call. With 0 from each, the check is fixed. When one exits with 1, run
      `git reset -q <head>`, never with `--hard`: the commit leaves the branch, and its
      change stays in the files. After a red `scope`, the attempt is red, with its lines.
      After a red `lock --verify`, do "A check that stays failing".

   With 2 or 3 from a call, end as "Failures" lists for the checks script.
4. After the last red attempt, do "A check that stays failing".

## A check that stays failing

When the checkout has a change, run
`git stash push --include-untracked -- ':/' ':!/[.]qory/*'`: qory would push a change that
fixes nothing. A commit of an earlier fix stays. Keep one point for the check, and go on
with the next check:

- It could not run here: "<Check> fails, but the run could not run it."
- The check passed in step 5 of "The order of the run": "<Check> fails, but passed when
  the run ran it."
- The report has the line `Blocked: the fix changes what users see: <what>`: "<Check> fails,
  and the fix changes what users see: <what>."
- It has the line `Blocked: the cause is outside the change: <cause>`: "<Check> fails for a
  cause outside this change: <cause>."
- It has the line `Blocked: needs a change to the build plan: <cause>`: "<Check> fails, and
  the fix is outside the plan: <cause>."
- It has a line that starts with `Blocked: needs a change to criterion` or
  `Blocked: needs a change to the answer of`: run no later check, and end as "A blocked
  criterion" or "A blocked answer" of `running-a-software-workflow` lists, without its
  `step end`.
- The last attempt was red, or a `lock --verify` was: "<Check> could not be fixed."
- In any other case: "The failed checks could not be fixed." Write this point once.

`<Check>` is the check's name. Write `<what>` and `<cause>` in plain words, with no full
stop.

## The end

When this session made a commit and left no check failing, run `<qory> run verdict passed`
as the last command, and end with "The run fixed <check>.", with the names of the checks
joined as "The end" of `running-a-workflow` joins types.

Otherwise never record `passed`: it would close the event while a check still fails. End as
"Points" of `running-a-workflow` lists, with `escalate` and the points of the checks left
failing, each as `run_again` with no `fix`. With no point, write "The failed checks could
not be fixed."

Commit a fix with these two commands, with what changed as the message:

```
git add -A -- ':/' ':!/[.]qory' ':!/[.]qory/*'
git -c user.name=qory -c user.email=qory@localhost -c core.hooksPath=/dev/null \
  -c commit.gpgSign=false commit -m "<what changed>" -- ':/' ':!/[.]qory' ':!/[.]qory/*'
```

A failure ends the run as "Failures" of `running-a-workflow` lists, after the `git stash` of
"A check that stays failing". In place of its line of the case "Any other case", use "The
failed checks could not be fixed."

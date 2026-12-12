---
name: workflow-resolve-conflicts
description: "Orchestrate the resolution of a merge with conflicts: qory merged the base branch into the change of one work item, and left the merge in progress in the checkout. The developer resolves each conflict so that what both sides changed stays, and the session runs the build and the tests. qory commits the merge after the session. A conflict that hides a choice about the product becomes a question for a member. Use in a headless run of the workflow resolve-conflicts."
---

# Resolve conflicts

This workflow requires subagents.

- ${qory:skills/run-artifacts}: before step 1, in every run.
- ${qory:skills/running-a-workflow}: before step 1, in every run. There, `<workflow>` is
  `resolve-conflicts`, and `<output>` stands for "merge": qory commits the merge and pushes
  it after the session. The stage of Resolve conflicts has this one workflow and no loop, so
  an end through "Points" records `escalate`.
- ${qory:skills/running-a-software-workflow}: before step 1, in every run, after
  `running-a-workflow`. This workflow runs no step of "The build ledger".

When your runtime offers no way to load a skill, read each `SKILL.md` where your runtime
lists it. When one of the three cannot be loaded, start nothing, take each merge back as "A
merge taken back" lists, and end with "The run could not load the rules it needs, so it
changed no code."

`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill: put `running-a-workflow` in place of the last name of the folder that your runtime
states for this skill. `<inputs>` is the path of the input file from the prompt, which ends
in `/in/inputs.json`. `<folder>` is the artifact folder that the pull prints, and `<start>`
is the folder in `qory.start_artifacts` of the input file, or `<folder>` when that is `""`.
The work item is on the Fast track when `track` of the input file is `fast-track`. Give each
Bash call of `run` the timeout 3600000 ms, and run no other command in the same call.

The developer is ${qory:agents/developer}. `<agent>` is its name, without the prefix of the
runtime. Give the line "Working folder: read" at each start of the developer and the
questions writer, whatever its reason: the checkout is the target also of a run whose input
file has no `target`.

## The merge

qory merged the base, the branch that the change goes into, and left each merge with
conflicts in progress. `<checkout>` is the folder of one merge: `.` when `qory` of the input
file has `merge_start`, and the `folder` of each entry of `qory.change_requests` that has
`merge_start`. `<merge start>` is that commit. The merge is in progress when
`git -C <checkout> rev-parse -q --verify MERGE_HEAD` prints a commit: there, `HEAD` is the
change, and `MERGE_HEAD` is the base.

- Commit nothing, and rebase nothing. Never run `git reset`, `git stash` or
  `git merge`, except as "A merge taken back" lists: each ends the merge.
- After the session, qory commits the merge with the files as they are, and pushes it. With
  a whole conflict left, it pushes the files with their markers. It checks nothing else, so
  it also pushes a merge whose build fails. So take back each merge that is not resolved.

## What stays as it is

- What both sides changed stays. Where only one can stay and the choice changes what the
  product does, a member decides, never the run.
- The acceptance criteria and the locked checks stay as they are.
- In `.`, the resolution stays inside the Files cells of the build plan. `scope --plan`
  checks it.
- In any other checkout, and on the Fast track, only the files with a conflict change. The
  checks script, the lock and the plan cover no other folder than `.` yet, so no check runs
  there.

## The order of the run

1. Pull, then run `<qory> work-item show`. Run the `find` of "Further repositories" of
   `running-a-software-workflow`, and run no `checks.cjs fixes`.
2. Find each checkout whose merge is in progress, as "The merge" lists. When `qory` of the
   input file and its `change_requests` have no `merge_start`, and
   `git rev-parse -q --verify MERGE_HEAD` prints nothing in `.`, qory merged the base with
   no conflict: start no agent, run `<qory> run verdict passed` as the last command, and end
   with "The base merged with no conflict." With no merge in progress in any other case,
   start no agent, keep the point "The conflicts could not be resolved.", and go to step 5.
3. When `.` is one of them, read what the change may touch, with a read form of
   `run-artifacts`:
   - The build plan, `<start>/build-plan/main/v<N>/build-plan.md`, with `<N>` the
     `newest_version` of `build-plan` in `<start>/index.json`. Take the table of
     `## Commands`.
   - On the Fast track, the approved proposal, `<start>/proposal/main/v<N>/proposal.md`,
     with `<N>` the `number` of the version whose `id` is the `approved_version` of
     `proposal`. Take the first line of `## Track`, the line "Reason:" after it, and the
     table of `## Commands`.
   - When `<start>/index.json` lists no such version, qory would push no change: do "A merge
     taken back" for `.`.
4. Do "A merge" for each checkout whose merge is still in progress.
5. Do "The end".

## A merge

1. Run these two commands, in two Bash calls. The first exits with 1, and `<files>` are the
   paths that it prints after its first line. `<resolved>` are the paths that the second
   prints: an earlier session changed them.

   ```
   git -C <checkout> -c core.quotePath=false -c attr.tree=<merge start>^1 merge-tree --write-tree --name-only --no-messages <merge start>^1 <merge start>^2
   git -C <checkout> -c core.quotePath=false --literal-pathspecs diff --name-only --no-renames <merge start> -- <files>
   ```

   In another checkout than `.`, and on the Fast track, run these two commands too, in two
   Bash calls. `<before>` are the paths that they print: the setup of the run can change a
   file.

   ```
   git -C <checkout> -c core.quotePath=false diff --name-only --no-renames <merge start> -- ':/' ':!/.qory'
   git -C <checkout> -c core.quotePath=false ls-files --others --exclude-standard -- ':/' ':!/.qory'
   ```

2. Do at most 2 attempts. For each:
   1. Write `<files>` to `<folder>/.notes/<agent>-files.txt`, one per line, from the top of
      the working folder, and run `notes <agent> --files <that file>`.
   2. Start the developer with the input file's path, `<folder>`, the run's number, the
      notes file, the line "Further repositories", `<checkout>`, `<files>`, and in `.` the
      path of the build plan, or on the Fast track the path of the proposal and the two
      lines of `## Track`. At the second attempt, add its last report and each red line,
      quoted. Add these lines, the one with `<resolved>` only when that has a path, the last
      but one only in another checkout than `.` or on the Fast track, and the last one only
      in another checkout than `.`:

      ```
      qory merged the base branch into this change in <checkout>, and these files conflict.
      Between its markers, a conflict has the lines of this change, then those of the base.
      Resolve each conflict so that what both sides changed stays, and leave no marker.
      qory commits the merge: run no git command that stages, ends the merge or moves HEAD.
      An answer in the newest questions settles the choice that it is about.
      The acceptance criteria and the locked checks stay as they are.
      For a file with no marker, change nothing, and report the side to keep as
      "Keep: <path>: this change" or "Keep: <path>: the base".
      One of <resolved> with no marker is resolved already: report no side for it.
      For a lockfile, load managing-dependencies: a change command writes it, not you.
      When a conflict hides a choice about what the product does, change no file, and report
      "Blocked: a choice for a member: <path>: <the choice, as one question>".
      Change only these files.
      Run no check, and read no build plan: they do not cover this folder.
      ```

   3. Check its report, as "Check each report" of `running-a-workflow` lists. With
      `blocked`, do "A merge taken back". When the report lists a change under "Changed:",
      do "A change an agent made" of `running-a-software-workflow`.
   4. For each line "Keep:" with a path of `<files>`, run these two commands, in two Bash
      calls, with `<merge start>^1` as `<side>` for "this change" and `<merge start>^2` for
      "the base". They remove a file that the side does not have.

      ```
      git -C <checkout> --literal-pathspecs add -A -- <path>
      git -C <checkout> --literal-pathspecs restore -s <side> -SW -- <path>
      ```

   5. Run this command. Each line that it prints is red. A file of `<files>` that is not one
      of `<resolved>`, and that no report of the attempts names under "Files:" or in a line
      "Keep:", is red too.

      ```
      git -C <checkout> --literal-pathspecs grep -nE '^(<<<<<<<|>>>>>>>)( |$)' -- <files>
      ```

      In another checkout than `.`, and on the Fast track, run the two commands of
      `<before>` again. Each path that they print, and that neither `<files>` nor `<before>`
      has, is red too, as the line "Undo the change to <path>."

   6. With no red line, the merge is resolved in another checkout than `.`. In `.`, run each
      of these calls of `<skill folder>/checks.cjs` in a separate Bash call:
      - `run build --inputs <inputs>`
      - `run targeted --inputs <inputs>`, with no path, when `## Commands` has a command of
        the kind `targeted`, or on the Fast track of the kind `full`
      - off the Fast track, `scope --plan --inputs <inputs>`, then `lock --verify`

      With 0 from each, the merge is resolved. When one exits with 1, its lines are red, and
      after a red `lock --verify`, do "A merge taken back". With 2 or 3, end as "Failures"
      lists for the checks script.
3. After the second attempt with a red line, do "A merge taken back".

## A merge taken back

Run these two commands, in two Bash calls. The first ends the merge and keeps the files, and
the second sets them aside, so that qory pushes nothing more of the merge.

```
git -C <checkout> reset -q
git -C <checkout> stash push --include-untracked -- ':/' ':!/[.]qory/build/*'
```

Keep one point for the merge, and go on with the next checkout:

- The report has the line `Blocked: a choice for a member: <path>: <question>`: "<File>
  conflicts with <base>: <question>?", as an `answer` point. `<File>` is `<path>`, and
  `<base>` is the branch in the line "Merge branch <base>, with conflict markers" that
  `git -C <checkout> show -s --format=%s <merge start>` prints. Write `<question>` in plain
  words, with no question mark.
- It has a line that starts with `Blocked: needs a change to criterion` or `Blocked: needs a
  change to the answer of`: take back each other merge in progress, and end as "A blocked
  criterion" or "A blocked answer" of `running-a-software-workflow` lists, without its
  `step end`.
- In any other case: "The conflicts could not be resolved.", as a `run_again` point with no
  `fix`. Write this point once.

## The end

When every merge is resolved, run `<qory> run verdict passed` as the last command, and end
with "The run resolved the conflict." Otherwise never record `passed`: end as "Points" of
`running-a-workflow` lists, with `escalate` and the points that you kept.

A failure ends the run as "Failures" of `running-a-workflow` lists, after the two commands
of "A merge taken back" in each checkout whose merge is in progress. In place of its line of
the case "Any other case", use "The conflicts could not be resolved."

---
name: workflow-resolve-conflicts
description: "Orchestrate the resolution of the conflicts of qory's merge of the base, in a headless run of the workflow resolve-conflicts."
---

# Resolve conflicts

This workflow requires subagents.

Before step 1, load ${qory:skills/run-artifacts}, ${qory:skills/running-a-workflow}, then
${qory:skills/running-a-software-workflow}, with `<workflow>` `resolve-conflicts` and
`<output>` "merge". The stage has this one workflow and no loop, so an end through "Points"
records `escalate`. Without a skill, take each merge back, and end the session with "The
run could not load the rules it needs, so it changed no code.", after you write it as
`{"reason": "<the line>", "module": "<qory.workflow.module of the input file>"}` to
`fault.json` in the folder `qory.outbox` of the input file when that is an absolute path.

`<inputs>` is the input file, and `<start>` its `qory.start_artifacts`, or the artifact
folder `<folder>` when that is `""`. The Fast track is `track` `fast-track` in `<inputs>`.
`<skill folder>` is the folder of the skill `running-a-workflow`, not the folder of this
skill. Give each Bash call of `run` the longest timeout that the tool takes, alone in its
call. Give the line "Working folder: read" at each start of the questions writer and the
developer, ${qory:agents/developer}. `<agent>` is the developer's name without the prefix of
the runtime.

## The merge

`<checkout>` is the folder of one merge that qory left in progress: `.` when
`qory` of `<inputs>` has `merge_start`, and the `folder` of each entry of
`qory.change_requests` that has `merge_start`, which is `<merge start>`. The merge is in
progress when `git -C '<checkout>' rev-parse -q --verify MERGE_HEAD` prints a commit.

Commit nothing, and run `git reset`, `git stash` or `git merge` only to take a merge back:
qory commits each merge.

## The order of the run

1. Pull, then run `<qory> work-item show`. Run the `find` of "Further repositories" of
   `running-a-software-workflow`, and no `checks.cjs fixes`.
2. With no `merge_start` in `qory` of `<inputs>` or its `change_requests`, and no merge in
   progress in `.`, run `<qory> run verdict passed` as the last command, and end with "The
   base merged with no conflict." With no merge in progress otherwise, keep the point "The
   conflicts could not be resolved.", and go to step 5.
3. Read with `run-artifacts` the `## Deliverables` and each table of commands of the newest
   build plan in `<start>`, or on the Fast track the first two lines of `## Track` of the
   approved proposal. With none, take a merge of `.` back, but keep it on a change request.
4. Do steps 1 to 4 of "A merge" for each checkout with a merge in progress, then steps 5 and
   6 for each that you did not take back, so that no check runs beside a conflict marker.
5. Do "The end".

## A merge

1. `<files>` are the paths that the first command prints before its last line, and
   `<touched>` those of the second, which adds each file that both sides changed:

   ```
   <skill folder>/checks.cjs paths conflicts '<checkout>' <merge start>
   <skill folder>/checks.cjs paths touched '<checkout>' <merge start>
   ```

   In another checkout than `.`, and on the Fast track, `<before>` are the paths that these
   two commands print:

   ```
   git -C '<checkout>' -c core.quotePath=false diff --name-only --no-renames <merge start> -- ':/' ':!/.qory'
   git -C '<checkout>' -c core.quotePath=false ls-files --others --exclude-standard -- ':/' ':!/.qory'
   ```

2. Run `notes <agent>` with `<files>`, as "Notes in a start" lists. Start the developer with
   `<inputs>`, `<folder>`, the run's number, the notes file, the line "Further
   repositories", `<checkout>`, `<files>`, and the build plan, or on the Fast track the
   proposal and the two lines of `## Track`. In another checkout than `.`, add the line
   "Folder: <name> at <checkout>". While another checkout has conflict markers, add the line
   "Run no check yet, and report the test files." Add these lines:

   ```
   qory merged the base into <checkout>, and these files conflict.
   Keep what both sides changed, and leave no marker.
   In a lockfile, keep the base's side, then run `command lock-<manager>` of `running-checks`.
   When a package that the change moves is then not at its version, run
   `command update-<manager> <package>`, with the version only for uv. Report `Blocked:` when
   it gets another version.
   An answer in the newest questions settles its choice.
   When a conflict hides a choice about the product, change no file, and report
   "Blocked: a choice for a member: <path>: <the choice, as one question>".
   Change only these files, and for a repair also the Files of the build plan in this folder.
   Do "The tests of the touched files" of `running-checks` for <touched>, and each other
   file that you change.
   ```

3. Check its report, as "Check each report" lists. With `blocked`, take the merge back. For
   an item under "Changed:", do "A change an agent made".
4. Take the merge back when this command prints a line before its last line, or, with
   `<before>`, when its two commands now print a path that `<files>`, `<before>` and the
   Files of the build plan in this folder lack:

   ```
   <skill folder>/checks.cjs paths markers '<checkout>' '<file>'...
   ```

5. Make the calls of "The tests of the touched files" of `running-a-software-workflow`, with
   `--inputs <inputs>`. After each new start of the developer, do steps 3 and 4 first. This
   session writes no report, so the line "Name these files in your report" asks nothing of it.
   - Still red: take the merge back.
   - The change is not the cause, or it could not run: take back each merge, and stop the run
     with a line, as "Failures" lists: "The run stopped at the tests after the merge, because
     <cause>." `<cause>` is "<what> also fails without the merge", "<what> could not run:
     <why, in one clause>", or "no test could run". `<what>` is the test file, "the build",
     or for the project's `test` command, "the test command".
6. With no red call, run in `.`, off the Fast track, `scope --plan --inputs <inputs>`, then
   `lock --verify`, and in a named change request's folder `scope --plan --inputs <inputs>
   --folder <name>`: it allows that change request's files and the conflicts of its base.
   When each exits with 0, the merge is resolved. With a 1, take it back. With 2 or 3, end as
   "Failures" lists.

## A merge taken back

Run these two commands, so that qory pushes nothing more of the merge:

```
git -C '<checkout>' reset -q
git -C '<checkout>' stash push --include-untracked -- ':/' ':!/[.]qory/build/*'
```

Keep one point, and go on with the next checkout:

- For `Blocked: a choice for a member: <path>: <question>`, the `answer` point "<File>
  conflicts with <base>: <question>?", with `<path>` as `<File>`, `<question>` with no
  question mark, and as `<base>` the branch in "Merge branch <base>, with conflict markers"
  that `git -C '<checkout>' show -s --format=%s <merge start>` prints.
- For a line `Blocked: needs a change to criterion` or `to the answer of`, take back each
  other merge, and end as "A blocked criterion" or "A blocked answer" of
  `running-a-software-workflow` lists, without its `step end`.
- Else, once, the `run_again` point "The conflicts could not be resolved." with no `fix`.

## The end

When every merge is resolved, run `<qory> run verdict passed` as the last command, and end
with "The run resolved the conflict." Otherwise end as "Points" lists, with the points that
you kept, never with `passed`. A failure takes back each merge before it ends as "Failures"
lists, with "The conflicts could not be resolved." for "Any other case". Before an end by "A
failed install" of `running-a-software-workflow`, take back each merge too, and keep only
the point of that section.

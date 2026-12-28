# The checks script and versions.cjs

This file explains choices in the skill folder `skills/running-a-workflow/` that its code
comments do not explain. Paths are relative to `modules/core/skills/running-a-workflow/`,
unless they start with `modules/core/`.

## Folders of the checks script

`checks.cjs` has the verbs of every kind of work. Each verb is a file under `verbs/`, the
shared code is under `lib/`, and the types `questions`, `review-comments` and `points` are
under `types/`.

## The settings that allow the scripts

The Claude Code settings of `core` allow each script with one rule
(`modules/core/settings/claude/settings.json:66-67`):

- `Bash($QORY_HARNESS_HOME/claude/plugin/skills/running-a-workflow/versions.cjs *)`
- `Bash($QORY_HARNESS_HOME/claude/plugin/skills/running-a-workflow/checks.cjs *)`

A session under `dontAsk` is denied each command that no rule allows. In a session of
write-acceptance-checks, qory removes these two rules and allows only the forms of its list
`checkWriterForms`. A form that a skill adds needs a rule there:
`TestTheSkillsCommandsAreCheckWriterCommands` of qory compares that list with harness main.
When `versions.cjs compare` cannot run, the session pushes, and when `versions.cjs copy`
fails, the writer copies the files, so a failure of the rule costs time, not a result. That
list has `copy` for `questions` only, as `versions.cjs copy questions <N>`. It refuses a `>`
after it, and the script refuses any other argument. Its form of `versions.cjs time` with no
type takes nothing after it, so no `--into`: there, the questions writer writes the time in
`questions.json`. The Explore session finds the folder of `versions.cjs` from the folder of
its workflow skill, with `running-a-workflow` in place of the last name.
When `versions.cjs time` fails, the session pushes nothing that needs the time, such as the
questions of an `answer` point.

## Role notes

`notes` writes the text of the role notes of an agent's start, and the notes of enrich hooks,
to `.notes/<agent>-<k>.md` of the artifact folder (`verbs/notes.cjs:306-310`). The file is
outside `.reports`, because the guard of `.reports` denied a shell command that read a file
there on some runtimes when `notes` was written.

The record `.reports/note-starts.json` keeps the SHA-256 of each notes file
(`verbs/notes.cjs:309-313`). The guard of `.reports` keeps agents from writing the record,
but `.notes/` has no guard, so the SHA-256 shows when an agent changed a notes file.

## Versions of an artifact

`versions.cjs` works in the artifact folder that the tool guard allows, as `folder` of
`hooks/end-gate.cjs` gives it.

When `versions.cjs copy` fails, the writer copies the files with Read and Write
(`modules/core/skills/reading-the-work/SKILL.md:59-61`). Such a copy can differ from the
version in a byte, such as a line end of a Markdown file, so the run may then push a version
with no change that a member sees.

A run cannot remove a whole artifact. The run API of Qory Apiary has calls that read and
push artifacts, and no call that removes one.

## Why trusted-checks.json marks the modules of the stack

The checks trust a folder of a module only when its hash is in `trusted-checks.json`
(`lib/registry.cjs:159-167`): each skill folder whose `workflow-checks.cjs` the registry
loads, each folder `result-readers`, `replay`, `parsers` and `text-formats`, and each module
folder whose `surface-rules.json` has `demo_surface`. That list, and no file that qory
writes, decides which modules belong to the stack. These facts, read from qory at
`0e02282`, are the reasons:

- The report `<home>-report.json` marks the modules of the base stack with `base`, but it
  lies beside the harness home, where no check can rely on reading it.
  - A push check's container gets only the home, the working folder, the pushed files and a
    copy of the run's `inputs.json` when one exists. Each is mounted read-only, with
    `--network none` and `--cap-drop ALL` (`run` and `bindMount` in
    `internal/pushcheck/pushcheck.go`).
  - A walled run from a run code stops when a mount that the run adds is the report or
    contains it (`reportExposed` in `cmd/rundocs.go`).
  - A read-only run also stops when the folder that it reads, or its working folder, is the
    report or contains it (`readExposed` in the same file). A write run works in a copy and
    mounts neither.
  - `cmd/run.go` calls both checks, so the agent's container has no report.
- A module that a stack appends may ship files outside its entries and may declare
  `push_checks`. So neither a place in the home nor `push-checks.json` marks a module of the
  stack.
- The modules that a stack appends cannot replace the module `core`: the compose stops with
  "List module core with its name and exclude only." and the reason that `core` belongs to
  the base stack.

## A copy of core with a qory-harness-home file

In a copy of a module, a file `qory-harness-home` at the top of its folder stops the checks
that start there, unless the file contains the path of the home (`lib/plugin.cjs:49-54`).
In a copy of `core`, the tool guard then finds no home and reads the lock as outside a run
(`modules/core/hooks/tool-guard.cjs:889-890`): from the working folder, which the session
can change, in place of the run's lock.

## A run on the computer of a member

Such a run has no container and sets no `QORY_*` variable. Two functions of `lib/run-id.cjs`
stand in for them, from `inputs.json` in the harness home:

- `inRun` tells whether a call is in a run. It looks for the container first, then for
  `qory.session`: any other run with no container may have no work item to read. A check that
  reads the work item in a run asks `inRun`; `walled` of `lib/base.cjs` tells of the container
  alone, for the path of `qory`.
- `sessionEnv` sets `QORY_RUN_ID`, `QORY_SESSION` and `QORY_RUN_REPOSITORIES` for every verb
  from `qory.run_id`, `qory.session` and `qory.repositories`. The last has the form of the
  variable: paths with a comma between two, the run's repository first.

Both ask `memberRun`, which reads nothing where `/qory/qory` exists. An agent on a machine can
write a copy of the harness home with `qory.session` in it, and that copy changes nothing.

## Files outside the folder of a skill

A script can start from a copy of its skill: qory copies each skill in a walled run, and
always into `<home>/codex`. The other files of the module are not above such a copy. Read them in
`<home>/modules/<name>`, which `moduleFolders` of `lib/module-folders.cjs` finds. When the
file is missing, throw a `Missing` with `fault` set to `harness`: the verb exits 3 with the
fix, `end` does too in place of a finding that no session can fix, and `end --offline`
exits 4.

## What no check covers

- No check compares the names under `screens` of the surface rules with the surfaces that
  the rows set (`schemas/surface-rules.schema.json`). A name that no row sets matches no
  file, and `surfaces` prints the same lines with or without `screens`.
- No skill of the harness has a step that runs `checks.cjs surfaces`.
- The `Start:` and `Wait:` lines of `panel` keep the whole name of the member
  (`verbs/panel.cjs:301, 312`). With a module prefix such as `harness:`, such a line can be
  longer than the limit of 100 characters for the first line of a finding.
- Known limit: no check compares the `--reviewers` list of `findings round` with the group
  `reviewers` (`verbs/findings.cjs:8-10`). Replace it with a check of the list against the
  group in `findings round`.

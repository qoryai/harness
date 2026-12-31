# Check runners

This file lists facts about the verbs of `checks.cjs` in `running-a-software-workflow`
that no skill or code comment states in full, for a person who maintains them.

Paths are relative to `modules/software-factory/`. A path that starts with `modules/` or
`scripts/` starts at the repository root, and `qory <path>` is a file of the qory
repository at commit `b49421da`.

## The verb command and the guard of change commands

An add command can run the install scripts of the package that it adds, and a generate
command loads the config of the project. Both run code inside the wall, the sandbox of the
run, as the tests of the project do, so that code gets no access that the agent lacks: the
wall and its proxy limit the network, and the `writes` globs of the row and the verb
`scope` limit the files.
The verb adds no flag that turns such scripts off: it runs the `command` of the row with
the arguments after it (`skills/running-a-software-workflow/verbs/command.cjs:166-169`). A
module that wants such a flag writes it into the `command` of its row in
`change-commands.json`.

On a member's computer there is no wall. There a change command, like each check, runs with
the member's rights, and the code that it runs can reach everything that the member can. A
run that a person starts with no wall still runs no change command.

With `--folder <name>`, the verb runs the row in the checkout of that folder of the run,
with its files, the settings of its entry in `qory.change_requests` and its limits
(`skills/running-a-software-workflow/verbs/command.cjs:113-129`, `:153-154`), so that a
writer of a step there adds a package to that folder. The folder is inside the working
folder, where the wall lets the writer write, so qory needs no new form for it.

With `--in <path>`, the verb runs the row in that folder of the checkout, and matches `when` and
`writes` from there, so each row of each module works in a subfolder unchanged. A change outside
the folder is red. The agent gives the folder, since a checkout can have a lockfile of one tool
in several folders. The install and fetch commands run in the top folder.

The guard of change commands points the agent to the verb, and the wall is the limit. The
guard matches a shell call only when its command word has the base name of the program of
a row (`skills/running-a-software-workflow/lib/change-commands.cjs:292-305`). The guard
does not match these calls:

- a program under another name, such as a copy of it or a link to it;
- a word that the shell builds, such as `$p add`;
- a program that starts another, such as `<launcher> <program> add`, unless the launcher
  is a prefix that the core guard strips, such as `env`, `sudo` or `timeout`
  (`modules/core/hooks/tool-guard.cjs:305-314`);
- a spelling that no row lists;
- a script that runs the command, such as `<tool> run <script>`, or a script file.

A word of a row that follows an option counts as a run, such as `add` in
`<program> --dir add list`, and the guard denies that call. The guard denies only the
commands of the rows; a session runs every other tool as before. It denies none of them to
the agent `criteria-checker`, which may not run the verb: it runs such a command, for example an
install, in a copy of the checkout to see whether a criterion holds.

## The environment of a check

The supervisor, `lib/supervise.cjs` of `running-a-software-workflow`, starts the command of
each check, and each change command of the verb `command`, with the variables of the session
that runs the verb, such as the `env` of `qory.yaml` and of each module. It adds
`QORY_CHECK_MARK` and removes each variable that marks an agent
(`skills/running-a-software-workflow/lib/supervise.cjs:48-55`, `:188`).
`agent-variables.json` of `running-a-software-workflow` lists these variables per runtime,
such as `CLAUDECODE` of Claude Code, and `AI_AGENT` for any runtime. An entry matches a
whole name, so `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` passes. A new runtime is a new key of
the file.

A tool that acts otherwise for an agent then acts in a check or a demo as on a person's
machine. For example, from version 16.4, Next.js can stop `next dev` and `next build` to
show an upgrade notice when it finds such a variable.

The serve command, which `preflight`, `demo` and `film` start, runs without these variables
too. `serveEnv` also removes the run's credentials and the variables that a demo script
types (`skills/running-a-software-workflow/lib/preflight-run.cjs:184-197`).

On Linux, the supervisor reads the count `oom_kill` of `/sys/fs/cgroup/memory.events` before and
after each command. When the count rose, the check is red for lack of memory, also when the
command exits 0. The count is that of the whole container, so a check is also red when another
command ran out of memory during it.

## The ledger steps

`step begin`, `step end` and `resume` lock `.reports/build-ledger.json.lock` and
`.reports/ledger.json.lock` of one artifact folder
(`modules/core/skills/running-a-workflow/verbs/ledger.cjs:49-54`). Calls in two artifact
folders share no lock. The push check of the build ledger compares each stored row except
its `replays` (`skills/running-a-software-workflow/types/build-ledger.cjs:181`), so a push
from one folder can lose a `replays` count that the other folder pushed, and no check
stops it.

`resume` prints `Built: <ids>.`, the deliverables whose newest pass is done with its commit
on the branch, and `Not on the branch: <ids>.` for the other done ones, when the ledger has a
row of a deliverable (`built` of `skills/running-a-software-workflow/lib/ledger.cjs`).
`feedback points` and the build report count a done fix of a point by the same rule
(`builtRows` of `skills/running-a-software-workflow/lib/feedback.cjs`). In the working folder,
qory fetches the history of the branch down to `qory.branch_base`, so a commit that is missing
there is not on the branch. In a session on the computer of a member, the steps whose commits
the agent rewrote still count as built while the work of all of them is on the branch
(`rewritten` of `skills/running-a-software-workflow/lib/start.cjs`). With no checkout, as in a
review session, or in another folder with only its head commit, a done step counts as built.

A deliverable with an open defect that a demo showed is not built either: `resume` prints
`Repair <id>: the demo of <scenario> shows a defect.` with the defect under it
(`openDefects` of `skills/running-a-software-workflow/lib/demo-script.cjs`). The defect is the
report of the newest done step `script:` of the scenario, whose first line is `Repair: <id>`.
Only a newer done step `script:` closes it, or a later done pass of the deliverable whose
report has the line `Look passed: <scenario>`. While it is open, a done pass of the
deliverable replays only when its report has `Reply: disputed:`.

`step begin` and `step end` take `--folder <name>`, a folder of `qory.change_requests` other
than the working folder, lasting or named, while the rows of a build plan go only in lasting
folders (`skills/running-a-software-workflow/types/build-plan.cjs:60-70`,
`modules/core/skills/running-a-workflow/verbs/ledger.cjs:495`, `:653-657`). The row then has
`folder`, and its `base`, its `commit`, the check of changed files and the replay read the
checkout of that folder, `.qory/change-requests/<name>`
(`skills/running-a-software-workflow/lib/ledger.cjs:295-305`, `:312-329`, `:502`, `:775`).
The fix of a finding from an earlier session replays only when the finding is `answered`
(`docs/process.md`, "Verify and its returns").
Each folder has a chain of its own: a row starts on the commit of the session's newest row
of its folder, else on the head of that folder that `resume` recorded, and a `revert` takes
back the rows of its folder only (`:322-355`, `:462`, `:502-503`). Each reader of the rows
that stand after a revert reads each folder's rows with the head of that folder: `feedback
points`, `feedback build`, `changes`, the build report and the rewrites of a lock
(`skills/running-a-software-workflow/lib/feedback.cjs:167-245`,
`skills/running-a-software-workflow/verbs/feedback.cjs:228`,
`skills/running-a-software-workflow/lib/start.cjs:580-660`). A row with no `folder` is of
the working folder, so a run with one folder is unchanged. `step end` with a `--folder`
other than that of its row, or with none for a row that has one, records nothing
(`skills/running-a-software-workflow/lib/ledger.cjs:746-753`). After a failed step in
another folder, the command to stash or reset is on the line below the first, with `git -C
<folder>`, since the path would make the first line too long (`:473-479`). At the end of the
step `checks`, a changed path that no report of the writer lists is a finding in every
folder of the run, as `<name>: <path>` outside the working folder; a folder other than that
of the row counts from its head at `resume`
(`skills/running-a-software-workflow/lib/ledger.cjs:207-278`). `built` reads the rows of
each folder (`skills/running-a-software-workflow/verbs/built.cjs:240-249`). `revert-attempt
--due` reads the newest step `small-change` of any folder and the steps `revert` of its
folder. A folder other than the working folder, and the working folder as the folder of the
source, goes back to the `base` of the attempt's first row in that folder, the rows of
`implement-fast-track` since the last revert there, and not to `branch_base`, which would
take back the commits of the change request; a folder where the attempt has no row, or whose
head is still that base, stays as it is, and a base that is no ancestor of the head is
refused
(`skills/running-a-software-workflow/verbs/revert-attempt.cjs:71-101`, `:239-250`,
`skills/running-a-software-workflow/lib/feedback.cjs:170-197`). The scope check of the
revert's commit takes the same tree, which it reads only with no build plan, off the fast
track (`skills/running-a-software-workflow/verbs/scope.cjs:225-241`, `:448-452`). So
`plan-implementation` reverts the working folder and then each folder of the run. The steps
`small-change` and `fix:p<N>` of `implement-fast-track` have no folder: `step begin` records
the head of each other folder of the run in their member `folder_bases`, a list of `folder`
and `base`, and `step end`, done or failed, keeps those of the folders where the step
committed, which count as its rows there. The check of the build ledger allows the member
only on such a row, and lets step end only drop entries
(`skills/running-a-software-workflow/lib/ledger.cjs:505`, `:531-564`, `:767`, `:833`,
`skills/running-a-software-workflow/types/build-ledger.cjs:39-43`, `:117-134`).

Each git call of the checks script that lists changed paths has `--ignore-submodules=none`, so
the `ignore` setting of a submodule, in `.gitmodules` or in the git config of the checkout,
hides no change
(`skills/running-a-software-workflow/lib/git.cjs:232-235`).

## Information lines among the findings

Three kinds of lines print among the findings but are no findings: each states a result and
has no fix.

- `scope`, and `freeze` on the fast track:
  `Scanned <N> commits since <commit> for keys: <M> findings.`, with
  `on no remote branch` in place of `since <commit>` when there is no base
  (`skills/running-a-software-workflow/verbs/scope.cjs:553`, `:605-606`, `:640-641`, `:810-820`).
- `run`, `probe` and `command`:
  `The output and the record are in .reports/runs/, as <id>.`
  (`skills/running-a-software-workflow/lib/records.cjs:23`). `probe` prints it as its last
  line at each exit but the ones for a caught or a missed fault, whose last line says which
  (`finish` of `skills/running-a-software-workflow/lib/records.cjs`).
- A red `run` whose command wrote its Result file: `Read the test results in
  .reports/runs/<id>-<n>.result.` With several rows or locked checks red, the names follow,
  at most 5. The file has the text of the Result file as the run wrote it, also when a rerun
  or the next check overwrote that file or `run` removed it. As for a log, nothing masks or
  pushes it. A Result file of more than 16 MiB, or one behind a link, gets no copy
  (`keepResult` of `skills/running-a-software-workflow/lib/runner.cjs`). The record lists the
  copies, also of a green run, as `result_files`, and `run locked` as the `result_file` of a
  check. In Verify only a red check has one.

## The build plan that probe reads in a run

In a run, the build plan comes from `qory.start_artifacts`, so most verbs that read it call
`startOnly` and exit 3 without `--inputs`, such as `run targeted`, `scope` without
`--plan`, `freeze` and `prove`
(`skills/running-a-software-workflow/lib/start.cjs:216-239`). `probe` does not call
`startOnly`: without `--inputs`, it reads the build plan from `--artifacts` or from the
artifact folder of the session
(`skills/running-a-software-workflow/verbs/probe.cjs:205-220`). The session that writes a
build plan probes it before qory pulls it. With `--inputs`, `probe` reads the folder of
`qory.start_artifacts`, and an `--artifacts` with another real path exits 3
(`skills/running-a-software-workflow/lib/start.cjs:241-253`).

## Git and the user of the checkout

In a checkout of another user, git exits with "dubious ownership", and each verb exits 3
with the fix `OWNER`: run the check as the user of the checkout
(`skills/running-a-software-workflow/lib/git.cjs:121-141`). This is a duty of qory's push
step: it must run the check as the user that made the clean clone. qory runs it as the uid
and gid of the qory process, which made the clone
(`qory internal/pushcheck/scope.go:108-113`).

## Lines that qory writes to .git/info/exclude

Outside a run, the verbs pass each line of `.git/info/exclude` that `exclude_lines` of
`.qory/harness-report.json` lists, such as `/.claude/agents` for a link
(`skills/running-a-software-workflow/lib/git.cjs:342-348`). In a run, they read no such
list, because the agent can write the report
(`skills/running-a-software-workflow/lib/git.cjs:604-611`). A walled run and a run from a
run code write no link line, so only a person's unwalled `qory run` in a linked checkout
stops on them.

## The commits around a merge of the base

After a merge of the base with conflicts, `inputs.json` has `qory.merge_start`, the commit
of the merge with its conflict markers, whose parents are the head of the work branch, the
draft, and the head of the base. It has `qory.unfinished_merge_commits` too when a session
left markers. `scope`, `freeze`, `prove` and the scan for keys then read each commit as qory
does (`qory docs/run.md`, "The merge of the base"):

| Commit | Its changes are its differences from |
|---|---|
| its parents are the draft and the base, in that order | `merge_start` |
| an unfinished merge commit whose one parent is the draft | `merge_start` |
| its parents are an unfinished merge commit, then the base | that unfinished commit |
| any other, also with the base as a parent | each of its parents |

- The base's commits count nowhere: not in the scope, the proof, the scan for keys or its
  limit of 500 commits (`skills/running-a-software-workflow/lib/git.cjs`, `baseMerge`,
  `countsFrom` and `commitsSince`). Only the id in `inputs.json` counts, never the ref
  `refs/qory/merge-start`, which a session can move.
- The scan for keys compares each commit with the first commit of its row.
- The files under `.qory` of two commits count from another commit, whose `.qory` qory gives
  them (`qory internal/preparation/push.go:831-858`): those of an unfinished merge commit on
  the draft from the draft, and those of the merge on an unfinished commit from
  `merge_start` (`qoryFrom`). A further change there counts.
- With no `qory.merge_start`, and in a checkout that lacks that commit, one of its parents
  or their merge base, each commit counts from each of its parents, and the base's commits
  count.
- The proof of the fast track compares the head with `merge_start`, or with the start commit
  when that is an unfinished merge commit or has the merge already. A file that both the
  draft and the base changed can have conflict markers there, so the proof compares it with
  the base's version. A file that the base deleted and the draft changed is no change of the
  draft when the deletion is taken, and a new file when the file is kept
  (`skills/running-a-software-workflow/lib/proof.cjs`, `netChanges`).
- With no commit since the start commit, in a folder that is not of `why: source`, the proof
  proves the change that an earlier run committed: each path that differs between the tree
  of `qory.branch_base` and the tree of `HEAD`. It reads no history, because qory checks out
  the folder and fetches `branch_base` at depth 1. After a merge of the base, `branch_base`
  is the merged base, so the base's files are no part of the change. `prove` then prints the
  first line "The branch already has the change.", and `report-build --fast` proves that
  change only in step `small-change` of a session with no open finding.
- `readStart` reads the two members and `qory.branch_base` of one folder of the run: of the
  working folder, or of the entry of `qory.change_requests` with another folder
  (`skills/running-a-software-workflow/lib/start.cjs`, `membersOf`). With `--folder <name>`,
  `scope`, `freeze`, `revert-attempt` and, for its skipped tests, `run targeted` read those of
  that folder's entry, and so does the proof of the fast track; without it, they read those of
  the working folder.
- While the merge is in progress, when `MERGE_HEAD` is the head of the base, every file that
  the base changed differs from `HEAD`. `scope` then reads, in place of those changes, the
  changes of the commit that qory makes of the merge: the files as they are, with the
  untracked ones, against the commit of the table
  (`skills/running-a-software-workflow/lib/git.cjs`, `inProgress` and `resolved`). Known
  limits: `freeze` counts every file of the base as a change and refuses it, and `scope
  --plan` on the fast track reads only commits, so it checks nothing of the merge.

## Uncommitted changes at the end of a session

`skills/running-a-software-workflow/lib/uncommitted.cjs` is the end member of the registry
entry of this module. A session that writes commits cannot end while a checkout that it can
write has a change that no commit contains.

The sessions it checks:

- The workflow of the session, `qory.workflow.name` of `inputs.json`, is one that the
  registry lists under `writes_in_any_stage`, `resolve-conflicts` and `fix-failed-checks`
  (`skills/running-a-software-workflow/workflow-checks.cjs:273-276`), or `outputs.json`,
  beside `inputs.json`, has an output of type `pull-request`. `qory` has none of `review`,
  `review_session` and `hook_session`
  (`skills/running-a-software-workflow/lib/uncommitted.cjs:13-15`, `:29-36`, `:89-98`).
- The second case is the Build sessions of `analyze-feedback`, `plan-implementation`,
  `write-acceptance-checks` and `implement-plan` on the standard track
  (`process.yaml:104-124`). The stage of Analyze feedback has no `pull-request`. Not
  checked: which other fast-track sessions match, since that depends on the members that
  qory writes.
- With no `inputs.json`, for another workflow in another stage, or with a stack of core
  alone, it finds nothing.
- It does not run when the end check finds an `inputs.json` or a `qory.key_shapes` that
  cannot be used (`skills/running-a-software-workflow/workflow-checks.cjs:294-308`).

The changes that count:

- It reads each entry of `qory.start_commits` with an absolute path, except a read target
  (`read_only: true`) and a folder that the session cannot write, such as the read-only
  checkout of a review. Two entries in one checkout count as one
  (`skills/running-a-software-workflow/lib/uncommitted.cjs:46-55`, `:101-112`).
- A change is a path that `git status` lists, outside `.qory/`: a tracked, staged or
  untracked file that git does not ignore, or a submodule whose commit or files changed,
  whatever its `ignore` setting (`skills/running-a-software-workflow/lib/git.cjs:221-251`).
  A file that the index marks skip-worktree or assume-unchanged counts when its content
  differs (`skills/running-a-software-workflow/lib/git.cjs:288-296`).
- A checkout where qory's merge of the base is in progress has no such change: qory commits
  it after the session. The merge is in progress when `MERGE_HEAD` is the second parent of a
  `merge_start` of `qory`, or of an entry of `qory.change_requests`
  (`skills/running-a-software-workflow/lib/uncommitted.cjs:38-44`).
- When a git call fails, the check finds no change in that checkout
  (`skills/running-a-software-workflow/lib/uncommitted.cjs:57-68`).

The finding and the point:

- Lines 1 and 2 are `Commit these changes, or remove a result file that a check left, then end
  the session:` and `qory pushes only committed work.` Line 3 is `Not committed:` with at most
  20 paths, sorted, each cut at 80 characters, fewer when the line would pass 200 characters,
  then `, …` when paths are left out, and `(<n> in all)`. A path with a key in it shows as
  `a path with a key in its name`
  (`skills/running-a-software-workflow/lib/uncommitted.cjs:70-84`,
  `skills/running-a-software-workflow/lib/secrets.cjs:198-200`).
- Its point is `The run left changes uncommitted.` At the third failed end check,
  `analyze-request` before the last round of its loop ends with no verdict first, as the
  registry lists it under `ends_without_verdict`. Otherwise, when the run has an outbox
  folder and the session recorded no verdict other than `passed`, the run stops with
  `fault.json` in place of the point; else it ends with the verdict escalate. With no outbox
  folder, a third
  failed end check whose findings have no point sends no verdict in every workflow
  (`modules/core/skills/running-a-workflow/verbs/end.cjs:30`, `:647-739`). It escalates
  with one point in place of no verdict, the line of the workflow under `unfinished` of
  the registry, such as "The plan could not be finished." for `plan-implementation`, only
  when the session recorded no verdict, the workflow judges and no round follows. Each
  workflow of the stack has one line
  (`skills/running-a-software-workflow/workflow-checks.cjs:253-272`).
  - `implement-plan`, `implement-fast-track` and `verify-implementation` have
    `judges: false` in the stack, so the end check never sends their lines: the review
    session that follows them judges.
  - A stage with no loop, as Shape and Verify, has no limit of rounds, so no round follows
    there and the line goes out.
  - Explore's loop ends once the work item has a proposal, as `loop_ends_with` of the
    registry lists (`:244-246`), so its line goes out then in any round.

## The verb revert-attempt

With `--inputs`, `revert-attempt` first reads `qory.branch_base`, and exits 3 when it has
no full commit id and tree id, also with `--due`
(`skills/running-a-software-workflow/lib/start.cjs:190-193`). Off the fast track, it exits
3 when `.reports/build-ledger.json` breaks its schema
(`skills/running-a-software-workflow/lib/report-build.cjs:95-105`). When the checkout lacks
the commit of `qory.branch_base`, it exits 3 with "Report to a member: the checkout lacks
the commit where the work branch was cut."
(`skills/running-a-software-workflow/verbs/revert-attempt.cjs:251-254`).

## The verb undo

`undo` takes the reverse of merged commits with `git merge-tree`
(`skills/running-a-software-workflow/verbs/undo.cjs`, `lib/undo.cjs`):

- `undo --find <text>` prints one line for each commit whose message has the text: the full
  id, the date and the title. A text of 7 or more hexadecimal digits also finds the commit
  whose id starts with it. In a shallow checkout it fetches the whole history first, up to
  the limit, so that no older match is missed: up to 20 fetches.
- `undo <commit>... --check` prints each file that the reverse changes, one path per line,
  then a line that starts with "Checked:". It changes no file.
- `undo <commit>... --inputs <path>` writes the reverse into the working folder, and prints
  the same paths, then a line that starts with "Undid". It stages and commits nothing, and
  stops when one of these files has a change, staged or not.
- `undo <commit>... --compare --inputs <path>` makes the reverse on the commit where the
  change of the branch starts, and compares its files with HEAD, `.qory/` left out. It
  changes no file. A file that the change has beside the reverse, such as a document, is a
  difference too.

With `--inputs`, the checkout must be one that `qory.start_commits` lists for a change, so a
clone of a destination takes no undo, also when the call starts inside it.

`--folder` takes the name of a folder of the run. `--find` and `--check` also take the
folder that `qory destination clone` printed.

| Exit | First line |
|---|---|
| 0 | a path, or a commit of `--find` |
| 0 | `The change is the reverse of <short ids>.`, of `--compare` |
| 0 | `The change since <short id> is the reverse of <short ids>.`, of `--compare` from the start commit of the session |
| 1 | `Not found in <n> commits: <what>.`, `Does not apply cleanly: <why>.` with the files after it, or `Nothing to undo: ...` when HEAD has no change left to undo, or `Differs from the reverse:` with each file after it |
| 3 | the fix, such as for a history that cannot be fetched, or a file with a change |

With any exit but 0, no file of the working folder changed. After a commit of the reverse,
`--check` therefore prints "Nothing to undo": use `--compare`.

`--compare` starts from the `qory.branch_base` of the folder, or from the head of a base that
was merged into the branch later (`baseCommit` of `lib/git.cjs`), so what that merge brought
is no difference. With no `branch_base`, and in the folder of the change request that the work
item comes from, it starts from the start commit of the session. The line then names that
commit, because the branch can have earlier changes that the call does not compare. Two more
cases need a person's eye:

- a merged base that changed the same lines: the reverse on that base "Does not apply
  cleanly", or differs in the files whose conflict the branch resolved;
- a later session of a run with no `branch_base`, or in that change request: its start commit
  has the undo already, so the call prints "Nothing to undo" or "Does not apply cleanly".

Run `--compare` in the session that commits the change. A review session has no git folder:
its working folder is empty, and the copy of the commit has no `.git` (qory `docs/run.md`, "A
review session in a run that writes").

A shallow checkout gets older history in steps of 100 commits, at most 2000 below its
depth, as qory counts them in `internal/preparation/history.go`. The new objects and
`.git/shallow` are all that changes in `.git`. `deepen` of `lib/git.cjs` is the one call
that opens a network, over https alone and through the proxy of the run. The address is
that of `target` or `destinations` in the `inputs.json` of the harness home. When a folder
has no address there, `origin` of the checkout counts, if it is plain https to a host of
those addresses.

No git call that merges, fetches or compares reads the config, the hooks or the
attributes of the checkout: each runs in a new, empty git folder that reads the objects of
the checkout. git would write some files in another way than their blob, so the undo of
such a file does not apply: a file with a `filter`, such as one of Git LFS, with `ident`,
with `working-tree-encoding` or with `eol=crlf`. A file with another `merge` attribute, such
as `binary` or the name of a driver, does not apply when the undo merges its lines.
`text`, `text=auto` and `eol=lf` have no effect. The undo of a submodule, of a file under
`.qory`, of a file that became a folder, and of the first commit does not apply either.
Paths compare as a disk that ignores case and Unicode forms reads them, on every machine:
`.QORY/x` is under `.qory`, and an undo with both `Lib` and `lib/x`, or with `one.txt` and
`One.txt`, does not apply.

## The scope of a change request

The working folder is the folder of a change request when its entry of
`qory.change_requests` has `why` `source`
(`skills/running-a-software-workflow/lib/start.cjs`, `readStart`). `scope` and `freeze`
then allow, besides the Files of the step, each file that differs between
`qory.branch_base` and the commit that Build's first step started on, else the start commit,
but for the step `checks`. With no build plan these files are the
whole scope, and a path outside gets "The scope is the files of the change request." A plan
with no deliverable also allows each path that one targeted row matches
(`skills/running-a-software-workflow/verbs/scope.cjs`, `alsoOf`). A later run of Build reads
that first step from the build ledger, so a file that an earlier run committed is not one
of the change request (`builtOn`). In the folder of a change request with `why` `named`,
`scope --plan --folder <name>` allows the same files and the conflicts of the merge of its
base (`skills/running-a-software-workflow/lib/git.cjs`, `conflicts`).

With no build plan, `run lint`, `run types` and `run build` run the commands of `qory.yaml`,
and `run targeted` its `test` command, which covers any path
(`skills/running-a-software-workflow/verbs/run.cjs`). Only in `fix-failed-checks`, a path that
the row of a module matches runs with that row.

## The proof of the fast track

- The proof checks the hash of each object first, then `git diff` reads the trees again
  to list the changed paths (`skills/running-a-software-workflow/lib/proof.cjs:166-198`,
  `:545-547`). An object that a session swaps between the two reads is not caught.
- Bash keeps a comment inside a backquote command substitution, such as
  ``x=`echo a # c1` ``, in the parse that the proof compares, so a change of that comment
  fails the proof. A comment in `$( )` can change
  (`scripts/proof-comments.test.js:151-156`).
- `may_touch` in the `kind_data` of a kind lists the sensitive areas that the kind may touch, a
  file there only when `## Track` lists it. A file that a pattern finds by its name, such as
  `**/package.json`, stays open in a folder of another area, such as `api/`, and a pattern of
  another area that names files still closes it (`closedArea`). To add a tool to "a version
  update", add the names of its files to `dependencies` or `infrastructure and pipelines`.
- "a version update" needs one changed line that differs in its version alone, in the commits or
  in the change of the branch. Any number counts as a version, so the reviewer judges each other
  line (`skills/running-a-software-workflow/lib/proof.cjs`, `versionProof`).
- `any_file` in the `kind_data` of a kind: a changed file of any sort passes, also in a sensitive
  area, and `## Track` need not list it. `may_touch` then only says which files with no
  extension, such as `Dockerfile` or `.npmrc`, a proposal may list (`openByName`).
- The kinds "a small bug fix", "an undo of a merged change", "a tests-only change" and "a
  removal of unused code" have one proof, which reads their entry in `kind_data` and never the
  name of the kind (`skills/running-a-software-workflow/lib/proof.cjs`, `filesProof`). It judges
  the path of each changed file and no line of it: the reviewer reads the lines. To add another
  kind of this sort, add an entry with these members:
  - `listed`: whether a file that `## Track` lists passes. A document passes in each of them.
  - `files`: the name of a list of `file_lists` whose files pass, such as `tests`.
  - `may_touch`: the sensitive areas that the kind may touch, in a file that `## Track` lists.
  - `needs_tests`: `run targeted` with no `test` command in `qory.yaml` is red. Add the kind to
    the kinds with tests in `workflow-implement-fast-track` too.
  - `fails_first`: the check of a proposal needs a criterion with `Tests` and a `targeted` row,
    and the check of the acceptance lock needs one check that failed on the start commit
    (`skills/running-a-software-workflow/types/acceptance-lock.cjs`, `unshown`).
  - `reverse`: the check of a proposal needs a full commit id in double quotes in `## Track`,
    written `"<name>: <commit id>"` for another folder of the run
    (`skills/running-a-software-workflow/lib/short-path.cjs`, `undoneCommits`). A passed `prove`
    prints the call `undo <commit>... --compare` for each folder with its commits, and
    `implement-fast-track` runs it. A file that differs ends the run, but for a document and a
    locked check, and so does a commit that is not found.
- `file_lists.tests` in `short-path.json` has the file patterns of tests, with their helpers and
  fixtures. Upper and lower case count, so that `Latest.java` is no test. To add a language, add
  its patterns. A test inside a product file, as in Rust, takes the standard track.
- The values of `kind_data` are in `short-path.json`, beside `kinds`. No setting of
  `qory.yaml` changes them: `trackLists` changes the kinds and the sensitive areas, and
  keeps the kind data of the file
  (`skills/running-a-software-workflow/lib/short-path.cjs:552-603`).

## Secrets typed in demo scripts

The replay of a setup gets only the variables that the setup types
(`skills/running-a-software-workflow/lib/preflight-run.cjs:26-27`). A demo script must not
type a variable of the run's credentials, such as `QORY_RUN_KEY`, `ANTHROPIC_API_KEY`,
`GITLAB_TOKEN` or `BITBUCKET_TOKEN`. An entry of `denied-variables.json` matches a name, or
a prefix such as `QORY_*`, in any case
(`skills/running-a-software-workflow/lib/secrets.cjs:202-213`).

Four verbs exit 3 before the app starts when a script types such a variable. Line 2 of the
output is `A setup types <name>, which is a secret of this run.` for a setup, or
`A demo script types <name>, which is a secret of this run.` for a step
(`skills/running-a-software-workflow/lib/preflight.cjs:641-644`, `:725-731`). Line 1 is the fix of
the verb:

- `preflight`: `Remove the key from the demo scripts, then run preflight again.`
- `demo run`: `Remove the key from .demo/<id>.actions.json, then run demo write <id>.`
- `film`: `Remove the key from the demo scripts, then run film <id> again.`
- `film pages`: `Remove the key from the demo scripts, then run film pages again.`

`preflight` reads only the setups, and only when the build plan has a serve command
(`skills/running-a-software-workflow/lib/preflight.cjs:624-641`). `film` and `film pages`
check before they look for ffmpeg or a browser, so a key in a script stops them on every
machine (`skills/running-a-software-workflow/verbs/film.cjs:734-735`, `:1579-1580`).
`demo run` checks in `runScript`
(`skills/running-a-software-workflow/verbs/demo.cjs:693-696`,
`skills/running-a-software-workflow/lib/preflight.cjs:753-756`).

The credential list keeps its variables only from the environment of the serve command
(`skills/running-a-software-workflow/lib/preflight-run.cjs:184-197`). The command can still
read the environment of its parent process, the runner of the check, and of other processes
of the same user, such as in `/proc/$PPID/environ` on Linux or with `ps eww` on macOS. In a
walled run, those processes have only placeholders of the gateway. In a run without a wall,
they have the real values, so only the wall keeps a credential from the app.

## The time in which the app loads

A dev server may build a page on its first request. Each `open` of a demo script or a
sign-in has 240 s, and the clock of each other action, and of the sign-in, stands while the
page waits for the app, up to 240 s for one action
(`skills/running-a-software-workflow/lib/browser.cjs:50-58`). A document, a script and a
stylesheet count until the page has all of them. A fetch counts until its first answer, so a
stream that stays open stops no clock, and neither does a fetch that the document repeats,
such as a poll. After 240 s, a request with no answer stops no clock again, and the line of
the failed action names its method and path.

A click waits until the page has asked for nothing for 0.5 s and its scripts are idle, for
the time of the action at most, and until nothing covers its target. A fetch with no
answer keeps a click for 60 s at most the first time, and after that a fetch of the same
address keeps one for the time of the action at most. What the widget of a field draws over
the field does not cover it. The line of a click that fails names what covers the target. A
failed line leaves out a text of the page and an address that contain the value of a
variable.

`preflight` and `demo run` may take 570 s in all, and `film` 535 s, also when the app loads
slowly. At the limit, `demo run` exits 3: that uses up no start of the demo author, and the
skill ends the run. When the app was loading for more than half of the time, `film` says
"Make the app load faster." with the line "Kind: setup".

## The size of a film

The encode caps the bitrate at `min(1500, floor(0.8 x 25,153,536 x 8 / 1000 / seconds))`
kbit/s (`skills/running-a-software-workflow/verbs/film.cjs:247-282`). That is 300 kbit/s
for a film of 535 s, the time budget of the runner (`RUN_BUDGET_MS`,
`skills/running-a-software-workflow/lib/budget.cjs:28`), and 1,500 kbit/s for a film under
about 107 s. `scripts/record-demos.test.js:160-169` asserts 300 at 535 s and 274 at
586 s.

Measured sizes: the largest scenario that a script allows, 8 steps
(`skills/running-a-software-workflow/schemas/demo-script.schema.json:59-62`) with waits
that fill the film to 586 s, encoded to at most 25.8 MiB of the 32 MiB limit. These sizes
come from one measurement, and no test checks them. The cap lowers the quality of a long
film with much motion. Text stays readable in a film of a still page, a ticker and a scroll.
Text can be unreadable in a film in which the whole frame changes at every frame, such as
random full-frame motion.

## The film of a work item

`film steps` makes one film of all scenarios: `demo.mp4`, `demo.vtt` and `demo.json` in
`QORY_STEP_OUTPUT` (`joinOf` in `skills/running-a-software-workflow/verbs/film.cjs`).

- **The waiting goes.** A wait is a time in which the app has not answered and the player only
  waits: an `open`, a `wait` or the search for a target. A wait whose picture has one colour,
  such as an empty page, goes whole. Any other keeps its first second, and a new document
  starts a new wait. So does an `open`, a `wait` or a `scroll` that found what it names, so a
  text that a `wait` names stays for a second. A short message that no `wait` names can go while
  another first request is open. Nothing goes from the time after the answer
  (`skills/running-a-software-workflow/lib/film-cut.cjs`).
- **The result of each step stays 3 s.** The film holds its last picture 2 s longer than the
  recording. The pictures for demo-reviewer come from the recording, so neither the cut nor the
  longer result changes them.
- **A screen before each scenario** shows "Scenario 2 of 4", the title and the intro of the
  demo script, for 4 to 8 s by the number of words
  (`skills/running-a-software-workflow/lib/film-screens.cjs`). The film has all scenarios, or
  there is none: when one fails in its run, `film steps` makes no film.
- **`demo.json`** has the times in the film, in ms: `length_ms`, and for each scenario its
  `start_ms`, the start of its screen, and `start_ms` and `reached_ms` of each step.

A film over the limit of one version is encoded once more, at the rate of its length and
1280 x 720 px. For 10 minutes of a table that scrolls half of the time, that took 99 s with
2 CPUs and gave 23.9 MiB. Small text was readable while the page stood still, and smeared
while it scrolled.

## The step film

With demo scenarios in Build and a `serve` row, the lock adds the step `film` to the step
manifest, after the steps of the checks and outside `put_back.steps`
(`skills/running-a-software-workflow/types/acceptance-lock.cjs:1568-1574`, `:2024-2029`).
The step has `harness: true`, so qory gives it the composed harness home, read-only, at
`/opt/qory/harness`, `inputs: ["demo-script"]`, and `variables: true`, so qory gives it the
run variables that the demo scripts list in `variables`. A type action of the variable
`<name>` types the value of `AGENT_<name>`. It has the full-suite limit and no
`read_only` place.

Its command, `film steps`, starts no app. It reads the newest version of each script under
`QORY_STEP_INPUTS/demo-script/`, and films it against `QORY_APP_ADDRESS` in a temporary folder.
`QORY_STEP_OUTPUT` gets the one film of all scenarios, `demo.mp4`, its captions `demo.vtt` and
its times `demo.json`, as "The film of a work item" describes, and in `<id>/frames/` the frames
of each scenario that passed, for demo-reviewer. The command writes the status and output of
each scenario, and of the join under `demo`, to `.qory/film-steps.json`, the step's result file
(`skills/running-a-software-workflow/verbs/film.cjs:1214-1262`). In `record-demos`, `film
result <id>` prints that output, with the criteria that the scenario shows, and exits with
that status (`:1285-1344`). With `ended` in the `start.json` of the pass, a scenario that
had not started when the app ended is a setup fault with the cause of the app, and the cause
of a scenario that failed also names it. `film record` reads the times from
`first/film/output/demo.json` of `qory.step_results`. When each scenario passed and the join
failed, `film result` exits 3 with the cause and "Kind: outside" for each scenario. The run
then ends with a fault of Qory, and nothing goes back to Build.

The result file also has `failed_scenarios`, an entry `{scenario, title, cause}` for each
scenario whose script failed in a step (`failedIn` in the same file). The cause is the step and
the reason, such as "Step 2: action 1 (click text=Save) failed: no element." qory reads this
list alone, and with an entry returns the work item to Build before the first session. It adds
the cause of an app that ended, which it writes after the step. A sign-in that failed, a
variable with no value and a fault of the browser or ffmpeg are not in the list.

`record-demos` pushes the film once, as the version `demo` of `demo-video`, after each review
passed, and records each scenario against it. The demo evidence has the start of the
scenario's screen and of each step in that film, and under `shows` the steps that demo-reviewer
named for each criterion: one that shows it whole, or each that shows a part. It copies
`stand_ins` from the demo script: each outside system that a stand-in replaces, with the
steps that show the stand-in or rest on its answer. The demo author writes the list,
`[]` for none, and a script from before the list has none. The caption of the first step
that uses a stand-in names it, such as "Pay the order. Stand-in, not the real payment
service." The evidence of a scenario that failed has no film: it has the step, the class
and the cause. When one scenario needs a new film, such as one whose newest evidence
failed, `film todo` lists all of them, as the times belong to one film. Evidence with a
film or pictures of one scenario, from before the one film, needs a new film too.

Each film shows a cursor, and at each click a ring that spreads and fades. The browser draws
them into the page while it records, so the film needs no later step
(`skills/running-a-software-workflow/lib/browser.cjs:563-638`). They take no click, move no
element, and show in no picture of a step or of a page. A click waits 250 ms after its ring
starts, so the ring shows also when the click opens another page. The ring has the colour of
`highlight` in the session's `inputs.json`, which Qory Apiary sets. The step cannot read
`inputs.json`, so `lock` writes the colour into the step's command as
`film steps --highlight '<colour>'`, and `lock --verify` accepts the command only in that
form (`verbs/film.cjs:207-223`, `types/acceptance-lock.cjs:1568-1574`). With no colour, or
one that is longer than 64 characters, has a character other than a letter, a digit, a space
and `# % . , ( ) / -`, or starts with `-`, the ring has the harness's colour,
`oklch(62% 0.15 70)`, the light ring colour of Qory Apiary.

## The verb screens

`screens` reads the surface rules with `readRules`, the code of `surfaces`
(`modules/core/skills/running-a-workflow/lib/surfaces.cjs:34-39`, `:87-92`,
`skills/running-a-software-workflow/verbs/screens.cjs:478`). In a session with no harness
home, it exits 3 with the line of `surfaces`: "Run surfaces in a session that qory
launched: this checks.cjs is in no harness home." It exits 2 on wrong arguments, and
writes no file.

Every screen file of the change counts when `qory.branch_base.commit` of `inputs.json` is
no full commit id, or when a git call that compares the files with that commit fails. A file
of another folder is compared with the `branch_base` of its entry in `qory.change_requests`,
in the checkout of that folder
(`skills/running-a-software-workflow/verbs/screens.cjs:257-317`).

## The build report

`report-build` writes these sections of `build-report.md` of the standard track from
records (`skills/running-a-software-workflow/lib/report-build.cjs:476-554`):

- `## Summary`: one line for a person, from the records alone, such as "**3 of 4 steps**
  done. **2 of 3 acceptance checks** green.": the steps whose newest pass is built, and the
  locked checks green on the head, as the column `Head` of `## Checks` has them. With no
  locked check, the second sentence is "The work item has no acceptance criteria." or "The
  build has no acceptance check.". Each other folder of the run with a row of the build
  ledger adds a column `Folder` to `## Steps`, empty for the working folder
  (`skills/running-a-software-workflow/lib/report-build.cjs:458-474`, `:490-523`). `steps` of
  `pull-request.json` lists the commits of each folder from its rows in its checkout, the
  working folder first, and an entry of another folder has `folder`, its name
  (`skills/running-a-software-workflow/verbs/report-build.cjs:141-168`). qory maps each
  commit to its step and reads no other member of an entry, so it needs no change for
  `folder`. A run with one folder reads as before.
- `## Checks`: a table with one row for each locked check. `Start` is its result on the
  start commit: `green` when the lock has the check with `"already_met": true` or the
  newest done row `checks` of the ledger has its criterion in `already_met`, else `red`
  when the lock has `failed_with` above 0, else `unknown`. `Head` is its result in the
  newest clean record of `run locked` on the head.
- `## Counts`: three points, `Replayed steps`, the sum of `replays` of the ledger rows;
  `Review rounds`, as in the summary; and `Returns`, the rounds with a blocking finding.
- `## Not finished`: a line `- <step>: <state>` for each step whose newest pass is not
  `done`, and `- <step>: not on the branch` for one whose newest pass is done but not built.
  With every step built, the report lacks this section.
- `## Left out`: the parts that the steps left out and that the work still does not have, on
  both tracks. With none, the report lacks this section. The next paragraphs explain it.
- Another section with nothing to list has one short line, such as `No reply.`.
- `## Review rounds`: the rounds of the previous report whose number is below the current
  round, then the current round. With no `open-findings.json`, every round of the previous
  report stays (`skills/running-a-software-workflow/lib/report-build.cjs:479-485`).

A step reports what it left out when it ends, and a later step can build that part. So
`checks.cjs left-out` prints each part of the ledger rows as `- <step>, pass <N>, item <n>:
<part>`, uncut, and for a list that it cannot read, the report from the header line on. The
submission writer looks for each in the code and writes to `.reports/left-out.md` either
`built` or one sentence for a member. `report-build` uses that list only when it has exactly
one line for each part. Without it, such as when the writer did not start, the section is
`## Left out when each step ended`, with the list of each step: the report never says that
nothing is left out when nobody checked
(`skills/running-a-software-workflow/lib/report-build.cjs:402-456`). In
`review-implementation`, the acceptance reviewer gets the lines of `left-out`, so it also
judges a part that the writer wrongly took as built.

A list `Left out:` in the report of a ledger row ends at the next line that starts with `#`.
An indented line after an item belongs to that item. Another line after the items makes the
list unreadable, and the list of each step then has a placeholder line for that row and none of
the items of that list
(`skills/running-a-software-workflow/lib/report-build.cjs:230-244`).

When a page that `film pages --due` listed in the session lacks a picture, the report of each
track ends with `## Changed pages with no picture`, one line for each page, such as
`- /settings: the page showed an error (500)` or `- /orders at 1280 px`. The walkthrough
writer reads it for `look-at.json`.

In a session, `check build-report` renders the report again from the same records and
finds each part that differs. On the fast track it takes the kind from `## Track` of the
approved proposal in `qory.start_artifacts`, so without `--inputs` it compares nothing. A
report of the fast track that went to a member has only `## Not run` and the sections after it
compared: the check runs no proof of the kind
(`skills/running-a-software-workflow/types/build-report.cjs:49-105`, `:107-154`).

The text of `pull-request.json` is the text of `submission.md`, whose parts no script checks.
The schema of the type judges the whole text
(`skills/running-a-software-workflow/verbs/report-build.cjs:84-118`).

The verb exits 3 and writes no outbox file when the outbox folder, its parent or the
folder of the type is a link. A link above those three folders is followed
(`skills/running-a-software-workflow/verbs/report-build.cjs:202-219`,
`modules/core/skills/running-a-workflow/lib/outbox.cjs:164-175`).

## A check on the start commit

`run <kind> --start`, for `targeted`, `lint`, `types` and `build`, runs the command of
`run <kind>` in a copy of the checkout at its start commit, in a new folder of the system's
temporary folder, and removes the copy after
(`skills/running-a-software-workflow/verbs/run.cjs:384-401`, `:1079-1097`). The start commit
is the `base` of the attempt's first row in the build ledger on the fast track
(`attemptBase`), and the `base` of the folder's first row on another track; with none, the
verb exits 3. While qory's merge of the base is in progress, it is the head of the work
branch before the merge, also with a build ledger (`mergeOf`). In `fix-failed-checks`, it is
HEAD, the commit before the fix (`fixing`). HEAD descends from it. The copy has each entry
that git ignores in the checkout, such as installed packages, but none under `.qory`, and no
other untracked file. The verb takes `--folder <name>` as `run` does. The last line reads
`Ran build on the start commit <commit>: red.`, or green.

Installed packages are those of the checkout, so a test that needs a package that the work
removed fails in the copy too. So `run targeted` tries once more on the start commit, for
`--start` and for the comparison of skipped tests (`withInstall`, `skippedAtStart`), when the first
try is red or gives no result, also when the app does not start:

- It makes a second copy with the ignored files, such as `.env.local`, and with no ignored folder
  and no link: a Python environment has full paths, and an install would change the checkout
  through them. It runs `qory.install` of the `inputs.json` of the harness home at the top of that
  copy, with the environment of the session (`installIn`), then the tests. The app of a `serve` row
  starts there too. A path of the checkout at the start of a variable, such as `VIRTUAL_ENV`, or of
  a `PATH` entry is the same path in the copy (`movedTo`), so the install changes nothing in the
  checkout. A project that installs its packages outside its folder is not handled: there the
  install also changes the packages that the checkout uses.
- That result counts, and the last line says "after its install". A row that was green in the first
  try does not run again.
- The first try, the install and the second try have the limit of the check together, and stop
  before the cap of the Bash call. For skipped tests, the run in the checkout is in that limit too.
- When the install fails or runs out of time, there is no answer. `--start` then ends with "red. The
  start commit gave no answer.", and the failed test counts as broken by the change. Skipped tests
  then could not be compared, as before, also when the first try used all the time.
- Nothing changes for lint, types and build, with no `qory.install`, and with `--folder`, since the
  session installs no packages there.

The record has `start_install`: the command, the exit status, the seconds and the log. With
`--start`, a path that the start commit lacks has no answer either, and no test runs.

A session runs it for a red test of a touched file, to see whether its change is the cause
(`skills/running-a-software-workflow/SKILL.md`, "The tests of the touched files"). In Build it
also runs it for the check path of a row that is no locked check: a file that the start commit has,
that fails there in the same way and that the report names does not hold the step.

A session runs it once for a check whose output says that a variable is not set. When the check
is red there too for the same variables, `report-build --variables <names>`, with or without
`--fast`, writes `points.json` with one `run_again` point, such as `{"text": "SITE_URL is not
set.", "action": "run_again", "variables": ["SITE_URL"]}`, and removes an earlier output file.
It writes no build report and checks no name: `--variables` with no value writes a point with no
name (`skills/running-a-software-workflow/verbs/report-build.cjs:419-433`, `:445-459`). `check
points`, and so the end check, accepts `variables` only with `run_again`: 1 to 32 different
names, each of the pattern `VARIABLE_NAME`, `^[A-Za-z_][A-Za-z0-9_]{0,127}$`, as qory's verdict
schema states (`modules/core/skills/running-a-workflow/types/points.cjs:26-30`, `:108-130`).

Before `report-build`, on both tracks, the session commits the step's change and runs
`revert-attempt --base` with the `base` of the step's row, in the checkout of the row's folder.
A row of the fast track has no folder and commits in each folder of the change, so its `base`
is that of the working folder, and the session also reverts each folder of its `folder_bases`
with the `base` there (`skills/running-a-software-workflow/lib/ledger.cjs:530-548`). qory
pushes the commits, and the next run starts on the revert: `step begin` runs the step as its
next pass, its change is a new commit that the proof and `steps` of `pull-request.json` take,
and the change of the stopped pass is in no step.

## Tests that were red before the fix

In `fix-failed-checks`, a path that no `targeted` row of the plan or the proposal matches runs
with the row that a module offers for it, by the same choice as `checks.cjs commands`
(`withOffered` in `skills/running-a-software-workflow/verbs/run.cjs`). When two modules offer rows
for one file and `qory.yaml` picks none, the call exits 3 and names the setting.

A failed check has a CI log, and the local call of its command can be red for tests that CI does
not run. In `fix-failed-checks`, `run targeted --failed '<path>'...` compares with the session's
first call (`skills/running-a-software-workflow/lib/red-before.cjs`). The paths are the test files
that the log names as failed, which the session takes from the report of an agent. The script also
reads each log in `.reports/failed-checks/` itself.

- **The first call** is one of the same command that ran on the commit of `qory.start_commits` in
  the `inputs.json` of the harness home, with no changed file. Its record has `first_call`: the
  hash of each failed and skipped test, by file and name, the named files and the exit status. A
  call after a change or on another commit writes none, so an agent cannot replace the first call. The rules
  that keep an agent from `.reports/**/*.json` cover the record.
- **What it excuses:** a test that failed, or was skipped, in the first call too. It does not run
  again alone, also in the first call.
- **What it never excuses:** a test whose file or full name is in a log, one in a named file or in a
  file of the acceptance lock, and a failed test with the file and the name of one that passed in
  the first call, such as one test in two browsers. A Result format with no file of a test, such as
  `gotest`, has only names: then a test that has a word in common with a locked file stays red. A
  log that also lists the tests that passed names them too, so they are not excused.
- **Another exit status** than that of the first call keeps the call red when as many tests failed
  as there, as it can show an error outside the tests. With fewer failed tests it is normal: some
  tools exit with the number of failed tests.
- **With no result file,** as after a crash, at the time limit or with no memory left, nothing is
  excused, and the call is no first call. A `test` command of `qory.yaml` has no Result file, so
  nothing changes for it.
- **What it prints:** each file that was red before, with the error of its first test, and each
  file with a test that was skipped before. The last line counts them "as before".

Without a log in `.reports/failed-checks/`, and in every other workflow, `--failed` changes
nothing. The change of a file that git ignores is not seen, as for `--start`.

## A green check in Build

In a session of `implement-plan` or `implement-fast-track`, `run` does not run a check again
when the newest record of the same check on the same state is green. It prints the line of that
record, then "Did not run lint again on <commit>: it was green at 22:07, and no file changed
since.", with the time in UTC. For `run locked` with no criterion, the line starts "Did not run
the locked checks again on <commit>: they were green at". It exits 0 and writes no record
(`skills/running-a-software-workflow/lib/earlier-green.cjs`).

The state is the run, the session, the top folder of the checkout, the commit, the command with
its Result file and format, the paths and the version of the build plan, with no changed file
before or after the check. For `run locked` it is also the version of the lock. The sessions of
a run share the records, and each runs in a new container, so each session runs each check
once. A green `run targeted --row <n>` counts for no run of several rows.

Each record of `run` in `.reports/runs/` has these members, with `clean` for the time before the
check and `clean_after` for the time after it. The record of `run targeted --row <n>` has the
command of that one row, and the number as `row`.

A green `run locked` counts for a later call for the same criteria or fewer. A record with none
of the criteria of the call, or a green one with only some of them, is passed over, and the green
results of several records are never put together.

The check runs in each of these cases:

- The newest record of the state that is not passed over is red, or has a line in `reasons`,
  such as for a test that passed only alone or a test that was skipped before.
- The session has no valid number in `QORY_SESSION`.
- An `install`, a `fetch` or a `command` has a newer record. `run` installs and fetches before
  it compares.
- The newest record of the state, or a newer record, cannot be read.
- `qory.start_commits` lists more than one checkout without `read_only: true`, or the lock has
  a file in another repository: a record has the state of one checkout.
- The call has `--start` or `--second-run`, comes from `lock`, or runs while the step `checks`
  runs.

`run` does not see a change of these:

- a file that git ignores, such as an installed package that an agent edits;
- a file outside the checkout, such as one in `HOME`;
- the environment of the call;
- a service that runs already, such as a database.

Verify runs each locked check itself, and no other check. A program that a
check starts can write a false record, as it can already change the result of the check that
started it.

## The changed files of every folder

`files` lists the change of the working folder, then the change of each other folder of
`qory.change_requests`, `.qory/change-requests/<name>`, once per folder
(`skills/running-a-software-workflow/lib/start.cjs:511-539`). Such a folder's change runs
from the `branch_base` of its entry to its HEAD, and each of its paths is `<name>: <path>`;
the record then has `folders`, one `{ name, folder, base, head }` each
(`skills/running-a-software-workflow/verbs/files.cjs:47-63`, `:154-178`). A folder that is
not the top folder of a git checkout, or is reached through a link, exits 3, so git never
reads the working folder under its name
(`skills/running-a-software-workflow/lib/start.cjs:662-675`). `scope`, `freeze`,
`revert-attempt` and `probe` take `--folder <name>` with `--inputs`, and read
`qory.branch_base` of that folder's entry
(`skills/running-a-software-workflow/lib/start.cjs`, `membersOf`). `scope` and `freeze` then
judge that folder's changes and commits by the Files of its rows of the build plan;
`revert-attempt` restores the commit where the attempt began in that folder
(`skills/running-a-software-workflow/verbs/scope.cjs:181-183`, `:400-407`, `:443-446`,
`skills/running-a-software-workflow/verbs/revert-attempt.cjs:109-128`). On the fast track,
`scope` and `freeze` prove that folder's commits against the kind, and a folder with no
commit passes while another folder that `## Track` names has one
(`skills/running-a-software-workflow/verbs/scope.cjs:590-602`). In a run of
`write-acceptance-checks` on the fast track, they take only each regular file outside the
sensitive areas that a `targeted` row of the proposal matches, and that is new or the file of
a check in the newest lock: its commits become the run's start, which that proof never reads
(`skills/running-a-software-workflow/verbs/scope.cjs:343-382`). A row whose Test files list a
file also matches each path in its folder with the same name from the first dot, when no
row's Test files match that path (`skills/running-a-software-workflow/lib/plan.cjs`,
`matcher`). In a session the verb runs
in the folder's checkout, which `qory.start_commits` lists below the working folder, and
exits 3 when that checkout is gone; in qory's scope check, which runs in a clone of the
folder, it runs in that clone (`skills/running-a-software-workflow/lib/start.cjs:541-562`).
`scope --plan --clone <folder>`, an absolute path, checks the clone there from any working
folder, with the result of a call in the clone. A relative path of another option is from
the clone. So no file of the repository, such as `.tool-versions`, picks the `node` that runs
the check. A path that is not absolute or is no folder, or `--clone` without `--plan`, exits 2.
qory's scope check of a folder other than `.` gives the verb `--folder <name>` (qory
`docs/run.md:4001-4003` at `a3104571`). `probe --folder` takes the targeted row of
`## Commands in <name>` of the build plan, and the time limit of the
`command_limits_minutes` of the folder's entry
(`skills/running-a-software-workflow/verbs/probe.cjs:219-220`, `:254-255`). `run targeted`,
`run lint`, `run types` and `run build` take `--folder <name>` with `--inputs` too: in the
folder's checkout, `run targeted` runs the row of `## Commands in <name>`, and the other kinds
run the `commands` of its entry, each with the `command_limits_minutes` of the
`harness_extensions` of its entry, and its record has `folder: <name>`. `run locked` takes no
`--folder` (`skills/running-a-software-workflow/verbs/run.cjs:484-529`, `:545-547`, `:562`,
`:1907-1930`, `skills/running-a-software-workflow/lib/repository-settings.cjs:344`,
`:459-476`).
`diff --from <commit> --folder <name>` writes the diff of that folder
(`skills/running-a-software-workflow/verbs/diff.cjs:35-44`). A run with one folder has no
member `folders`.

The change of the working folder runs from `qory.branch_base` to HEAD, the commit that
`matrix` verifies, so it has the files of every Build run and none that a merge of the base
brought. With no `qory.branch_base`, `files` exits 3 with "Write no walkthrough: the change
has no known start commit." (`skills/running-a-software-workflow/verbs/files.cjs:66-74`).

## The verb matrix

`matrix` sets `target_version` of `verification.json` to the commit of HEAD. It judges the
rows against the version of the acceptance criteria that the lock that qory ran locks:
`criteria.version` of the lock that `source.json` of `qory.step_results` names, read from
the launch snapshot, the folder of `qory.start_artifacts`, with the SHA-256 of
`source.json`. That version must be the approved version of the snapshot, whose file it
reads, and `criteria_version` is its number: the version that qory compares. A run with no
launch snapshot, or one whose version is unknown, exits 3
(`skills/running-a-software-workflow/verbs/matrix.cjs:407-409`, `:522-523`,
`skills/running-a-software-workflow/lib/build.cjs:1177-1285`, `:1287-1312`). It writes
`.reports/matrix-record.json` with the commit, the lock version, the state, evidence,
proof and `stand_ins` of each matrix row, the cause of each criterion with the check `Tests`
that is not met, the failed scenarios, and `look_at`: one line for each outside system that a
stand-in replaced in a step that shows a met criterion, or in any step when the review
named none
(`skills/running-a-software-workflow/verbs/matrix.cjs:310-315`).
`check verification` reads that record: the commit must equal `target_version`, each row
must be in the record, no state may be above the state in the record, and each evidence,
proof and `stand_ins` must be the record's
(`skills/running-a-software-workflow/types/verification.cjs:76-131`). Only a criterion with
the check `Person` has the state `person`, and its state must be the record's
(`skills/running-a-software-workflow/types/verification.cjs:206-213`, `:266-268`).
On every track, `matrix` writes `sensitive_areas` to the verification and its record: each
sensitive area that the change touches, with its files. It matches each file that differs
between the base of a folder of the run and its HEAD, both paths of a rename, against the
areas of `short-path.json` with `add_sensitive_areas` and `remove_sensitive_areas` of
`qory.yaml` (`trackLists` and `areaOf` of
`skills/running-a-software-workflow/lib/short-path.cjs`). The folders are the working folder
and each folder of `qory.change_requests`, whose files are named `<name>: <path>`, as
`files` names them. The base is the tree of the folder's `qory.branch_base`; after a merge
of the base with conflicts, `qory.merge_start`, it is the head of the base that the merge
took in, when that is newer. A page of a legal topic below a folder `polic*/`, such as
`policies/cookies/page.tsx`, is in no area because of that folder. Code and Markdown there are.
The areas keep the order of the list, and the files the order of the folders and of git. A
change that touches no area has no `sensitive_areas`. With no
`qory.branch_base` for a folder, or a checkout that lacks its base, the changed files are
unknown: `matrix` writes nothing and exits 3 with "End the run: the sensitive areas of the
change are unknown." and the cause on the next line. It is a fault of the run: the session
stops the run with "The run could not list the sensitive areas of the change."
(`skills/workflow-verify-implementation/SKILL.md`, step 6,
`skills/running-a-software-workflow/lib/sensitive-areas.cjs:28-76`,
`skills/running-a-software-workflow/verbs/matrix.cjs:281-290`). `check verification` refuses
`sensitive_areas` other than the record's, so that no area or file is left out or added. The
push has neither the record nor the checkout, so it checks only the schema
(`skills/running-a-software-workflow/types/verification.cjs:106-109`).
It also finds a missing `criteria_version`, which qory's schema leaves optional for a work
item with no acceptance criteria, and one other than that version, which qory refuses. A
push and `end --offline` compare none, as their containers have no launch snapshot, and
check the criteria of the rows only when `criteria_version` is the version that their store
has (`skills/running-a-software-workflow/types/verification.cjs:239-264`). Both judge the
state `person` in each case (`skills/running-a-software-workflow/types/verification.cjs:265-267`).
A row has `evidence`, `proof`, or both, for the member who reads the verification. For a
criterion with the check `Tests`, `evidence` is one sentence of how the check tested it and
what came out: the text that each check wrote to `<ac-N>.txt` in the folder
`QORY_STEP_OUTPUT`, which qory copies to `first/<step>/output/` of the step results. When
the criterion is not met, it starts with the cause. The first and the second run are judged
alike: a check that failed gives "Its tests failed.", one that timed out "Its tests ran out
of time.", one with `oom_killed` "Its tests ran out of memory.", also when it timed out, an app
of the checks that did not start, as the step results show, "The app did not start.", and a
finding of the second run "Other changed files alter its test result." An app that started
and then ended gives "The app stopped during the checks." to each criterion with a check that
qory stopped for it: the `start.json` of the pass then has `ended`, with the cause. With no
`ended`, a stopped check is a fault of the run
(`skills/running-a-software-workflow/lib/runner.cjs:103-111`). When no check wrote a text,
as in a lock from before the checks wrote one, `evidence` is the cause, or for a met
criterion the `observed` lines, how the checks tested it, or "Its tests pass." when the lock
has none. The evidence names no check, path, exit code or test count. `matrix` prints,
before its last line, a line "Fix <ac-N> in Build: <cause>" for each such criterion that is
not met, with the check and its reasons, the files of the second run's findings, or the
cause of the app below it. It writes the same to its record
(`skills/running-a-software-workflow/verbs/matrix.cjs:130-217`, `:501-504`, `:526-528`). For
a criterion with a demo check, `proof` is each moment in the one film that shows it,
`{"type": "demo-video", "file": "demo.mp4", "at": 72.4}`. `at` is the start of a step that
`shows` of the demo evidence names, else of the scenario's screen. A demo that failed has no
proof. It is in seconds with at most one decimal, rounded up, so that the link never lands
on the step before (`skills/running-a-software-workflow/lib/demo-evidence.cjs:155-203`).
`matrix` writes `proof`
only with at least one file, and never writes `not_verified`. The `evidence` of a demo that
failed is for the member: "The demo "<title>" failed in step <N>: <finding>.", with the
finding of `demo-reviewer`, which says what the frame shows and what the step expects. A run
that failed with no review has no finding, and the sentence ends at the step. Why the step
failed is for Build, in the member `cause` of the demo evidence. It is the line "Cause:" of
the reviewer's report, or the output that `film record --cause` gets. A report with no such
line gives evidence with no `cause`.
A criterion with the check `Person` has the state and the line that the agent
`criteria-checker` wrote to `criteria-results.json`, for the commit of `HEAD`. The agent reads
the files of the checkout, the results of commands, the step results, public pages and, with
`change-checks`, the checks of the change request. `met`
and `not_met` are what it found, and `person` is only for taste or a business choice, which a
member judges at the gate, so it sends nothing back to Build. `matrix` takes no state from the
file for a criterion with another check. `matrix --person` prints the ids of these criteria and
the path of their file, or "No criterion with the check Person.", and the session then starts
no such agent. The `proof` of the criterion is each such moment,
in the order of the film, for each scenario of the approved demo scenarios whose `Shows:`
line lists it, from the scenario's newest demo evidence that Record demos pushed on the
verified commit, or none. Only demo scenarios that a member approved count: `matrix` pulls
their approved version from the run for such a criterion. Its last line counts the rows with
the state `person`, as "<m> met, <n> not met, <p> for a person to judge at <commit>.", with no
person part when there are none
(`skills/running-a-software-workflow/lib/demo-evidence.cjs:205-230`,
`skills/running-a-software-workflow/verbs/matrix.cjs:421-436`, `:345-369`, `:477-484`, `:524-528`).
`checks.cjs change-checks` waits, with no model tokens, until the checks of the change request
ended on the commit of `HEAD`, for the working folder and each other folder of
`qory.change_requests`. It reads `change_requests` of `qory work-item show` with no cache, at
most every 30 seconds. An entry whose `version` is another commit, the state `unknown` and no
entry are no result yet. A call returns within 270 seconds and may say "The checks of the change
request have not ended. Call change-checks again."; `.reports/change-checks.json` keeps the wait
between the calls. The result of a folder starts with its name and commit, such as "Working
folder, 3e2d1c0b: ":

| Line | When |
|---|---|
| "the checks of the change request ended, and none failed." | `passed`, read twice at least one minute apart with the same names |
| "a check of the change request failed." | `failed`, at once; no other folder is waited for |
| "the checks of the change request gave no result in 5 minutes." | no result since the first read |
| "the checks of the change request did not end in 60 minutes." | the limit of the whole wait |

The first two have a line `- <passed, no_result or failed>: <name>` for each check. After those
of a failed result comes "Only failed checks are listed, and not what failed in them." The agent
then runs the command that a criterion is about. A failed check makes a criterion `not_met` only
when the criterion states that the checks pass, or when the job of the check is a part of the
criterion that cannot run in Verify, such as an image build. With more than 50 checks of a
folder, the last line names the file with all of them, `.reports/change-checks.txt`
(`skills/running-a-software-workflow/verbs/change-checks.cjs`).
A criterion that the records cannot prove is a fault of the run, which no Build round fixes:
one with no clean record or no second run, a check that did not run for a cause of the run,
dependencies that did not install, no demo evidence from Record demos, or a `Person` criterion
with no entry in `criteria-results.json` of the verified commit. `matrix` writes no
file and exits 3 with "Report to a member: the run could not prove <ac-N>." and the cause on
the next line. The session stops the run with `fault.json` and the reason "The run could not
prove <AC-N>."; the cause stays in its output
(`skills/running-a-software-workflow/verbs/matrix.cjs:497-500`,
`skills/workflow-verify-implementation/SKILL.md`, step 6).
A criterion with the check `Demo: <title>` reads the newest `demo-evidence` version of the
scenario with that title. It counts only when a Record demos session pushed it, as
`writer.workflow` of `index.json` records it, and `matrix` never reads an older version. A
film or pictures count only when the evidence's `media` version is in `index.json`, neither
withdrawn nor cancelled, and a Record demos session pushed it too
(`skills/running-a-software-workflow/lib/demo-evidence.cjs:28-62`, `:119-203`). The push
check of `verification` reads `demo-evidence` and judges each met row of such a criterion
again, with its proof and `stand_ins`, so that a met row that the evidence does not show is
refused outside the session. On any other row, it refuses `stand_ins`. On a row of a
criterion with the check `Tests`, it refuses `proof` other than the pictures of its checks.
On a row of a demo check that is not met, it refuses `proof` other than that of the failed
demo. It reads the demo scenarios too, and refuses a row of a criterion with the check `Person`
whose proof differs from what `matrix` writes for it, whatever its state
(`skills/running-a-software-workflow/types/verification.cjs:133-202`).

The code under test can write to `QORY_STEP_OUTPUT` too, so `matrix` reads only `<ac-N>.txt`
and `<ac-N>-<n>.png` of the steps of the criterion, and follows no link. It puts the text on
one line without control and hidden characters, and leaves out one with a key, by the scan of
`freeze`, or with a path of the machine, which `check verification` refuses. The whole
evidence has at most 2000 characters, the limit of the format, and a long text is cut. A
picture is a PNG by its first bytes. `matrix`
copies the pictures to `.reports/checks/`, numbered from 1 for each criterion, and names
them in `proof`. The session pushes them as the screenshot `checks` before the verification.
A version has at most 10 files and 10 MiB, so each criterion gets its first picture before
any gets its second, and a picture past a limit is left out. No fault in a text or a picture
changes a state. The push check takes such a proof only when the newest version of `checks`,
pushed by this run of `verify-implementation`, has the picture and its name has the
criterion. The names are the same in each run, so an older version has pictures of another
commit (`skills/running-a-software-workflow/lib/measured.cjs`).

`matrix --no-criteria` is for a work item with no acceptance criteria
(`criterialess` of `skills/running-a-software-workflow/lib/build.cjs`), which has no
lock: one taken in from a change request, or one of the fast track that Explore gave no
criteria, from before Explore wrote them. A version of the build ledger by
`implement-fast-track` shows the fast track. It writes the verification with an empty
`matrix`, the failed scenarios, and no `criteria_version`, and the record with the lock
`null`
(`skills/running-a-software-workflow/verbs/matrix.cjs:318-324`). `check verification` of
such a work item reads no criteria, and compares the record of `matrix --no-criteria`
(`skills/running-a-software-workflow/types/verification.cjs:217-237`).

`matrix --no-lock` is for approved criteria with no criterion with the check `Tests`. They
need no lock, so qory runs no check before the session, and the run has no
`qory.step_results`. Then `launchCriteria` reads the approved version of the launch
snapshot alone. A version with a `Tests` criterion has a lock: `matrix --no-lock` refuses
it with "Pass --version the approved acceptance-lock version.". `matrix --no-lock` gives
each Demo and Person criterion its state as `matrix --version` does, and writes the record
with the lock `null`. `matrix --tests` prints "No criterion with the check Tests." for such
criteria, else a line with the first criterion that has that check. `review-verification`
gives that first line to both reviewers, which then review with no lock and no step results
(`skills/running-a-software-workflow/lib/build.cjs:1219-1285`,
`skills/running-a-software-workflow/verbs/matrix.cjs:318-334`, `:371-377`, `:393-409`, `:534-545`).

On the standard track, `film pages --due` lists the pages for the two reviewers of the
screens. The pictures are due when a file of the whole change matches the `paths` of a
member of the group `reviewers` that the module of the demo surface provides, as
`roles.json` has them. The pages are those of the lines "Pages:" of the developer's reports,
the newest first, then those that the demo scripts open. A page of a line "No picture:" of a
report has no picture, and the review and the build report name it. A page with a current
picture is not due: one that was pushed after the newest step with a new commit ended. A line "No
picture of <files>: <reason>." has the changed files when no page has an address. A line "No
page known for <files>: the report of <step> has no address." has the screen files that a
step changed, unless another step with an address changed them. These pictures are no proof
of a criterion: Verify films the demos
(`skills/running-a-software-workflow/verbs/film.cjs:1422-1446`,
`skills/running-a-software-workflow/verbs/screens.cjs:430-439`,
`skills/running-a-software-workflow/lib/demo-evidence.cjs:248-275`, `:362-372`).

On the fast track, which records no demo, the proof of a Demo criterion is the pictures of
the changed pages that `film pages` took in Build, `page-<words>-<width>.png` of the
screenshot `page-<words>` of each page. There, `film pages --due` alone decides what Build
films. Its last line lists the pages, or it is "Pages: none: <reason>.". The pictures are
due when a Demo or Person criterion has no such picture, whether a screen rule matches a
changed file or not, and again for an open finding of the verification reviewer or on such a
criterion, until this run has filmed. With no such criterion, they are due when the whole
change has a screen file: the script lists the changed files of each folder of the run since
the base of its first row in the build ledger, else since its start commit, and reads them
with the code of the verb `screens`. The pages are the addresses in the criteria, then those
that the developer listed, the newest report first, only pages of the app. Each picture
shows the whole page, also below the window, with the images that a page loads only near the
window: before each picture, `film pages` scrolls to the end of the page and back, and waits
for the images that still load. The scroll goes on as images make the page longer, to at
most 4 times its first height. The pictures of a page have 18 s for that, more in a call of
one or two pages, and an image with no answer by then stays blank. A picture of a page longer
than the window makes the page 1 px wide for a moment, so the page can close an open part,
such as a drawer, before it
(`skills/running-a-software-workflow/lib/browser.cjs:1151-1206`,
`skills/running-a-software-workflow/lib/budget.cjs:35-39`). A page has 120 s to answer and
load (`skills/running-a-software-workflow/lib/browser.cjs:47-49`). Three such pages and the
start of the app fit in one call. A call takes further pages while the longest page still
fits, and names the others on a line "Still due:", for the next call. A page that answers
with a status of 400 or more gets no picture, and `film pages` names it and its status. A
page that does not open, that stops answering or that opens another origin gets the line "No
picture of <page>: <why>.", and the call ends there: the pages after it are still due. It
also names each picture that is left out because those of its page have more than 10 MiB,
the most of one version. For each page it prints a line `Push:`, and for each older picture
of a page a line `Withdraw:`, with the arguments of `qory`.

A page whose address alone does not show the change, such as a cart with two products, has a
name in the line "Pages:", in double quotes, and the file `.demo/pages/<name>.json` in the
artifact folder: the `address` to open and the `setup`, at most 20 actions in the form of the
`setup` of a demo script, with the sign-in. `film pages` opens these pages after those with an
address, each in a new page of the browser. The first picture is at the width that the actions
left, as a drawer can be open at that width only. A page that fails gets the line "No picture
of <name>: <why>.", and the others go on. The developer then corrects its file, once
(`skills/running-a-software-workflow/lib/demo-script.cjs:198-230`).

The pictures of the fast track count only as the newest versions that the newest done
`implement-fast-track` step with pictures lists under `pushed` in the build ledger, when its
commit is the verified commit and its run pushed them. A later step with no pictures keeps
them. With no such picture, the criterion is not met, with the evidence "No picture shows
it.", and goes back to Build. A criterion with the check `Person` shows the same pictures, if
any. The push check judges a row whose proof is such a
picture the same way, and refuses a `Person` row without the pictures that Build took. It
takes such a picture as proof only for a work item with a build ledger by
`implement-fast-track`, as matrix takes it only on the fast track; it reads the build ledger
and the screenshots
(`skills/running-a-software-workflow/lib/demo-evidence.cjs:277-360`,
`skills/running-a-software-workflow/verbs/film.cjs:1346-1392`, `:1448-1468`,
`skills/running-a-software-workflow/verbs/screens.cjs:402-472`,
`skills/running-a-software-workflow/verbs/matrix.cjs:472-484`,
`skills/running-a-software-workflow/types/verification.cjs:149-154`, `:166-173`).

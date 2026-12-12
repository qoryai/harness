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
the arguments after it (`skills/running-a-software-workflow/verbs/command.cjs:109-111`). A
module that wants such a flag writes it into the `command` of its row in
`change-commands.json`.

The guard of change commands points the agent to the verb, and the wall is the limit. The
guard matches a shell call only when its command word has the base name of the program of
a row (`skills/running-a-software-workflow/lib/change-commands.cjs:240-259`). The guard
does not match these calls:

- a program under another name, such as a copy of it or a link to it;
- a word that the shell builds, such as `$p add`;
- a program that starts another, such as `<launcher> <program> add`, unless the launcher
  is a prefix that the core guard strips, such as `env`, `sudo` or `timeout`
  (`modules/core/hooks/tool-guard.cjs:393-402`);
- a spelling that no row lists;
- a script that runs the command, such as `<tool> run <script>`, or a script file.

A word of a row that follows an option counts as a run, such as `add` in
`<program> --dir add list`, and the guard denies that call. The guard denies only the
commands of the rows; a session runs every other tool as before.

## The environment of a check

The supervisor, `lib/supervise.cjs` of `running-a-software-workflow`, starts the command of
each check, and each change command of the verb `command`, with the variables of the session
that runs the verb, such as the `env` of `qory.yaml` and of each module. It adds
`QORY_CHECK_MARK` and removes each variable that marks an agent
(`skills/running-a-software-workflow/lib/supervise.cjs:38-45`, `:156`).
`agent-variables.json` of `running-a-software-workflow` lists these variables per runtime,
such as `CLAUDECODE` of Claude Code, and `AI_AGENT` for any runtime. An entry matches a
whole name, so `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` passes. A new runtime is a new key of
the file.

A tool that acts otherwise for an agent then acts in a check or a demo as on a person's
machine. For example, from version 16.4, Next.js can stop `next dev` and `next build` to
show an upgrade notice when it finds such a variable.

The serve command, which `preflight`, `demo` and `film` start, runs without these variables
too. `serveEnv` also removes the run's credentials and the variables that a demo script
types (`skills/running-a-software-workflow/lib/preflight-run.cjs:157-170`).

## The ledger steps

`step begin`, `step end` and `resume` lock `.reports/build-ledger.json.lock` and
`.reports/ledger.json.lock` of one artifact folder
(`modules/core/skills/running-a-workflow/verbs/ledger.cjs:37-42`). Calls in two artifact
folders share no lock. The push check of the build ledger compares each stored row except
its `replays` (`skills/running-a-software-workflow/types/build-ledger.cjs:158`), so a push
from one folder can lose a `replays` count that the other folder pushed, and no check
stops it.

`step begin` and `step end done` list changed files with a `git status` that applies the
`ignore` setting of each submodule, so they miss a change that the setting hides
(`skills/running-a-software-workflow/lib/ledger.cjs:146-166`, `:329`, `:541`). `scope`
runs `git status` with `--ignore-submodules=none` and finds such a change
(`skills/running-a-software-workflow/lib/git.cjs:180-183`).

## Information lines among the findings

Two kinds of lines print among the findings but are no findings: each states a result and
has no fix.

- `scope`, and `freeze` on the fast track:
  `Scanned <N> commits since <commit> for keys: <M> findings.`, with
  `on no remote branch` in place of `since <commit>` when there is no base
  (`skills/running-a-software-workflow/verbs/scope.cjs:294`, `:331`, `:363`, `:532-542`).
- `run`, `probe` and `command`:
  `The output and the record are in .reports/runs/, as <id>.`
  (`skills/running-a-software-workflow/lib/records.cjs:28`). `probe` prints it as its last
  line at each exit but the one for a caught fault
  (`skills/running-a-software-workflow/verbs/probe.cjs:306`, `:364`).

## The build plan that probe reads in a run

In a run, the build plan comes from `qory.start_artifacts`, so most verbs that read it call
`startOnly` and exit 3 without `--inputs`, such as `run targeted`, `scope` without
`--plan`, `freeze` and `prove`
(`skills/running-a-software-workflow/lib/start.cjs:192-214`). `probe` does not call
`startOnly`: without `--inputs`, it reads the build plan from `--artifacts` or from the
artifact folder of the session
(`skills/running-a-software-workflow/verbs/probe.cjs:200-214`). The session that writes a
build plan probes it before qory pulls it. With `--inputs`, `probe` reads the folder of
`qory.start_artifacts`, and an `--artifacts` with another real path exits 3
(`skills/running-a-software-workflow/lib/start.cjs:216-229`).

## Git and the user of the checkout

In a checkout of another user, git exits with "dubious ownership", and each verb exits 3
with the fix `OWNER`: run the check as the user of the checkout
(`skills/running-a-software-workflow/lib/git.cjs:119-134`). This is a duty of qory's push
step: it must run the check as the user that made the clean clone. qory runs it as the uid
and gid of the qory process, which made the clone
(`qory internal/pushcheck/scope.go:108-113`).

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
| its parents are an unfinished merge commit and the base, in that order | that unfinished commit |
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
- `readStart` reads the two members and `qory.branch_base` of one folder of the run: of the
  working folder, or of the entry of `qory.change_requests` with another folder
  (`skills/running-a-software-workflow/lib/start.cjs`, `membersOf`). Known limit: each verb
  reads those of the working folder.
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

- The workflow of the session, `qory.workflow.name` of `inputs.json`, is `resolve-conflicts`
  or `fix-failed-checks`, or `outputs.json`, beside `inputs.json`, has an output of type
  `pull-request`. `qory` has none of `review`, `review_session` and `hook_session`
  (`skills/running-a-software-workflow/lib/uncommitted.cjs:13-18`, `:36-42`, `:118-121`).
- The second case is the Build sessions of `plan-implementation`, `write-acceptance-checks`
  and `implement-plan` on the standard track (`process.yaml:95-111`). A session of
  `analyze-feedback` is in the stage of Analyze feedback, which has no `pull-request`. Not
  checked: which other fast-track sessions match, since that depends on the members that
  qory writes.
- With no `inputs.json`, for another workflow in another stage, or with a stack of core
  alone, it finds nothing.
- It does not run when the end check finds an `inputs.json` or a `qory.key_shapes` that
  cannot be used (`skills/running-a-software-workflow/workflow-checks.cjs:305-319`).

The changes that count:

- It reads each entry of `qory.start_commits` with an absolute path, except a read target
  (`read_only: true`) and a folder that the session cannot write, such as the read-only
  checkout of a review. Two entries in one checkout count as one
  (`skills/running-a-software-workflow/lib/uncommitted.cjs:52-61`, `:124-135`).
- A change is a path that `git status` lists, outside `.qory/`: a tracked, staged or
  untracked file that git does not ignore, or a submodule whose commit or files changed,
  whatever its `ignore` setting (`skills/running-a-software-workflow/lib/git.cjs:169-199`).
  A file that the index marks skip-worktree or assume-unchanged counts when its content
  differs (`skills/running-a-software-workflow/lib/git.cjs:236-244`).
- A checkout where qory's merge of the base is in progress has no such change: qory commits
  it after the session. The merge is in progress when `MERGE_HEAD` is the second parent of a
  `merge_start` of `qory`, or of an entry of `qory.change_requests`
  (`skills/running-a-software-workflow/lib/uncommitted.cjs:44-50`).
- When a git call fails, the check finds no change in that checkout
  (`skills/running-a-software-workflow/lib/uncommitted.cjs:63-74`).

The finding and the count:

- Line 1 is `Commit these changes, then end the session: the suite and the review read
  only committed work.` Line 2 is `Not committed:` with at most 20 paths, sorted, each cut
  at 80 characters, fewer when the line would pass 200 characters, then `, …` when paths
  are left out, and `(<n> in all)`. A path with a key in it shows as
  `a path with a key in its name`
  (`skills/running-a-software-workflow/lib/uncommitted.cjs:76-90`,
  `skills/running-a-software-workflow/lib/secrets.cjs:198-200`).
- `.reports/uncommitted.json` counts the end checks that found a change. The count starts
  again at the first check after one that passed, and is at most the failed checks since
  then (`skills/running-a-software-workflow/lib/uncommitted.cjs:138-142`).
- Its point is `Changes were left uncommitted <n> times.` At the third failed end check,
  the run ends with the verdict escalate, or with no verdict in `analyze-request` before the
  last round of its loop, as the registry lists it under `ends_without_verdict`. A third
  failed end check whose findings have no point sends no verdict in every workflow
  (`modules/core/skills/running-a-workflow/verbs/end.cjs:29`, `:661-712`). It escalates
  with one point in place of no verdict, the line of the workflow under `unfinished` of
  the registry, such as "The plan could not be finished." for `plan-implementation`, only
  when the session recorded no verdict, the workflow judges and no round follows. Each
  workflow of the stack has one line
  (`skills/running-a-software-workflow/workflow-checks.cjs:275-292`).
  - `implement-plan`, `implement-fast-track` and `verify-implementation` have
    `judges: false` in the stack, so the end check never sends their lines: the review
    session that follows them judges.
  - A stage with no loop, as Shape and Verify, has no limit of rounds, so no round follows
    there and the line goes out.
  - Explore's loop ends once the work item has a proposal, as `loop_ends_with` of the
    registry lists (`:266-268`), so its line goes out then in any round.

## The verb revert-attempt

With `--inputs`, `revert-attempt` first reads `qory.branch_base`, and exits 3 when it has
no full commit id and tree id, also with `--due`
(`skills/running-a-software-workflow/lib/start.cjs:154-160`). Off the fast track, it exits
3 when `.reports/build-ledger.json` breaks its schema
(`skills/running-a-software-workflow/lib/report-build.cjs:74-84`). When the checkout lacks
the commit of `qory.branch_base`, it exits 3 with "Report to a member: the checkout lacks
the commit where the work branch was cut."
(`skills/running-a-software-workflow/verbs/revert-attempt.cjs:205-209`).

## The proof of the fast track

- The proof checks the hash of each object first, then `git diff` reads the trees again
  to list the changed paths (`skills/running-a-software-workflow/lib/proof.cjs:86-118`,
  `:418-420`). An object that a session swaps between the two reads is not caught.
- Bash keeps a comment inside a backquote command substitution, such as
  ``x=`echo a # c1` ``, in the parse that the proof compares, so a change of that comment
  fails the proof. A comment in `$( )` can change
  (`scripts/proof-comments.test.js:151-156`).
- The values of `kind_data` are in `short-path.json`, beside `kinds`. No setting of
  `qory.yaml` changes them: `trackLists` changes the kinds and the sensitive areas, and
  keeps the kind data of the file
  (`skills/running-a-software-workflow/lib/short-path.cjs:388-435`).

## Secrets typed in demo scripts

The replay of a setup gets only the variables that the setup types
(`skills/running-a-software-workflow/lib/preflight-run.cjs:16-18`). A demo script must not
type a variable of the run's credentials, such as `QORY_RUN_KEY`, `ANTHROPIC_API_KEY`,
`GITLAB_TOKEN` or `BITBUCKET_TOKEN`. An entry of `denied-variables.json` matches a name, or
a prefix such as `QORY_*`, in any case
(`skills/running-a-software-workflow/lib/secrets.cjs:202-213`).

Four verbs exit 3 before the app starts when a script types such a variable. Line 2 of the
output is `A setup types <name>, which is a secret of this run.` for a setup, or
`A demo script types <name>, which is a secret of this run.` for a step
(`skills/running-a-software-workflow/lib/preflight.cjs:547-553`). Line 1 is the fix of
the verb:

- `preflight`: `Remove the key from the demo scripts, then run preflight again.`
- `demo run`: `Remove the key from .demo/<id>.actions.json, then run demo write <id>.`
- `film`: `Remove the key from the demo scripts, then run film <id> again.`
- `film pages`: `Remove the key from the demo scripts, then run film pages again.`

`preflight` reads only the setups, and only when the build plan has a serve command
(`skills/running-a-software-workflow/lib/preflight.cjs:480-483`). `film` and `film pages`
check before they look for ffmpeg or a browser, so a key in a script stops them on every
machine (`skills/running-a-software-workflow/verbs/film.cjs:631-632`, `:954-955`).
`demo run` checks in `runScript`
(`skills/running-a-software-workflow/verbs/demo.cjs:403-405`,
`skills/running-a-software-workflow/lib/preflight.cjs:564-566`).

## The size of a film

Pass 1 caps the bitrate at `min(1500, floor(0.8 x 25,153,536 x 8 / 1000 / seconds))`
kbit/s (`skills/running-a-software-workflow/verbs/film.cjs:119-144`). That is 300 kbit/s
for a film of 535 s, the time budget of the runner (`RUN_BUDGET_MS`,
`skills/running-a-software-workflow/lib/budget.cjs:28`), and 1,500 kbit/s for a film under
about 107 s. `scripts/record-demos.test.js:154-160` asserts 300 at 535 s and 274 at
586 s.

Measured sizes: the largest scenario that a script allows, 8 steps
(`skills/running-a-software-workflow/schemas/demo-script.schema.json:52-55`) with waits
that fill the film to 586 s, encoded to at most 25.8 MiB after pass 1 and 13.0 MiB after
pass 2, of the 32 MiB limit. These sizes come from one measurement, and no test checks
them. The cap lowers the quality of a long film with much motion. Text stays readable in a
film of a still page, a ticker and a scroll. Text can be unreadable in a film in which the
whole frame changes at every frame, such as random full-frame motion.

## The verb screens

`screens` reads the surface rules with `readRules`, the code of `surfaces`
(`modules/core/skills/running-a-workflow/lib/surfaces.cjs:35-40`,
`skills/running-a-software-workflow/verbs/screens.cjs:234`). In a session with no harness
home, it exits 3 with the line of `surfaces`: "Run surfaces in a session that qory
launched: this checks.cjs is in no harness home." It exits 2 on wrong arguments, and
writes no file.

Every screen file of the change counts when `qory.branch_base.commit` of `inputs.json` is
no full commit id, or when a git call that compares the files with that commit fails
(`skills/running-a-software-workflow/verbs/screens.cjs:165-204`).

## The build report

`report-build` writes these sections of `build-report.md` of the standard track from
records (`skills/running-a-software-workflow/lib/report-build.cjs:386-443`):

- `## Summary`: `Commit: <HEAD>. Review rounds: <N>.`, where `<N>` is
  the highest round number.
- `## Checks`: a table with one row for each locked check. `Start` is its result on the
  start commit: `green` when the lock has the check with `"already_met": true` or the
  newest done row `checks` of the ledger has its criterion in `already_met`, else `red`
  when the lock has `failed_with` above 0, else `unknown`. `Head` is its result in the
  newest clean record of `run locked` on the head.
- `## Counts`: a table with `Replayed steps`, the sum of `replays` of the ledger rows;
  `Review rounds`, as in the summary; and `Returns`, the rounds with a blocking finding.
- `## Not run`: a line `- <step>, pass <N>: <state>` for each ledger row that is not
  `done`, or `None.`.
- `## Review rounds`: the rounds of the previous report whose number is below the current
  round, then the current round. With no `open-findings.json`, every round of the previous
  report stays (`skills/running-a-software-workflow/lib/report-build.cjs:389-395`).

A list `Left out:` in the report of a ledger row ends at the next line that starts with `#`.
A line after its items that is no item makes the list unreadable, and `## Left out` then
shows a placeholder line for that row and none of the items of that list
(`skills/running-a-software-workflow/lib/report-build.cjs:207-223`, `:370-383`).

In a session, `check build-report` renders the report again from the same records and
finds each part that differs. On the fast track it takes the kind from `## Track` of the
approved proposal in `qory.start_artifacts`, so without `--inputs` it compares nothing. A
report of the fast track that went to a member has only `## Not run` and `## Left out`
compared: the check runs no proof of the kind
(`skills/running-a-software-workflow/types/build-report.cjs:45-98`, `:100-146`).

The verb exits 3 and writes no outbox file when the outbox folder, its parent or the
folder of the type is a link. A link above those three folders is followed
(`skills/running-a-software-workflow/verbs/report-build.cjs:171-188`,
`modules/core/skills/running-a-workflow/lib/outbox.cjs:149-160`).

## The verb matrix

`matrix` sets `target_version` of `verification.json` to the commit of HEAD. It judges the
rows against the version of the acceptance criteria that the lock that qory ran locks:
`criteria.version` of the lock that `source.json` of `qory.step_results` names, read from
the launch snapshot, the folder of `qory.start_artifacts`, with the SHA-256 of
`source.json`. That version must be the approved version of the snapshot, whose file it
reads, and `criteria_version` is its number: the version that qory compares. A run with no
launch snapshot, or one whose version is unknown, exits 3
(`skills/running-a-software-workflow/verbs/matrix.cjs:279-281`, `:340`,
`skills/running-a-software-workflow/lib/build.cjs:1081-1172`, `:1174-1198`). It writes
`.reports/matrix-record.json` with the commit, the lock version, the state of each matrix
row, the criteria not verified and the failed scenarios
(`skills/running-a-software-workflow/verbs/matrix.cjs:343-346`). `check verification` reads
that record: the commit must equal `target_version`, and no state may be above the state in
the record (`skills/running-a-software-workflow/types/verification.cjs:98-124`). It also
finds a missing `criteria_version`, which qory's schema leaves optional for a work item with
no acceptance criteria, and one other than that version, which qory refuses. A push and
`end --offline` compare none, as their containers have no launch snapshot, and check the
criteria of the rows only when `criteria_version` is the version that their store has
(`skills/running-a-software-workflow/types/verification.cjs:145-176`). `check walkthrough`
checks `## Criteria` against the same version; a push and `end --offline` check it only when
the newest verification of their store has the version that their store has
(`skills/running-a-software-workflow/types/walkthrough.cjs:445-470`). The evidence of a
criterion is plain text that `matrix` builds from the records, such as ``Locked check
`<path>` passed: exit 0, 3 tests.``, and quotes no criterion
(`skills/running-a-software-workflow/verbs/matrix.cjs:120-133`, `:199-200`).
